# Copilot / AI Agent Instructions — qraudioxfer

Overview
- This repository is a static documentation and browser prototype project for a QR + audio air-gap file transfer design.
- Key files are `README.md`, `qr_file_transfer.html`, `docs/`, and `pages/`.
- There is no compiled backend; edits should stay focused on docs, HTML/JS prototype logic, and GitHub Pages site structure.

Discovery checklist
- Verify the project entry files:
  - `README.md` at root
  - `qr_file_transfer.html` prototype page
  - `docs/*.md` documentation source
  - `pages/` generated static site files for GitHub Pages
- No `package.json`, `go.mod`, or other language manifest exists in this repository.

Build & run guidance
- The site is static. Use a simple local server for testing:
  - `python3 -m http.server 8000`
  - open `http://localhost:8000/qr_file_transfer.html` or `pages/index.html`
- There is no build step required unless adding external JS packages; prefer CDN imports for the prototype.

Repository-specific conventions
- Docs live in `docs/` as markdown and are mirrored into `pages/docs/` as plain HTML for GitHub Pages.
- The prototype is self-contained in `qr_file_transfer.html` and copied into `pages/qr_file_transfer.html` for publishing.
- Keep `pages/` paths site-relative and avoid hardcoded absolute root links.

Cross-component notes
- `pages/index.html` is the GitHub Pages landing page; it must link to `pages/README.html`, `pages/docs/`, and `pages/qr_file_transfer.html`.
- Updates to `docs/*.md` should be reflected in the corresponding `pages/docs/*.html` pages if the site is intended for publication.

If uncertain
- Ask the user for whether the current repo should remain static only, or if they want a more robust build pipeline.
- Confirm whether `pages/` should be treated as generated output or hand-maintained site content before making sweeping changes.

Edit & PR rules
- Keep changes minimal and documentation-focused.
- For HTML/JS prototype edits, verify behavior in a browser and ensure the page remains loadable from `pages/qr_file_transfer.html`.
- For docs changes, preserve Markdown readability and update both source docs and static page copies if needed.
