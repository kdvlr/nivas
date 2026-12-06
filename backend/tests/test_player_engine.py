import asyncio
import io
import json
import subprocess
import time
from types import SimpleNamespace
import threading
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.services.player_engine import AirPlayDevice, GROUP_STREAM_ID, MUSIC_UI_IDLE_TIMEOUT_SECONDS, PlayerEngine


class FakeProcess:
    def __init__(self):
        self.stdin = io.StringIO()
        self.pid = 12345
        self.returncode = None

    def poll(self):
        return self.returncode

    def wait(self, timeout=None):
        self.returncode = 0
        return 0


def test_redundant_speaker_selection_does_not_restart_sender():
    engine, kitchen, _ = configured_engine()
    engine.current_track = {"videoId": "song"}
    engine.is_playing = True
    with patch.object(engine, "_stop_current_stream") as stop:
        engine.toggle_device(kitchen.id, True)
    stop.assert_not_called()


def test_stale_sender_cannot_update_progress():
    engine = PlayerEngine()
    engine.elapsed_seconds = 12
    old = SimpleNamespace(stdout=io.StringIO("Position: 99.0s, State: Playing\n"), wait=lambda: 0)
    engine._stream_procs[GROUP_STREAM_ID] = FakeProcess()
    engine._watch_stream_process(GROUP_STREAM_ID, old, [])
    assert engine.elapsed_seconds == 12
    assert engine._last_sender_progress is None


@pytest.mark.asyncio
async def test_loading_does_not_advance_progress():
    engine = PlayerEngine()
    engine.current_track = {"videoId": "song"}
    engine.is_playing = True
    task = asyncio.create_task(engine._playback_ticker())
    await asyncio.sleep(1.05)
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass
    assert engine.elapsed_seconds == 0
    assert engine.get_state()["isBuffering"] is True


def configured_engine():
    engine = PlayerEngine()
    kitchen = AirPlayDevice(
        "kitchen", "Kitchen", "192.168.120.111", 7000, "Sonos Era 100"
    )
    family = AirPlayDevice(
        "family", "Family Room", "192.168.100.157", 7000, "WiiM Mini"
    )
    for device in (kitchen, family):
        device.is_selected = True
        engine.devices[device.id] = device
        engine.active_targets.append(device.id)
    return engine, kitchen, family


def test_build_command_uses_mixed_timing_and_runtime_volume():
    engine, kitchen, family = configured_engine()
    engine.master_volume = 42

    command = engine._build_airplay_command([kitchen, family], "/tmp/song.wav")

    assert command[:4] == [
        "/usr/local/bin/airplay-play-audio",
        "192.168.120.111,192.168.100.157",
        "7000",
        "/tmp/song.wav",
    ]
    assert "--control-stdin" in command
    assert command[command.index("--volume") + 1] == "0.4200"
    assert command[command.index("--render-delay") + 1] == "2000"
    assert command[command.index("--ptp-targets") + 1] == "192.168.120.111"


def test_single_sonos_uses_verified_ptp_master_and_track_metadata():
    engine, kitchen, _ = configured_engine()
    track = {
        "title": "Test Song",
        "artist": "Test Artist",
        "album": "Test Album",
        "duration": 245,
    }

    command = engine._build_airplay_command(
        [kitchen],
        "/tmp/song.wav",
        track,
        "/tmp/artwork.jpg",
    )

    assert "--ptp" in command
    assert "--ptp-master" in command
    assert "--ptp-targets" not in command
    assert command[command.index("--title") + 1] == "Test Song"
    assert command[command.index("--artist") + 1] == "Test Artist"
    assert command[command.index("--album") + 1] == "Test Album"
    assert command[command.index("--duration") + 1] == "245.0"
    assert command[command.index("--artwork") + 1] == "/tmp/artwork.jpg"


def test_command_passes_seek_and_per_device_sync_offsets():
    engine, kitchen, family = configured_engine()
    engine._stream_start_offset = 42.125
    kitchen.sync_offset_ms = 35
    family.sync_offset_ms = -20

    command = engine._build_airplay_command([kitchen, family], "/tmp/song.wav")

    assert command[command.index("--start-offset") + 1] == "42.125000"
    assert command[command.index("--sync-offsets") + 1] == (
        "192.168.120.111=35,192.168.100.157=-20"
    )


def test_airplay_diagnostics_are_exposed_with_render_delay():
    engine, _, _ = configured_engine()
    engine._airplay_diagnostics.update(
        {
            "packetsSent": 1000,
            "retransmitRequested": 8,
            "retransmitFulfilled": 6,
            "unrecoveredRetransmits": 2,
            "underruns": 1,
        }
    )

    diagnostics = engine.get_state()["airplayDiagnostics"]

    assert diagnostics["renderDelayMs"] == 2000
    assert diagnostics["packetsSent"] == 1000
    assert diagnostics["unrecoveredRetransmits"] == 2


@pytest.mark.asyncio
async def test_pause_and_resume_keep_the_same_sender_process():
    engine, _, _ = configured_engine()
    process = FakeProcess()
    engine._stream_procs[GROUP_STREAM_ID] = process
    engine.current_track = {"videoId": "track"}
    engine.is_playing = True

    await engine.pause()
    assert engine._stream_procs[GROUP_STREAM_ID] is process
    assert process.stdin.getvalue() == "pause\n"
    assert engine.is_playing is False
    assert engine._paused_at is not None

    await engine.resume()
    assert engine._stream_procs[GROUP_STREAM_ID] is process
    assert process.stdin.getvalue() == "pause\nresume\n"
    assert engine.is_playing is True
    assert engine._paused_at is None


def test_volume_commands_are_state_driven_and_targetable():
    engine, kitchen, _ = configured_engine()
    process = FakeProcess()
    engine._stream_procs[GROUP_STREAM_ID] = process

    engine.set_device_volume(kitchen.id, 37)
    engine.set_master_volume(64)

    assert process.stdin.getvalue() == (
        "volume 192.168.120.111 0.3700\n"
        "volume 192.168.120.111 0.5100\n"
        "volume 192.168.100.157 0.7700\n"
    )


def test_add_to_queue_and_play_next_preserve_requested_order():
    engine, _, _ = configured_engine()
    later = {"videoId": "later", "title": "Later", "artist": "Artist"}
    next_up = {"videoId": "next", "title": "Next", "artist": "Artist"}

    engine.add_to_queue(later)
    engine.add_to_queue(next_up, play_next=True)

    assert [track["videoId"] for track in engine.queue] == ["next", "later"]
    assert engine.get_state()["autoplayEnabled"] is True


def test_replace_queue_supports_reordering_and_removal():
    engine, _, _ = configured_engine()
    engine.queue = [
        {"videoId": "one", "title": "One", "artist": "Artist"},
        {"videoId": "two", "title": "Two", "artist": "Artist"},
        {"videoId": "three", "title": "Three", "artist": "Artist"},
    ]

    state = engine.replace_queue([engine.queue[2], engine.queue[0]])

    assert [track["videoId"] for track in engine.queue] == ["three", "one"]
    assert [track["videoId"] for track in state["queue"]] == ["three", "one"]


def test_hidden_speakers_persist_and_are_deselected(tmp_path):
    engine, kitchen, _ = configured_engine()
    engine._preferences_path = tmp_path / "airplay_preferences.json"

    state = engine.set_device_hidden(kitchen.id, True)

    kitchen_state = next(device for device in state["devices"] if device["id"] == kitchen.id)
    assert kitchen_state["isHidden"] is True
    assert kitchen_state["isSelected"] is False
    assert kitchen.id not in engine.active_targets
    assert json.loads(engine._preferences_path.read_text())["hiddenDeviceIds"] == [kitchen.id]

    restarted = PlayerEngine()
    restarted._preferences_path = engine._preferences_path
    hidden, _, _, _, _ = restarted._load_preferences()
    assert hidden == {kitchen.id}


@pytest.mark.asyncio
async def test_idle_music_session_clears_after_thirty_minutes(monkeypatch):
    engine, _, _ = configured_engine()
    engine.current_track = {"videoId": "paused", "title": "Paused"}
    engine.queue = [{"videoId": "next", "title": "Next"}]
    engine.is_playing = False
    engine._last_audio_at = 100.0

    sleeps = 0
    async def one_tick(_seconds):
        nonlocal sleeps
        sleeps += 1
        if sleeps > 1:
            raise asyncio.CancelledError

    monkeypatch.setattr("app.services.player_engine.asyncio.sleep", one_tick)
    monkeypatch.setattr("app.services.player_engine.time.monotonic", lambda: 100.0 + MUSIC_UI_IDLE_TIMEOUT_SECONDS)

    await engine._playback_ticker()

    assert engine.current_track is None
    assert engine.queue == []


def test_expired_pause_stops_process_and_releases_devices():
    engine, kitchen, family = configured_engine()
    process = FakeProcess()
    engine._stream_procs[GROUP_STREAM_ID] = process
    kitchen.is_connected = True
    family.is_connected = True
    engine._paused_session_timeout = 10
    engine._paused_at = time.monotonic() - 11

    assert engine._cleanup_expired_paused_session() is True

    assert process.stdin.getvalue() == "stop\n"
    assert engine._stream_procs == {}
    assert kitchen.is_connected is False
    assert family.is_connected is False
    assert engine._paused_stream_expired is True


@pytest.mark.asyncio
async def test_scan_devices_uses_airplay_service_port():
    engine = PlayerEngine()
    airplay_service = SimpleNamespace(
        port=7001,
        properties={"manufacturer": "Sonos", "model": "Era 100"},
    )
    config = SimpleNamespace(
        address="192.168.120.111",
        name="Kitchen",
        device_info=SimpleNamespace(model="Sonos Era 100"),
        get_service=lambda protocol: airplay_service
        if protocol.name == "AirPlay"
        else None,
    )
    fake_pyatv = SimpleNamespace(
        const=SimpleNamespace(
            Protocol=SimpleNamespace(
                AirPlay=SimpleNamespace(name="AirPlay"),
                RAOP=SimpleNamespace(name="RAOP"),
            )
        ),
        scan=AsyncMock(return_value=[config]),
    )

    with patch.dict("sys.modules", {"pyatv": fake_pyatv}):
        devices = await engine.scan_devices()

    assert len(devices) == 1
    assert devices[0]["address"] == "192.168.120.111"
    assert devices[0]["port"] == 7001
    assert devices[0]["model"] == "Sonos Era 100"
    assert engine._device_uses_ptp(engine.devices["192.168.120.111"]) is True


def test_speaker_volume_persists_in_preferences(tmp_path):
    engine = PlayerEngine()
    engine._preferences_path = tmp_path / "airplay_preferences.json"
    kitchen = AirPlayDevice("kitchen", "Kitchen", "192.168.120.111", 7000, "Sonos Era 100")
    engine.devices[kitchen.id] = kitchen

    engine.set_device_volume(kitchen.id, 45)
    if engine._save_pref_timer:
        engine._save_pref_timer.join(timeout=1.0)

    data = json.loads(engine._preferences_path.read_text(encoding="utf-8"))
    assert data["deviceVolumes"][kitchen.id] == 45

    # Create new engine instance and verify restored volume
    new_engine = PlayerEngine()
    new_engine._preferences_path = engine._preferences_path
    hidden, selected_ids, selected_names, volumes, sync_offsets = new_engine._load_preferences()
    assert volumes[kitchen.id] == 45
    assert sync_offsets == {}


def test_speaker_sync_offset_persists_in_preferences(tmp_path):
    engine = PlayerEngine()
    engine._preferences_path = tmp_path / "airplay_preferences.json"
    kitchen = AirPlayDevice("kitchen", "Kitchen", "192.168.120.111")
    engine.devices[kitchen.id] = kitchen

    engine.set_device_sync_offset(kitchen.id, 45)
    if engine._save_pref_timer:
        engine._save_pref_timer.join(timeout=1.0)

    data = json.loads(engine._preferences_path.read_text(encoding="utf-8"))
    assert data["deviceSyncOffsetsMs"][kitchen.id] == 45
    assert engine.devices[kitchen.id].to_dict()["syncOffsetMs"] == 45


def test_selected_speaker_persists_and_restores(tmp_path):
    engine = PlayerEngine()
    engine._preferences_path = tmp_path / "airplay_preferences.json"
    master_bed = AirPlayDevice("192.168.1.50", "Master Bedroom", "192.168.1.50", 7000, "Apple TV 4K")
    engine.devices[master_bed.id] = master_bed

    engine.toggle_device(master_bed.id, True)

    data = json.loads(engine._preferences_path.read_text(encoding="utf-8"))
    assert "192.168.1.50" in data["selectedDeviceIds"]
    assert "Master Bedroom" in data["selectedDeviceNames"]

    # Re-instantiate engine and verify preferences
    new_engine = PlayerEngine()
    new_engine._preferences_path = engine._preferences_path
    (
        new_engine._hidden_device_ids,
        new_engine._selected_device_ids,
        new_engine._selected_device_names,
        new_engine._device_volumes,
        new_engine._device_sync_offsets,
    ) = new_engine._load_preferences()
    assert "192.168.1.50" in new_engine._selected_device_ids
    assert "Master Bedroom" in new_engine._selected_device_names


@pytest.mark.asyncio
async def test_scan_devices_discovers_tv_and_restores_selection(tmp_path):
    engine = PlayerEngine()
    engine._preferences_path = tmp_path / "airplay_preferences.json"
    engine._selected_device_names.add("Master Bedroom TV")

    airplay_service = SimpleNamespace(
        port=7000,
        properties={"manufacturer": "Apple", "model": "Apple TV"},
    )
    config = SimpleNamespace(
        address="192.168.1.55",
        name="Master Bedroom TV",
        device_info=SimpleNamespace(model="Apple TV"),
        get_service=lambda protocol: airplay_service if protocol.name == "AirPlay" else None,
    )
    fake_pyatv = SimpleNamespace(
        const=SimpleNamespace(
            Protocol=SimpleNamespace(
                AirPlay=SimpleNamespace(name="AirPlay"),
                RAOP=SimpleNamespace(name="RAOP"),
            )
        ),
        scan=AsyncMock(return_value=[config]),
    )

    with patch.dict("sys.modules", {"pyatv": fake_pyatv}):
        devices = await engine.scan_devices()

    assert len(devices) == 1
    assert devices[0]["name"] == "Master Bedroom TV"
    assert devices[0]["isSelected"] is True
    assert "192.168.1.55" in engine.active_targets


def test_played_history_deduplication():
    engine = PlayerEngine()
    now = time.time()
    engine.played_history["recent_track"] = now - 1800  # 30 mins ago
    engine.played_history["old_track"] = now - (5 * 3600)  # 5 hours ago

    recent_ids = engine.get_recently_played_ids(hours=4.0)
    assert "recent_track" in recent_ids
    assert "old_track" not in recent_ids


def test_fetch_audio_runs_standard_pcm_transcoding(monkeypatch):
    engine = PlayerEngine()
    captured_cmd = []

    def mock_run(cmd, check=True, stdout=None, stderr=None):
        captured_cmd.extend(cmd)

    monkeypatch.setattr(subprocess, "run", mock_run)
    engine._fetch_audio("http://example.com/stream.m4a", "/tmp/output.wav")

    assert "ffmpeg" in captured_cmd
    assert "-acodec" in captured_cmd
    codec_idx = captured_cmd.index("-acodec")
    assert captured_cmd[codec_idx + 1] == "pcm_s16le"


@pytest.mark.asyncio
async def test_non_blocking_autoplay_fetch(monkeypatch):
    engine = PlayerEngine()
    engine.current_track = {"videoId": "v123"}
    engine.queue = [{"videoId": "v456", "title": "Queued Track"}]

    recs = [{"videoId": "v789", "title": "Recommended Track"}]
    monkeypatch.setattr("app.services.ytmusic.ytmusic_service.get_autoplay_tracks", lambda vid: recs)

    broadcasted = False
    def mock_broadcast():
        nonlocal broadcasted
        broadcasted = True

    monkeypatch.setattr(engine, "_broadcast_state", mock_broadcast)

    await engine._fetch_autoplay_recommendations("v123")

    assert len(engine.queue) == 2
    assert engine.queue[0]["videoId"] == "v456"
    assert engine.queue[1]["videoId"] == "v789"
    assert broadcasted is True


@pytest.mark.asyncio
async def test_playback_ticker_advances_after_grace_period():
    engine = PlayerEngine()
    engine.is_playing = True
    engine.current_track = {"videoId": "test1", "title": "Track 1"}
    engine.duration_seconds = 10
    engine.raw_elapsed_seconds = 14.5
    engine.queue = [{"videoId": "test2", "title": "Track 2"}]

    advanced = False
    async def mock_next_track(*args, **kwargs):
        nonlocal advanced
        advanced = True

    engine.next_track = mock_next_track

    # Native raw progress has reached duration (10) + 4s grace; watchdog advances it.
    ticker_task = asyncio.create_task(engine._playback_ticker())
    await asyncio.sleep(1.1)
    ticker_task.cancel()
    try:
        await ticker_task
    except asyncio.CancelledError:
        pass

    assert advanced is True


@pytest.mark.asyncio
async def test_duplicate_auto_advance_dropped():
    engine = PlayerEngine()
    engine.is_playing = True
    engine.current_track = {"videoId": "test1", "title": "Track 1"}
    engine.queue = [
        {"videoId": "test2", "title": "Track 2"},
        {"videoId": "test3", "title": "Track 3"},
    ]

    with patch.object(engine, "_orchestrate_playback", AsyncMock()):
        # First auto-advancement advances to test2
        await engine.next_track(auto=True)
        assert engine.current_track["videoId"] == "test2"
        assert len(engine.queue) == 1
        assert engine.queue[0]["videoId"] == "test3"

        # Simulate setting _has_advanced_current to True (as would happen during an in-flight auto-advancement)
        engine._has_advanced_current = True
        # Second auto-advancement while flag is set is dropped
        await engine.next_track(auto=True)
        assert engine.current_track["videoId"] == "test2"
        assert len(engine.queue) == 1
        assert engine.queue[0]["videoId"] == "test3"


@pytest.mark.asyncio
async def test_stale_generation_auto_advance_dropped():
    engine = PlayerEngine()
    engine.is_playing = True
    engine._play_generation_id = 5
    engine.current_track = {"videoId": "test5", "title": "Track 5"}
    engine.queue = [{"videoId": "test6", "title": "Track 6"}]

    with patch.object(engine, "_orchestrate_playback", AsyncMock()):
        # Stale trigger from generation 4 must be dropped
        await engine.next_track(auto=True, from_generation=4)
        assert engine.current_track["videoId"] == "test5"
        assert len(engine.queue) == 1

        # Current generation trigger advances
        await engine.next_track(auto=True, from_generation=5)
        assert engine.current_track["videoId"] == "test6"
        assert len(engine.queue) == 0


@pytest.mark.asyncio
async def test_manual_next_track_advances_even_if_auto_flag_set():
    engine = PlayerEngine()
    engine.is_playing = True
    engine.current_track = {"videoId": "test1", "title": "Track 1"}
    engine.queue = [
        {"videoId": "test2", "title": "Track 2"},
        {"videoId": "test3", "title": "Track 3"},
    ]
    engine._has_advanced_current = True

    with patch.object(engine, "_orchestrate_playback", AsyncMock()):
        # Manual skip (auto=False) should not be blocked by _has_advanced_current
        await engine.next_track(auto=False)
        assert engine.current_track["videoId"] == "test2"
        assert len(engine.queue) == 1


def test_watch_stream_process_deduplicates_eof_and_exit():
    import threading
    engine = PlayerEngine()
    engine.is_playing = True
    engine._play_generation_id = 1
    loop = asyncio.new_event_loop()
    engine._event_loop = loop
    t = threading.Thread(target=loop.run_forever, daemon=True)
    t.start()

    advance_calls = []

    async def mock_next_track(auto=False, from_generation=None):
        advance_calls.append((auto, from_generation))

    engine.next_track = mock_next_track

    lines = [
        "Decoder EOF and buffer empty - stopping\n",
        "Reached end of audio, stopping...\n",
        "",
    ]
    line_iter = iter(lines)

    mock_stdout = SimpleNamespace(readline=lambda: next(line_iter, ""))
    mock_proc = SimpleNamespace(
        stdout=mock_stdout,
        wait=lambda: 0,
        pid=999,
    )

    try:
        engine._stream_procs["stream_test"] = mock_proc
        engine._watch_stream_process("stream_test", mock_proc, [], None, generation_id=1)
        time.sleep(0.1)
    finally:
        loop.call_soon_threadsafe(loop.stop)
        t.join(timeout=1)
        loop.close()

    # Should only advance once despite 2 EOF lines and proc.wait() == 0
    assert len(advance_calls) == 1
    assert advance_calls[0] == (True, 1)


def test_watch_stream_process_ignores_stale_generation():
    import threading
    engine = PlayerEngine()
    engine.is_playing = True
    engine._play_generation_id = 2  # Already moved to next generation
    loop = asyncio.new_event_loop()
    engine._event_loop = loop
    t = threading.Thread(target=loop.run_forever, daemon=True)
    t.start()

    advance_calls = []

    async def mock_next_track(auto=False, from_generation=None):
        advance_calls.append((auto, from_generation))

    engine.next_track = mock_next_track

    lines = [
        "Decoder EOF and buffer empty - stopping\n",
        "",
    ]
    line_iter = iter(lines)

    mock_stdout = SimpleNamespace(readline=lambda: next(line_iter, ""))
    mock_proc = SimpleNamespace(
        stdout=mock_stdout,
        wait=lambda: 0,
        pid=999,
    )

    try:
        # Generation 1 is stale compared to engine._play_generation_id == 2
        engine._watch_stream_process("stream_test", mock_proc, [], None, generation_id=1)
        time.sleep(0.1)
    finally:
        loop.call_soon_threadsafe(loop.stop)
        t.join(timeout=1)
        loop.close()

    assert len(advance_calls) == 0


def test_update_master_volume_preserves_advancing_flag():
    engine = PlayerEngine()
    engine._advancing = True
    engine._update_master_volume_from_devices()
    assert engine._advancing is True


@pytest.mark.asyncio
async def test_coalesced_speaker_toggle_restarts_once():
    engine, kitchen, family = configured_engine()
    engine._event_loop = asyncio.get_running_loop()
    engine.current_track = {"videoId": "test"}
    engine.is_playing = True
    denied = AirPlayDevice("den", "Den", "192.168.100.199", 7000)
    engine.devices[denied.id] = denied

    with patch.object(engine, "_coalesced_restart_sender", AsyncMock()) as restart:
        engine.toggle_device(denied.id, True)
        engine.toggle_device(denied.id, False)
        await asyncio.sleep(0.4)

    restart.assert_awaited_once_with(engine._membership_revision)


@pytest.mark.asyncio
async def test_startup_stall_timeout_halts_without_autoskip():
    engine = PlayerEngine()
    engine.is_playing = True
    engine.current_track = {"videoId": "test", "title": "Test"}
    engine.duration_seconds = 180
    engine.elapsed_seconds = 0
    engine._last_sender_progress = None
    engine._sender_started_at = time.monotonic() - 19.0

    mock_next = AsyncMock()
    engine.next_track = mock_next

    task = asyncio.create_task(engine._playback_ticker())
    await asyncio.sleep(1.05)
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass

    assert engine.is_playing is False
    assert "failed to respond within 18 seconds" in (engine._playback_error or "")
    mock_next.assert_not_called()


def test_resolve_audio_path_local_and_cached(tmp_path):
    engine = PlayerEngine()
    fake_local = tmp_path / "song.flac"
    fake_local.write_bytes(b"FLACDATA" * 20)

    # 1. Local track with filePath in track_info
    track_info = {"videoId": "local:123", "filePath": str(fake_local)}
    resolved = engine._resolve_audio_path("local:123", track_info)
    assert resolved == str(fake_local)

    # 2. Local track nonexistent
    resolved_none = engine._resolve_audio_path("local:missing", {"filePath": "/nonexistent/path.flac"})
    assert resolved_none is None


@pytest.mark.asyncio
async def test_orchestrate_playback_bypasses_transcode_for_local_files(tmp_path):
    engine, kitchen, _ = configured_engine()
    fake_local = tmp_path / "test_song.m4a"
    fake_local.write_bytes(b"M4ADATA" * 20)

    track_info = {
        "videoId": "local:456",
        "title": "Local Track M4A",
        "filePath": str(fake_local),
        "duration": 210,
    }
    engine.current_track = dict(track_info)

    with patch.object(engine, "_fetch_audio") as mock_fetch, \
         patch.object(engine, "_start_airplay_streams", return_value=True) as mock_start:
        await engine._orchestrate_playback("local:456", track_info, engine._play_generation_id)

        # Transcoding must NEVER be called for stereo local audio files!
        mock_fetch.assert_not_called()
        # Direct local file path must be passed directly into the AirPlay streamer
        mock_start.assert_called_once()
        args, _ = mock_start.call_args
        assert args[0] == str(fake_local)
        assert engine.duration_seconds == 210


def test_stop_current_stream_is_non_blocking():
    engine = PlayerEngine()
    process = FakeProcess()
    # Mock wait to simulate a slow teardown
    slow_wait = MagicMock(return_value=0)
    process.wait = slow_wait
    engine._stream_procs[GROUP_STREAM_ID] = process

    start_t = time.monotonic()
    engine._stop_current_stream()
    elapsed = time.monotonic() - start_t

    # Main thread must return immediately (< 50ms)
    assert elapsed < 0.05
    # Process was sent stop
    assert process.stdin.getvalue() == "stop\n"
    # Process table was cleared immediately
    assert engine._stream_procs == {}


@pytest.mark.asyncio
async def test_stop_playback_clears_state_and_broadcasts():
    engine = PlayerEngine()
    engine.is_playing = True
    engine.current_track = {"videoId": "test", "title": "Test"}
    engine.queue = [{"videoId": "q1"}]
    engine.history = [{"videoId": "h1"}]
    engine.elapsed_seconds = 45
    engine.duration_seconds = 200

    state = await engine.stop_playback()

    assert engine.is_playing is False
    assert engine.current_track is None
    assert engine.queue == []
    assert engine.history == []
    assert engine.elapsed_seconds == 0
    assert engine.duration_seconds == 0
    assert state["isPlaying"] is False
    assert state["currentTrack"] is None


@pytest.mark.asyncio
async def test_seek_invalidates_generation_and_resets_advancement():
    engine = PlayerEngine()
    engine.is_playing = True
    engine.current_track = {"videoId": "test1", "title": "Track 1"}
    engine.duration_seconds = 200
    engine.elapsed_seconds = 10
    engine.raw_elapsed_seconds = 10.0
    engine._has_advanced_current = True
    engine._play_generation_id = 5

    with patch.object(engine, "_resolve_audio_path", return_value="/tmp/test.m4a"), \
         patch.object(engine, "_stop_current_stream_async", AsyncMock()) as mock_stop_async, \
         patch.object(engine, "_start_airplay_streams", return_value=True):
        await engine.seek(50.0)

        assert engine.elapsed_seconds == 50.0
        assert engine.raw_elapsed_seconds == 50.0
        assert engine._play_generation_id == 6
        assert engine._has_advanced_current is False
        mock_stop_async.assert_called_once()


@pytest.mark.asyncio
async def test_prev_track_generation_invalidation():
    engine = PlayerEngine()
    engine.is_playing = True
    engine.current_track = {"videoId": "test1", "title": "Track 1"}
    engine.duration_seconds = 200
    engine.elapsed_seconds = 15.0
    engine.raw_elapsed_seconds = 15.0
    engine._has_advanced_current = True
    engine._play_generation_id = 3

    # Branch 1: elapsed > 3.0 restarts track and invalidates generation
    with patch.object(engine, "_resolve_audio_path", return_value="/tmp/test.m4a"), \
         patch.object(engine, "_stop_current_stream_async", AsyncMock()) as mock_stop_async, \
         patch.object(engine, "_start_airplay_streams", return_value=True):
        await engine.prev_track()

        assert engine.elapsed_seconds == 0.0
        assert engine.raw_elapsed_seconds == 0.0
        assert engine._play_generation_id == 4
        assert engine._has_advanced_current is False
        mock_stop_async.assert_called_once()


def test_clear_playback_error():
    engine = PlayerEngine()
    engine._playback_error = "Test error"
    state = engine.clear_playback_error()
    assert engine._playback_error is None
    assert state["playbackError"] is None


@pytest.mark.asyncio
async def test_stop_playback_clears_error():
    engine = PlayerEngine()
    engine.is_playing = True
    engine._playback_error = "Active error"
    with patch.object(engine, "_stop_current_stream_async", AsyncMock()):
        state = await engine.stop_playback()
        assert engine._playback_error is None
        assert state["playbackError"] is None


@pytest.mark.asyncio
async def test_prefetch_pins_current_track_alongside_queue():
    engine = PlayerEngine()
    engine.current_track = {"videoId": "curr_123", "title": "Current"}
    engine.queue = [{"videoId": "next_456", "title": "Next"}]

    pinned_sources = []
    engine._media_cache.pin = lambda sources: pinned_sources.extend(sources)
    with patch("app.services.player_engine.ytmusic_service.resolve_pure_audio_song", return_value=None), \
         patch.object(engine, "_fetch_audio"):
        await engine._prefetch_next_track()

    assert "curr_123" in pinned_sources
    assert "next_456" in pinned_sources


@pytest.mark.asyncio
async def test_foreground_and_prefetch_share_one_audio_preparation(tmp_path):
    engine = PlayerEngine()
    output = tmp_path / "shared.m4a"
    calls = 0

    def fetch(_video_id, output_path):
        nonlocal calls
        calls += 1
        time.sleep(0.05)
        with open(output_path, "wb") as media:
            media.write(b"audio" * 20)

    with patch.object(engine, "_fetch_audio", side_effect=fetch):
        await asyncio.gather(
            engine._ensure_audio_cached("shared", output),
            engine._ensure_audio_cached("shared", output),
        )

    assert calls == 1


@pytest.mark.asyncio
async def test_sender_replacement_waits_for_teardown():
    engine = PlayerEngine()
    engine._play_generation_id = 7
    events = []

    async def stop_sender(cancel_play_task=False):
        events.append("stop-start")
        await asyncio.sleep(0)
        events.append("stop-finished")

    with patch.object(engine, "_stop_current_stream_async", side_effect=stop_sender), \
         patch.object(engine, "_start_airplay_streams", side_effect=lambda *_: events.append("start") or True):
        started = await engine._replace_sender(
            "/tmp/song.m4a", {"videoId": "song"}, None, 7
        )

    assert started is True
    assert events == ["stop-start", "stop-finished", "start"]


@pytest.mark.asyncio
async def test_replace_sender_retries_on_handshake_failure():
    engine = PlayerEngine()
    engine._play_generation_id = 1
    engine.is_playing = True

    proc_fail = FakeProcess()
    proc_fail.returncode = 1  # Fails immediately with ConnectionRefused
    proc_ok = FakeProcess()
    proc_ok.returncode = None  # Survives handshake

    call_count = 0

    def mock_start(*_):
        nonlocal call_count
        call_count += 1
        proc = proc_fail if call_count == 1 else proc_ok
        with engine._stream_lock:
            engine._stream_procs[GROUP_STREAM_ID] = proc
        return True

    with patch.object(engine, "_stop_current_stream_async", AsyncMock()), \
         patch.object(engine, "_start_airplay_streams", side_effect=mock_start), \
         patch("asyncio.sleep", AsyncMock()):
        started = await engine._replace_sender(
            "/tmp/song.m4a", {"videoId": "song"}, None, 1
        )

    assert started is True
    assert call_count == 2
    assert engine.is_playing is True


def test_watch_stream_process_does_not_stop_playback_during_stream_establishment():
    engine = PlayerEngine()
    engine.is_playing = True
    engine._establishing_stream = True

    failed_proc = SimpleNamespace(
        stdout=None,
        wait=lambda: 1,
    )
    with engine._stream_lock:
        engine._stream_procs[GROUP_STREAM_ID] = failed_proc

    engine._watch_stream_process(GROUP_STREAM_ID, failed_proc, ["dev1"])

    # is_playing must not be set to False while stream establishment is retrying
    assert engine.is_playing is True



@pytest.mark.asyncio
async def test_mono_audio_triggers_stereo_transcoding():
    engine = PlayerEngine()
    track_info = {
        "videoId": "local:mono_track",
        "title": "Mono Local Track",
        "filePath": "/tmp/mono.m4a",
        "duration": 100,
    }
    engine.current_track = dict(track_info)

    with patch.object(engine, "_resolve_audio_path", return_value="/tmp/mono.m4a"), \
         patch.object(engine, "_get_audio_channels", return_value=1), \
         patch.object(engine, "_fetch_audio") as mock_fetch, \
         patch.object(engine, "_stop_current_stream_async", AsyncMock()), \
         patch.object(engine, "_start_airplay_streams", return_value=True):
        await engine._orchestrate_playback("local:mono_track", track_info, engine._play_generation_id)

        # Mono file (channels=1) must trigger normalization transcode to stereo in cache
        mock_fetch.assert_called_once()


def test_master_volume_tracks_individual_speakers_average(tmp_path):
    engine = PlayerEngine()
    engine._preferences_path = tmp_path / "airplay_preferences.json"
    spk1 = AirPlayDevice("spk1", "Speaker 1", "192.168.1.101", 7000, volume=40)
    spk2 = AirPlayDevice("spk2", "Speaker 2", "192.168.1.102", 7000, volume=60)
    spk1.is_selected = True
    spk2.is_selected = True
    engine.devices = {"spk1": spk1, "spk2": spk2}
    engine.active_targets = ["spk1", "spk2"]

    engine._update_master_volume_from_devices()
    assert engine.master_volume == 50

    engine.set_device_volume("spk1", 80)
    assert spk1.volume == 80
    assert engine.master_volume == 70  # (80 + 60) / 2

    engine.set_device_volume("spk2", 90)
    assert spk2.volume == 90
    assert engine.master_volume == 85  # (80 + 90) / 2


def test_master_volume_recalculates_on_adding_and_removing_speakers(tmp_path):
    engine = PlayerEngine()
    engine._preferences_path = tmp_path / "airplay_preferences.json"
    spk1 = AirPlayDevice("spk1", "Speaker 1", "192.168.1.101", 7000, volume=30)
    spk2 = AirPlayDevice("spk2", "Speaker 2", "192.168.1.102", 7000, volume=60)
    spk3 = AirPlayDevice("spk3", "Speaker 3", "192.168.1.103", 7000, volume=90)
    engine.devices = {"spk1": spk1, "spk2": spk2, "spk3": spk3}

    # Initially none selected
    assert engine.get_state()["masterVolume"] == 0

    # Add Speaker 1
    engine.toggle_device("spk1", True)
    assert engine.master_volume == 30
    assert engine.get_state()["masterVolume"] == 30

    # Add Speaker 2
    engine.toggle_device("spk2", True)
    assert engine.master_volume == 45  # (30 + 60) / 2
    assert engine.get_state()["masterVolume"] == 45

    # Add Speaker 3
    engine.toggle_device("spk3", True)
    assert engine.master_volume == 60  # (30 + 60 + 90) / 3
    assert engine.get_state()["masterVolume"] == 60

    # Remove Speaker 1
    engine.toggle_device("spk1", False)
    assert engine.master_volume == 75  # (60 + 90) / 2
    assert engine.get_state()["masterVolume"] == 75

    # Remove Speaker 2
    engine.toggle_device("spk2", False)
    assert engine.master_volume == 90
    assert engine.get_state()["masterVolume"] == 90

    # Remove Speaker 3 (all removed)
    engine.toggle_device("spk3", False)
    assert engine.master_volume == 0
    assert engine.get_state()["masterVolume"] == 0


def test_master_volume_ignores_hidden_speakers(tmp_path):
    engine = PlayerEngine()
    engine._preferences_path = tmp_path / "airplay_preferences.json"
    spk1 = AirPlayDevice("spk1", "Speaker 1", "192.168.1.101", 7000, volume=40)
    spk2 = AirPlayDevice("spk2", "Speaker 2", "192.168.1.102", 7000, volume=80)
    spk1.is_selected = True
    spk2.is_selected = True
    engine.devices = {"spk1": spk1, "spk2": spk2}
    engine.active_targets = ["spk1", "spk2"]

    # When both visible, average is 60
    assert engine.get_state()["masterVolume"] == 60

    # Hide spk2
    engine.set_device_hidden("spk2", True)
    assert spk2.is_hidden is True
    # Hidden device is unselected or ignored in calculation
    assert engine.master_volume == 40
    assert engine.get_state()["masterVolume"] == 40

    # Hide spk1 as well -> no visible selected speakers -> master volume is 0
    engine.set_device_hidden("spk1", True)
    assert engine.master_volume == 0
    assert engine.get_state()["masterVolume"] == 0

    # Unhide spk1 and select it
    engine.set_device_hidden("spk1", False)
    engine.toggle_device("spk1", True)
    assert engine.master_volume == 40
    assert engine.get_state()["masterVolume"] == 40


def test_set_master_volume_adjusts_selected_speakers_proportionally(tmp_path):
    engine = PlayerEngine()
    engine._preferences_path = tmp_path / "airplay_preferences.json"
    spk1 = AirPlayDevice("spk1", "Speaker 1", "192.168.1.101", 7000, volume=30)
    spk2 = AirPlayDevice("spk2", "Speaker 2", "192.168.1.102", 7000, volume=50)
    spk1.is_selected = True
    spk2.is_selected = True
    engine.devices = {"spk1": spk1, "spk2": spk2}
    engine.active_targets = ["spk1", "spk2"]

    # Initial average = 40
    assert engine.get_state()["masterVolume"] == 40

    # Adjust master volume to 60 proportionally
    engine.set_master_volume(60)
    assert spk1.volume == 53  # 30 + round(70 * 20/60)
    assert spk2.volume == 67  # 50 + round(50 * 20/60)
    assert engine.master_volume == 60

    # Adjust master volume down to 30 proportionally (should not zero out quiet speakers)
    engine.set_master_volume(30)
    assert spk1.volume == 26  # round(53 * 30/60)
    assert spk2.volume == 34  # round(67 * 30/60)
    assert engine.master_volume == 30  # round((26 + 34) / 2)

    # Test explicit per-device volumes payload
    engine.set_master_volume(40, device_volumes={"spk1": 76, "spk2": 3})
    assert spk1.volume == 76
    assert spk2.volume == 3
    assert engine.master_volume == 40

    # Mute all to 0
    engine.set_master_volume(0)
    assert spk1.volume == 0
    assert spk2.volume == 0
    assert engine.master_volume == 0

    # Max all to 100
    engine.set_master_volume(100)
    assert spk1.volume == 100
    assert spk2.volume == 100
    assert engine.master_volume == 100

    # Test with no speakers selected
    engine.toggle_device("spk1", False)
    engine.toggle_device("spk2", False)
    state = engine.set_master_volume(50)
    assert state["masterVolume"] == 0
    assert engine.master_volume == 0


def test_toggle_device_hot_adds_and_removes_without_restarting():
    engine = PlayerEngine()
    engine._save_preferences = lambda: None
    engine._broadcast_state = lambda: None

    spk1 = AirPlayDevice("192.168.100.10", "Living Room", "192.168.100.10", port=7000, model="HomePod", volume=65)
    spk2 = AirPlayDevice("192.168.100.11", "Kitchen", "192.168.100.11", port=7000, model="Sonos One", volume=55, sync_offset_ms=25)
    spk1.is_selected = True
    engine.devices = {spk1.id: spk1, spk2.id: spk2}
    engine.active_targets = [spk1.id]
    engine.current_track = {"videoId": "abc123", "title": "Test"}
    engine.is_playing = True

    class FakeStdin:
        def __init__(self):
            self.lines = []
        def write(self, data):
            self.lines.append(data)
        def flush(self):
            pass

    class FakeProc:
        def __init__(self):
            self.stdin = FakeStdin()
        def poll(self):
            return None

    fake_proc = FakeProc()
    engine._stream_procs = {"group": fake_proc}

    with patch.object(engine, "_schedule_membership_restart") as restart_mock:
        engine.toggle_device(spk2.id, True)
        assert restart_mock.call_count == 0
        assert fake_proc.stdin.lines[-1] == "add_target 192.168.100.11 7000 0.55 25 ptp\n"

        engine.toggle_device(spk2.id, False)
        assert restart_mock.call_count == 0
        assert fake_proc.stdin.lines[-1] == "remove_target 192.168.100.11\n"


@pytest.mark.asyncio
async def test_consecutive_fetch_errors_stops_auto_skipping_after_limit(tmp_path):
    engine = PlayerEngine()
    engine._broadcast_state = lambda: None
    engine._media_cache = SimpleNamespace(
        audio_path=lambda vid: tmp_path / f"{vid}.m4a",
        pin=lambda ids: None,
        touch=lambda p: None,
    )
    engine._ensure_audio_cached = AsyncMock(return_value=None)

    tracks = [{"videoId": f"vid{i}", "title": f"Song {i}", "duration": 180} for i in range(10)]
    engine.current_track = tracks[0]
    engine.queue = tracks[1:]
    engine.is_playing = True
    engine._play_generation_id = 1

    # Simulate 3 consecutive fetch failures (should advance twice and stop on the 3rd)
    advance_calls = []

    async def fake_next_track(auto=False, from_generation=None, from_error_skip=False):
        advance_calls.append((auto, from_error_skip))
        nxt = engine.queue.pop(0)
        engine.current_track = nxt
        engine._play_generation_id += 1
        await engine._orchestrate_playback(nxt["videoId"], nxt, engine._play_generation_id)

    engine.next_track = fake_next_track

    await engine._orchestrate_playback(tracks[0]["videoId"], tracks[0], 1)

    assert len(advance_calls) == PlayerEngine.MAX_CONSECUTIVE_FETCH_ERRORS - 1
    assert all(auto and from_err for auto, from_err in advance_calls)
    assert engine.is_playing is False
    assert engine.is_buffering is False
    assert engine._playback_error is not None
    assert "3 consecutive tracks" in engine._playback_error
    # Remaining queue was NOT drained
    assert len(engine.queue) == 7

    # Manual play_track resets the consecutive error counter
    engine._ensure_default_target = lambda: None
    engine._write_stream_command = lambda cmd: None
    engine._orchestrate_playback = AsyncMock(return_value=None)
    await engine.play_track(tracks[5], tracks[6:])
    assert engine._consecutive_fetch_errors == 0
    if engine._play_task and not engine._play_task.done():
        engine._play_task.cancel()


def test_ytdlp_falls_back_to_default_client_on_403(tmp_path):
    engine = PlayerEngine()
    cookies_file = tmp_path / "youtube_cookies.txt"
    cookies_file.write_text("# Netscape HTTP Cookie File\n", encoding="utf-8")
    out_file = tmp_path / "out.m4a"

    seen_opts = []

    class FakeYDL:
        def __init__(self, opts):
            self.opts = opts
            seen_opts.append(opts)

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def download(self, urls):
            if "extractor_args" in self.opts:
                raise RuntimeError("HTTP Error 403: Forbidden")
            # Fallback attempt succeeds and creates the .m4a file
            out_path = self.opts["outtmpl"].replace("%(ext)s", "m4a")
            with open(out_path, "wb") as fp:
                fp.write(b"0" * 1024)

    fake_settings = SimpleNamespace(youtube_cookies_file=cookies_file)
    with patch("app.services.player_engine.get_settings", return_value=fake_settings), \
         patch.dict("sys.modules", {"yt_dlp": SimpleNamespace(YoutubeDL=FakeYDL)}):
        engine._fetch_audio("eZfz31Jgu98", str(out_file))

    assert len(seen_opts) == 2
    assert seen_opts[0]["format"].startswith("774/141/251/140/")
    assert "extractor_args" in seen_opts[0]
    assert "extractor_args" not in seen_opts[1]
    assert "cookiefile" not in seen_opts[1]
    assert out_file.exists() and out_file.stat().st_size == 1024


@pytest.mark.asyncio
async def test_replace_sender_retries_when_fast_exit_pops_stream_procs():
    """Regression: if airplay-play-audio exits with code 1 and _watch_stream_process pops it
    from _stream_procs before the first 0.2s poll, _replace_sender must retry instead of
    treating proc=None as success and waiting 18s for a timeout.
    """
    engine = PlayerEngine()
    engine._broadcast_state = lambda: None
    engine._play_generation_id = 1
    engine._stop_current_stream_async = AsyncMock(return_value=None)

    attempts = []

    class FakeProc:
        def __init__(self, rc):
            self._rc = rc

        def poll(self):
            return self._rc

    def fake_start(audio_path, track_info=None, artwork_path=None):
        attempt_num = len(attempts) + 1
        attempts.append(attempt_num)
        if attempt_num == 1:
            # Simulate fast Rtsp(ConnectionRefused) exit + _watch_stream_process popping _stream_procs
            dead_proc = FakeProc(rc=1)
            engine._last_started_proc = dead_proc
            engine._stream_procs.clear()
            return True
        # Second attempt succeeds and reports progress
        live_proc = FakeProc(rc=None)
        engine._last_started_proc = live_proc
        engine._stream_procs["group"] = live_proc
        engine._last_sender_progress = 1.0
        return True

    engine._start_airplay_streams = fake_start

    with patch("app.services.player_engine.asyncio.sleep", new=AsyncMock(return_value=None)):
        ok = await engine._replace_sender("/tmp/test.flac", {"videoId": "t1"}, None, 1)

    assert ok is True
    assert attempts == [1, 2]




