# Protocol

This file documents the transfer protocol: metadata, chunk header, feedback messages and presets.

Metadata (handshake)
- Sent at start: `fileId`, `filename`, `size`, `hash` (SHA-256), `chunkSize`, `totalChunks`, `version`, `timestamp`.
- `fileId` is the first 24 hexadecimal characters of the SHA-256 hash. Receivers reject malformed metadata and verify the complete SHA-256 before saving.
- Encoded as JSON and transmitted over QR and short audio burst.

Chunk header (per chunk)
- Fields: `fileId`, `index`, `offset`, `size`, `checksum` (CRC32).
- Payload: raw bytes. When embedded in QR it should be Base64-encoded.

Feedback messages (receiver → sender)
- Missing indexes are encoded as inclusive ranges in `missingRanges`, for example `[[0, 3], [8, 8]]`. Version 1 receivers also accept the earlier `missing` array for compatibility.
- Encoded (compressed) then transmitted as a short audio burst (Base64 or binary modulation).

Redundancy
- Optional use of Fountain (RaptorQ) or Reed-Solomon parity blocks to reduce retransmits.

Presets (affect chunk size, QR density, audio bitrate)
- `poor`: small chunks, high redundancy, low audio bitrate.
- `medium`: balanced defaults.
- `good`: large chunks, low redundancy, high audio bitrate.

Partial checkpoint (.partial)
- Receiver saves the validated metadata and Base64-encoded received chunks. A checkpoint is resumed only when its `fileId` and SHA-256 match the new handshake.
- At handshake, receiver may load `.partial` and send the missing-list to resume.
