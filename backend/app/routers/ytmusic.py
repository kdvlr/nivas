import os
import logging
from typing import Optional, List, Any, Dict
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse, StreamingResponse, FileResponse
from pydantic import BaseModel
import httpx

from ..services.ytmusic import ytmusic_service
from ..services.player_engine import player_engine
from ..services.local_music import local_music_service
from ..services.lyrics_service import lyrics_service
from ..admin_auth import require_admin

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/ytmusic", tags=["ytmusic"])

class AuthRequest(BaseModel):
    headers: str

class ToggleDeviceRequest(BaseModel):
    deviceId: str
    selected: bool

class HideDeviceRequest(BaseModel):
    deviceId: str
    hidden: bool

class DeviceVolumeRequest(BaseModel):
    deviceId: str
    volume: int

class DeviceSyncOffsetRequest(BaseModel):
    deviceId: str
    offsetMs: int

class MasterVolumeRequest(BaseModel):
    volume: int
    deviceVolumes: Optional[Dict[str, int]] = None

class SeekRequest(BaseModel):
    seconds: float

class PlayRequest(BaseModel):
    videoId: str
    title: Optional[str] = "Unknown Title"
    artist: Optional[str] = "Unknown Artist"
    thumbnail: Optional[str] = None
    album: Optional[str] = None
    duration: Optional[int] = 0
    source: Optional[str] = "youtube"
    isPureAudio: Optional[bool] = None
    filePath: Optional[str] = None
    fileFormat: Optional[str] = None
    queue: Optional[List[Dict[str, Any]]] = None

class QueueRequest(BaseModel):
    videoId: str
    title: Optional[str] = "Unknown Title"
    artist: Optional[str] = "Unknown Artist"
    thumbnail: Optional[str] = None
    album: Optional[str] = None
    duration: Optional[int] = 0
    source: Optional[str] = "youtube"
    isPureAudio: Optional[bool] = None
    filePath: Optional[str] = None
    fileFormat: Optional[str] = None

class QueueUpdateRequest(BaseModel):
    queue: List[Dict[str, Any]]

class BatchQueueRequest(BaseModel):
    tracks: List[Dict[str, Any]]

@router.get("/auth")
def get_auth_status(_: None = Depends(require_admin)):
    return ytmusic_service.get_auth_status()

@router.post("/auth")
def save_auth(req: AuthRequest, _: None = Depends(require_admin)):
    success, error_msg = ytmusic_service.save_auth_headers(req.headers)
    if not success:
        raise HTTPException(status_code=400, detail=error_msg or "Invalid headers or cookie format")
    return ytmusic_service.get_auth_status()

@router.delete("/auth")
def clear_auth(_: None = Depends(require_admin)):
    ytmusic_service.clear_auth()
    return ytmusic_service.get_auth_status()

@router.get("/search")
def search(q: str = Query(..., min_length=1), filter: Optional[str] = None):
    local_tracks = []
    local_albums = []
    if filter in (None, "all", "songs", "tracks"):
        local_tracks = local_music_service.search(query=q, limit=12)
    if filter in (None, "all", "albums"):
        local_albums = local_music_service.search_albums(query=q, limit=6)

    ytm_results = ytmusic_service.search(query=q, filter_type=filter)

    if isinstance(ytm_results, dict):
        # Category dict format: {"topResult": ..., "songs": [...], "albums": [...], "videos": [...]}
        top_res = ytm_results.get("topResult")
        songs = ytm_results.get("songs") or []
        albums = ytm_results.get("albums") or []
        videos = ytm_results.get("videos") or []

        for item in songs:
            if isinstance(item, dict) and not item.get("source"):
                item["source"] = "youtube"
        for item in albums:
            if isinstance(item, dict) and not item.get("source"):
                item["source"] = "youtube"
        for item in videos:
            if isinstance(item, dict) and not item.get("source"):
                item["source"] = "youtube"
        # Prioritize local album / track match as top result if available
        combined_top = top_res
        if local_albums and any(q.lower() in (a.get("title") or "").lower() for a in local_albums):
            combined_top = local_albums[0]
        elif local_tracks and any(q.lower() in (t.get("title") or "").lower() for t in local_tracks):
            combined_top = local_tracks[0]
        elif not combined_top:
            combined_top = local_tracks[0] if local_tracks else (local_albums[0] if local_albums else (songs[0] if songs else None))

        combined_songs = [*local_tracks, *songs]
        combined_albums = [*local_albums, *albums]

        return {
            "topResult": combined_top,
            "songs": combined_songs,
            "albums": combined_albums,
            "videos": videos,
        }
    elif isinstance(ytm_results, list):
        for item in ytm_results:
            if isinstance(item, dict) and not item.get("source"):
                item["source"] = "youtube"

        if filter == "albums":
            return [*local_albums, *ytm_results]
        elif filter in ("songs", "tracks"):
            return [*local_tracks, *ytm_results]
        else:
            return [*local_tracks, *local_albums, *ytm_results]
    else:
        return [*local_tracks, *local_albums]

@router.get("/local/status")
def get_local_status():
    return local_music_service.get_status()

@router.post("/local/scan")
def trigger_local_scan(force: bool = False, folder: Optional[str] = None):
    local_music_service.start_background_scan(force=force, folder=folder)
    return {"status": "scanning_started", "force": force, "folder": folder}

@router.get("/local/artists")
def get_local_artists():
    return local_music_service.get_artists()

@router.get("/local/genres")
def get_local_genres():
    return local_music_service.get_genres()

@router.get("/local/albums")
def get_local_albums(artist: Optional[str] = None, genre: Optional[str] = None):
    return local_music_service.get_albums(artist=artist, genre=genre)

@router.get("/local/tracks")
def get_local_tracks(
    album_id: Optional[str] = Query(None),
    artist: Optional[str] = Query(None),
    genre: Optional[str] = Query(None),
):
    if album_id:
        data = local_music_service.get_album_tracks(album_id)
        if not data:
            raise HTTPException(status_code=404, detail="Album not found")
        return data
    elif artist:
        tracks = local_music_service.get_artist_tracks(artist)
        return {
            "artist": artist,
            "tracks": tracks,
            "trackCount": len(tracks),
            "source": "local",
        }
    elif genre:
        tracks = local_music_service.get_genre_tracks(genre)
        return {
            "genre": genre,
            "tracks": tracks,
            "trackCount": len(tracks),
            "source": "local",
        }
    raise HTTPException(status_code=400, detail="Must provide album_id, artist, or genre")

@router.get("/local/artist/tracks")
def get_local_artist_tracks(artist: str = Query(...)):
    tracks = local_music_service.get_artist_tracks(artist)
    return {
        "artist": artist,
        "tracks": tracks,
        "trackCount": len(tracks),
        "source": "local",
    }

@router.get("/local/genre/tracks")
def get_local_genre_tracks(genre: str = Query(...)):
    tracks = local_music_service.get_genre_tracks(genre)
    return {
        "genre": genre,
        "tracks": tracks,
        "trackCount": len(tracks),
        "source": "local",
    }

@router.get("/local/artwork/{album_id}")
def get_local_artwork(album_id: str):
    art_path = local_music_service.get_artwork_path(album_id)
    if art_path and os.path.exists(art_path):
        media_type = "image/png" if art_path.lower().endswith(".png") else "image/jpeg"
        return FileResponse(art_path, media_type=media_type)
    raise HTTPException(status_code=404, detail="Artwork not found")

@router.get("/home")
def get_home(limit: int = Query(6, ge=1, le=20)):
    return ytmusic_service.get_home(limit=limit)

@router.get("/album/{browse_id}")
def get_album(browse_id: str):
    if browse_id.startswith("local:"):
        alb_id = browse_id.split("local:", 1)[1]
        data = local_music_service.get_album_tracks(alb_id)
        if not data:
            raise HTTPException(status_code=404, detail="Local album not found")
        return data

    data = ytmusic_service.get_album(browse_id)
    if not data:
        raise HTTPException(status_code=404, detail="Album not found")
    return data

@router.get("/album/{browse_id}/songs")
def get_album_songs(browse_id: str):
    if browse_id.startswith("local:"):
        alb_id = browse_id.split("local:", 1)[1]
        data = local_music_service.get_album_tracks(alb_id)
        if not data:
            raise HTTPException(status_code=404, detail="Local album not found")
        return data

    data = ytmusic_service.get_album_songs(browse_id)
    if not data:
        raise HTTPException(status_code=404, detail="Album not found")
    return data

@router.get("/playlist/{playlist_id}")
def get_playlist(playlist_id: str, limit: int = Query(100, ge=1, le=500)):
    data = ytmusic_service.get_playlist(playlist_id, limit=limit)
    if not data:
        raise HTTPException(status_code=404, detail="Playlist not found")
    return data

@router.get("/playlist/{playlist_id}/songs")
def get_playlist_songs(playlist_id: str, limit: int = Query(12, ge=1, le=50)):
    data = ytmusic_service.get_playlist_songs(playlist_id, limit=limit)
    if not data:
        raise HTTPException(status_code=404, detail="Playlist not found")
    return data

class LyricsSettingsRequest(BaseModel):
    syncOffset: Optional[float] = None
    visualMode: Optional[str] = None
    bouncingStar: Optional[bool] = None


@router.get("/lyrics/settings")
def get_lyrics_settings():
    return lyrics_service.get_settings_dict()


@router.put("/lyrics/settings")
def update_lyrics_settings(req: LyricsSettingsRequest):
    return lyrics_service.update_settings(
        sync_offset=req.syncOffset,
        visual_mode=req.visualMode,
        bouncing_star=req.bouncingStar,
    )


@router.get("/lyrics/spectrum/{video_id}")
def get_lyrics_spectrum(video_id: str):
    return lyrics_service.get_spectrum(video_id)


@router.get("/lyrics/{video_id}")
def get_lyrics(
    video_id: str,
    title: str = Query(""),
    artist: str = Query(""),
    album: str = Query(""),
    duration: float = Query(0.0),
    refresh: bool = Query(False),
):
    return lyrics_service.get_lyrics(
        video_id,
        title=title,
        artist=artist,
        album=album,
        duration=duration,
        refresh=refresh,
    )

# --- Server-Side AirPlay & Synchronized Player Engine APIs ---

@router.get("/player/state")
def get_player_state():
    return player_engine.get_state()

@router.post("/player/error/dismiss")
def player_dismiss_error():
    return player_engine.clear_playback_error()

@router.post("/player/play")
async def player_play(req: PlayRequest):
    return await player_engine.play_track(req.model_dump(), req.queue)

@router.post("/player/pause")
async def player_pause():
    return await player_engine.pause()

@router.post("/player/resume")
async def player_resume():
    return await player_engine.resume()

@router.post("/player/stop")
async def player_stop():
    return await player_engine.stop_playback()

@router.post("/player/next")
async def player_next():
    return await player_engine.next_track()

@router.post("/player/queue")
def player_add_queue(req: QueueRequest):
    try:
        return player_engine.add_to_queue(req.model_dump())
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

@router.post("/player/queue/next")
def player_play_next(req: QueueRequest):
    try:
        return player_engine.add_to_queue(req.model_dump(), play_next=True)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

@router.post("/player/queue/batch")
def player_add_batch_queue(req: BatchQueueRequest, play_next: bool = Query(False)):
    try:
        return player_engine.add_tracks_to_queue(req.tracks, play_next=play_next)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

@router.put("/player/queue")
def player_replace_queue(req: QueueUpdateRequest):
    try:
        return player_engine.replace_queue(req.queue)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

@router.post("/player/prev")
async def player_prev():
    return await player_engine.prev_track()

@router.post("/player/seek")
async def player_seek(req: SeekRequest):
    return await player_engine.seek(req.seconds)

@router.get("/airplay/devices")
def list_airplay_devices():
    return player_engine.get_state()["devices"]

@router.post("/airplay/devices/toggle")
def toggle_airplay_device(req: ToggleDeviceRequest):
    return player_engine.toggle_device(req.deviceId, req.selected)

@router.post("/airplay/devices/hide")
def hide_airplay_device(req: HideDeviceRequest):
    return player_engine.set_device_hidden(req.deviceId, req.hidden)

@router.post("/airplay/volume/device")
def set_device_volume(req: DeviceVolumeRequest):
    return player_engine.set_device_volume(req.deviceId, req.volume)

@router.post("/airplay/sync-offset/device")
def set_device_sync_offset(req: DeviceSyncOffsetRequest):
    return player_engine.set_device_sync_offset(req.deviceId, req.offsetMs)

@router.post("/airplay/volume/master")
def set_master_volume(req: MasterVolumeRequest):
    return player_engine.set_master_volume(req.volume, req.deviceVolumes)
