# 光渡 · QR Audio Xfer

[Open the app](https://smartlwei.github.io/qraudioxfer/) · [中文说明](README_zh.md)

Open the page on both devices. Choose Send on one device and select a small file. Choose Receive on the other, allow camera access and scan the entire QR code. Save after verification, then stop playback manually.

The app works without a network once both pages have loaded. No file upload, microphone or third-party CDN is required. Anyone who can record the codes can read the file. SHA-256 checks integrity, not sender identity. Only open trusted files.

## Development

Serve with `python3 -m http.server 8000 --directory pages` and open http://localhost:8000/. Use HTTPS for remote devices. Run `node tests/transfer.mjs && node tests/dashboard.mjs && node tests/preview.mjs` with Node 24. Pushes to main deploy pages/ through GitHub Actions.

- pages/index.html and style.css provide the UI. app.js controls camera, playback and downloads.
- pages/transfer.js encodes Q3 frames as pipe-separated version:blockSize:sessionId, Base64 SHA-256, byte length, Base64 UTF-8 filename, zero-based playback sequence (modulo frame count gives the file index) and Base64 payload. Each frame carries 120, 240 (default), 360, 480, 720, 960, 1200, 1400 or 1800 bytes at most. Empty files use one frame. The receiver collects unique frames for one file in memory and verifies the complete payload.
- pages/vendor contains qrcode-generator 1.4.4 and jsQR 1.4.0 with licenses.

Limit 100 MiB. Standard playback targets 350 ms/frame. Reloading clears progress. The historical docs describe the retired v1 prototype, including audio and checkpoint features that are absent from Q3.

The sender test center includes deterministic text fixtures plus the original GIF and PDF from samples/. The receiver also accepts Q2 with limited statistics. The first cycle starts at the first decoded frame. Repeated scans of a stationary frame are ignored.

## Benchmark files

Send → Test center includes seven fixtures from 1 KiB to 100 MiB. The selected fixture loads on demand from Pages, then decompresses and verifies locally. Load the desired fixture before disconnecting. All samples are transferable. ZIP files can be searched and browsed locally. Run `node tests/court.mjs --export` to verify and export the complete set and SHA256SUMS into court-samples/. Files use format-specific padding to meet exact sizes. See README_zh.md for build instructions.
