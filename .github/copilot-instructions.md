<!-- Draft: tailor this after pointing to the repo's entry files -->
# Copilot / AI Agent Instructions — qraudioxfer

Overview
- Repo currently has no source files checked in. This file is a discovery-first checklist and working template for AI contributors.

Discovery checklist (run before edits)
- Check for `README.md`, `Makefile`, `scripts/`, `package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `CMakeLists.txt`, `Dockerfile`, and `.github/workflows/`.
- Identify main entrypoints: look for `cmd/`, `src/`, `app/`, `server/`, or `main.*` files.

Architecture guidance
- If `cmd/<name>/` exists, treat each as a separate binary. Prefer changes in `pkg/` or `internal/` for shared logic.
- If `api/` or `server/` exist alongside `frontend/`, expect clear API contracts—look for openapi/swagger, proto files, or HTTP handlers.

Build & test commands (how to infer)
- Prefer repository scripts (`Makefile`, `scripts/`). Otherwise infer from language:
  - Node: use `npm`/`yarn` scripts in `package.json`.
  - Python: use `pytest` and `requirements.txt`/`pyproject.toml`.
  - Go: `go test ./...` and `go build ./...`.

Repository-specific conventions
- Mirror existing logging, config-loading, and error-handling patterns found in nearby files.
- Respect any CI steps in `.github/workflows/` — they indicate required environment, services, or secrets.

Integration points
- Look for external services in CI, `Dockerfile`, and dependency manifests; note API clients and SDKs used.

If uncertain
- Ask the user for the project's language, primary entrypoint, and canonical build/test commands. Do not change behavior until confirmed.

Edit & PR rules
- Make minimal, well-tested changes; include verification steps in PRs when integration tests are not available.

Next steps for me
- Point me to the primary files (or push sources); I'll update this file with concrete commands and examples.
