# Overleaf Annotator

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)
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
- **Side-by-Side PDF Version Diff**:
  - **Local `pdfjs-dist` Vector Rendering & Selectable Text**: Crisp vector PDF panes with native text selection, synchronized scrolling, and smooth **`Ctrl/Cmd + Wheel` zoom** that preserves your reading anchor.
  - **Layout-Aware Diff Engine**: Automatically detects **single-column and two-column papers** (e.g. NeurIPS / ICLR / arXiv `article` vs. ACL / IEEE) and adaptively filters venue review line numbers and corner/centered page numbers with zero false positives.
  - **Visual Hints & TeX Unified Diff**: Highlights non-text figure/equation/diagram changes alongside an Overleaf History **TeX Unified Diff** tab.
  - **In-Diff Review Workflow**: Select text or smart-drag boxes directly on `BASE` / `HEAD` pages with a **draggable, pinnable Composer** and **`Ctrl+V` screenshot paste**.
- **Deterministic Page Hashing & Version-Aware Comments**: Computes deterministic per-page PDF hashes (`ph1:`), automatically relocates comments across recompiles (ignoring ACL / NeurIPS / ICLR margin line numbers), and preserves outdated pins as dashed boxes with one-click **`View in Diff`**.
- **Isolation / Blind Review Mode**: Supports blind-review comment isolation, author-only **private drafts**, and CLI `--mine` scoping across `pull`, `list`, and `resolve`.
- **Built-in Interactive Demo Route**: Zero-login static sandbox served at **`/_annotator/demo`** (e.g. `https://overleaf.example.com/_annotator/demo`) for trying PDF Version Diff, TeX Diff, and in-diff annotations locally with zero database writes.
- **Zero-Friction Review UX**:
  - **Draggable & Pinnable Composer**: Pin position for the session; subsequent selections update in-place preserving drafts and stay ready after submit.
  - **Collapsible Follow-Up Replies**: Zero extra clutter when empty; hover any card to reply inline (included in `ETag/304` sync, JSON export, and `inbox.md`).
  - **Nested Box Safety & Quick Hide (`👁`)**: Dragging `>= 6px` passes through old boxes, small boxes stay on top, hover spotlights the target, nearby tags auto-relocate, and one click in the drawer header hides/shows all canvas boxes for clean PDF reading.
  - **Zero-Reflow Floating Drawer & Bilingual UI (`EN / 中`)**: Overlay drawer never squeezes Overleaf's 3-pane layout; auto-detects `en`/`zh` with an instant header toggle, 5s soft-delete `Undo`, CJK IME-safe, and automatic version tracking after recompile.
  - **Cloudflare-Tunnel-Friendly Auto-Sync**: Revision-based `ETag` / `If-None-Match` (`304 Not Modified`, supports `W/` weak ETags) with 5s visibility polling + `focus` sync.
- **Zero Webpack Rebuild & Strict Security**: 2-line Pug nonce injection (`strict-dynamic` CSP safe), same-origin Overleaf Cookie auth for web UI, salted-hashed scoped Bearer tokens for CLI (`401/403` everywhere including assets). Overleaf `readOnly` collaborators (and tokens created by them) can read comments/assets (`GET`) but are strictly blocked from mutations (`403 Read-only access`).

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

[`cli/ol_comments.py`](cli/ol_comments.py) uses **Python 3.10+ stdlib only** (Linux/macOS/Windows) and installs cleanly via `pip` or `uv`:

```bash
pip install ./cli
# or: uv tool install "git+https://github.com/Kalopers/overleaf-annotator.git#subdirectory=cli"
```

Generate a personal CLI Token inside Overleaf's **Comments** drawer (or reuse an existing `overleaf-sync` `.olauth` file via `--auth-file`), then bind your workspace once:

```bash
# Bind once with token (keep --out outside any Overleaf sync directory)
ol-comments init --url https://overleaf.example.com --token olc_xxxx --out ../ol-comments-inbox
# Or reuse overleaf-sync .olauth (reads server + cookies automatically)
ol-comments init --auth-file ~/.olauth --out ../ol-comments-inbox

# Pull inbox.md + inbox.json + HD crops/ + context/ + refs/ (--copy copies AI prompt; --mine scopes to your own comments)
ol-comments pull --copy

# Resolve after fixing & syncing (open browser tabs auto-sync within seconds)
ol-comments resolve c01 c02 --note "Updated Figure 1 font size and tightened Intro"
```

- **Interactive Demo Sandbox**: Once deployed, open `https://overleaf.example.com/_annotator/demo` (no login required) to explore side-by-side PDF Diff, Visual Hints, TeX Diff, and browser-local comments without touching your database.

- **Ready-to-use Agent Skill**: Copy [`skills/overleaf-annotator/SKILL.md`](skills/overleaf-annotator/SKILL.md) into your Antigravity / Claude Code / Cursor skills folder for an automated `ols -r` → `ol-comments pull` → inspect images → edit → `ol-comments resolve` loop.
- **Decoupled `overleaf-sync` (`ols`) plugin mode**: `ols-comments` automatically consumes `OLS_SERVER_URL`, `OLS_PROJECT_ID`, `OLS_PROJECT_NAME`, `OLS_LOCAL_PATH` (output placed outside the sync folder), and `OLS_AUTH_FILE` (supports API tokens and `overleaf-sync` `.olauth` JSON) with zero `.ol-comments.json` required.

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

MIT + NO CLAUDE License (`MITNC-1.0` / `LicenseRef-MITNC-1.0`) © 2026 Overleaf Annotator Contributors — MIT-style permissive license for everyone except Anthropic, PBC and its affiliates. See [LICENSE](LICENSE).
