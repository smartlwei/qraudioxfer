# qraudioxfer — QR+Audio Hybrid File Transfer

This repository contains a browser-based, air-gap file transfer design that combines visual QR sequences and acoustic audio modulation to move files between nearby devices without network services.

See the `docs/` directory for detailed design, protocol, usage and developer notes.

## Quick start

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd qraudioxfer
```

### 2. Start the local prototype

Run a simple static server from the repository root:

```bash
python3 -m http.server 8000
```

Then open:

- Desktop or laptop: `http://localhost:8000/qr_file_transfer.html`
- Phone or another device: use the HTTPS GitHub Pages site (or a local HTTPS server). Plain HTTP on a LAN IP does not provide the secure context needed for camera/microphone access.

### 3. Use the workflow

1. Open the prototype page on both devices.
2. On the sender device, choose a file and start the handshake.
3. On the receiver device, allow camera and microphone access, accept the handshake, and begin scanning.
4. Keep the devices close and wait for the transfer to complete.
5. When the transfer finishes, save the reconstructed file on the receiver device.

The current prototype includes CRC32 chunk checks, final SHA-256 verification, compact missing-range feedback, and validated `.partial` resume files. The WebAudio FSK modem remains experimental and is intended for small-file testing.

### Built-in sample files

In the sender panel, choose a file under **或选择内置示例** and click **使用此示例**.
The samples include a tiny multilingual text, downloaded RFC text, PDF, Hatsune Miku image, animated GIF and WebM video. Sizes are shown before loading; start with the 121-byte text. Samples are checked against their recorded size and SHA-256 before use.

Open `samples/index.html` for previews, downloads and attribution. Assets live in `samples/`; run `python3 scripts/sync-samples.py` after changes to refresh the catalog and the GitHub Pages copy. Video is transferred as a complete file; live streaming is not implemented.

Quick links

- Docs: `docs/README.md`
- Architecture: `docs/architecture.md`
- Protocol: `docs/protocol.md`
- Usage: `docs/usage.md`
- Chinese README: `README_zh.md`
- GitHub Pages site: `pages/index.html`
- Prototype page: `qr_file_transfer.html`

Notes
- This project focuses on local, client-side implementations (single-page HTML + JS) and is intended for experimentation and authorized use only.
