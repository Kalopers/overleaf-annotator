# Overleaf Annotator

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Overleaf CE](https://img.shields.io/badge/Overleaf%20CE-6.3.4-47A141.svg)](https://github.com/overleaf/overleaf)
[![Python CLI](https://img.shields.io/badge/CLI-Python%203.10%2B%20stdlib-3776AB.svg)](cli/ol_comments.py)

**Visual-grounded review annotations for self-hosted Overleaf CE — built for human co-authors and local AI coding agents.**

Draw bounding boxes directly on compiled PDFs or figure files, highlight PDF text with SyncTeX reverse lookup, annotate `.tex` source lines, paste reference screenshots (`Ctrl+V`), and pull high-resolution crops + contextual page views locally with a single CLI command (`ol-comments pull`).

**[简体中文文档](README.zh-CN.md)** · **[Integrate Into Existing Overleaf CE](docs/INTEGRATION.md)**

![Overleaf Annotator Floating Comments Drawer](docs/assets/hero-drawer.png)

---

## Why Overleaf Annotator?

Academic writing and layout polishing suffer from high friction when collaborating with co-authors or AI coding assistants:

- **Scattered visual feedback**: Screenshots pasted into chat apps lose page numbers, coordinates, and source-file links.
- **Blurry low-zoom crops**: Cropping directly from a 65%–75% browser canvas produces unreadable figures and formulas.
- **Layout-breaking sidebars**: Injecting heavy docked panels squeezes Overleaf's 3-pane editor and triggers constant PDF re-zooming.
- **No clean agent handoff**: AI coding agents need exact visual crops, full-page location context, source anchors, and a way to mark issues resolved once fixed.

Overleaf Annotator solves this with a **zero-build CSP-compliant frontend overlay**, a lightweight **FastAPI + SQLite + `pypdfium2` sidecar**, and a **stdlib-only cross-platform CLI** — with **zero modifications to Overleaf's Webpack bundle** and **zero AGPL dependencies**.

---

## Key Features

### 1. Four Unified Annotation Anchors + Reference Attachments
- **`pdf_region` (PDF Bounding Box)**: Smart non-text drag — drag directly on figures, plots, tables, or margins in normal reading mode to draw a box without toggling any tool. Toggle forced box mode (`B` key or toolbar button) to start boxes directly over text. Backend automatically upgrades low-zoom crops to **260 DPI lossless PNG** via `pypdfium2` (Apache-2.0/BSD) and renders a **150 DPI red-boxed full-page JPEG context** for unambiguous AI localization.
- **`pdf_text` (PDF Text Highlight + SyncTeX)**: Select text normally in the PDF viewer; a lightweight `+ Comment` pill appears without interfering with double-click SyncTeX. Automatically resolves `.tex` file and line number via Overleaf SyncTeX with graceful fallback.
- **`image_file` (Standalone Figure Box)**: Open any `.png` / `.jpg` / `.jpeg` / `.webp` file in Overleaf and left-drag directly on the image to annotate with paired `crop.png` + red-boxed `context.jpg`.
- **`tex_selection` (LaTeX Source Selection)**: Select lines in CodeMirror 6 to attach file path, line range (`L14–L16`), and surrounding context.
- **Clipboard Reference Images (`Ctrl+V`)**: Paste reference screenshots directly into any comment box (client-side resized to `<= 1600px` JPEG for instant upload).

### 2. Thoughtful Review UX
- **Draggable & Pinnable Composer**: Drag the comment popover by its title bar (clamped inside the viewport). Click the **Pin** button to freeze its position for the session (`sessionStorage`) — subsequent box drags or text selections update the pinned composer **in-place** without flickering or discarding unsent draft text, and submitting keeps it parked in a lightweight idle state ready for rapid batch reviewing.
- **Nested & Overlapping Box Conflict Prevention**: Dragging `>= 6px` starting inside an existing box automatically passes through to draw a new box; short clicks (`< 6px`) select the box. Smaller boxes receive higher `z-index` (inverse-area ordering), hover spotlight dims unrelated boxes, and nearby corner tags (`< 24px`) automatically relocate (`tl` / `tr` / `bl` / `br`) to prevent overlap.
- **Zero-Reflow Floating Drawer**: Collapsed by default into a compact counter badge (`Comments N`); opens as an overlay drawer without squeezing Overleaf's editor panes.
- **Optimistic UI, IME Safety & Stale-Build Protection**: Instant UI updates (`~60ms` server round-trip even with 1280×1707 reference photos), full CJK/IME composition safety (`!e.isComposing`), 5-second soft-delete `Undo`, and automatic hiding of misaligned PDF pins when a new compile fingerprint is detected (while keeping historical crops readable in the drawer).
- **Multi-User Near-Real-Time Sync (Cloudflare-Tunnel Friendly)**: Revision-tracked `ETag` + `If-None-Match` (`304 Not Modified`, including proxy-weakened `W/` ETags). Polls silently every 5s while the tab is visible and refreshes immediately on window `focus` / `visibilitychange`, safely skipping while drawing, dragging, or inline-editing — no long-lived WebSocket/SSE drops behind reverse proxies or tunnels.

<table>
  <tr>
    <td><img src="docs/assets/composer-pinned.png" alt="Draggable and Pinned Composer" /></td>
    <td><img src="docs/assets/nested-boxes.png" alt="Nested Boxes with Spotlight and Corner Tag Avoidance" /></td>
  </tr>
  <tr>
    <td align="center"><em>Draggable &amp; Pinned Composer with live HD crop preview and Ctrl+V reference thumbnail</em></td>
    <td align="center"><em>Nested boxes on figures: drag passthrough, inverse-area z-index, hover spotlight &amp; collision-free tags</em></td>
  </tr>
</table>

---

## Architecture

```mermaid
flowchart LR
  Browser["Browser (Overleaf IDE + overlay.js / overlay.css)"]
  Nginx["Overleaf Container Nginx (:80)"]
  OverleafWeb["Overleaf Web & CLSI (:4000)"]
  Sidecar["overleaf-annotator Sidecar (FastAPI + SQLite + pypdfium2)"]
  CLI["Local CLI (ol-comments / ols-comments)"]
  Agent["Local AI Coding Agent (AGY / Claude Code / Codex)"]

  Browser -- "Same-origin /_annotator/* (Overleaf Cookie)" --> Nginx
  Nginx -- "Proxy /_annotator/" --> Sidecar
  Nginx -- "Normal IDE traffic" --> OverleafWeb
  Sidecar -- "Verify Cookie & fetch compiled PDF" --> Nginx
  CLI -- "Bearer Token or OLS Cookie" --> Nginx
  CLI -- "Writes inbox.md + crops/ + context/ + refs/" --> Agent
  Agent -- "Edits .tex / figures & runs resolve" --> CLI
```

- **CSP-Compliant Injection**: Adds two lines to Overleaf's `ide-react.pug` / `ide-react-detached.pug` with Overleaf's native `nonce=scriptNonce` and runs `npm run precompile-pug` at image build time. Zero Webpack rebuilds, zero CSP violations under `strict-dynamic`.
- **Nginx Extension Slot**: Mounts a single read-only `30-annotator.conf` into Overleaf's built-in `/etc/nginx/vhost-extras/overleaf/` include directory.
- **Permissive Licensing**: MIT-licensed repository; PDF high-DPI rendering uses `pypdfium2` (Apache-2.0 / BSD-3-Clause) with zero AGPL dependencies.

---

## Quick Start (Self-Hosted Docker Compose)

> Already running an Overleaf CE 6.x deployment? Follow the **[Existing Deployment Integration Guide](docs/INTEGRATION.md)** instead.

### Prerequisites
- Docker & Docker Compose v2
- ~4 GB free disk space for the Overleaf CE base image (`sharelatex/sharelatex:6.3.4`)

### 1. Clone and Configure

```bash
git clone https://github.com/Kalopers/overleaf-annotator.git
cd overleaf-annotator
cp .env.example .env
```

Edit `.env` if you want to customize the bind address, port, or public HTTPS URL (`OVERLEAF_BIND_ADDR`, `OVERLEAF_PORT`, `OVERLEAF_SITE_URL`).

> **Note on HTTP localhost**: Leave `OVERLEAF_SECURE_COOKIE` commented out when testing over plain `http://127.0.0.1:...`. Overleaf treats any non-empty value (even `false`) as truthy and marks session cookies `Secure`. Enable it only behind an HTTPS reverse proxy.

### 2. Build and Launch

```bash
docker compose up -d --build
```

Verify the services are healthy:

```bash
curl -s http://127.0.0.1:8080/_annotator/api/health
# {"status":"ok"}
```

### 3. Create Your First Overleaf Admin Account

```bash
docker compose exec overleaf /bin/bash -ce "cd /overleaf/services/web && node modules/server-ce-scripts/scripts/create-user --admin --email=you@example.com"
```

Open the printed password-setup link in your browser, open any LaTeX project, and start annotating.

---

## Local CLI & AI Coding Agent Workflow

The CLI in [`cli/ol_comments.py`](cli/ol_comments.py) uses **Python 3.10+ standard library only** (zero `pip install` needed) and ships with wrappers for Linux/macOS (`cli/ol-comments`, `cli/ols-comments`) and Windows (`cli/ol-comments.bat`, `cli/ols-comments.bat`).

### 1. Generate a Personal CLI Token
In any Overleaf project, open the floating **Comments** drawer → **CLI Token 设置 (CLI Token Settings)** → generate a scoped token (stored server-side as a salted SHA-256 hash; revocable anytime).

### 2. Bind Your Local Workspace Once

```bash
# Add cli/ to PATH (or copy cli/ol_comments.py + wrapper to a folder in PATH)
export PATH="/path/to/overleaf-annotator/cli:$PATH"

# Inside your local paper workspace (note: keep --out outside Overleaf sync dir!)
ol-comments init \
  --url https://overleaf.example.com \
  --token olc_xxxxxxxxxxxxxxxx \
  --out ../ol-comments-inbox
```

`init` automatically inspects `.olsync-state.json` if present to identify your project, saves credentials globally in `~/.ol-comments/config.json` (`0600`), and writes a small `.ol-comments.json` binding in your workspace.

### 3. Pull, Fix with Your AI Agent, and Resolve

```bash
# Zero-argument pull in the bound workspace
ol-comments pull

# List authorized projects or open comments
ol-comments projects
ol-comments list --status open

# Mark comments resolved (live Overleaf browsers auto-sync within seconds!)
ol-comments resolve c01 c02 --note "Updated Figure 1 font size and tightened Introduction"
ol-comments resolve --all --note "Addressed all open comments and synced back to Overleaf"
```

### Generated `inbox.md` Structure (Optimized for Multimodal Coding Agents)

```markdown
# Overleaf Comments Inbox — Visual-Grounded Review Paper

## PDF · Page 1

### [c01] `pdf_region` (open) · Page 1
- Crop: /abs/path/to/ol-comments-inbox/crops/c01.png
- Context: /abs/path/to/ol-comments-inbox/context/c01.jpg
- Reference: /abs/path/to/ol-comments-inbox/refs/c01_1.jpg
- Comment: Increase font contrast inside Figure 1 modules and match the reference block spacing.

### [c02] `pdf_text` (open) · Page 1 · SyncTeX `main.tex:L19`
- Quote: `Scientific manuscripts frequently undergo dozens of layout...`
- Comment: Tighten this opening sentence to highlight single-pass AI localization.
```

Point any multimodal coding assistant (Antigravity, Claude Code, Codex, Cursor, etc.) at `inbox.md` — it can inspect every high-DPI `Crop`, verify placement via `Context`, edit your `.tex` / figure scripts, and run `ol-comments resolve`.

---

## Decoupled `overleaf-sync` (`ols`) Plugin Protocol

`ol-comments` works **100% standalone**, and also provides an `ols-comments` entrypoint (plus `ols-comments.bat`) designed to plug seamlessly into external tools like `overleaf-sync` (`ols comments pull / list / resolve`) via standard environment variables — with zero code coupling between repositories:

| Environment Variable | Purpose |
| :--- | :--- |
| `OLS_SERVER_URL` | Overleaf base URL (e.g., `https://overleaf.example.com`) |
| `OLS_PROJECT_ID` | Target 24-hex Overleaf project ID |
| `OLS_PROJECT_NAME` | Project display name (used for fallback matching and output folder slug) |
| `OLS_LOCAL_PATH` | Synced Overleaf repository root — default pull output is automatically placed **outside** this folder (`../ol-comments-inbox/<project-slug>`) so comment images are never uploaded back to Overleaf |
| `OLS_AUTH_FILE` | Path to a JSON or plain-text credential file supporting either an API token (`{"token": "olc_..."}`) or Overleaf session cookies (`{"cookie": "overleaf.sid=..."}` or `{"cookies": [...]}`) |

When invoked with `OLS_*` variables set, `ols-comments pull`, `ols-comments list`, and `ols-comments resolve` require **no `.ol-comments.json` and no extra flags**.

---

## Security Model

1. **Web UI (Zero Extra Login)**: Same-origin requests to `/_annotator/api/*` carry the browser's Overleaf session cookie. The sidecar verifies the user identity and target project permission against the internal Overleaf web service (short TTL cache). Unauthenticated or unauthorized requests strictly return `401` / `403`, including every image asset endpoint.
2. **CLI Personal API Tokens**: Created and revoked only from an authenticated browser session (`/_annotator/api/tokens` rejects Bearer tokens with `403`). Only salted SHA-256 hashes are stored in SQLite, scoped strictly to authorized project IDs.
3. **CSP & XSS Hygiene**: Frontend uses pure DOM APIs (`createElement` / `textContent`) with zero `innerHTML` injection and native `nonce=scriptNonce`.

---

## Automated End-to-End Verification

An automated Playwright E2E suite in [`tests/e2e_verify.mjs`](tests/e2e_verify.mjs) verifies all 4 anchor types, 260 DPI `pypdfium2` low-zoom crop upgrading, `< 200ms` upload latency with 1280×1707 reference photos, draggable/pinnable Composer in-place updates, nested box passthrough/z-index/tag collision avoidance, `ETag/304` (exact & weak `W/`) live auto-sync, `401/403` security boundaries, `ol-comments`, and `ols-comments` (`OLS_*` token + cookie auth):

```bash
cd tests && npm install
OVERLEAF_URL=http://127.0.0.1:8080 \
REVIEWER_EMAIL=reviewer@example.test \
REVIEWER_PASS='YourReviewerPassword' \
OUTSIDER_EMAIL=outsider@example.test \
OUTSIDER_PASS='YourOutsiderPassword' \
node e2e_verify.mjs
```

---

## Project Layout

```text
.
├── annotator/                  # FastAPI + SQLite + pypdfium2 sidecar & zero-build frontend overlay
│   ├── app/                    # Auth, SQLite store, pypdfium2 HD cropper, REST API & ZIP export
│   ├── static/                 # overlay.js & overlay.css (zero bundler, CSP nonce-safe)
│   ├── Dockerfile
│   └── requirements.txt
├── cli/                        # Cross-platform stdlib-only CLI (ol-comments & ols-comments)
│   ├── ol_comments.py
│   ├── ol-comments / ol-comments.bat
│   └── ols-comments / ols-comments.bat
├── overleaf/                   # Minimal Overleaf CE 6.3.4 overlay (2-line Pug patch + Nginx vhost)
│   ├── Dockerfile
│   ├── patch-pug.mjs
│   └── nginx/30-annotator.conf
├── docs/                       # Integration guide & sanitized screenshots
├── tests/                      # Automated Playwright E2E regression suite & demo project generator
├── docker-compose.yml          # Parameterized self-hosted stack
├── .env.example
└── LICENSE                     # MIT
```

## License

MIT © 2026 Overleaf Annotator Contributors. See [LICENSE](LICENSE).
