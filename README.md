# Overleaf Annotator

[![Live PDF Diff Demo](https://img.shields.io/badge/Live_Demo-PDF_Version_Diff-2563eb)](https://kalopers.github.io/overleaf-annotator/)
[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)
[![Overleaf CE](https://img.shields.io/badge/Overleaf%20CE-6.3.4-47A141.svg)](https://github.com/overleaf/overleaf)
[![Python CLI](https://img.shields.io/badge/CLI-Python%203.10%2B%20stdlib-3776AB.svg)](cli/ol_comments.py)

**Visual review and side-by-side PDF Diff for self-hosted Overleaf CE — annotate figures, text, and LaTeX, compare any two builds visually, and hand off high-DPI crops straight to your local AI coding agent.**

**[✨ Try Live PDF Diff Demo](https://kalopers.github.io/overleaf-annotator/)** · **[简体中文](README.zh-CN.md)** · **[Add to Existing Overleaf CE](docs/INTEGRATION.md)**

![Overleaf Annotator inside Overleaf CE](docs/assets/hero-drawer.png)

---

## Side-by-Side PDF & TeX Version Diff

> **[✨ Launch the Interactive Demo →](https://kalopers.github.io/overleaf-annotator/)**
> Runs 100% in your browser — try highlighting text, dragging boxes on figures, toggling **Visual Hints** & **TeX History Diff**, and zooming with `Ctrl/Cmd + Scroll`.

![Side-by-Side PDF Version Diff with Visual Hints and Comments](docs/assets/pdf-diff-overview.png)

- **Compare any two PDF builds side-by-side**: Red/green word-level highlights render directly over crisp, selectable vector PDFs with synchronized scrolling and smooth **`Ctrl/Cmd + Scroll`** zoom that keeps your current paragraph in place.
- **Built for real academic templates**: Automatically detects **single-column and two-column papers** (NeurIPS, ICLR, ACL, IEEE, arXiv) and ignores shifting review line numbers and page numbers so you only see real edits.
- **Catch figure & LaTeX changes together**: Toggle **Visual Hints** to box modified plots, tables, and equations — or switch the side drawer to **TeX History Diff** to read the exact `.tex` changes alongside the compiled pages.
- **Comment directly inside the Diff**: Select text or drag a box on figures right on `BASE` / `HEAD` pages, paste reference screenshots with `Ctrl+V`, and review resolved vs. open threads by version.

![Side-by-Side PDF Diff with Overleaf TeX History Diff](docs/assets/pdf-diff-tex.png)

---

## Visual Review Inside Overleaf

- **Draw boxes on figures & margins**: Left-drag directly on plots, tables, or whitespace (press `B` to draw over text). Each box automatically captures a sharp high-DPI crop plus a red-boxed full-page context image — no more *"fix the third bar in Fig. 2"*.
- **Highlight PDF text with source lookup**: Select any phrase in the PDF to comment and automatically map it back to `file.tex:line` via SyncTeX.
- **Annotate raw images & `.tex` lines**: Box directly on `.png`/`.jpg`/`.webp` assets, select LaTeX source lines in the editor, or paste reference screenshots (`Ctrl+V`) into any comment.
- **Zero-friction review UX**: Drag and **pin** the comment composer anywhere for rapid-fire review without losing drafts, add inline follow-up replies, hide all boxes with one click (`👁`) for clean reading, and switch **`EN / 中文`** anytime.

<table>
  <tr>
    <td><img src="docs/assets/composer-pinned.png" alt="Draggable and Pinned Composer" /></td>
    <td><img src="docs/assets/nested-boxes.png" alt="Nested Boxes with Spotlight and Corner Tag Avoidance" /></td>
  </tr>
  <tr>
    <td align="center"><em>Drag &amp; pin the composer with live crop preview and Ctrl+V reference images</em></td>
    <td align="center"><em>Nested boxes stay usable: drag passthrough, hover spotlight &amp; smart tag placement</em></td>
  </tr>
</table>

---

## Teamwork, Blind Review & Version Safety

- **Comments survive recompiles**: Annotations automatically relocate after edits. When the underlying text is rewritten, outdated pins remain safely visible as dashed boxes with one-click **`View in Diff`**.
- **Blind Review & Private Drafts**: Keep notes visible only to yourself until you are ready to share, or scope CLI pulls/lists to your own comments with `--mine`.
- **Live team sync & read-only guard**: Co-authors see new comments and resolutions within seconds without refreshing; Overleaf read-only collaborators can view and export but cannot modify anything.
- **Zero layout squeeze**: The floating drawer overlays cleanly without shrinking Overleaf's editor or PDF pane.

---

## One-Command AI Revision Loop (CLI & Skill)

[`cli/ol_comments.py`](cli/ol_comments.py) has **zero external dependencies** (Python 3.10+ stdlib only; Linux / macOS / Windows):

```bash
pip install ./cli
# or install straight from GitHub:
uv tool install "git+https://github.com/Kalopers/overleaf-annotator.git#subdirectory=cli"
```

Create a personal CLI Token in the Overleaf **Comments** drawer (or reuse your `overleaf-sync` `.olauth` file), then run:

```bash
# 1. Bind once (keep --out outside your Overleaf sync folder)
ol-comments init --url https://overleaf.example.com --token olc_xxxx --out ../ol-comments-inbox
# Or reuse .olauth directly:
ol-comments init --auth-file ~/.olauth --out ../ol-comments-inbox

# 2. Pull inbox.md + HD crops/ + context/ + refs/ (--copy copies an AI-ready prompt; --mine filters yours)
ol-comments pull --copy

# 3. Mark fixed comments resolved (open browser tabs update within seconds)
ol-comments resolve c01 c02 --note "Adjusted Figure 1 palette and tightened Abstract"
```

- **Agent Skill included**: Drop [`skills/overleaf-annotator/SKILL.md`](skills/overleaf-annotator/SKILL.md) into Antigravity / Claude Code / Cursor to automate `ols -r` → `ol-comments pull` → inspect crops → edit `.tex` → `ol-comments resolve`.
- **Works with `overleaf-sync` (`ols`)**: `ols-comments` automatically picks up `OLS_*` environment variables and `.olauth` with zero extra config files.

---

## Quick Start (Docker Compose)

> Already running Overleaf CE 6.x? Follow **[docs/INTEGRATION.md](docs/INTEGRATION.md)** to attach the sidecar + 2-line template patch without touching existing data.

```bash
git clone https://github.com/Kalopers/overleaf-annotator.git
cd overleaf-annotator
cp .env.example .env
docker compose up -d --build
```

Create your first admin account (keep `OVERLEAF_SECURE_COOKIE` commented out when testing over plain `http://127.0.0.1`):

```bash
docker compose exec overleaf /bin/bash -ce "cd /overleaf/services/web && node modules/server-ce-scripts/scripts/create-user --admin --email=you@example.com"
```

Once running, every deployment also serves the zero-login interactive sandbox at `/_annotator/demo` (e.g. `https://overleaf.example.com/_annotator/demo`).

---

## Architecture & Under the Hood

```mermaid
flowchart LR
  UI["Overleaf IDE + overlay.js / diff.html"] -- "Cookie /_annotator/*" --> Nginx["Overleaf Nginx (:80)"]
  Nginx -- "Proxy" --> Sidecar["FastAPI + SQLite + PyMuPDF / pypdfium2"]
  Sidecar -- "Auth & PDF fetch" --> Nginx
  CLI["ol-comments / ols-comments"] -- "Bearer Token / .olauth" --> Nginx
  CLI -- "inbox.md + crops/ + context/" --> Agent["AI Coding Agent"]
```

<details>
<summary><strong>Technical details (rendering, diff engine, sync &amp; security)</strong></summary>

- **Vector PDF Diff & HD Crops**: Diff panes render locally vendored `pdfjs-dist` with HiDPI `<canvas>` + selectable `.textLayer`; server-side box annotations upgrade to **260 DPI lossless PNG crops** (`pypdfium2`) + **150 DPI red-boxed JPEG context**.
- **Layout-Aware Diff Engine (`v2`)**: Combines deterministic per-page hashing (`ph1:`) to skip unchanged pages, automatic single- vs. two-column layout detection, adaptive body-envelope filtering for venue review line numbers (ACL / NeurIPS / ICLR) and corner/centered page numbers, hyphenated word rejoining, cross-page word alignment, and masked RGB coarse-grid visual diffing.
- **Zero Webpack Rebuild**: Injects into Overleaf CE via a 2-line Pug template `nonce` patch (`strict-dynamic` CSP safe).
- **Cloudflare-Tunnel-Friendly Sync**: Uses revision-based `ETag` / `If-None-Match` (`304 Not Modified`, weak `W/` ETag compatible) with visibility-aware polling + focus refresh.
- **Strict Access Control**: Web UI reuses Overleaf same-origin session cookies; CLI uses salted-hashed scoped Bearer tokens (`401/403` across all APIs and assets); Overleaf `readOnly` collaborators are strictly limited to `GET` (`403 Read-only access` on writes).

</details>

## Acknowledgements

- The visual-grounded review UX (`File Comments` cards + local AI coding-agent handoff) was inspired by **Google Antigravity (AGY)**.
- Built on [Overleaf Community Edition](https://github.com/overleaf/overleaf), [PDF.js](https://mozilla.github.io/pdf.js/), and [pypdfium2](https://github.com/pypdfium2-team/pypdfium2).

## License

MIT + NO CLAUDE License (`MITNC-1.0` / `LicenseRef-MITNC-1.0`) © 2026 Overleaf Annotator Contributors — MIT-style permissive license for everyone except Anthropic, PBC and its affiliates. See [LICENSE](LICENSE).
