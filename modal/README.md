# Modal Avatar Worker

This worker generates chunked avatar clips per executive turn using a static image + offline TTS.

## Why this setup

- Free/open tooling (`espeak-ng`, `ffmpeg`)
- Predictable latency and no paid avatar API lock-in
- Easy to swap for higher-fidelity talking-head models later

## Upgrade path (higher realism)

- Recommended: `SadTalker` (Apache-2.0) + neutral TTS model
- Avoid `Wav2Lip` for commercial usage planning because its upstream repo states non-commercial use

## Deploy

```bash
modal deploy modal/avatar_worker.py
```

After deploy, copy the HTTPS endpoint and set:

- `MODAL_AVATAR_ENDPOINT`
- `MODAL_AVATAR_TOKEN` (optional but recommended)

## API contract

`POST /generate`

Request:

```json
{
  "text": "Your pitch turn text",
  "image_url": "https://...",
  "voice": "neutral-executive"
}
```

Response:

```json
{
  "clip_data_url": "data:video/mp4;base64,...",
  "duration_ms": 2800
}
```

The web app auto-falls back to text + browser voice if this endpoint times out or fails.
