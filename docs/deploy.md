# Deployment

This repository publishes GitHub Pages from the `pages/` directory.

## Local preview

Serve the repo root locally to preview the prototype and docs in a browser:

```bash
python3 -m http.server 8000
```

Then open:

- `http://localhost:8000/qr_file_transfer.html`
- `http://localhost:8000/pages/index.html`

## GitHub Pages

The `pages/` folder contains the generated site content for GitHub Pages.

Key files:

- `pages/index.html` — landing page
- `pages/README.html` — root README site copy
- `pages/docs/README.html` — docs overview
- `pages/docs/architecture.html` — architecture page
- `pages/docs/protocol.html` — protocol page
- `pages/docs/usage.html` — usage page
- `pages/qr_file_transfer.html` — prototype UI page copy

If the repository is configured to publish from the `pages/` folder, these files will be served automatically.

## Notes

- Keep `pages/` paths site-relative and avoid absolute root links like `/README.md`.
- When updating markdown docs in `docs/`, also update the corresponding HTML files in `pages/docs/`.
- The prototype file `qr_file_transfer.html` is copied into `pages/qr_file_transfer.html` for publication.
