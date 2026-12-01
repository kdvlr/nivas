from pathlib import Path
from app.services import derivatives


def test_build_playback_cmd_live_clip_uses_30fps_main_profile_silent():
    cmd = derivatives._build_playback_cmd(
        "/usr/bin/ffmpeg", Path("/photos/IMG_1.MOV"), Path("/tmp/out.mp4"), is_live_clip=True
    )
    joined = " ".join(cmd)
    assert "fps=30" in joined
    assert f"min({derivatives.LIVE_MAX_EDGE},iw)" in joined
    assert "-profile:v main" in joined
    assert "-level 3.1" in joined
    assert "-an" in cmd
    assert "-c:a" not in cmd


def test_build_playback_cmd_long_video_keeps_audio_and_30fps():
    cmd = derivatives._build_playback_cmd(
        "/usr/bin/ffmpeg", Path("/photos/clip.mp4"), Path("/tmp/out.mp4"), is_live_clip=False
    )
    joined = " ".join(cmd)
    assert "fps=30" in joined
    assert f"min({derivatives.MAX_W},iw)" in joined
    assert "-profile:v main" in joined
    assert "-level 3.1" in joined
    assert "-c:a" in cmd
    assert "-an" not in cmd


def test_playback_key_includes_profile_tag(tmp_path):
    p = tmp_path / "sample.mov"
    p.write_bytes(b"1234")
    k1 = derivatives._key(p, "playback")
    k2 = derivatives._key(p, "poster")
    assert k1 != k2
