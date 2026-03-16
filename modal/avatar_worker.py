"""Modal worker for low-latency chunked avatar clips.

This worker creates a short MP4 per turn using:
- static executive image
- free offline TTS via espeak-ng

It returns a `clip_data_url` (data:video/mp4;base64,...) so the web app can
render immediately without additional storage plumbing.
"""

from __future__ import annotations

import base64
import os
import subprocess
import tempfile
from pathlib import Path

import modal
import requests
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

APP_NAME = "highstakes-avatar-worker"

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "espeak-ng")
    .pip_install("fastapi[standard]==0.116.1", "pydantic==2.11.7", "requests==2.32.5")
)

app = modal.App(APP_NAME)
web_app = FastAPI(title="Highstakes Avatar Worker")


class TurnPayload(BaseModel):
    text: str = Field(min_length=2, max_length=380)
    image_url: str = Field(min_length=5)
    voice: str | None = None


def _assert_auth_header(authorization: str | None) -> None:
    required = os.environ.get("MODAL_AVATAR_TOKEN")
    if not required:
        return
    if authorization != f"Bearer {required}":
        raise HTTPException(status_code=401, detail="Unauthorized")


def _download_image(url: str, target: Path) -> None:
    response = requests.get(
        url,
        timeout=10,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
            )
        },
    )
    response.raise_for_status()
    target.write_bytes(response.content)


def _run_espeak(text: str, audio_path: Path) -> None:
    subprocess.run(
        ["espeak-ng", "-w", str(audio_path), text],
        check=True,
        capture_output=True,
        text=True,
    )


def _render_clip(image_path: Path, audio_path: Path, video_path: Path) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loop",
            "1",
            "-i",
            str(image_path),
            "-i",
            str(audio_path),
            "-c:v",
            "libx264",
            "-tune",
            "stillimage",
            "-c:a",
            "aac",
            "-pix_fmt",
            "yuv420p",
            "-shortest",
            str(video_path),
        ],
        check=True,
        capture_output=True,
        text=True,
    )


def _as_data_url(video_path: Path) -> str:
    payload = base64.b64encode(video_path.read_bytes()).decode("ascii")
    return f"data:video/mp4;base64,{payload}"


@web_app.post("/generate")
def generate_clip(payload: TurnPayload, authorization: str | None = Header(default=None)):
    _assert_auth_header(authorization)

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        image_path = tmp / "input-image.jpg"
        audio_path = tmp / "speech.wav"
        video_path = tmp / "clip.mp4"

        _download_image(payload.image_url, image_path)
        _run_espeak(payload.text, audio_path)
        _render_clip(image_path, audio_path, video_path)

        return {
            "clip_data_url": _as_data_url(video_path),
            "duration_ms": int(payload.text.count(" ") * 210 + 1200),
        }


@app.function(image=image, timeout=120, min_containers=1, max_containers=3)
@modal.concurrent(max_inputs=6)
@modal.asgi_app()
def api():
    return web_app
