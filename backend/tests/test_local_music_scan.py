import os
import time
from unittest.mock import patch

from app.services.local_music import LocalMusicService


def _make_dummy_mp3(path: str, payload: bytes = b"dummy-audio"):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(payload)


def test_incremental_and_folder_scan(tmp_path):
    music_dir = tmp_path / "music"
    data_dir = tmp_path / "data"
    a1_t1 = music_dir / "ArtistA" / "Album1" / "01 - One.mp3"
    a1_t2 = music_dir / "ArtistA" / "Album1" / "02 - Two.mp3"
    a2_t1 = music_dir / "ArtistB" / "Album2" / "01 - Three.mp3"
    _make_dummy_mp3(str(a1_t1), b"aaa")
    _make_dummy_mp3(str(a1_t2), b"bbb")
    _make_dummy_mp3(str(a2_t1), b"ccc")

    svc = LocalMusicService(music_dir=str(music_dir), data_dir=str(data_dir))

    # 1. Cold full scan parses all 3 tracks
    res1 = svc.scan_library()
    assert res1["status"] == "success"
    assert res1["tracks_scanned"] == 3
    assert res1["tracks_parsed"] == 3
    assert res1["tracks_skipped"] == 0

    # 2. Immediate re-scan skips all 3 unchanged files without calling _extract_metadata
    with patch.object(svc, "_extract_metadata", wraps=svc._extract_metadata) as spy:
        res2 = svc.scan_library()
        assert res2["status"] == "success"
        assert res2["tracks_scanned"] == 3
        assert res2["tracks_parsed"] == 0
        assert res2["tracks_skipped"] == 3
        assert spy.call_count == 0

    # 3. Modifying one file re-parses ONLY that 1 file
    _make_dummy_mp3(str(a1_t2), b"bbb-updated-longer")
    os.utime(str(a1_t2), (time.time() + 5, time.time() + 5))
    res3 = svc.scan_library()
    assert res3["tracks_parsed"] == 1
    assert res3["tracks_skipped"] == 2

    # 4. force=True re-parses all 3 files
    res4 = svc.scan_library(force=True)
    assert res4["tracks_parsed"] == 3
    assert res4["tracks_skipped"] == 0

    # 5. Single-folder scan prunes deleted track inside Album1 without touching Album2
    os.remove(str(a1_t2))
    res5 = svc.scan_library(folder="ArtistA/Album1")
    assert res5["status"] == "success"
    assert res5["tracks_scanned"] == 1
    assert svc._total_tracks == 2  # a1_t1 + a2_t1 remain

    # 6. Path traversal outside music_dir is rejected
    res_bad = svc.scan_library(folder="../../etc")
    assert res_bad["status"] == "invalid_folder"


def test_cross_process_scan_lock_prevents_concurrent_scan(tmp_path):
    import fcntl

    music_dir = tmp_path / "music"
    data_dir = tmp_path / "data"
    music_dir.mkdir(parents=True)
    data_dir.mkdir(parents=True)

    svc = LocalMusicService(music_dir=str(music_dir), data_dir=str(data_dir))
    lock_path = data_dir / ".local_music_scan.lock"
    with open(lock_path, "w") as held_lock:
        fcntl.flock(held_lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            res = svc.scan_library()
            assert res["status"] == "already_scanning"
        finally:
            fcntl.flock(held_lock.fileno(), fcntl.LOCK_UN)
