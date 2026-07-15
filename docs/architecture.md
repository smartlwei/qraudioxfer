# Architecture

Overview

The tool is a single-page, client-side web app (HTML + JavaScript) intended to run in a browser on both sender and receiver devices. It uses two parallel channels:
- Visual: QR code sequences displayed on-screen and read by the receiver camera.
- Acoustic: audio modulation sent by the sender and decoded by the receiver microphone; audio is primarily used for higher-throughput bulk data and as the feedback channel.

Major components
- UI layer: single-page interface with modes for Sender and Receiver, configuration presets, and a point-matrix progress view.
- Encoder/Decoder: chunking, header packing, Base64 (for QR) and compact binary (for audio), checksum calculation.
- QR generation & scan: `qrcode` (generator) on sender and `jsQR` (decoder) on receiver.
- Audio modem: WebAudio-based modulator/demodulator (FSK/AFSK/Chirp or library integration).
- Persistence: receiver `.partial` checkpoints containing bitmap of received chunks for resume.

Data flow
1. Sender computes file metadata (filename, size, hash, chunkSize, totalChunks) and transmits a metadata handshake.
2. Receiver acknowledges handshake and may send a resume/missing-list via audio.
3. Sender schedules chunk transmission across channels (parallel QR + audio). Each chunk carries a header and payload.
4. Receiver decodes chunks, validates checksums, updates the grid UI and periodically emits small audio ACK/NACK messages for confirmed chunks.
5. Sender receives feedback and retransmits missing chunks or parity blocks.

Why this structure
- Combining QR + audio provides redundancy and throughput: QR is robust but slow; audio is faster but can be noisy. Parallel channels increase effective throughput and resilience.
