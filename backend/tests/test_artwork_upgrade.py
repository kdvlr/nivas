import io
import os
import struct
from PIL import Image
from mutagen.id3 import ID3, TIT2, TALB, TPE1, APIC

from app.services.local_music import LocalMusicService


def _make_jpeg_bytes(width: int, height: int, color=(200, 40, 40)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color).save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def _make_minimal_mp3(path: str, title: str, album: str, artist: str, cover_bytes: bytes | None = None):
    # Minimal valid MPEG1 Layer3 frame (128kbps, 44.1kHz, 417 bytes)
    frame_header = bytes([0xFF, 0xFB, 0x90, 0x00])
    mp3_frame = frame_header + (b"\x00" * 413)
    with open(path, "wb") as f:
        f.write(mp3_frame * 4)
    tags = ID3()
    tags.add(TIT2(encoding=3, text=title))
    tags.add(TALB(encoding=3, text=album))
    tags.add(TPE1(encoding=3, text=artist))
    if cover_bytes:
        tags.add(APIC(encoding=3, mime="image/jpeg", type=3, desc="Cover", data=cover_bytes))
    tags.save(path)


def test_find_best_youtube_album_match():
    candidates = [
        {"title": "Kadhal Desam (Original Motion Picture Soundtrack)", "artist": "A. R. Rahman", "thumbnail": "https://lh3.googleusercontent.com/abc=w226-h226-l90-rj", "browseId": "MPREb_1"},
        {"title": "Some Unrelated Album", "artist": "Other Artist", "thumbnail": "https://lh3.googleusercontent.com/def=w226-h226-l90-rj", "browseId": "MPREb_2"},
    ]
    match = LocalMusicService._find_best_youtube_album_match("Kadhal Desam", "A.R. Rahman", candidates)
    assert match is not None
    assert match["browseId"] == "MPREb_1"
    assert LocalMusicService._upgrade_yt_thumbnail_url(match["thumbnail"]).endswith("=w1200-h1200-l90-rj")

    # Reject completely unrelated album
    no_match = LocalMusicService._find_best_youtube_album_match("Roja", "A.R. Rahman", candidates)
    assert no_match is None


def test_upgrade_album_artwork_updates_cache_folder_and_tracks(tmp_path):
    music_dir = tmp_path / "music"
    data_dir = tmp_path / "data"
    alb_dir = music_dir / "A.R. Rahman" / "Kadhal Desam"
    alb_dir.mkdir(parents=True)
    data_dir.mkdir(parents=True)

    low_res = _make_jpeg_bytes(400, 400, (10, 20, 30))
    hi_res = _make_jpeg_bytes(1200, 1200, (240, 180, 20))

    (alb_dir / "Folder.jpg").write_bytes(low_res)
    trk1 = str(alb_dir / "01 - Mustafa Mustafa.mp3")
    trk2 = str(alb_dir / "02 - Hello Doctor.mp3")
    _make_minimal_mp3(trk1, "Mustafa Mustafa", "Kadhal Desam", "A.R. Rahman", cover_bytes=low_res)
    _make_minimal_mp3(trk2, "Hello Doctor", "Kadhal Desam", "A.R. Rahman", cover_bytes=low_res)

    svc = LocalMusicService(music_dir=str(music_dir), data_dir=str(data_dir))
    svc.scan_library()

    albums = svc.get_albums()
    assert len(albums) == 1
    album_id = albums[0]["id"]

    search_calls = []

    def fake_search(query, filter_type=None):
        search_calls.append((query, filter_type))
        return [{
            "title": "Kadhal Desam (Original Motion Picture Soundtrack)",
            "artist": "A. R. Rahman",
            "browseId": "MPREb_kadhal",
            "thumbnail": "https://lh3.googleusercontent.com/kd=w226-h226-l90-rj",
        }]

    res = svc.upgrade_album_artwork_from_youtube(
        album_id,
        ytmusic_search_fn=fake_search,
        download_fn=lambda url: hi_res,
    )
    assert res is not None
    assert res["upgraded"] is True
    assert res["old_size"] == (400, 400)
    assert res["new_size"] == (1200, 1200)
    assert res["folder_updated"] is True
    assert res["tracks_updated"] == 2
    assert len(search_calls) == 1

    # Verify Nivas cache, Folder.jpg, and BOTH embedded tracks are now 1200x1200
    assert svc._get_image_dimensions(os.path.join(svc.artwork_cache_dir, f"{album_id}.jpg")) == (1200, 1200)
    assert svc._get_image_dimensions(str(alb_dir / "Folder.jpg")) == (1200, 1200)
    assert svc._get_image_dimensions(svc._extract_embedded_artwork_bytes(trk1)) == (1200, 1200)
    assert svc._get_image_dimensions(svc._extract_embedded_artwork_bytes(trk2)) == (1200, 1200)

    # Second call should skip without hitting YouTube again
    res2 = svc.upgrade_album_artwork_from_youtube(album_id, ytmusic_search_fn=fake_search, download_fn=lambda url: hi_res)
    assert res2["upgraded"] is False
    assert res2["reason"] == "upgraded"
    assert len(search_calls) == 1


def test_keeps_local_when_already_higher_resolution(tmp_path):
    music_dir = tmp_path / "music"
    data_dir = tmp_path / "data"
    alb_dir = music_dir / "Artist" / "HiRes Album"
    alb_dir.mkdir(parents=True)
    data_dir.mkdir(parents=True)

    local_big = _make_jpeg_bytes(1400, 1400, (50, 100, 150))
    yt_smaller = _make_jpeg_bytes(1200, 1200, (200, 200, 200))

    (alb_dir / "Folder.jpg").write_bytes(local_big)
    trk1 = str(alb_dir / "01 - Track.mp3")
    _make_minimal_mp3(trk1, "Track", "HiRes Album", "Artist", cover_bytes=local_big)

    svc = LocalMusicService(music_dir=str(music_dir), data_dir=str(data_dir))
    svc.scan_library()
    album_id = svc.get_albums()[0]["id"]

    res = svc.upgrade_album_artwork_from_youtube(
        album_id,
        ytmusic_search_fn=lambda q, f=None: [{
            "title": "HiRes Album",
            "artist": "Artist",
            "browseId": "MPREb_hi",
            "thumbnail": "https://lh3.googleusercontent.com/hi=w226-h226-l90-rj",
        }],
        download_fn=lambda url: yt_smaller,
    )
    assert res["upgraded"] is False
    assert res["reason"] == "kept_local"
    assert svc._get_image_dimensions(str(alb_dir / "Folder.jpg")) == (1400, 1400)
