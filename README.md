# Overleaf Annotator

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Overleaf CE](https://img.shields.io/badge/Overleaf%20CE-6.3.4-47A141.svg)](https://github.com/overleaf/overleaf)
[![Python CLI](https://img.shields.io/badge/CLI-Python%203.10%2B%20stdlib-3776AB.svg)](cli/ol_comments.py)

**Visual-grounded review annotations for self-hosted Overleaf CE — built for human co-authors and local AI coding agents.**

**[简体中文](README.zh-CN.md)** · **[Existing Overleaf CE Integration Guide](docs/INTEGRATION.md)**

![Overleaf Annotator Floating Comments Drawer](docs/assets/hero-drawer.png)

## Highlights

- **4 Unified Anchors + Reference Images**:
  - **PDF Box (`pdf_region`)**: Drag directly on figures/margins in normal mode (or toggle forced box mode with `B`). Server upgrades low-zoom crops to **260 DPI lossless PNG** (`pypdfium2`, Apache-2.0/BSD) + **150 DPI red-boxed JPEG page context**.
  - **PDF Text (`pdf_text`)**: Select text naturally with automatic Overleaf SyncTeX reverse lookup (`main.tex:L19`, graceful fallback).
  - **Image File (`image_file`)**: Left-drag directly on `.png`/`.jpg`/`.webp` figures with paired `crop.png` + `context.jpg`.
  - **LaTeX Source (`tex_selection`)**: Select lines in CodeMirror 6 with file path, line range, and context.
  - **`Ctrl+V` Reference Images**: Paste reference screenshots directly into any comment (auto-resized `<= 1600px` JPEG).
- **Zero-Friction Review UX**:
  - **Draggable & Pinnable Composer**: Pin position for the session; subsequent selections update in-place preserving drafts and stay ready after submit.
  - **Nested Box Safety**: Dragging `>= 6px` passes through old boxes, small boxes stay on top, hover spotlights the target, and nearby corner tags auto-relocate.
  - **Zero-Reflow Floating Drawer**: Overlay drawer never squeezes Overleaf's 3-pane layout; 5s soft-delete `Undo`, CJK IME-safe, stale-build protection after recompile.
  - **Cloudflare-Tunnel-Friendly Auto-Sync**: Revision-based `ETag` / `If-None-Match` (`304 Not Modified`, supports `W/` weak ETags) with 5s visibility polling + `focus` sync.
- **Zero Webpack Rebuild & Strict Security**: 2-line Pug nonce injection (`strict-dynamic` CSP safe), same-origin Overleaf Cookie auth for web UI, salted-hashed scoped Bearer tokens for CLI (`401/403` everywhere including assets).

<table>
  <tr>
    <td><img src="docs/assets/composer-pinned.png" alt="Draggable and Pinned Composer" /></td>
    <td><img src="docs/assets/nested-boxes.png" alt="Nested Boxes with Spotlight and Corner Tag Avoidance" /></td>
  </tr>
  <tr>
    <td align="center"><em>Draggable &amp; pinned Composer with crop preview and Ctrl+V ref thumbnail</em></td>
    <td align="center"><em>Nested boxes: drag passthrough, inverse-area z-index, spotlight &amp; tag avoidance</em></td>
  </tr>
</table>

## Quick Start (Docker Compose)

> Already running Overleaf CE 6.x? See **[docs/INTEGRATION.md](docs/INTEGRATION.md)** to attach the sidecar + 2-line Pug patch without touching existing data.

```bash
git clone https://github.com/Kalopers/overleaf-annotator.git
cd overleaf-annotator
cp .env.example .env
docker compose up -d --build
```

Create your first admin account (keep `OVERLEAF_SECURE_COOKIE` commented out on plain `http://127.0.0.1`):

```bash
docker compose exec overleaf /bin/bash -ce "cd /overleaf/services/web && node modules/server-ce-scripts/scripts/create-user --admin --email=you@example.com"
```

## Local CLI & AI Coding Agent Loop

[`cli/ol_comments.py`](cli/ol_comments.py) uses **Python 3.10+ stdlib only** (Linux/macOS/Windows). Generate a personal CLI Token inside Overleaf's **Comments** drawer, then bind your paper workspace once:

```bash
# Bind once (keep --out outside any Overleaf sync directory)
ol-comments init --url https://overleaf.example.com --token olc_xxxx --out ../ol-comments-inbox

# Pull inbox.md + inbox.json + HD crops/ + context/ + refs/ for your AI coding agent
ol-comments pull

# Resolve after fixing & syncing (open browser tabs auto-sync within seconds)
ol-comments resolve c01 c02 --note "Updated Figure 1 font size and tightened Intro"
```

**Decoupled `overleaf-sync` (`ols`) plugin mode**: `cli/ols-comments` (and `ols-comments.bat`) automatically consumes `OLS_SERVER_URL`, `OLS_PROJECT_ID`, `OLS_PROJECT_NAME`, `OLS_LOCAL_PATH` (writes output safely outside the sync folder), and `OLS_AUTH_FILE` (supports both API token and Overleaf session cookies) with zero `.ol-comments.json` required.

## Architecture

```mermaid
flowchart LR
  UI["Overleaf IDE + overlay.js (CSP nonce)"] -- "Cookie /_annotator/*" --> Nginx["Overleaf Nginx (:80)"]
  Nginx -- "Proxy" --> Sidecar["FastAPI + SQLite + pypdfium2"]
  Sidecar -- "Auth & PDF fetch" --> Nginx
  CLI["ol-comments / ols-comments"] -- "Bearer Token / OLS Cookie" --> Nginx
  CLI -- "inbox.md + crops/ + context/" --> Agent["AI Coding Agent"]
```

## Acknowledgements

- The core idea and visual-grounded review experience (`File Comments` cards + local AI coding-agent handoff) was inspired by **Google Antigravity (AGY)**.
- Built on [Overleaf Community Edition](https://github.com/overleaf/overleaf) and [pypdfium2](https://github.com/pypdfium2-team/pypdfium2) (Apache-2.0 / BSD-3-Clause).

## License

MIT © 2026 Overleaf Annotator Contributors. See [LICENSE](LICENSE).
