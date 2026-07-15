# Protocol

This file documents the transfer protocol: metadata, chunk header, feedback messages and presets.

Metadata (handshake)
- Sent at start: `fileId`, `filename`, `size`, `hash` (SHA-256), `chunkSize`, `totalChunks`, `version`, `timestamp`.
- Encoded as JSON and transmitted over QR and short audio burst.

Chunk header (per chunk)
- Fields: `fileId`, `index`, `offset`, `size`, `checksum` (CRC32).
- Payload: raw bytes. When embedded in QR it should be Base64-encoded.

Feedback messages (receiver → sender)
- Compact list or ranges of missing indexes or ACK list.
- Encoded (compressed) then transmitted as a short audio burst (Base64 or binary modulation).

Redundancy
- Optional use of Fountain (RaptorQ) or Reed-Solomon parity blocks to reduce retransmits.

Presets (affect chunk size, QR density, audio bitrate)
- `poor`: small chunks, high redundancy, low audio bitrate.
- `medium`: balanced defaults.
- `good`: large chunks, low redundancy, high audio bitrate.

Partial checkpoint (.partial)
- Receiver saves: `fileId`, `filename`, `size`, `chunkSize`, `totalChunks`, and an array/bitmap of received chunk indexes.
- At handshake, receiver may load `.partial` and send the missing-list to resume.
