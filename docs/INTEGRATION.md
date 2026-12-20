# Integrating Overleaf Annotator Into an Existing Overleaf CE Deployment

This guide explains how to add **Overleaf Annotator** to an existing self-hosted Overleaf Community Edition (`6.3.x`) Docker Compose stack **without rebuilding Overleaf's Webpack bundle** and **without touching existing MongoDB/Redis data**.

---

## Overview of Required Changes

Only three minimal touchpoints are needed:

1. **Build a thin Overleaf image layer** (`overleaf/Dockerfile`) on top of your existing Overleaf CE image that appends two nonce-bearing tags to `ide-react.pug` / `ide-react-detached.pug` and runs `npm run precompile-pug`.
2. **Add the `overleaf-annotator` sidecar service** to your Docker Compose stack on the same internal network as Overleaf.
3. **Mount `overleaf/nginx/30-annotator.conf` read-only** into `/etc/nginx/vhost-extras/overleaf/30-annotator.conf` inside the Overleaf container so `/_annotator/` proxies to the sidecar over the internal Docker network.

---

## Step 1: Build the Thin Overleaf Overlay Image

If you already maintain a custom Overleaf CE image (for example with full TeX Live installed), pass it via `OVERLEAF_BASE_IMAGE` so TeX Live is **not** re-downloaded:

```bash
docker build \
  --build-arg OVERLEAF_BASE_IMAGE=your-existing-overleaf-image:6.3.4 \
  -t your-overleaf-annotator:6.3.4 \
  ./overleaf
```

What [`overleaf/patch-pug.mjs`](../overleaf/patch-pug.mjs) injects into `ide-react.pug` and `ide-react-detached.pug`:

```pug
link(rel="stylesheet", href="/_annotator/static/overlay.css")
script(type="text/javascript", nonce=scriptNonce, src="/_annotator/static/overlay.js", defer)
```

Then `npm run precompile-pug` updates the precompiled `.js` template views inside `/overleaf/services/web`. Because Overleaf sets `Content-Security-Policy: script-src 'nonce-...' 'strict-dynamic'`, using Overleaf's native `scriptNonce` ensures zero CSP errors.

---

## Step 2: Add the Sidecar Service & Nginx Snippet

Add the `overleaf-annotator` service to your `docker-compose.yml` (on the same Docker network as your `sharelatex` / `overleaf` service) and mount the read-only Nginx extension file:

```yaml
services:
  overleaf: # or sharelatex (keep your existing service name)
    image: your-overleaf-annotator:6.3.4
    volumes:
      # ... keep all your existing volumes ...
      - ./overleaf/nginx/30-annotator.conf:/etc/nginx/vhost-extras/overleaf/30-annotator.conf:ro
    depends_on:
      - overleaf-annotator

  overleaf-annotator:
    build:
      context: ./annotator
    restart: unless-stopped
    environment:
      # Point to your Overleaf container's internal HTTP Nginx listener (:80)
      ANNOTATOR_OVERLEAF_URL: http://overleaf:80
      ANNOTATOR_DATA_DIR: /data/annotator
      ANNOTATOR_AUTH_CACHE_TTL: "30"
    volumes:
      - ./data/annotator:/data/annotator
    networks:
      - your_overleaf_network
```

> **Service name note**:
> - If your existing Overleaf service is named `sharelatex`, set `ANNOTATOR_OVERLEAF_URL: http://sharelatex:80`.
> - Inside Overleaf CE 6.3.x, `web-overleaf` binds `127.0.0.1:4000` behind the container's own Nginx on port `80`, so the sidecar should always target port `80` (not `4000`).
> - `30-annotator.conf` proxies `/_annotator/` to `http://overleaf-annotator:8787/`. Keep the sidecar service named `overleaf-annotator` (or update the upstream hostname in `30-annotator.conf` to match).

---

## Step 3: Reverse Proxy / Cloudflare Tunnel Considerations

- **No extra public ports or tunnels needed**: Because `/_annotator/` is served on the **same origin** through Overleaf's internal Nginx, your existing reverse proxy (Nginx Proxy Manager, Caddy, Traefik) or Cloudflare Tunnel automatically routes `/_annotator/*` with cookies intact.
- **Upload size**: `30-annotator.conf` sets `client_max_body_size 32m` for `/_annotator/` to accommodate screenshots and reference photos. Make sure your outer reverse proxy allows at least `20m–32m` bodies (Cloudflare Free supports up to 100 MB).
- **Real-time sync**: Multi-user auto-sync uses standard HTTP `ETag` / `If-None-Match` (`304 Not Modified`, tolerant of proxy `W/` weak ETags) rather than WebSockets or SSE, so it works reliably behind Cloudflare Tunnel and corporate proxies without idle-timeout disconnects.
- **HTTPS Cookie setting**: Behind HTTPS, keep `OVERLEAF_BEHIND_PROXY=true` and `OVERLEAF_SECURE_COOKIE=true` as recommended by Overleaf.
- **Permissions & Token Scope**: The sidecar enforces Overleaf's per-project `accessLevel`: `owner`, `readAndWrite`, and `review` members have full comment/reply/resolve access, whereas `readOnly` collaborators can view comments and assets (`GET`) but receive `403 Read-only access` on all write endpoints. Personal CLI tokens store only salted PBKDF2-SHA256 hashes, are scoped to explicitly authorized project IDs, and inherit each project's `accessLevel` at creation time (so a `readOnly` collaborator cannot escalate privileges via CLI token; note that changing a collaborator's Overleaf role later requires revoking old tokens if they previously had write access).

---

## Step 4: Verify & Rollback

### Verification
1. Health check through your Overleaf origin:
   ```bash
   curl -s https://overleaf.example.com/_annotator/api/health
   # {"status":"ok"}
   ```
2. Auth boundary check (must return `401` without a valid cookie or Bearer token):
   ```bash
   curl -i https://overleaf.example.com/_annotator/api/projects
   ```
3. Open a project in your browser, check DevTools Console for **0 CSP / JS errors**, verify the `Comments` badge appears in the bottom-right corner, and test PDF box + text annotation.

### Clean Rollback
Because Overleaf's database and project files are never modified:
1. Switch `image:` back to your original Overleaf CE image.
2. Remove the `30-annotator.conf` volume mount and the `overleaf-annotator` service.
3. Run `docker compose up -d`.

All annotation records and images remain safely preserved in `./data/annotator`.
