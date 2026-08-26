# Usage

Quickstart (local testing)

1. Save the single-page tool `qr_file_transfer.html` into the repository root or any web-accessible folder.
2. Serve the directory locally for easy access from phone and desktop (optional):

```bash
python3 -m http.server 8000
# Open http://localhost:8000/qr_file_transfer.html on both devices
```

Sender workflow
1. Open page in desktop browser.
2. Choose file → compute metadata → click `Start handshake`.
3. Optionally tune environment preset (poor/medium/good).
4. Sender waits for receiver resume/missing-list audio; then begins parallel QR/audio transmission.

Receiver workflow
1. Open page on phone browser.
2. Allow camera and microphone access.
3. Accept metadata handshake; optionally load existing `.partial` to resume.
4. Start scanning; monitor point-matrix for progress.
5. When complete, click `Save` to download the assembled file.

The receiver validates every chunk with CRC32 and validates the reconstructed file with SHA-256 before download. Use `Save partial` at any point after the handshake to create a resumable checkpoint.

Developer notes
- Use `jsQR` for decoding and `qrcode` for generation.
- For audio, WebAudio-based FSK/Chirp libraries are recommended; `quiet.js` / `libquiet` provide robust modulation.
- Test with small text files first and iterate environment presets.

Deployment notes
- The published GitHub Pages site uses the `pages/` folder. The landing page is `pages/index.html` and the prototype is available at `pages/qr_file_transfer.html`.
- For local testing, run:

```bash
python3 -m http.server 8000
# then open http://localhost:8000/qr_file_transfer.html or http://localhost:8000/pages/index.html
```

Limitations
- Environmental conditions (light, noise) affect reliability. Large files (>10MB) are slow; consider physical transfer.
- The built-in FSK modem is an experimental low-rate implementation. Audio packets are serialized to avoid overlapping tones; test with very small files before relying on acoustic bulk transfer.
