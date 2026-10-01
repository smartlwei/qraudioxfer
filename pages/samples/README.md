# Small transfer samples

Choose an entry under **或选择内置示例** in the sender panel, then click
**使用此示例**. The app reads the local asset, checks its size and SHA-256,
and uses the same file preparation path as the local file picker.

- `hello-miku.txt`: original UTF-8 smoke test, dedicated to CC0 by this project.
- `rfc1149.txt`: unmodified RFC Editor download, D. Waitzman's 1990 avian-carrier protocol; the document permits unlimited distribution.
- `test-document.pdf`: unmodified W3C Dummy PDF. Copyright © 2007 World Wide Web Consortium. Source: https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf . License: https://www.w3.org/copyright/document-license-2023/ .
- `hatsune-miku.svg`: shadok's illustration, downloaded unchanged from Wikimedia Commons (CC BY 3.0 as identified on the file page). Source: https://commons.wikimedia.org/wiki/File:Hatsune_Miku.svg . License: https://creativecommons.org/licenses/by/3.0/ .
- `loading.gif`: Ajaxload's public-domain spinner from Wikimedia Commons, unchanged apart from filename.
- `flower.webm`: unchanged MDN CC0 video. This tests transfer of a complete media file; it does not add live streaming or HLS/DASH support.

Full per-file source URLs, authors and licenses are in `manifest.json` and
the browser-friendly `index.html` catalog. Downloads were retrieved on 2026-09-29.
The original CC0 license supplied by MDN is included as `LICENSE-CC0.txt`.
Keep the source and attribution records alongside redistributed samples.

## Maintenance

Edit assets and `manifest.json` here, then run from the repository root:

```sh
python3 scripts/sync-samples.py
```

This refreshes `catalog.js` (actual sizes and SHA-256 hashes), copies `samples/`
into `pages/samples/`, and mirrors `qr_file_transfer.html` into `pages/`.
Each sample is limited to 1 MiB. No package manager or build dependencies are needed.
Both entry points use relative URLs, including when deployed below a GitHub Pages repository path.

Serve over localhost or HTTPS: opening the HTML directly with `file://` cannot
fetch these samples. The existing QR libraries still load from a CDN, so this
does not yet make the whole app ready for a first launch without network access.
