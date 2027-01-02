# 光渡 · QR Audio Xfer

[Open the app](https://smartlwei.github.io/qraudioxfer/) · [中文说明](README_zh.md)

Open the page on both devices. Choose Send on one device and select a small file. Choose Receive on the other, allow camera access and scan the entire QR code. Save after verification, then stop playback manually.

The app works without a network once both pages have loaded. QR-only mode requires no microphone. Files are never uploaded. Anyone who can record the codes or tones can read the file. SHA-256 checks integrity, not sender identity. Only open trusted files.

## Development

Serve with `python3 -m http.server 8000 --directory pages` and open http://localhost:8000/. Use HTTPS for remote devices. Run `node tests/transfer.mjs && node tests/dashboard.mjs && node tests/preview.mjs && node tests/audio.mjs` with Node 24. Pushes to main deploy pages/ through GitHub Actions.

- pages/index.html and style.css provide the UI. app.js controls camera, playback and downloads.
- pages/transfer.js encodes Q3 frames as pipe-separated version:blockSize:sessionId, Base64 SHA-256, byte length, Base64 UTF-8 filename, zero-based playback sequence (modulo frame count gives the file index) and Base64 payload. Each frame carries 120, 240 (default), 360, 480, 720, 960, 1200, 1400 or 1800 bytes at most. Empty files use one frame. The receiver collects unique frames for one file in memory and verifies the complete payload.
- pages/vendor contains qrcode-generator 1.4.4 and jsQR 1.4.0 with licenses.

Limit 100 MiB. Standard playback targets 350 ms/frame. The receiving browser checkpoints incomplete files in IndexedDB. The historical docs describe the retired v1 prototype, including the retired audio modem and checkpoint format.

The sender test center includes deterministic text fixtures plus the original GIF and PDF from samples/. The receiver also accepts Q2 with limited statistics. The first cycle starts at the first decoded frame. Repeated scans of a stationary frame are ignored.

## Benchmark files

Send → Test center includes seven fixtures from 1 KiB to 100 MiB. The selected fixture loads on demand from Pages, then decompresses and verifies locally. Load the desired fixture before disconnecting. All samples are transferable. ZIP files can be searched and browsed locally. Run `node tests/court.mjs --export` to verify and export the complete set and SHA256SUMS into court-samples/. Files use format-specific padding to meet exact sizes. See README_zh.md for build instructions.

## Acoustic transfer (experimental)

Choose Sound on both devices, start the microphone receiver and play the 49-byte demo through a nearby speaker at low volume. Dual mode also scans QR codes and merges verified frames by file and index. Both modes use 120-byte blocks. Each channel independently repeats the file until stopped. No return channel is used.

The A1 modem uses 16 tones from 1 to 4 kHz at 15 ms per symbol. A 16-symbol preamble precedes the packet length and its complement, then the binary Q3 fields and CRC32. The AudioWorklet forwards mono PCM for sample-clock synchronization and Goertzel detection. Invalid packets are discarded. The same full-file SHA-256 check gates preview and saving for all modes.

## Cooperative mode (experimental)

Choose 扫码协同 on both devices. The sender displays Q4 QR frames and listens for audible feedback. The receiver scans and plays receipts through its speaker. Use a single receiver per session. Each QR contains 1–15 contiguous 120-byte blocks. A 96-block sliding window advances only on acknowledgments. Each 34-byte feedback packet carries session and receiver IDs, report sequence, cumulative position, a 96-bit selective bitmap, requested capacity, completion flag and CRC32. The sender ignores stale reports and locks to the first responding peer. This is not authentication. Completion requires a receiver report after file verification. Run `node tests/window.mjs` and `node tests/dashboard.mjs` to simulate losses and exercise both endpoints.

## Adaptive audio and recovery

The 声波协同 mode sends Q5 packets of 60–240 bytes, leaving a quiet interval for each receipt. The shared feedback protocol supports explicit resume reports. Each local checkpoint transaction stores changed pages (128 blocks each), presence bits, a checksum per page and receiver identity. Matching uses full SHA-256, size and block length. Stored fragments are unencrypted. Active checks remove entries older than seven days. Restart both roles with the same file and block size after closing the sender. Verification still requires the full SHA-256.

Run `node --import fake-indexeddb/auto tests/resume.mjs` for the persistence tests with fake-indexeddb 6 installed as a test-only dependency. The website does not require npm. The BLE adapter is disabled in pages/transports.js pending a browser advertising API or a native bridge.
