# QR+Audio Hybrid File Transfer — Documentation

This document describes the hybrid QR (visual) + audio (acoustic) air-gap file transfer design discussed interactively. It summarizes the architecture, protocols, usage, configuration presets, partial-resume workflow, developer notes and limitations. Save this file as `docs/README.md` in the repository.

## Overview

A single-page, browser-only tool transfers files between two nearby devices without network/cloud services by combining two channels:
- Visual channel: sequence of QR codes displayed on the sender's screen and read by the receiver's camera.
- Acoustic channel: modulated audio signals played by the sender and decoded by the receiver's microphone; the receiver uses audio to send lightweight feedback (ACK/NACK/missing-list) back to the sender.

This hybrid design uses parallel channels to increase throughput and robustness: audio is used for higher-throughput bulk data and feedback, while QR provides a reliable visual fallback and metadata transport.

## Key Features

- Handshake (start signal): sender transmits metadata first (filename, size, MD5/SHA256 hash, chunk size, total chunks, protocol version).
- Chunking and metadata: file is split into numbered chunks; each chunk carries a compact header (file-id, total_chunks, index, offset, size, checksum).
- Dual channels: each chunk is mapped to one or both channels. Channels run in parallel and are numbered consistently so chunks remain addressable.
- Feedback via audio: receiver reports missing chunk indexes or ACKs encoded into a compact audio message (Base64 or compact binary modulation).
- Partial/resume support: receiver may load a `.partial` (checkpoint) file and send a missing-list at handshake time; sender can resume from a specified byte or chunk index.
- Progress visualization: a grid (point-matrix) represents chunk status with color coding (white/blue/yellow/green/red/flashing for states).
- Environment presets: three configuration presets (poor / medium / good) adjust QR density, audio bitrate, chunk size and retry/timeout behavior.

## Protocol details

Metadata block (sent first):
```json
{
  "fileId": "<UUID or hash>",
  "filename": "example.bin",
  "size": 1234567,
  "hash": "<sha256>",
  "chunkSize": 256,
  "totalChunks": 4824,
  "version": 1
}
```

Chunk header (per chunk) contains at minimum:
- `fileId` — identifier for which transfer this chunk belongs to
- `index` — chunk index (0-based)
- `offset` — byte offset
- `size` — bytes in this chunk
- `checksum` — CRC32 or short checksum for quick validation

All chunk payloads are binary; for QR encoding they should be Base64-encoded to keep QR payloads text-friendly.

Feedback messages (receiver → sender) are compact lists of missing indexes (or ranges). The feedback message can be compressed and then encoded (Base64) and sent acoustically as a short burst.

Optional advanced redundancy: use Fountain/RaptorQ codes or Reed-Solomon parity blocks to tolerate random loss without explicit retransmission.

## UI / Interaction flow (high level)

1. Sender: select file → compute metadata (hash, totalChunks) → display metadata QR + (optionally) short audio metadata burst.
2. Receiver: start camera + microphone → parse metadata → (optional) load `.partial` and produce missing list → send missing list audio message (or user inputs starting byte) to request resume point.
3. Sender: receives missing list → begin parallel transfer. The scheduler assigns chunk i to a channel
   - Example assignment: even chunk indexes → audio, odd → QR; or dynamic assignment based on environment preset.
4. Receiver: decodes chunks as they arrive. After assembled chunk passes checksum, mark chunk as "yellow" (received-unconfirmed), then emit ACK audio to change to "green".
5. Periodically or at end, receiver computes full-file hash and if matching stores as final file; otherwise generates a final missing-list and repeats.

## Point-matrix progress visualization

- Grid layout size derived from `totalChunks` (e.g., 10×10 for 100 chunks, or dynamically chosen rows/cols).
- Colors and meanings:
  - White: not transmitted yet
  - Flashing (black/white): currently transmitting (active chunk)
  - Yellow: received but not ACK-confirmed
  - Green: received and ACK-confirmed
  - Red: corrupted / failed checksum — requires retransmit
  - Gray/Dim: skipped/ignored

The sender UI updates the grid as it receives audio feedback messages; the receiver UI updates locally as chunks decode.

## Environment presets (recommended defaults)

- `poor` (noisy / bright / mobile):
  - QR chunk payload: 80–120 bytes
  - Audio bitrate: 500–1000 bps
  - Chunk size: small (64–128 B)
  - Retry: aggressive, longer delays between frames

- `medium` (typical indoor):
  - QR chunk payload: 150–250 bytes
  - Audio bitrate: 1500–3000 bps
  - Chunk size: 200–512 B
  - Retry: moderate

- `good` (controlled lab):
  - QR chunk payload: 300–800 bytes (higher QR version)
  - Audio bitrate: 4000–8000 bps
  - Chunk size: 1–4 KB
  - Retry: light, higher throughput

These presets control QR version/EC level, visual frame rate, audio modulation parameters, and chunk scheduling strategy.

## Partial files and resume

Receiver can persist a `.partial` checkpoint containing:
- `fileId`, `filename`, `size`, `chunkSize`, `totalChunks`
- bitmap/array of received chunk indexes
- timestamp and transfer parameters

At handshake, receiver can load `.partial`, compute missing ranges, and emit a compact feedback message so the sender resumes only missing chunks.

## Implementation notes and libraries

- QR scanning: `jsQR` is a lightweight in-browser QR decoder; alternatives include `zxing` or `qr-scanner`.
- QR generation: `qrcode` (browser build) or `qrcodejs` for canvas/SVG generation.
- Audio modulation/demodulation: WebAudio API plus a small modulation library. For robust modulation consider `libquiet` or JS ports like `quiet-js` or using Chirp-style encoding. Custom simple FSK/AFSK can be implemented in JS.
- Hashing in browser: `crypto.subtle` (SHA-256) or `spark-md5` for MD5.
- Binary handling: use `Uint8Array` and `Blob` APIs for chunk blobs and final file assembly.

## Developer notes

- Keep all processing local (no network calls) to maintain air-gap characteristics.
- Make chunk headers compact binary for audio channel; Base64 for QR.
- Use a deterministic fileId (e.g., truncated SHA256 of filename+size+timestamp) to avoid collisions when multiple transfers run nearby.
- Logging: provide concise logs with timestamps and events (handshake, chunk received, checksum fail, feedback sent).
- Testing: begin with small text files to validate handshake → chunk → assemble cycle. Use `python -m http.server` for local hosting to enable mobile browsers to open the page quickly (if needed).

## Usage notes (quickstart)

1. Save the single-page tool as `qr_file_transfer.html` (or host it).
2. Open the page on the sending device (desktop) and on the receiving device (phone browser).
3. On the sender: choose file → set environment preset → click `Start handshake`.
4. On the receiver: open camera + microphone when requested, accept the metadata handshake, optionally load `.partial` to resume.
5. Transfer runs with parallel QR/audio; monitor the point-matrix for progress. If missing chunks detected, receiver sends a compact feedback audio burst. When transfer completes, use the `Save` button to download assembled file.

Commands for local testing (optional):

```bash
# host current directory on port 8000
python3 -m http.server 8000
# then open http://localhost:8000/qr_file_transfer.html on both devices (if both can access)
```

## Security and limitations

- This approach is intended for benign experimentation and legitimate recovery use-cases. Exfiltrating data from systems without authorization may violate policies or laws.
- Environmental factors (light, noise, camera angle, device quality) strongly affect reliability.
- Performance is limited by device CPU, camera frame rate, and microphone quality.

## Next steps (recommended)

- Implement a working single-file HTML prototype that includes:
  - real QR generation (`qrcode`), decoding (`jsQR`), audio modulation/demodulation, metadata handshake, partial persistence, and the point-matrix UI.
- Add robust Reed-Solomon or Fountain code support for high-loss environments.
- Provide an automated test page that simulates both sender and receiver in same browser tab for development and debugging.

## Deployment

- The repo publishes a GitHub Pages site from the `pages/` folder.
- Update both `docs/*.md` and `pages/docs/*.html` when changing documentation.
- Preview locally with `python3 -m http.server 8000`, then open `http://localhost:8000/pages/index.html`.

---

If you want, I can now:
- generate the fully functional `qr_file_transfer.html` implementing the above (real QR gen, audio modulation, feedback loop, partial resume), or
- create a developer checklist and sample unit/integration tests.

Tell me which next step you prefer.