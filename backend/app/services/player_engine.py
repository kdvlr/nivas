import asyncio
import glob
import io
import json
import logging
import os
import shutil
import signal
import subprocess
import threading
import time
from typing import Any, Dict, List, Optional, Tuple, Union
from pathlib import Path

import httpx
from PIL import Image

from ..config import get_settings
from ..ws import manager
from .ytmusic import ytmusic_service
from .media_cache import media_cache

logger = logging.getLogger(__name__)

GROUP_STREAM_ID = "__airplay_group__"
DEFAULT_PAUSED_SESSION_TIMEOUT_SECONDS = 15 * 60
MUSIC_UI_IDLE_TIMEOUT_SECONDS = 30 * 60

class AirPlayDevice:
    def __init__(self, identifier: str, name: str, address: str, port: int = 7000, model: str = "AirPlay Speaker", volume: int = 70, sync_offset_ms: int = 0):
        self.id = str(identifier)
        self.name = name
        self.address = str(address)
        self.port = port
        self.model = model
        self.is_selected = False
        self.volume = volume
        self.sync_offset_ms = max(-1000, min(1000, int(sync_offset_ms)))
        self.is_connected = False
        self.is_hidden = False
        self.last_seen = time.time()

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "address": self.address,
            "port": self.port,
            "model": self.model,
            "isSelected": self.is_selected,
            "volume": self.volume,
            "syncOffsetMs": self.sync_offset_ms,
            "isConnected": self.is_connected,
            "isHidden": self.is_hidden,
            "lastSeen": self.last_seen
        }

class PlayerEngine:
    MAX_CONSECUTIVE_FETCH_ERRORS = 3

    def __init__(self):
        self.is_playing: bool = False
        self._consecutive_fetch_errors: int = 0
        self.current_track: Optional[Dict[str, Any]] = None
        self.queue: List[Dict[str, Any]] = []
        self.elapsed_seconds: float = 0
        self.raw_elapsed_seconds: float = 0.0
        self.duration_seconds: float = 0
        self.master_volume: int = 0
        self.devices: Dict[str, AirPlayDevice] = {}
        self.active_targets: List[str] = []
        self.autoplay_enabled: bool = True
        self._last_audio_at: Optional[float] = None
        self.played_history: Dict[str, float] = {}
        self.history: List[Dict[str, Any]] = []
        self._preferences_path = Path(get_settings().data_dir) / "airplay_preferences.json"
        self._media_cache = media_cache
        self._audio_prefetch_semaphore = asyncio.Semaphore(1)
        self._sender_lifecycle_lock = asyncio.Lock()
        self._render_delay_ms = max(0, min(2000, get_settings().airplay_render_delay_ms))
        self._airplay_diagnostics: Dict[str, Any] = {
            "renderDelayMs": self._render_delay_ms,
            "packetsSent": 0,
            "retransmitRequested": 0,
            "retransmitFulfilled": 0,
            "unrecoveredRetransmits": 0,
            "underruns": 0,
            "lastUpdated": None,
        }
        self._hidden_device_ids, self._selected_device_ids, self._selected_device_names, self._device_volumes, self._device_sync_offsets = self._load_preferences()

        self._scanner_task: Optional[asyncio.Task] = None
        self._ticker_task: Optional[asyncio.Task] = None
        self._play_task: Optional[asyncio.Task] = None
        self._media_prepare_tasks: Dict[str, asyncio.Task] = {}
        self._artwork_prepare_tasks: Dict[str, asyncio.Task] = {}
        self._prefetch_task: Optional[asyncio.Task] = None
        self._prefetch_revision = 0
        self._stream_procs: Dict[str, subprocess.Popen] = {}
        self._stream_log_handles: Dict[str, Any] = {}
        self._stream_lock = threading.RLock()
        self._membership_lock = threading.RLock()
        self._last_sender_progress: Optional[float] = None
        self._sender_started_at: Optional[float] = None
        self._playback_error: Optional[str] = None
        self._paused_at: Optional[float] = None
        self._paused_stream_expired = False
        self._event_loop: Optional[asyncio.AbstractEventLoop] = None
        self._advancing = False
        self._has_advanced_current: bool = False
        self._play_generation_id: int = 0
        self._stream_start_offset: float = 0.0
        self._audio_channel_cache: Dict[str, tuple[int, int, Optional[int]]] = {}
        self._paused_session_timeout = max(
            1,
            int(os.getenv("AIRPLAY_PAUSE_TIMEOUT_SECONDS", get_settings().airplay_pause_timeout_seconds)),
        )
        self._save_pref_lock = threading.Lock()
        self._save_pref_timer: Optional[threading.Timer] = None
        self._membership_restart_task: Optional[asyncio.Task] = None
        self._membership_revision = 0
        self._last_stream_stopped_at: Optional[float] = None
        self._establishing_stream: bool = False
        self._last_started_proc: Optional[subprocess.Popen] = None

    @staticmethod
    def _reap_orphaned_airplay_processes(tracked_pids: Optional[set[int]] = None):
        """Clean up any untracked airplay-play-audio processes running in the system."""
        import glob
        tracked = tracked_pids or set()
        for p in glob.glob("/proc/[0-9]*/cmdline"):
            try:
                with open(p, "rb") as f:
                    cmd = f.read().replace(b"\x00", b" ").decode("utf-8", errors="ignore").strip()
                parts = cmd.split()
                if parts and (parts[0] == "airplay-play-audio" or parts[0].endswith("/airplay-play-audio")):
                    pid = int(p.split("/")[2])
                    if pid not in tracked and pid != os.getpid():
                        logger.warning("Reaping untracked orphaned AirPlay sender PID %s", pid)
                        try:
                            os.kill(pid, signal.SIGKILL)
                        except (ProcessLookupError, PermissionError, OSError):
                            pass
            except Exception:
                pass

    def get_recently_played_ids(self, hours: float = 4.0) -> set[str]:
        cutoff = time.time() - (hours * 3600)
        self.played_history = {
            vid: ts for vid, ts in self.played_history.items()
            if ts > cutoff
        }
        return set(self.played_history.keys())

    def _update_master_volume_from_devices(self) -> None:
        selected_devs = [
            dev for dev in self.devices.values()
            if dev.is_selected and not dev.is_hidden
        ]
        if selected_devs:
            self.master_volume = round(sum(dev.volume for dev in selected_devs) / len(selected_devs))
        else:
            self.master_volume = 0

    def _load_preferences(self) -> tuple[set[str], set[str], set[str], dict[str, int], dict[str, int]]:
        try:
            data = json.loads(self._preferences_path.read_text(encoding="utf-8"))
            hidden = {str(device_id) for device_id in data.get("hiddenDeviceIds", [])}
            selected_ids = {str(device_id) for device_id in data.get("selectedDeviceIds", [])}
            selected_names = {str(name) for name in data.get("selectedDeviceNames", [])}
            raw_volumes = data.get("deviceVolumes", {})
            volumes = {str(k): int(v) for k, v in raw_volumes.items() if isinstance(v, (int, float))}
            raw_sync_offsets = data.get("deviceSyncOffsetsMs", {})
            sync_offsets = {
                str(k): max(-1000, min(1000, int(v)))
                for k, v in raw_sync_offsets.items()
                if isinstance(v, (int, float))
            }
            return hidden, selected_ids, selected_names, volumes, sync_offsets
        except (FileNotFoundError, json.JSONDecodeError, OSError, AttributeError):
            return set(), set(), set(), {}, {}

    def _schedule_save_preferences(self, delay: float = 0.5) -> None:
        with self._save_pref_lock:
            if self._save_pref_timer is not None:
                self._save_pref_timer.cancel()
            self._save_pref_timer = threading.Timer(delay, self._save_preferences)
            self._save_pref_timer.daemon = True
            self._save_pref_timer.start()

    def _save_preferences(self) -> None:
        with self._save_pref_lock:
            if self._save_pref_timer is not None:
                self._save_pref_timer.cancel()
                self._save_pref_timer = None
        try:
            self._preferences_path.parent.mkdir(parents=True, exist_ok=True)
            temporary_path = self._preferences_path.with_suffix(".tmp")
            payload = {
                "hiddenDeviceIds": sorted(self._hidden_device_ids),
                "selectedDeviceIds": sorted(self._selected_device_ids),
                "selectedDeviceNames": sorted(self._selected_device_names),
                "deviceVolumes": self._device_volumes,
                "deviceSyncOffsetsMs": self._device_sync_offsets,
            }
            temporary_path.write_text(
                json.dumps(payload, indent=2),
                encoding="utf-8",
            )
            temporary_path.replace(self._preferences_path)
        except Exception as e:
            logger.error("Failed to save AirPlay preferences: %s", e)

    def start(self):
        self._reap_orphaned_airplay_processes()
        loop = asyncio.get_event_loop()
        self._event_loop = loop
        if self._scanner_task is None or self._scanner_task.done():
            self._scanner_task = loop.create_task(self._device_scanner_loop())
        if self._ticker_task is None or self._ticker_task.done():
            self._ticker_task = loop.create_task(self._playback_ticker())
        self._media_cache.cleanup()

    def stop(self):
        if self._scanner_task and not self._scanner_task.done():
            self._scanner_task.cancel()
        if self._ticker_task and not self._ticker_task.done():
            self._ticker_task.cancel()
        if self._prefetch_task and not self._prefetch_task.done():
            self._prefetch_task.cancel()
        if self._membership_restart_task and not self._membership_restart_task.done():
            self._membership_restart_task.cancel()
        self._stop_current_stream()

    def clear_playback_error(self) -> Dict[str, Any]:
        self._playback_error = None
        self._broadcast_state()
        return self.get_state()

    async def stop_playback(self) -> Dict[str, Any]:
        """Stops the current track, terminates streaming processes, and clears active track."""
        self.is_playing = False
        self._play_generation_id += 1
        async with self._sender_lifecycle_lock:
            await self._stop_current_stream_async()
        self._playback_error = None
        self.current_track = None
        self.elapsed_seconds = 0
        self.raw_elapsed_seconds = 0.0
        self.duration_seconds = 0
        self.queue.clear()
        self.history.clear()
        self._broadcast_state()
        return self.get_state()

    def _write_stream_command(self, command: str) -> bool:
        """Send a command to every active native sender process."""
        sent = False
        with self._stream_lock:
            processes = list(self._stream_procs.values())
        for proc in processes:
            if proc.poll() is not None or proc.stdin is None:
                continue
            try:
                proc.stdin.write(f"{command}\n")
                proc.stdin.flush()
                sent = True
            except (BrokenPipeError, OSError, ValueError):
                logger.warning("AirPlay control pipe closed while sending %s", command)
        return sent

    @staticmethod
    def _terminate_stream_process(proc: subprocess.Popen, send_stop: bool = True):
        """Request protocol cleanup, then escalate without leaving descendants."""
        if proc.poll() is not None:
            return
        try:
            if send_stop and proc.stdin is not None:
                proc.stdin.write("stop\n")
                proc.stdin.flush()
            # Multi-room senders tear down each RTSP session concurrently, but
            # receivers can still need a little time to acknowledge TEARDOWN.
            # wait() returns immediately on the normal fast path.
            proc.wait(timeout=1.5)
            return
        except (BrokenPipeError, OSError, ValueError, subprocess.TimeoutExpired):
            pass

        try:
            os.killpg(proc.pid, signal.SIGTERM)
        except (ProcessLookupError, PermissionError, OSError):
            try:
                proc.terminate()
            except OSError:
                return
        try:
            proc.wait(timeout=0.5)
            return
        except subprocess.TimeoutExpired:
            pass

        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError, OSError):
            try:
                proc.kill()
            except OSError:
                return
        try:
            proc.wait(timeout=0.2)
        except subprocess.TimeoutExpired:
            logger.error("AirPlay sender %s did not exit after SIGKILL", proc.pid)

    def _stop_current_stream(self, cancel_play_task: bool = True, wait_exit: bool = False):
        self._last_sender_progress = None
        self._sender_started_at = None
        if self._membership_restart_task and not self._membership_restart_task.done():
            self._membership_restart_task.cancel()
            self._membership_restart_task = None
        if cancel_play_task and self._play_task and not self._play_task.done():
            self._play_task.cancel()
            self._play_task = None

        with self._stream_lock:
            processes = list(self._stream_procs.items())
            self._stream_procs.clear()
            log_handles = list(self._stream_log_handles.values())
            self._stream_log_handles.clear()

        # Send "stop\n" immediately to all sender processes
        for _, proc in processes:
            try:
                if proc.poll() is None and proc.stdin is not None:
                    proc.stdin.write("stop\n")
                    proc.stdin.flush()
            except (BrokenPipeError, OSError, ValueError):
                pass

        if processes or log_handles:
            self._last_stream_stopped_at = time.monotonic()
            def _reap_processes(procs_to_kill, handles_to_close):
                for _, proc in procs_to_kill:
                    PlayerEngine._terminate_stream_process(proc, send_stop=False)
                for handle in handles_to_close:
                    try:
                        handle.close()
                    except OSError:
                        pass

            if wait_exit:
                _reap_processes(processes, log_handles)
            else:
                reaper_thread = threading.Thread(
                    target=_reap_processes,
                    args=(processes, log_handles),
                    name="airplay-stream-reaper",
                    daemon=True,
                )
                reaper_thread.start()

        self._paused_at = None
        self._paused_stream_expired = False
        for device in self.devices.values():
            device.is_connected = False

    async def _stop_current_stream_async(self, cancel_play_task: bool = True):
        self._last_sender_progress = None
        self._sender_started_at = None
        current_task = asyncio.current_task()
        if (
            self._membership_restart_task
            and self._membership_restart_task is not current_task
            and not self._membership_restart_task.done()
        ):
            self._membership_restart_task.cancel()
            self._membership_restart_task = None
        if cancel_play_task and self._play_task and not self._play_task.done():
            self._play_task.cancel()
            self._play_task = None

        with self._stream_lock:
            processes = list(self._stream_procs.items())
            self._stream_procs.clear()
            log_handles = list(self._stream_log_handles.values())
            self._stream_log_handles.clear()

        for _, proc in processes:
            try:
                if proc.poll() is None and proc.stdin is not None:
                    proc.stdin.write("stop\n")
                    proc.stdin.flush()
            except (BrokenPipeError, OSError, ValueError):
                pass

        if processes or log_handles:
            self._last_stream_stopped_at = time.monotonic()
            def _reap_sync():
                for _, proc in processes:
                    PlayerEngine._terminate_stream_process(proc, send_stop=False)
                for handle in log_handles:
                    try:
                        handle.close()
                    except OSError:
                        pass

            loop = asyncio.get_running_loop()
            await loop.run_in_executor(None, _reap_sync)

        self._paused_at = None
        self._paused_stream_expired = False
        for device in self.devices.values():
            device.is_connected = False

    async def _device_scanner_loop(self):
        while True:
            try:
                await self.scan_devices()
                sleep_sec = 90 if self.is_playing else 60
                await asyncio.sleep(sleep_sec)
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Error in pyatv scanner loop: {e}")
                await asyncio.sleep(30)

    async def scan_devices(self) -> List[Dict[str, Any]]:
        try:
            import pyatv
            before_snapshot = {
                dev_id: (d.name, d.port, d.model, d.is_selected, d.is_hidden)
                for dev_id, d in self.devices.items()
            }
            loop = asyncio.get_running_loop()
            results = await pyatv.scan(loop, timeout=3)
            
            discovered_addresses = set()
            for conf in results:
                airplay_service = conf.get_service(pyatv.const.Protocol.AirPlay)
                if airplay_service is None:
                    airplay_service = conf.get_service(pyatv.const.Protocol.RAOP)
                if airplay_service is None:
                    continue

                addr = str(conf.address)
                name = str(conf.name)

                if addr in discovered_addresses:
                    continue
                discovered_addresses.add(addr)

                dev_id = addr
                port = airplay_service.port or 7000
                properties = airplay_service.properties or {}
                advertised_model = properties.get("model") or properties.get("am")
                manufacturer = properties.get("manufacturer")
                if advertised_model:
                    model = " ".join(
                        part for part in (manufacturer, advertised_model) if part
                    )
                else:
                    model = (
                        str(conf.device_info.model or "AirPlay Speaker")
                        if conf.device_info
                        else "AirPlay Speaker"
                    )

                is_prev_selected = (dev_id in self._selected_device_ids or name in self._selected_device_names)

                if dev_id in self.devices:
                    dev = self.devices[dev_id]
                    dev.name = name
                    dev.port = port
                    dev.model = model
                    dev.last_seen = time.time()
                    if is_prev_selected and not dev.is_selected:
                        dev.is_selected = True
                        if dev_id not in self.active_targets:
                            self.active_targets.append(dev_id)
                else:
                    saved_vol = self._device_volumes.get(dev_id, 70)
                    saved_sync_offset = self._device_sync_offsets.get(dev_id, 0)
                    dev = AirPlayDevice(
                        identifier=dev_id,
                        name=name,
                        address=addr,
                        port=port,
                        model=model,
                        volume=saved_vol,
                        sync_offset_ms=saved_sync_offset,
                    )
                    dev.is_hidden = dev_id in self._hidden_device_ids
                    if is_prev_selected:
                        dev.is_selected = True
                        if dev_id not in self.active_targets:
                            self.active_targets.append(dev_id)
                    self.devices[dev_id] = dev
                    logger.info(f"Discovered AirPlay speaker: {name} ({addr}:{port}) with volume {saved_vol}")

            self._ensure_default_target()
            after_snapshot = {
                dev_id: (d.name, d.port, d.model, d.is_selected, d.is_hidden)
                for dev_id, d in self.devices.items()
            }
            if after_snapshot != before_snapshot:
                self._broadcast_state()
        except Exception as e:
            logger.error(f"AirPlay scan error: {e}")
        return self.get_state()["devices"]

    async def _playback_ticker(self):
        while True:
            try:
                await asyncio.sleep(1)
                if self.is_playing and self.current_track:
                    if self._last_sender_progress is None:
                        if self._sender_started_at is not None and time.monotonic() - self._sender_started_at > 18.0:
                            failed_generation = self._play_generation_id
                            self._playback_error = "AirPlay speaker failed to respond within 18 seconds. Please retry."
                            logger.warning(self._playback_error)
                            self.is_playing = False
                            await self._stop_sender_for_generation(failed_generation)
                            self._broadcast_state()
                            continue
                    else:
                        if time.monotonic() - self._last_sender_progress > 20.0:
                            failed_generation = self._play_generation_id
                            self._playback_error = "AirPlay sender stopped reporting progress. Please retry playback."
                            logger.warning(self._playback_error)
                            self.is_playing = False
                            await self._stop_sender_for_generation(failed_generation)
                            self._broadcast_state()
                            continue
                    # Only native sender progress advances the timeline. Process
                    # creation and a playing intent do not establish audio flow.
                    if self._last_sender_progress is not None and time.monotonic() - self._last_sender_progress < 6:
                        self._last_audio_at = time.monotonic()
                    # Deterministic ticker watchdog fallback (+4s grace period)
                    if (
                        self.duration_seconds > 0
                        and self.raw_elapsed_seconds >= self.duration_seconds + 4.0
                    ):
                        logger.info(
                            "Watchdog: Track raw elapsed seconds (%s) reached duration (%s) + 4s grace period; advancing to next track",
                            self.raw_elapsed_seconds,
                            self.duration_seconds,
                        )
                        await self.next_track(auto=True, from_generation=self._play_generation_id)
                    else:
                        self._broadcast_state()
                elif (
                    self.current_track
                    and self._last_audio_at is not None
                    and time.monotonic() - self._last_audio_at >= MUSIC_UI_IDLE_TIMEOUT_SECONDS
                ):
                    self.current_track = None
                    self.queue = []
                    self.elapsed_seconds = 0
                    self.raw_elapsed_seconds = 0.0
                    self.duration_seconds = 0
                    self._last_audio_at = None
                    self._broadcast_state()
                elif self._cleanup_expired_paused_session():
                    self._broadcast_state()
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Error in playback ticker: {e}")

    def _cleanup_expired_paused_session(self) -> bool:
        if (
            self._paused_at is None
            or not self._stream_procs
            or time.monotonic() - self._paused_at < self._paused_session_timeout
        ):
            return False
        logger.info(
            "Cleaning up AirPlay session paused for %ss",
            self._paused_session_timeout,
        )
        self._stop_current_stream()
        # Retain this marker so resume can recreate the session explicitly.
        self._paused_stream_expired = True
        return True

    def _broadcast_state(self):
        try:
            state = self.get_state()
            manager.broadcast_latest_json(
                "player_state", {"type": "player_state", "payload": state}
            )
        except Exception:
            pass

    def get_state(self) -> Dict[str, Any]:
        self._update_master_volume_from_devices()
        paused_expires_in = None
        if self._paused_at is not None and self._stream_procs:
            paused_expires_in = max(
                0,
                int(self._paused_session_timeout - (time.monotonic() - self._paused_at)),
            )
        return {
            "isPlaying": self.is_playing,
            "playbackError": self._playback_error,
            "isBuffering": bool(self.is_playing and self.current_track and (
                self._last_sender_progress is None or time.monotonic() - self._last_sender_progress >= 6
            )),
            "currentTrack": self.current_track,
            "queue": self.queue,
            "autoplayEnabled": self.autoplay_enabled,
            "elapsedSeconds": self.elapsed_seconds,
            "durationSeconds": self.duration_seconds,
            "masterVolume": self.master_volume,
            "activeTargets": self.active_targets,
            "airplaySessionActive": bool(self._stream_procs),
            "pausedSessionExpiresIn": paused_expires_in,
            "airplayDiagnostics": self._airplay_diagnostics.copy(),
            "devices": [dev.to_dict() for dev in sorted(self.devices.values(), key=lambda d: d.name)]
        }

    def _ensure_default_target(self):
        # 1. Restore selection for any discovered devices matching previously saved selected IDs/names
        if self._selected_device_ids or self._selected_device_names:
            for dev in self.devices.values():
                if (dev.id in self._selected_device_ids or dev.name in self._selected_device_names) and not dev.is_hidden:
                    dev.is_selected = True
                    if dev.id not in self.active_targets:
                        self.active_targets.append(dev.id)

        # 2. If no saved target matches, fall back to Kitchen or first available non-hidden device
        if not self.active_targets or not self._selected_devices():
            kitchen_dev = next(
                (dev for dev in self.devices.values() if ("kitchen" in dev.name.lower() or "kitchen" in dev.model.lower()) and not dev.is_hidden),
                None
            )
            if kitchen_dev:
                kitchen_dev.is_selected = True
                if kitchen_dev.id not in self.active_targets:
                    self.active_targets.append(kitchen_dev.id)
            elif self.devices:
                first_dev = next((dev for dev in sorted(self.devices.values(), key=lambda d: d.name) if not dev.is_hidden), None)
                if first_dev:
                    first_dev.is_selected = True
                    if first_dev.id not in self.active_targets:
                        self.active_targets.append(first_dev.id)
        self._update_master_volume_from_devices()

    async def play_track(self, track: Dict[str, Any], queue: Optional[List[Dict[str, Any]]] = None, is_back: bool = False, _from_error_skip: bool = False):
        video_id = track.get("videoId")
        if not video_id:
            return self.get_state()

        if not _from_error_skip:
            self._consecutive_fetch_errors = 0

        # Save currently playing track to history before switching to a new track
        if not is_back and self.current_track and self.current_track.get("videoId"):
            if self.current_track.get("videoId") != video_id:
                self.history.append(dict(self.current_track))
                if len(self.history) > 50:
                    self.history = self.history[-50:]

        self._ensure_default_target()
        self._playback_error = None
        if self._play_task and not self._play_task.done():
            self._play_task.cancel()
            self._play_task = None
        # Keep ownership of the PTP ports until replacement media is ready, but
        # do not let the previous song remain audible during preparation.
        self._write_stream_command("pause")
        self._stream_start_offset = 0.0

        self._play_generation_id += 1
        generation_id = self._play_generation_id

        parsed_duration = ytmusic_service._parse_duration_seconds(track.get("duration"))
        if not parsed_duration:
            cached_path = self._media_cache.audio_path(str(video_id))
            if cached_path.exists() and cached_path.stat().st_size > 44:
                try:
                    import mutagen
                    audio_meta = mutagen.File(str(cached_path))
                    if audio_meta and hasattr(audio_meta, "info") and hasattr(audio_meta.info, "length") and audio_meta.info.length > 0:
                        parsed_duration = int(round(audio_meta.info.length))
                except Exception:
                    pass

        is_local = str(video_id).startswith("local:")
        file_format = track.get("fileFormat") or track.get("file_format")
        if is_local and not file_format:
            try:
                from .local_music import local_music_service
                local_trk = local_music_service.get_track(str(video_id).split("local:", 1)[1])
                if local_trk:
                    file_format = local_trk.get("fileFormat")
            except Exception:
                pass
        self.current_track = {
            "videoId": video_id,
            "title": track.get("title", "Unknown Title"),
            "artist": track.get("artist", "Unknown Artist"),
            "thumbnail": track.get("thumbnail"),
            "album": track.get("album"),
            "duration": parsed_duration,
            "isPureAudio": True if is_local else track.get("isPureAudio", False),
            "source": "local" if is_local else track.get("source", "youtube"),
            "filePath": track.get("filePath"),
            "fileFormat": file_format,
        }
        self.played_history[video_id] = time.time()
        self.elapsed_seconds = 0
        self.raw_elapsed_seconds = 0.0
        self.duration_seconds = float(parsed_duration or 180)
        self.is_playing = True
        self._has_advanced_current = False
        self._last_audio_at = time.monotonic()
        self._last_sender_progress = None
        self._sender_started_at = None

        self.queue = [
            normalized
            for item in (queue or [])
            if (normalized := ytmusic_service.normalize_song(item)) is not None
            and normalized["videoId"] != video_id
        ]

        loop = asyncio.get_running_loop()
        self._play_task = loop.create_task(self._orchestrate_playback(video_id, self.current_track, generation_id))

        if is_local:
            alb_id = track.get("albumId")
            if not alb_id:
                thumb = str(track.get("thumbnail") or "")
                if thumb.startswith("/api/ytmusic/local/artwork/"):
                    alb_id = thumb.split("/api/ytmusic/local/artwork/", 1)[1].split("?", 1)[0]
            if alb_id:
                loop.create_task(self._maybe_upgrade_local_artwork(alb_id))

        self._broadcast_state()
        return self.get_state()

    async def _maybe_upgrade_local_artwork(self, album_id: str):
        try:
            from .local_music import local_music_service

            loop = asyncio.get_running_loop()
            result = await loop.run_in_executor(
                None,
                lambda: local_music_service.upgrade_album_artwork_from_youtube(
                    album_id,
                    ytmusic_search_fn=ytmusic_service.search,
                ),
            )
            if not result or not result.get("upgraded"):
                return

            cache_bust = result.get("cache_bust") or int(time.time())
            base_url = f"/api/ytmusic/local/artwork/{album_id}"
            busted_url = f"{base_url}?v={cache_bust}"
            updated = False

            if self.current_track:
                cur_thumb = str(self.current_track.get("thumbnail") or "")
                if cur_thumb == base_url or cur_thumb.startswith(f"{base_url}?"):
                    self.current_track["thumbnail"] = busted_url
                    updated = True

            for item in self.queue:
                q_thumb = str(item.get("thumbnail") or "")
                if q_thumb == base_url or q_thumb.startswith(f"{base_url}?"):
                    item["thumbnail"] = busted_url
                    updated = True

            if updated:
                self._broadcast_state()
        except Exception as e:
            logger.debug("Background YouTube artwork upgrade skipped for %s: %s", album_id, e)

    async def _fetch_autoplay_recommendations(self, video_id: str):
        try:
            if not self.autoplay_enabled:
                return
            loop = asyncio.get_running_loop()

            # For local tracks, seed recommendations using track title and artist
            seed_video_id = video_id
            if str(video_id).startswith("local:"):
                cur = self.current_track or {}
                track_title = cur.get("title", "")
                track_artist = cur.get("artist", "")
                search_seed = f"{track_artist} {track_title}".strip()
                if search_seed:
                    yt_seed = await loop.run_in_executor(
                        None,
                        lambda: (ytmusic_service.search(search_seed, "songs") or [])[:1],
                    )
                    if yt_seed and yt_seed[0].get("videoId"):
                        seed_video_id = yt_seed[0]["videoId"]
                    else:
                        return
                else:
                    return

            recommendations = await loop.run_in_executor(
                None,
                ytmusic_service.get_autoplay_tracks,
                seed_video_id,
            )
            if not recommendations or not self.current_track or self.current_track.get("videoId") != video_id:
                return

            recent_ids = self.get_recently_played_ids(hours=4.0)
            filtered_recs = [r for r in recommendations if r["videoId"] not in recent_ids]
            if not filtered_recs and recommendations:
                recent_1h = self.get_recently_played_ids(hours=1.0)
                filtered_recs = [r for r in recommendations if r["videoId"] not in recent_1h] or recommendations

            # Upgrade candidate recommendations to local files if matching tracks exist
            try:
                from .local_music import local_music_service
                upgraded_recs = []
                for rec in filtered_recs:
                    local_match = local_music_service.find_matching_track(
                        rec.get("title", ""),
                        artist=rec.get("artist", ""),
                        duration=rec.get("duration"),
                    )
                    if local_match:
                        upgraded_recs.append(local_match)
                    else:
                        upgraded_recs.append(rec)
                filtered_recs = upgraded_recs
            except Exception as e:
                logger.debug(f"Local track matching on recommendations error: {e}")

            existing_ids = {video_id, *(item["videoId"] for item in self.queue)}
            added = False
            for recommendation in filtered_recs:
                if recommendation["videoId"] not in existing_ids:
                    self.queue.append(recommendation)
                    existing_ids.add(recommendation["videoId"])
                    added = True
            if added:
                self._broadcast_state()
                self._schedule_prefetch()
        except Exception as e:
            logger.warning(f"Background autoplay recommendation fetch failed: {e}")

    def _schedule_prefetch(self, delay: float = 0.05) -> None:
        self._prefetch_revision += 1
        revision = self._prefetch_revision
        if not self._event_loop or not self._event_loop.is_running():
            return

        def schedule() -> None:
            if self._prefetch_task and not self._prefetch_task.done():
                self._prefetch_task.cancel()

            async def run() -> None:
                if delay:
                    await asyncio.sleep(delay)
                await self._prefetch_next_track(revision)

            self._prefetch_task = self._event_loop.create_task(run())

        self._event_loop.call_soon_threadsafe(schedule)

    async def _ensure_audio_cached(self, video_id: str, output_path: Path) -> None:
        if output_path.exists() and output_path.stat().st_size > 44:
            return
        task = self._media_prepare_tasks.get(video_id)
        if task is None or task.done():
            task = asyncio.create_task(
                asyncio.to_thread(self._fetch_audio, video_id, str(output_path)),
                name=f"prepare-audio-{video_id}",
            )
            self._media_prepare_tasks[video_id] = task

            def remove_finished(finished: asyncio.Task, key: str = video_id) -> None:
                if self._media_prepare_tasks.get(key) is finished:
                    self._media_prepare_tasks.pop(key, None)

            task.add_done_callback(remove_finished)
        await asyncio.shield(task)

    def _schedule_artwork(self, video_id: str, url: Optional[str], output_path: Path) -> None:
        if not url or (output_path.exists() and output_path.stat().st_size > 0):
            return
        task = self._artwork_prepare_tasks.get(video_id)
        if task and not task.done():
            return
        task = asyncio.create_task(
            asyncio.to_thread(self._download_artwork, url, str(output_path)),
            name=f"prepare-artwork-{video_id}",
        )
        self._artwork_prepare_tasks[video_id] = task

        def remove_finished(finished: asyncio.Task, key: str = video_id) -> None:
            if self._artwork_prepare_tasks.get(key) is finished:
                self._artwork_prepare_tasks.pop(key, None)

        task.add_done_callback(remove_finished)

    async def _prefetch_next_track(self, revision: Optional[int] = None):
        try:
            if revision is not None and revision != self._prefetch_revision:
                return
            tracks_to_prefetch = []
            if self.queue:
                # Pre-fetch the upcoming 2 tracks so track-to-track handover is instant
                tracks_to_prefetch = [t for t in self.queue[:2] if t and t.get("videoId")]

            loop = asyncio.get_running_loop()

            async def _prefetch_single(track_item: Dict[str, Any]):
                vid = track_item.get("videoId")
                if not str(vid).startswith("local:") and not track_item.get("isPureAudio"):
                    resolved = await loop.run_in_executor(
                        None,
                        ytmusic_service.resolve_pure_audio_song,
                        track_item,
                    )
                    if resolved and resolved.get("videoId"):
                        track_item.update(resolved)
                        vid = track_item.get("videoId")
                if not vid or str(vid).startswith("local:"):
                    return
                if revision is not None and revision != self._prefetch_revision:
                    return
                wpath = self._media_cache.audio_path(str(vid))
                apath = self._media_cache.artwork_path(str(vid))
                if not wpath.exists() or wpath.stat().st_size <= 44:
                    logger.info("Pre-fetching track in background: %s (%s)", track_item.get("title"), vid)
                    async with self._audio_prefetch_semaphore:
                        await self._ensure_audio_cached(str(vid), wpath)
                if not apath.exists() and track_item.get("thumbnail"):
                    self._schedule_artwork(str(vid), track_item["thumbnail"], apath)

            prefetch_tasks = [
                _prefetch_single(t)
                for t in tracks_to_prefetch
                if t.get("videoId")
            ]

            if prefetch_tasks:
                await asyncio.gather(*prefetch_tasks, return_exceptions=True)
            pinned = []
            if self.current_track and self.current_track.get("videoId"):
                c_vid = str(self.current_track.get("videoId"))
                if not c_vid.startswith("local:"):
                    pinned.append(c_vid)
            pinned.extend([str(t.get("videoId")) for t in tracks_to_prefetch if not str(t.get("videoId")).startswith("local:")])
            self._media_cache.pin(pinned)
            await asyncio.to_thread(self._media_cache.cleanup)
        except Exception as e:
            logger.debug(f"Next track prefetch background task error: {e}")

    def _get_audio_channels(self, file_path: str) -> Optional[int]:
        try:
            stat = os.stat(file_path)
            cache_key = os.path.abspath(file_path)
            cached = self._audio_channel_cache.get(cache_key)
            if cached and cached[:2] == (stat.st_size, stat.st_mtime_ns):
                return cached[2]
        except OSError:
            return None
        try:
            import mutagen
            audio = mutagen.File(file_path)
            if audio and hasattr(audio, "info") and hasattr(audio.info, "channels"):
                channels = audio.info.channels
                self._audio_channel_cache[cache_key] = (
                    stat.st_size,
                    stat.st_mtime_ns,
                    channels,
                )
                return channels
        except Exception as e:
            logger.debug("Error inspecting audio channels for %s: %s", file_path, e)
        return None

    def _resolve_audio_path(self, video_id: Optional[str], track_info: Optional[Dict[str, Any]] = None) -> Optional[str]:
        if not video_id:
            return None
        vid_str = str(video_id)
        if vid_str.startswith("local:"):
            # If normalized cache exists for this local track, use it
            cached = self._media_cache.audio_path(vid_str)
            if cached.exists() and cached.stat().st_size > 44:
                return str(cached)
            target_info = track_info or self.current_track or {}
            local_file = target_info.get("filePath")
            if not local_file or not os.path.exists(local_file):
                try:
                    from .local_music import local_music_service
                    trk_id = vid_str.split("local:", 1)[1]
                    trk = local_music_service.get_track(trk_id)
                    if trk and trk.get("filePath") and os.path.exists(trk["filePath"]):
                        local_file = trk["filePath"]
                except Exception as e:
                    logger.debug(f"Error resolving local audio track {vid_str}: {e}")
            if local_file and os.path.exists(local_file):
                return str(local_file)
            return None

        # YouTube Music audio cache
        audio_path = self._media_cache.audio_path(vid_str)
        if audio_path.exists() and audio_path.stat().st_size > 44:
            return str(audio_path)
        return None

    async def _orchestrate_playback(self, video_id: str, track_info: Dict[str, Any], generation_id: int):
        try:
            loop = asyncio.get_running_loop()

            # Ensure pure audio studio release is used instead of promotional video cuts for YouTube tracks (NEVER for local tracks)
            if not str(video_id).startswith("local:") and not track_info.get("isPureAudio"):
                resolved = await loop.run_in_executor(
                    None,
                    ytmusic_service.resolve_pure_audio_song,
                    track_info,
                )
                if resolved and resolved.get("videoId") and resolved["videoId"] != video_id:
                    logger.info(
                        "Resolved music video %s (%s) to pure audio release %s (%s)",
                        track_info.get("title"),
                        video_id,
                        resolved.get("title"),
                        resolved.get("videoId"),
                    )
                    video_id = resolved["videoId"]
                    track_info.update(resolved)
                    if self.current_track and generation_id == self._play_generation_id:
                        self.current_track.update(resolved)
                        if resolved.get("duration"):
                            self.duration_seconds = float(resolved["duration"])
                        self._broadcast_state()

            is_local = str(video_id).startswith("local:")
            audio_path = None

            if is_local:
                raw_path = self._resolve_audio_path(video_id, track_info)
                if not raw_path:
                    logger.warning(
                        "Local audio file for %s (%s) not found on disk; advancing to next track",
                        track_info.get("title"),
                        video_id,
                    )
                    await self.next_track(auto=True, from_generation=generation_id)
                    return

                channels = self._get_audio_channels(raw_path)
                if channels is not None and channels != 2:
                    logger.info("Local audio %s has %s channels; normalizing to 2-channel stereo...", raw_path, channels)
                    audio_path_obj = self._media_cache.audio_path(video_id)
                    if not audio_path_obj.exists() or audio_path_obj.stat().st_size <= 44:
                        await self._ensure_audio_cached(video_id, audio_path_obj)
                    if audio_path_obj.exists() and audio_path_obj.stat().st_size > 44:
                        audio_path = str(audio_path_obj)
                    else:
                        audio_path = raw_path
                else:
                    audio_path = raw_path

                if track_info.get("duration"):
                    self.duration_seconds = float(track_info["duration"])
                elif track_info.get("duration_seconds"):
                    self.duration_seconds = float(track_info["duration_seconds"])
            else:
                audio_path_obj = self._media_cache.audio_path(video_id)
                if not audio_path_obj.exists() or audio_path_obj.stat().st_size <= 44:
                    logger.info("Downloading track '%s' (preferring 256kbps AAC)...", track_info.get("title"))
                    await self._ensure_audio_cached(video_id, audio_path_obj)

                if generation_id != self._play_generation_id:
                    logger.info("Aborting stale playback orchestration (generation %s superseded by %s)", generation_id, self._play_generation_id)
                    return

                if not audio_path_obj.exists() or audio_path_obj.stat().st_size <= 44:
                    self._consecutive_fetch_errors += 1
                    if self._consecutive_fetch_errors >= self.MAX_CONSECUTIVE_FETCH_ERRORS:
                        logger.error(
                            "Audio fetch failed %d consecutive times (last: %s / %s); stopping playback instead of skipping remaining queue",
                            self._consecutive_fetch_errors,
                            track_info.get("title"),
                            video_id,
                        )
                        self.is_playing = False
                        self.is_buffering = False
                        self._playback_error = (
                            f"Playback stopped after {self._consecutive_fetch_errors} consecutive tracks failed to load."
                        )
                        self._broadcast_state()
                        return
                    logger.warning(
                        "Audio fetch produced unplayable file for %s (%s) (%d/%d); advancing to next track",
                        track_info.get("title"),
                        video_id,
                        self._consecutive_fetch_errors,
                        self.MAX_CONSECUTIVE_FETCH_ERRORS,
                    )
                    await self.next_track(auto=True, from_generation=generation_id, from_error_skip=True)
                    return

                self._consecutive_fetch_errors = 0

                self._media_cache.pin([video_id, *[str(track.get("videoId")) for track in self.queue[:2] if not str(track.get("videoId")).startswith("local:")]])
                self._media_cache.touch(audio_path_obj)
                if str(audio_path_obj).endswith(".wav"):
                    file_size = audio_path_obj.stat().st_size
                    if file_size > 44:
                        calc_duration = int((file_size - 44) / 176400)
                        if calc_duration > 0:
                            self.duration_seconds = calc_duration
                elif track_info.get("duration"):
                    self.duration_seconds = float(track_info["duration"])
                elif track_info.get("duration_seconds"):
                    self.duration_seconds = float(track_info["duration_seconds"])
                audio_path = str(audio_path_obj)

            # Probe ground-truth audio length from cached/local file on disk
            # especially if duration is missing, zero, or defaulted to 180s
            if audio_path and os.path.exists(audio_path):
                try:
                    import mutagen
                    audio_meta = mutagen.File(audio_path)
                    if (
                        audio_meta
                        and hasattr(audio_meta, "info")
                        and hasattr(audio_meta.info, "length")
                        and audio_meta.info.length > 0
                    ):
                        file_duration = float(audio_meta.info.length)
                        if (
                            not self.duration_seconds
                            or self.duration_seconds <= 0
                            or self.duration_seconds == 180.0
                            or not track_info.get("duration")
                            or abs(self.duration_seconds - file_duration) > 5.0
                        ):
                            logger.info(
                                "Probed exact audio file duration for '%s': %.1fs (was %s)",
                                track_info.get("title"),
                                file_duration,
                                self.duration_seconds,
                            )
                            self.duration_seconds = file_duration
                            if self.current_track and generation_id == self._play_generation_id:
                                self.current_track["duration"] = int(round(file_duration))
                            track_info["duration"] = int(round(file_duration))
                            self._broadcast_state()
                except Exception as meta_err:
                    logger.debug("Could not inspect audio duration via mutagen for %s: %s", audio_path, meta_err)

            artwork_path = self._media_cache.artwork_path(video_id)
            thumbnail_url = track_info.get("thumbnail")
            if thumbnail_url and (not artwork_path.exists() or artwork_path.stat().st_size == 0):
                self._schedule_artwork(video_id, thumbnail_url, artwork_path)

            artwork_arg = str(artwork_path) if artwork_path.exists() and artwork_path.stat().st_size > 0 else None

            logger.info(
                "Ready to stream '%s' (%s) via airplay2-rs to %s selected AirPlay speakers",
                track_info.get("title"),
                "direct local" if is_local else ("cached AAC" if str(audio_path).endswith(".m4a") else "cached audio"),
                len(self.active_targets),
            )
            was_paused_before_start = not self.is_playing
            started = await self._replace_sender(
                audio_path,
                track_info,
                artwork_arg,
                generation_id,
            )

            if started is None:
                return
            if not started:
                self.is_playing = False
                self._broadcast_state()
            else:
                if was_paused_before_start or not self.is_playing:
                    # Pause may have been pressed while the track was transcoding.
                    self.is_playing = False
                    self._write_stream_command("pause")
                    self._paused_at = time.monotonic()
                    self._broadcast_state()
                # Spawn background non-blocking tasks for autoplay recommendations & next-track prefetch
                loop.create_task(self._fetch_autoplay_recommendations(video_id))
                self._schedule_prefetch()
                await asyncio.to_thread(self._media_cache.cleanup)
        except Exception as e:
            logger.error(f"Error orchestrating playback: {e}")
            if generation_id == self._play_generation_id:
                self.is_playing = False
                self._broadcast_state()

    def _fetch_audio(self, source: str, output_path: Union[str, Path]):
        output_path = str(output_path)
        if os.path.exists(output_path) and os.path.getsize(output_path) > 44:
            return
        is_wav = output_path.endswith(".wav")
        codec_args = ["-acodec", "pcm_s16le"] if is_wav else ["-acodec", "aac", "-b:a", "256k"]
        try:
            # 0. Local filesystem audio file (e.g. local:track_id or absolute path)
            if source.startswith("local:"):
                local_file = None
                try:
                    from .local_music import local_music_service
                    trk_id = source.split("local:", 1)[1]
                    trk = local_music_service.get_track(trk_id)
                    if trk and trk.get("filePath") and os.path.exists(trk["filePath"]):
                        local_file = trk["filePath"]
                    elif self.current_track and self.current_track.get("filePath") and os.path.exists(self.current_track["filePath"]):
                        local_file = self.current_track["filePath"]
                except Exception as e:
                    logger.debug(f"Error finding local track for source {source}: {e}")

                if local_file:
                    ext = os.path.splitext(local_file)[1].lower()
                    channels = self._get_audio_channels(local_file)
                    if not is_wav and ext in [".m4a", ".mp4", ".aac", ".flac", ".mp3", ".wav"] and channels == 2:
                        try:
                            if os.path.exists(output_path):
                                os.remove(output_path)
                            os.link(local_file, output_path)
                        except OSError:
                            shutil.copyfile(local_file, output_path)
                        logger.info(f"Linked local audio file {local_file} directly to {output_path}")
                    else:
                        cmd = [
                            "ffmpeg", "-y", "-i", local_file,
                            "-vn", "-ar", "44100", "-ac", "2", *codec_args,
                            output_path
                        ]
                        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                        logger.info(f"Transcoded local audio file {local_file} (channels={channels}) directly to {output_path}")
                else:
                    logger.warning(f"Local audio file for {source} not found on disk")
                return

            if os.path.exists(source):
                ext = os.path.splitext(source)[1].lower()
                channels = self._get_audio_channels(source)
                if not is_wav and ext in [".m4a", ".mp4", ".aac", ".flac", ".mp3", ".wav"] and channels == 2:
                    try:
                        if os.path.exists(output_path):
                            os.remove(output_path)
                        os.link(source, output_path)
                    except OSError:
                        shutil.copyfile(source, output_path)
                    logger.info(f"Linked direct audio file {source} to {output_path}")
                else:
                    cmd = [
                        "ffmpeg", "-y", "-i", source,
                        "-vn", "-ar", "44100", "-ac", "2", *codec_args,
                        output_path
                    ]
                    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    logger.info(f"Transcoded direct audio file {source} (channels={channels}) to {output_path}")
                return

            # 1. Direct HTTP/HTTPS audio URL (non-YouTube)
            if source.startswith("http://") or (source.startswith("https://") and not ("youtube.com" in source or "youtu.be" in source)):
                cmd = [
                    "ffmpeg", "-y", "-i", source,
                    "-vn", "-ar", "44100", "-ac", "2", *codec_args,
                    output_path
                ]
                subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                logger.info(f"Transcoded direct audio URL successfully to {output_path}")
                return

            # 2. Strict yt-dlp download: Prefer 256kbps Opus (774) / 256kbps AAC (141),
            # then ~145kbps Opus (251), 128kbps AAC (140), then best audio.
            import yt_dlp
            settings = get_settings()
            url = source if (source.startswith("http://") or source.startswith("https://")) else f"https://music.youtube.com/watch?v={source}"
            tmp_base = f"{output_path}.{os.getpid()}_{threading.get_ident()}_{int(time.time() * 1000)}.tmp"

            pot_url = os.environ.get("POT_PROVIDER_URL", "http://192.168.100.229:4416")
            base_opts: Dict[str, Any] = {
                "format": "774/141/251/140/bestaudio[ext=m4a]/bestaudio/best",
                "outtmpl": f"{tmp_base}.%(ext)s",
                "remote_components": ["ejs:github"],
                "quiet": True,
                "no_warnings": True,
            }

            deno_path = shutil.which("deno")
            node_path = shutil.which("node")
            if deno_path:
                base_opts["js_runtimes"] = {"deno": {"path": deno_path}}
            elif node_path:
                base_opts["js_runtimes"] = {"node": {"path": node_path}}

            attempts: List[Tuple[str, Dict[str, Any]]] = []
            if settings.youtube_cookies_file.exists():
                premium_opts = {
                    **base_opts,
                    "cookiefile": str(settings.youtube_cookies_file),
                    "extractor_args": {
                        "youtube": {"player_client": ["web_music", "web", "tv"]},
                        "youtubepot-bgutilhttp": {"base_url": [pot_url]},
                    },
                }
                attempts.append(("web_music+cookies+pot", premium_opts))
            # Always include default yt-dlp extractor fallback (avoids web_music SABR 403s)
            attempts.append(("default", dict(base_opts)))

            try:
                completed: List[str] = []
                last_err: Optional[Exception] = None
                for attempt_name, ydl_opts in attempts:
                    for stale in glob.glob(f"{tmp_base}.*"):
                        try:
                            os.remove(stale)
                        except OSError:
                            pass
                    try:
                        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                            ydl.download([url])
                        matches = glob.glob(f"{tmp_base}.*")
                        completed = [m for m in matches if not (m.endswith(".part") or m.endswith(".ytdl") or m.endswith(".tmp"))]
                        if completed:
                            break
                    except Exception as attempt_err:
                        last_err = attempt_err
                        logger.warning(
                            "yt-dlp attempt '%s' failed for %s: %s",
                            attempt_name,
                            source,
                            attempt_err,
                        )

                if not completed and last_err is not None:
                    raise last_err

                if completed:
                    downloaded_file = completed[0]
                    ext = os.path.splitext(downloaded_file)[1].lower()

                    if ext in [".m4a", ".mp4", ".aac"]:
                        os.replace(downloaded_file, output_path)
                        logger.info(f"Downloaded native AAC stream directly to {output_path} (zero transcoding)")
                    elif ext in [".mp3", ".flac", ".wav"]:
                        target_with_ext = os.path.splitext(output_path)[0] + ext
                        os.replace(downloaded_file, target_with_ext)
                        if target_with_ext != output_path:
                            try:
                                if os.path.exists(output_path):
                                    os.remove(output_path)
                                os.link(target_with_ext, output_path)
                            except OSError:
                                shutil.copyfile(target_with_ext, output_path)
                        logger.info(f"Downloaded native {ext} stream directly to {output_path}")
                    else:
                        logger.info(f"Downloaded {ext} stream; transcoding to {output_path}...")
                        cmd = [
                            "ffmpeg", "-y", "-i", downloaded_file,
                            "-vn", "-ar", "44100", "-ac", "2", *codec_args,
                            output_path
                        ]
                        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                        logger.info(f"Transcoded {ext} to {output_path}")
                else:
                    logger.error(f"yt-dlp output missing or empty for {source}")
            finally:
                for f in glob.glob(f"{tmp_base}.*"):
                    try:
                        os.remove(f)
                    except OSError:
                        pass
        except Exception as e:
            logger.error(f"yt-dlp download/audio fetch error: {e}")

    def _selected_devices(self) -> List[AirPlayDevice]:
        return [self.devices[device_id] for device_id in self.active_targets if device_id in self.devices]

    def _start_airplay_streams(
        self,
        audio_path: str,
        track_info: Optional[Dict[str, Any]] = None,
        artwork_path: Optional[str] = None,
    ):
        """Start one controllable sender for one room or a synchronized group."""
        devices = self._selected_devices()
        if not devices:
            logger.warning("Playback requested without an AirPlay target")
            return False
        return self._start_airplay_process(devices, audio_path, track_info, artwork_path)

    async def _replace_sender(
        self,
        audio_path: str,
        track_info: Dict[str, Any],
        artwork_path: Optional[str],
        generation_id: int,
    ) -> Optional[bool]:
        """Atomically tear down the previous PTP owner and start its replacement with retry."""
        async with self._sender_lifecycle_lock:
            if generation_id != self._play_generation_id:
                return None

            had_prior_stream = bool(self._stream_procs)
            await self._stop_current_stream_async(cancel_play_task=False)
            if generation_id != self._play_generation_id:
                return None

            # Embedded AirPlay devices (e.g. WiiM Mini, Yamaha AVR, Sonos) need a brief
            # settling period after RTSP TEARDOWN to finalize closing sockets on port 7000.
            settle_target = 1.2
            elapsed_since_stop = time.monotonic() - (self._last_stream_stopped_at or 0.0)
            if had_prior_stream or (self._last_stream_stopped_at and elapsed_since_stop < settle_target):
                delay = settle_target if had_prior_stream else max(0.1, settle_target - elapsed_since_stop)
                await asyncio.sleep(delay)
                if generation_id != self._play_generation_id:
                    return None

            max_attempts = 3
            self._establishing_stream = True
            try:
                for attempt in range(1, max_attempts + 1):
                    # Ensure is_playing remains True while establishing connection
                    self.is_playing = True
                    self._playback_error = None
                    self._last_started_proc = None

                    started = self._start_airplay_streams(audio_path, track_info, artwork_path)
                    if not started:
                        if attempt < max_attempts:
                            await asyncio.sleep(1.0)
                            if generation_id != self._play_generation_id:
                                return None
                            continue
                        return False

                    with self._stream_lock:
                        proc = self._last_started_proc or self._stream_procs.get(GROUP_STREAM_ID)
                    if proc is None:
                        # Mocked in unit test or no subprocess spawned
                        return True

                    # Monitor the new stream during its initial RTSP handshake window (~2.0s).
                    # Checking `proc.poll()` directly on the captured Popen object avoids the race
                    # where `_watch_stream_process` pops a fast-exiting process from `_stream_procs`
                    # before the first sleep completes.
                    handshake_ok = True
                    for _ in range(10):
                        if proc.poll() is not None:
                            handshake_ok = False
                            break
                        if self._last_sender_progress is not None:
                            # Stream already established and actively streaming audio!
                            return True
                        await asyncio.sleep(0.2)
                        if generation_id != self._play_generation_id:
                            return None

                    if handshake_ok and proc.poll() is not None:
                        handshake_ok = False

                    if handshake_ok:
                        return True

                    exit_code = proc.poll() if proc else "unknown"
                    logger.warning(
                        "AirPlay stream failed initial handshake (exit code %s) on attempt %d/%d; retrying...",
                        exit_code,
                        attempt,
                        max_attempts,
                    )
                    await self._stop_current_stream_async(cancel_play_task=False)
                    if generation_id != self._play_generation_id:
                        return None

                    if attempt < max_attempts:
                        # Backoff before retrying to allow embedded receiver socket to fully reset
                        await asyncio.sleep(1.5)
                        if generation_id != self._play_generation_id:
                            return None

                logger.error("AirPlay stream failed to start after %d attempts", max_attempts)
                self.is_playing = False
                self._playback_error = "AirPlay speaker failed to respond. Please retry."
                self._broadcast_state()
                return False
            finally:
                self._establishing_stream = False

    async def _stop_sender_for_generation(self, generation_id: int) -> bool:
        """Stop a failed sender only if it still belongs to the observed track."""
        async with self._sender_lifecycle_lock:
            if generation_id != self._play_generation_id:
                return False
            await self._stop_current_stream_async()
            return True

    def _watch_stream_process(
        self,
        stream_id: str,
        proc: subprocess.Popen,
        device_ids: List[str],
        log_handle: Optional[Any] = None,
        generation_id: Optional[int] = None,
    ):
        stream_eof_handled = False
        if proc.stdout:
            try:
                for line in iter(proc.stdout.readline, ""):
                    if not line:
                        break
                    if log_handle:
                        try:
                            log_handle.write(line)
                            log_handle.flush()
                        except Exception:
                            pass
                    line_clean = line.strip()
                    with self._stream_lock:
                        if self._stream_procs.get(stream_id) is not proc:
                            continue
                    if generation_id is not None and generation_id != self._play_generation_id:
                        continue
                    if line_clean.startswith("STREAM_STATS "):
                        try:
                            fields = {
                                key: int(value)
                                for part in line_clean.split()[1:]
                                if "=" in part
                                for key, value in [part.split("=", 1)]
                            }
                            requested = fields.get("retransmit_requested", 0)
                            fulfilled = fields.get("retransmit_fulfilled", 0)
                            self._airplay_diagnostics = {
                                "renderDelayMs": self._render_delay_ms,
                                "packetsSent": fields.get("packets_sent", 0),
                                "retransmitRequested": requested,
                                "retransmitFulfilled": fulfilled,
                                "unrecoveredRetransmits": max(0, requested - fulfilled),
                                "underruns": fields.get("underruns", 0),
                                "lastUpdated": time.time(),
                            }
                        except (TypeError, ValueError):
                            logger.debug("Ignoring malformed AirPlay stream metrics: %s", line_clean)
                    elif "REMOTE_EVENT: Pause" in line_clean:
                        logger.info("Received AirPlay remote event: Pause")
                        if self._event_loop and self._event_loop.is_running():
                            def _apply_pause():
                                self.is_playing = False
                                self._paused_at = time.monotonic()
                                self._broadcast_state()
                            self._event_loop.call_soon_threadsafe(_apply_pause)
                    elif "REMOTE_EVENT: Play" in line_clean:
                        logger.info("Received AirPlay remote event: Play")
                        if self._event_loop and self._event_loop.is_running():
                            def _apply_play():
                                self.is_playing = True
                                self._paused_at = None
                                self._last_sender_progress = time.monotonic()
                                self._broadcast_state()
                            self._event_loop.call_soon_threadsafe(_apply_play)
                    elif "REMOTE_EVENT: Next" in line_clean:
                        logger.info("Received AirPlay remote event: Next")
                        if self._event_loop and self._event_loop.is_running():
                            asyncio.run_coroutine_threadsafe(self.next_track(auto=False), self._event_loop)
                    elif "REMOTE_EVENT: Prev" in line_clean:
                        logger.info("Received AirPlay remote event: Prev")
                        if self._event_loop and self._event_loop.is_running():
                            asyncio.run_coroutine_threadsafe(self.prev_track(), self._event_loop)
                    elif line_clean.startswith("TARGET_ADDED "):
                        added_ip = line_clean.split("TARGET_ADDED ", 1)[1].strip()
                        logger.info("AirPlay hot-added speaker %s seamlessly", added_ip)
                        if added_ip in self.devices:
                            self.devices[added_ip].is_connected = True
                        self._broadcast_state()
                    elif line_clean.startswith("TARGET_REMOVED "):
                        removed_ip = line_clean.split("TARGET_REMOVED ", 1)[1].strip()
                        logger.info("AirPlay hot-removed speaker %s seamlessly", removed_ip)
                        if removed_ip in self.devices:
                            self.devices[removed_ip].is_connected = False
                        self._broadcast_state()
                    elif line_clean.startswith("TARGET_ADD_FAILED "):
                        parts = line_clean.split(None, 2)
                        failed_ip = parts[1] if len(parts) > 1 else ""
                        reason = parts[2] if len(parts) > 2 else "unknown"
                        logger.warning(
                            "AirPlay hot-add failed for %s (%s); falling back to clean group restart",
                            failed_ip,
                            reason,
                        )
                        if failed_ip in self.active_targets and self.current_track:
                            self._schedule_membership_restart()
                    elif "Decoder EOF and buffer empty" in line_clean:
                        logger.info("AirPlay stream decoder reached EOF; waiting for speaker render buffer to drain")
                    elif "Reached end of audio" in line_clean:
                        if generation_id is not None and generation_id != self._play_generation_id:
                            logger.info(
                                "Ignoring EOF from stale stream generation %s (current is %s)",
                                generation_id,
                                self._play_generation_id,
                            )
                        elif not stream_eof_handled:
                            stream_eof_handled = True
                            logger.info("AirPlay stream reached EOF; advancing to next track")
                            if self._event_loop and self._event_loop.is_running():
                                asyncio.run_coroutine_threadsafe(
                                    self.next_track(auto=True, from_generation=generation_id),
                                    self._event_loop,
                                )
                        else:
                            logger.debug("Ignoring secondary EOF line from stream %s: %s", stream_id, line_clean)
                    elif line_clean.startswith("Position:") and "s," in line_clean:
                        try:
                            pos_str = line_clean.split("Position:")[1].split("s,")[0].strip()
                            pos_sec = int(float(pos_str))
                            self._last_sender_progress = time.monotonic()
                            for target_id in list(self.active_targets):
                                if target_id in self.devices:
                                    self.devices[target_id].is_connected = True
                            calculated_sec = max(0, int(self._stream_start_offset + pos_sec))
                            self.raw_elapsed_seconds = float(calculated_sec)
                            if self.duration_seconds > 0:
                                self.elapsed_seconds = min(self.duration_seconds, calculated_sec)
                            else:
                                self.elapsed_seconds = calculated_sec
                        except Exception:
                            pass
            except Exception as e:
                logger.debug(f"Stream output reader error: {e}")

        exit_code = proc.wait()
        self._last_stream_stopped_at = time.monotonic()
        with self._stream_lock:
            if self._stream_procs.get(stream_id) is not proc:
                return
            self._stream_procs.pop(stream_id, None)
            stored_log = self._stream_log_handles.pop(stream_id, None)
        if stored_log is not None:
            try:
                stored_log.close()
            except OSError:
                pass
        for device_id in device_ids:
            if device_id in self.devices:
                self.devices[device_id].is_connected = False
        if self.is_playing and exit_code == 0 and self._event_loop:
            if generation_id is not None and generation_id != self._play_generation_id:
                logger.info(
                    "Ignoring process exit from stale stream generation %s (current is %s)",
                    generation_id,
                    self._play_generation_id,
                )
                return
            if not stream_eof_handled:
                stream_eof_handled = True
                logger.info("AirPlay track finished; advancing to next track")
                asyncio.run_coroutine_threadsafe(
                    self.next_track(auto=True, from_generation=generation_id),
                    self._event_loop,
                )
            return

        if generation_id is not None and generation_id != self._play_generation_id:
            logger.info(
                "Ignoring error exit from stale stream generation %s (current is %s)",
                generation_id,
                self._play_generation_id,
            )
            return

        if self._establishing_stream:
            logger.info(
                "AirPlay stream %s exited with code %s during initial connection handshake",
                stream_id,
                exit_code,
            )
            return

        if self.is_playing:
            logger.warning("AirPlay stream %s exited with code %s", stream_id, exit_code)
            self.is_playing = False
        self._broadcast_state()

    def _monitor_stream_process(
        self,
        stream_id: str,
        proc: subprocess.Popen,
        device_ids: List[str],
        log_handle: Optional[Any] = None,
        generation_id: Optional[int] = None,
    ):
        threading.Thread(
            target=self._watch_stream_process,
            args=(stream_id, proc, device_ids, log_handle, generation_id),
            daemon=True,
            name=f"airplay-monitor-{stream_id}",
        ).start()

    @staticmethod
    def _device_uses_ptp(device: AirPlayDevice) -> bool:
        identity = f"{device.name} {device.model}".lower()
        return "sonos" in identity or "era " in identity

    def _build_airplay_command(
        self,
        devices: List[AirPlayDevice],
        audio_path: str,
        track_info: Optional[Dict[str, Any]] = None,
        artwork_path: Optional[str] = None,
    ) -> List[str]:
        ports = {device.port for device in devices}
        if len(ports) != 1:
            raise ValueError("A synchronized AirPlay group must use one RTSP port")

        target_ips = ",".join(device.address for device in devices)
        # This is the current Nivas state, not a receiver-specific constant.
        volume = max(0.0, min(1.0, self.master_volume / 100.0))
        cmd = [
            "/usr/local/bin/airplay-play-audio",
            target_ips,
            str(devices[0].port),
            audio_path,
            "--airplay2",
            "--control-stdin",
            "--dacp",
            "--remote-control-events",
            "--volume",
            f"{volume:.4f}",
            "--render-delay",
            str(self._render_delay_ms),
        ]
        if self._stream_start_offset > 0.0:
            cmd.extend(["--start-offset", f"{self._stream_start_offset:.6f}"])
        sync_offsets = [
            f"{device.address}={device.sync_offset_ms}"
            for device in devices
            if device.sync_offset_ms != 0
        ]
        if sync_offsets:
            cmd.extend(["--sync-offsets", ",".join(sync_offsets)])

        ptp_ips = [device.address for device in devices if self._device_uses_ptp(device)]
        if ptp_ips:
            if len(ptp_ips) == len(devices):
                cmd.extend(["--ptp", "--ptp-master"])
            else:
                cmd.extend([
                    "--ptp-targets",
                    ",".join(ptp_ips),
                    "--ptp-master",
                ])

        if track_info:
            for flag, key in (
                ("--title", "title"),
                ("--artist", "artist"),
                ("--album", "album"),
            ):
                value = track_info.get(key)
                if value:
                    cmd.extend([flag, str(value)])
            duration = track_info.get("duration")
            if duration:
                cmd.extend(["--duration", str(float(duration))])
        if artwork_path:
            cmd.extend(["--artwork", artwork_path])
        return cmd

    def _start_airplay_process(
        self,
        devices: List[AirPlayDevice],
        audio_path: str,
        track_info: Optional[Dict[str, Any]] = None,
        artwork_path: Optional[str] = None,
    ) -> bool:
        try:
            cmd = self._build_airplay_command(devices, audio_path, track_info, artwork_path)
            log_path = os.getenv("AIRPLAY_LOG_PATH", get_settings().airplay_log_path)
            log_handle = open(log_path, "a", encoding="utf-8", buffering=1)
            proc = subprocess.Popen(
                cmd,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
                start_new_session=True,
            )
            with self._stream_lock:
                self._stream_procs[GROUP_STREAM_ID] = proc
                self._stream_log_handles[GROUP_STREAM_ID] = log_handle
                self._last_started_proc = proc
            self._sender_started_at = time.monotonic()
            self._last_sender_progress = None
            self._playback_error = None
            for device in devices:
                device.is_connected = False
            self._monitor_stream_process(
                GROUP_STREAM_ID,
                proc,
                [device.id for device in devices],
                log_handle,
                generation_id=self._play_generation_id,
            )
            # Preserve per-room state without embedding a Sonos or test volume.
            for device in devices:
                value = max(0.0, min(1.0, device.volume / 100.0))
                self._write_stream_command(f"volume {device.address} {value:.4f}")
            logger.info(
                "Started native AirPlay stream for %s (PTP: %s)",
                ", ".join(device.name for device in devices),
                ", ".join(
                    device.name for device in devices if self._device_uses_ptp(device)
                ) or "none",
            )
            return True
        except Exception as e:
            logger.error("Failed to start native AirPlay stream: %s", e)
            try:
                log_handle.close()
            except (NameError, OSError):
                pass
            return False

    @staticmethod
    def _download_artwork(url: Optional[str], output_path: str) -> Optional[str]:
        if not url:
            return None
        try:
            if url.startswith("/api/ytmusic/local/artwork/"):
                alb_id = url.split("/api/ytmusic/local/artwork/", 1)[1].split("?", 1)[0]
                try:
                    from .local_music import local_music_service
                    art_file = local_music_service.get_artwork_path(alb_id)
                    if art_file and os.path.exists(art_file):
                        with Image.open(art_file) as image:
                            image.convert("RGB").save(output_path, format="JPEG", quality=90)
                        return output_path
                except Exception as e:
                    logger.debug(f"Error extracting local artwork: {e}")
                return None

            response = httpx.get(url, timeout=15, follow_redirects=True)
            response.raise_for_status()
            with Image.open(io.BytesIO(response.content)) as image:
                image.convert("RGB").save(output_path, format="JPEG", quality=90)
            return output_path
        except Exception as error:
            logger.warning("Could not prepare AirPlay artwork: %s", error)
            return None

    async def pause(self):
        if self._stream_procs:
            self._write_stream_command("pause")
            self._paused_at = time.monotonic()
            self._paused_stream_expired = False
        self.is_playing = False
        self._broadcast_state()
        return self.get_state()

    async def resume(self):
        if self.current_track:
            if self._stream_procs:
                self._write_stream_command("resume")
                self.is_playing = True
                self._paused_at = None
                self._last_sender_progress = time.monotonic()
            else:
                video_id = self.current_track.get("videoId")
                audio_path = self._resolve_audio_path(video_id, self.current_track)
                if audio_path:
                    # A deliberately expired session cannot retain its RTP
                    # timeline. Recreate it cleanly and restart the local file.
                    self.elapsed_seconds = 0
                    self.raw_elapsed_seconds = 0.0
                    self._stream_start_offset = 0.0
                    self._play_generation_id += 1
                    self._has_advanced_current = False
                    artwork_path = str(self._media_cache.artwork_path(video_id))
                    started = await self._replace_sender(
                        audio_path,
                        self.current_track,
                        artwork_path if os.path.exists(artwork_path) else None,
                        self._play_generation_id,
                    )
                    if started is not None:
                        self.is_playing = started
                    self._paused_stream_expired = False
        self._broadcast_state()
        return self.get_state()

    async def seek(self, seconds: float):
        if not self.current_track:
            return self.get_state()

        target_seconds = max(0.0, min(self.duration_seconds, float(seconds)))
        self.elapsed_seconds = target_seconds
        self.raw_elapsed_seconds = target_seconds
        self._stream_start_offset = target_seconds
        self._play_generation_id += 1
        self._has_advanced_current = False

        video_id = self.current_track.get("videoId")
        audio_path = self._resolve_audio_path(video_id, self.current_track)

        if audio_path:
            was_paused = not self.is_playing
            artwork_path = str(self._media_cache.artwork_path(video_id))
            artwork_arg = artwork_path if os.path.exists(artwork_path) and os.path.getsize(artwork_path) > 0 else None
            started = await self._replace_sender(
                audio_path,
                self.current_track,
                artwork_arg,
                self._play_generation_id,
            )
            if started:
                self.elapsed_seconds = target_seconds
                self.raw_elapsed_seconds = target_seconds
                if was_paused:
                    self.is_playing = False
                    self._write_stream_command("pause")
                    self._paused_at = time.monotonic()
                else:
                    self.is_playing = True
                    self._paused_at = None
                    self._last_sender_progress = time.monotonic()

        self._broadcast_state()
        return self.get_state()

    async def next_track(self, auto: bool = False, from_generation: Optional[int] = None, from_error_skip: bool = False):
        if auto:
            if from_generation is not None and from_generation != self._play_generation_id:
                logger.info(
                    "Dropping stale auto-advancement from generation %s (current is %s)",
                    from_generation,
                    self._play_generation_id,
                )
                return self.get_state()
            if self._has_advanced_current:
                logger.info(
                    "Dropping duplicate auto-advancement trigger for track %s",
                    (self.current_track or {}).get("title"),
                )
                return self.get_state()
        if self._advancing:
            return self.get_state()
        self._advancing = True
        self._has_advanced_current = True
        try:
            if self.queue:
                next_t = self.queue.pop(0)
                remaining = list(self.queue)
                await self.play_track(next_t, remaining, _from_error_skip=from_error_skip)
            elif self.autoplay_enabled and self.current_track and self.current_track.get("videoId"):
                video_id = self.current_track["videoId"]
                loop = asyncio.get_running_loop()
                seed_video_id = video_id
                if str(video_id).startswith("local:"):
                    search_seed = f"{self.current_track.get('artist', '')} {self.current_track.get('title', '')}".strip()
                    yt_seed = (
                        await loop.run_in_executor(
                            None,
                            lambda: (ytmusic_service.search(search_seed, "songs") or [])[:1],
                        )
                        if search_seed
                        else []
                    )
                    seed_video_id = yt_seed[0]["videoId"] if (yt_seed and yt_seed[0].get("videoId")) else None
                recommendations = (
                    await loop.run_in_executor(
                        None,
                        ytmusic_service.get_autoplay_tracks,
                        seed_video_id,
                    )
                    if seed_video_id
                    else []
                )
                if recommendations:
                    next_t = recommendations.pop(0)
                    await self.play_track(next_t, recommendations)
                else:
                    self.is_playing = False
                    self.current_track = None
                    self.elapsed_seconds = 0
                    self._stop_current_stream()
                    self._broadcast_state()
            else:
                self.is_playing = False
                self.current_track = None
                self.elapsed_seconds = 0
                self._stop_current_stream()
                self._broadcast_state()
        finally:
            self._advancing = False
        return self.get_state()

    def add_to_queue(self, track: Dict[str, Any], play_next: bool = False) -> Dict[str, Any]:
        normalized = ytmusic_service.normalize_song(track)
        if normalized is None:
            raise ValueError("Only songs can be added to the queue")
        if play_next:
            self.queue.insert(0, normalized)
        else:
            self.queue.append(normalized)
        self._schedule_prefetch()
        self._broadcast_state()
        return self.get_state()

    def add_tracks_to_queue(self, tracks: List[Dict[str, Any]], play_next: bool = False) -> Dict[str, Any]:
        normalized_tracks: List[Dict[str, Any]] = []
        current_video_id = (self.current_track or {}).get("videoId")
        for t in tracks:
            normalized = ytmusic_service.normalize_song(t)
            if normalized and normalized["videoId"] != current_video_id:
                normalized_tracks.append(normalized)

        if not normalized_tracks:
            return self.get_state()

        if play_next:
            # Insert at beginning in the same order
            for i, t in enumerate(normalized_tracks):
                self.queue.insert(i, t)
        else:
            self.queue.extend(normalized_tracks)

        self._schedule_prefetch()
        self._broadcast_state()
        return self.get_state()

    def replace_queue(self, queue: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Replace the upcoming queue after a user reorder or removal."""
        normalized_queue: List[Dict[str, Any]] = []
        current_video_id = (self.current_track or {}).get("videoId")
        for track in queue:
            normalized = ytmusic_service.normalize_song(track)
            if normalized is None:
                raise ValueError("Only songs can be added to the queue")
            if normalized["videoId"] != current_video_id:
                normalized_queue.append(normalized)
        self.queue = normalized_queue
        self._schedule_prefetch()
        self._broadcast_state()
        return self.get_state()

    async def prev_track(self):
        if self._advancing:
            return self.get_state()

        # 1. If currently playing and more than 3 seconds elapsed, restart current track from beginning
        if self.current_track and self.elapsed_seconds > 3.0:
            logger.info("Restarting current track from beginning (elapsed > 3s)")
            self.elapsed_seconds = 0
            self.raw_elapsed_seconds = 0.0
            self._stream_start_offset = 0.0
            self._play_generation_id += 1
            self._has_advanced_current = False
            generation_id = self._play_generation_id
            video_id = self.current_track.get("videoId")
            audio_path = self._resolve_audio_path(video_id, self.current_track)
            artwork_path = str(self._media_cache.artwork_path(video_id))
            artwork_arg = artwork_path if os.path.exists(artwork_path) and os.path.getsize(artwork_path) > 0 else None
            if audio_path:
                started = await self._replace_sender(
                    audio_path,
                    self.current_track,
                    artwork_arg,
                    generation_id,
                )
                if started is not None:
                    self.is_playing = started
            else:
                loop = asyncio.get_running_loop()
                self._play_task = loop.create_task(self._orchestrate_playback(video_id, self.current_track, generation_id))
            self._broadcast_state()
            return self.get_state()

        # 2. If less than or equal to 3 seconds elapsed (or at start) and history exists, go back to previous track
        if self.history:
            prev_t = self.history.pop()
            # Place current track at front of queue so forward next can resume
            remaining = list(self.queue)
            if self.current_track and self.current_track.get("videoId") != prev_t.get("videoId"):
                remaining.insert(0, self.current_track)
            logger.info("Navigating back to previous track: %s", prev_t.get("title"))
            await self.play_track(prev_t, remaining, is_back=True)
            return self.get_state()

        # 3. Fallback: restart current track from beginning if no history
        if self.current_track:
            self.elapsed_seconds = 0
            self.raw_elapsed_seconds = 0.0
            self._stream_start_offset = 0.0
            self._play_generation_id += 1
            self._has_advanced_current = False
            generation_id = self._play_generation_id
            video_id = self.current_track.get("videoId")
            audio_path = self._resolve_audio_path(video_id, self.current_track)
            artwork_path = str(self._media_cache.artwork_path(video_id))
            artwork_arg = artwork_path if os.path.exists(artwork_path) and os.path.getsize(artwork_path) > 0 else None
            if audio_path:
                started = await self._replace_sender(
                    audio_path,
                    self.current_track,
                    artwork_arg,
                    generation_id,
                )
                if started is not None:
                    self.is_playing = started
            self._broadcast_state()
            return self.get_state()

        return self.get_state()

    def toggle_device(self, device_id: str, selected: bool) -> Dict[str, Any]:
        # FastAPI runs sync endpoints in separate threads. Serialize membership
        # changes so one request cannot reap another request's new sender.
        with self._membership_lock:
            return self._toggle_device_locked(device_id, selected)

    async def _coalesced_restart_sender(self, revision: int) -> None:
        with self._membership_lock:
            if revision != self._membership_revision:
                return
            if not ((self.is_playing or self._stream_procs) and self.current_track):
                return
            video_id = self.current_track.get("videoId")
            audio_path = self._resolve_audio_path(video_id, self.current_track)
            if not audio_path:
                return
            was_paused = not self.is_playing
            current_offset = max(0.0, self.elapsed_seconds)
            self._play_generation_id += 1
            generation_id = self._play_generation_id
            self._has_advanced_current = False
            self._stream_start_offset = current_offset
            artwork_path = str(self._media_cache.artwork_path(video_id))
            track_info = self.current_track
        started = await self._replace_sender(
            audio_path,
            track_info,
            artwork_path if os.path.exists(artwork_path) else None,
            generation_id,
        )
        if started is None:
            return
        with self._membership_lock:
            if started:
                self.elapsed_seconds = current_offset
                self.raw_elapsed_seconds = current_offset
                if was_paused:
                    self.is_playing = False
                    self._write_stream_command("pause")
                    self._paused_at = time.monotonic()
                else:
                    self._last_sender_progress = time.monotonic()
            else:
                self.is_playing = False
            self._broadcast_state()

    def _schedule_membership_restart(self) -> None:
        self._membership_revision += 1
        if not self._event_loop or not self._event_loop.is_running():
            return

        def ensure_worker() -> None:
            if self._membership_restart_task and not self._membership_restart_task.done():
                return

            async def worker() -> None:
                try:
                    while True:
                        revision = self._membership_revision
                        await asyncio.sleep(0.35)
                        if revision != self._membership_revision:
                            continue
                        await self._coalesced_restart_sender(revision)
                        if revision == self._membership_revision:
                            return
                finally:
                    self._membership_restart_task = None

            self._membership_restart_task = self._event_loop.create_task(worker())

        self._event_loop.call_soon_threadsafe(ensure_worker)

    def _toggle_device_locked(self, device_id: str, selected: bool) -> Dict[str, Any]:
        device_id = str(device_id)
        if device_id in self.devices:
            dev = self.devices[device_id]
            if dev.is_selected == selected and (device_id in self.active_targets) == selected:
                return self.get_state()
            dev.is_selected = selected
            if selected:
                if device_id not in self.active_targets:
                    self.active_targets.append(device_id)
                self._selected_device_ids.add(device_id)
                self._selected_device_names.add(dev.name)
            else:
                if device_id in self.active_targets:
                    self.active_targets.remove(device_id)
                self._selected_device_ids.discard(device_id)
                self._selected_device_names.discard(dev.name)

            self._save_preferences()

            # Hot-add / hot-remove speakers on the live AirPlay 2 sender without pausing
            # existing rooms. Falls back to a coalesced group restart if no live sender
            # is running (e.g., 0 -> 1 speakers) or if the control pipe is unavailable.
            if (self.is_playing or self._stream_procs) and self.current_track:
                handled_hot = False
                if self._stream_procs:
                    if selected and len(self.active_targets) > 1:
                        timing_mode = "ptp" if self._device_uses_ptp(dev) else "ntp"
                        vol_scalar = max(0.0, min(1.0, dev.volume / 100.0))
                        cmd = (
                            f"add_target {dev.address} {dev.port} "
                            f"{vol_scalar:.2f} {dev.sync_offset_ms} {timing_mode}"
                        )
                        handled_hot = self._write_stream_command(cmd)
                        if handled_hot:
                            logger.info(
                                "Hot-adding AirPlay speaker %s (%s) without pausing active group",
                                dev.name,
                                dev.address,
                            )
                    elif not selected and len(self.active_targets) >= 1:
                        handled_hot = self._write_stream_command(f"remove_target {dev.address}")
                        if handled_hot:
                            dev.is_connected = False
                            logger.info(
                                "Hot-removing AirPlay speaker %s (%s) without pausing active group",
                                dev.name,
                                dev.address,
                            )
                if not handled_hot:
                    self._schedule_membership_restart()

        self._update_master_volume_from_devices()
        self._broadcast_state()
        return self.get_state()

    def set_device_hidden(self, device_id: str, hidden: bool) -> Dict[str, Any]:
        device_id = str(device_id)
        device = self.devices.get(device_id)
        if hidden:
            self._hidden_device_ids.add(device_id)
            if device and device.is_selected:
                self.toggle_device(device_id, False)
        else:
            self._hidden_device_ids.discard(device_id)
        if device:
            device.is_hidden = hidden
        self._update_master_volume_from_devices()
        self._save_preferences()
        self._broadcast_state()
        return self.get_state()

    def set_device_volume(self, device_id: str, volume: int) -> Dict[str, Any]:
        device_id = str(device_id)
        vol = max(0, min(100, volume))
        self._device_volumes[device_id] = vol
        if device_id in self.devices:
            device = self.devices[device_id]
            device.volume = vol
            if device_id in self.active_targets:
                self._write_stream_command(
                    f"volume {device.address} {device.volume / 100.0:.4f}"
                )
        self._update_master_volume_from_devices()
        self._schedule_save_preferences(0.5)
        self._broadcast_state()
        return self.get_state()

    def set_device_sync_offset(self, device_id: str, offset_ms: int) -> Dict[str, Any]:
        """Persist a static receiver/DSP latency correction for the next stream."""
        device_id = str(device_id)
        offset = max(-1000, min(1000, int(offset_ms)))
        self._device_sync_offsets[device_id] = offset
        if device_id in self.devices:
            self.devices[device_id].sync_offset_ms = offset
        self._schedule_save_preferences(0.5)
        self._broadcast_state()
        return self.get_state()

    def set_master_volume(
        self, volume: int, device_volumes: Optional[Dict[str, int]] = None
    ) -> Dict[str, Any]:
        target_volume = max(0, min(100, volume))
        selected_devs = [
            dev for dev in self.devices.values()
            if dev.is_selected and not dev.is_hidden
        ]
        if not selected_devs:
            self.master_volume = 0
            self._broadcast_state()
            return self.get_state()

        if device_volumes is not None and isinstance(device_volumes, dict):
            for dev in selected_devs:
                if dev.id in device_volumes:
                    new_vol = max(0, min(100, int(device_volumes[dev.id])))
                elif target_volume == 0:
                    new_vol = 0
                elif target_volume == 100:
                    new_vol = 100
                else:
                    new_vol = dev.volume
                dev.volume = new_vol
                self._device_volumes[dev.id] = new_vol
                if dev.id in self.active_targets:
                    self._write_stream_command(
                        f"volume {dev.address} {dev.volume / 100.0:.4f}"
                    )
        else:
            current_master = round(sum(dev.volume for dev in selected_devs) / len(selected_devs))
            if target_volume == 0:
                new_vols = {dev.id: 0 for dev in selected_devs}
            elif target_volume == 100:
                new_vols = {dev.id: 100 for dev in selected_devs}
            elif target_volume == current_master:
                new_vols = {dev.id: dev.volume for dev in selected_devs}
            elif target_volume < current_master:
                if current_master == 0:
                    new_vols = {dev.id: 0 for dev in selected_devs}
                else:
                    ratio = target_volume / current_master
                    new_vols = {
                        dev.id: max(0, min(100, round(dev.volume * ratio)))
                        for dev in selected_devs
                    }
            else:  # target_volume > current_master
                if current_master >= 100:
                    new_vols = {dev.id: 100 for dev in selected_devs}
                elif current_master == 0:
                    new_vols = {dev.id: target_volume for dev in selected_devs}
                else:
                    ratio = (target_volume - current_master) / (100 - current_master)
                    new_vols = {
                        dev.id: max(0, min(100, round(dev.volume + (100 - dev.volume) * ratio)))
                        if dev.volume > 0 else 0
                        for dev in selected_devs
                    }

            for dev in selected_devs:
                new_vol = new_vols.get(dev.id, dev.volume)
                dev.volume = new_vol
                self._device_volumes[dev.id] = new_vol
                if dev.id in self.active_targets:
                    self._write_stream_command(
                        f"volume {dev.address} {dev.volume / 100.0:.4f}"
                    )

        self._update_master_volume_from_devices()
        self._schedule_save_preferences(0.5)
        self._broadcast_state()
        return self.get_state()

player_engine = PlayerEngine()
