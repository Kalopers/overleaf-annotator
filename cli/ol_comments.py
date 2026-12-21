#!/usr/bin/env python3
"""
ol-comments / ols-comments — Cross-platform local CLI for Overleaf Annotator (Python 3.10+, stdlib only).

Standalone mode:
  ol-comments init --url <url> --token <token> [--project <id_or_name>] [--out <dir>]
  ol-comments projects [--json]
  ol-comments pull [--status open|resolved|all] [--project <id_or_name>] [--out <dir>]
  ol-comments list [--status open|resolved|all] [--project <id_or_name>] [--json]
  ol-comments resolve [<id1> <id2> ... | --all] [--note "Updated figures and text"]

Decoupled overleaf-sync (`ols`) plugin protocol:
  Automatically consumes OLS_PROJECT_ID, OLS_PROJECT_NAME, OLS_SERVER_URL,
  OLS_AUTH_FILE, and OLS_LOCAL_PATH when invoked as `ols-comments` (or `ols comments ...`).
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

GLOBAL_CONFIG_DIR = Path.home() / ".ol-comments"
GLOBAL_CONFIG_PATH = GLOBAL_CONFIG_DIR / "config.json"
WORKSPACE_CONFIG_NAME = ".ol-comments.json"


@dataclass
class AuthCredential:
    mode: str  # "bearer" | "cookie"
    value: str


# ---------------------------------------------------------------------------
# Config, Workspace, & OLS Plugin Env Helpers
# ---------------------------------------------------------------------------
def load_json_file(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise SystemExit(f"Error: failed to read {path}: {exc}") from exc


def save_global_config(
    url: str,
    token: Optional[str] = None,
    auth_file: Optional[str] = None,
) -> None:
    GLOBAL_CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    data = load_json_file(GLOBAL_CONFIG_PATH)
    data["url"] = url.rstrip("/")
    if token:
        data["token"] = token.strip()
    if auth_file:
        data["auth_file"] = auth_file
    GLOBAL_CONFIG_PATH.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    if os.name == "posix":
        try:
            os.chmod(GLOBAL_CONFIG_PATH, 0o600)
        except OSError:
            pass


def get_workspace_root() -> Path:
    ols_local = (os.getenv("OLS_LOCAL_PATH") or "").strip()
    if ols_local:
        candidate = Path(ols_local).expanduser()
        if candidate.exists():
            return candidate.resolve()
    return Path.cwd().resolve()


def find_workspace_config(start_dir: Optional[Path] = None) -> Optional[Path]:
    cur = (start_dir or get_workspace_root()).resolve()
    for parent in [cur, *cur.parents]:
        candidate = parent / WORKSPACE_CONFIG_NAME
        if candidate.is_file():
            return candidate
    return None


def parse_ols_auth_file(auth_file_path: str) -> tuple[Optional[AuthCredential], Optional[str]]:
    """Parse OLS_AUTH_FILE supporting JSON (token or cookie/cookies) or plain text."""
    p = Path(auth_file_path).expanduser()
    if not p.is_file():
        return None, None
    raw_text = p.read_text(encoding="utf-8", errors="replace").strip()
    if not raw_text:
        return None, None

    # Try JSON first
    try:
        data = json.loads(raw_text)
    except ValueError:
        data = None

    if isinstance(data, dict):
        url_hint = None
        for ukey in ("url", "server", "server_url", "serverUrl", "host", "base_url"):
            uval = data.get(ukey)
            if isinstance(uval, str) and uval.strip():
                url_hint = uval.strip().rstrip("/")
                break

        for tkey in ("annotator_token", "api_token", "bearer_token", "token"):
            tval = data.get(tkey)
            if isinstance(tval, str) and tval.strip():
                return AuthCredential("bearer", tval.strip()), url_hint

        # Cookie header string
        if isinstance(data.get("cookie"), str) and data["cookie"].strip():
            return AuthCredential("cookie", data["cookie"].strip()), url_hint

        # Cookie jar dict or list of {name, value}
        cookies = data.get("cookies")
        if isinstance(cookies, dict) and cookies:
            pairs = [f"{k}={v}" for k, v in cookies.items() if k and v is not None]
            if pairs:
                return AuthCredential("cookie", "; ".join(pairs)), url_hint
        if isinstance(cookies, list) and cookies:
            pairs = []
            for item in cookies:
                if isinstance(item, dict) and item.get("name") and item.get("value") is not None:
                    pairs.append(f"{item['name']}={item['value']}")
            if pairs:
                return AuthCredential("cookie", "; ".join(pairs)), url_hint

        for skey in ("overleaf.sid", "overleaf_sid", "sid", "session"):
            sval = data.get(skey)
            if isinstance(sval, str) and sval.strip():
                val = sval.strip()
                header = val if "=" in val else f"overleaf.sid={val}"
                return AuthCredential("cookie", header), url_hint
        return None, url_hint

    # Plain-text fallback
    if raw_text.startswith("olc_"):
        return AuthCredential("bearer", raw_text), None
    if "=" in raw_text:
        return AuthCredential("cookie", raw_text), None
    return None, None


def detect_olsync_hints(cwd: Path) -> tuple[list[Path], list[str]]:
    """Find .olsync-state.json files in cwd or immediate subdirectories and extract project hints."""
    olsync_dirs: list[Path] = []
    hints: list[str] = []

    candidates = [cwd / ".olsync-state.json"]
    try:
        for child in sorted(cwd.iterdir()):
            if child.is_dir() and not child.name.startswith("."):
                sub = child / ".olsync-state.json"
                if sub.is_file():
                    candidates.append(sub)
    except OSError:
        pass

    for state_file in candidates:
        if not state_file.is_file():
            continue
        olsync_dirs.append(state_file.parent.resolve())
        try:
            raw = json.loads(state_file.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(raw, dict):
            for key in ("projectId", "project_id", "id", "projectName", "project_name", "name"):
                val = raw.get(key)
                if isinstance(val, str) and val.strip():
                    hints.append(val.strip())
            proj = raw.get("project")
            if isinstance(proj, dict):
                for key in ("id", "_id", "name"):
                    val = proj.get(key)
                    if isinstance(val, str) and val.strip():
                        hints.append(val.strip())

    return olsync_dirs, hints


def slugify_name(name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", (name or "").strip()).strip("-.")
    return slug[:48] or "project"


def is_subpath(child: Path, parent: Path) -> bool:
    try:
        child.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


# ---------------------------------------------------------------------------
# HTTP Client (urllib, stdlib only)
# ---------------------------------------------------------------------------
def api_request(
    base_url: str,
    cred: AuthCredential,
    method: str,
    path: str,
    json_body: Optional[dict[str, Any]] = None,
    expect_bytes: bool = False,
) -> Any:
    url = base_url.rstrip("/") + "/_annotator/api" + path
    headers = {
        "User-Agent": "ol-comments/1.1",
    }
    if cred.mode == "cookie":
        headers["Cookie"] = cred.value
    else:
        headers["Authorization"] = f"Bearer {cred.value}"

    data: Optional[bytes] = None
    if json_body is not None:
        data = json.dumps(json_body, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if not expect_bytes:
        headers["Accept"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
            if expect_bytes:
                return raw
            return json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body_text = ""
        try:
            body_text = exc.read().decode("utf-8", errors="replace")
            parsed = json.loads(body_text)
            if isinstance(parsed, dict) and parsed.get("detail"):
                body_text = str(parsed["detail"])
        except Exception:
            pass
        raise SystemExit(f"API error ({exc.code}) on {method} {path}: {body_text or exc.reason}") from exc
    except urllib.error.URLError as exc:
        raise SystemExit(f"Connection error to {url}: {exc.reason}") from exc


def resolve_credentials(
    url_arg: Optional[str] = None,
    token_arg: Optional[str] = None,
    auth_file_arg: Optional[str] = None,
) -> tuple[str, AuthCredential, Optional[Path], dict[str, Any]]:
    ws_path = find_workspace_config()
    ws_cfg = load_json_file(ws_path) if ws_path else {}
    global_cfg = load_json_file(GLOBAL_CONFIG_PATH)

    raw_auth_file = (
        auth_file_arg
        or os.getenv("OLS_AUTH_FILE")
        or ws_cfg.get("auth_file")
        or global_cfg.get("auth_file")
        or ""
    ).strip()

    auth_file_cred: Optional[AuthCredential] = None
    auth_file_url: Optional[str] = None
    if raw_auth_file:
        af_path = Path(raw_auth_file).expanduser()
        if not af_path.is_absolute() and not auth_file_arg and ws_path:
            candidate = (ws_path.parent / af_path).resolve()
            if candidate.is_file():
                af_path = candidate
        if auth_file_arg and not af_path.is_file():
            raise SystemExit(f"Error: auth file not found: {af_path}")
        auth_file_cred, auth_file_url = parse_ols_auth_file(str(af_path))
        if auth_file_arg and auth_file_cred is None:
            raise SystemExit(f"Error: no usable token or cookies found in auth file: {af_path}")

    if auth_file_arg:
        url = (
            url_arg
            or auth_file_url
            or os.getenv("OL_COMMENTS_URL")
            or os.getenv("OLS_SERVER_URL")
            or ws_cfg.get("url")
            or global_cfg.get("url")
            or ""
        ).strip().rstrip("/")
    else:
        url = (
            url_arg
            or os.getenv("OL_COMMENTS_URL")
            or os.getenv("OLS_SERVER_URL")
            or ws_cfg.get("url")
            or global_cfg.get("url")
            or auth_file_url
            or ""
        ).strip().rstrip("/")

    if token_arg:
        cred: Optional[AuthCredential] = AuthCredential("bearer", token_arg.strip())
    elif auth_file_arg and auth_file_cred is not None:
        cred = auth_file_cred
    else:
        raw_token = (
            os.getenv("OL_COMMENTS_TOKEN")
            or global_cfg.get("token")
            or ""
        ).strip()
        # Prefer workspace-bound auth_file over unrelated global token if workspace explicitly saved auth_file
        if ws_cfg.get("auth_file") and auth_file_cred is not None and not os.getenv("OL_COMMENTS_TOKEN"):
            cred = auth_file_cred
        elif raw_token:
            cred = AuthCredential("bearer", raw_token)
        else:
            cred = auth_file_cred

    if not url or cred is None:
        raise SystemExit(
            "Not configured. Run:\n"
            "  ol-comments init --url <overleaf_url> --token <cli_token>\n"
            "Or pass `--auth-file /path/to/.olauth` (or invoke via overleaf-sync OLS_* env vars)."
        )
    return url, cred, ws_path, ws_cfg


def pick_project(
    projects: list[dict[str, Any]],
    query: Optional[str],
    hints: Optional[list[str]] = None,
) -> dict[str, Any]:
    if not projects:
        raise SystemExit("No authorized projects found for these credentials.")

    def match_one(term: str) -> Optional[dict[str, Any]]:
        t = term.strip().lower()
        if not t:
            return None
        for p in projects:
            if p["project_id"].lower() == t:
                return p
        exact_name = [p for p in projects if (p.get("name") or "").strip().lower() == t]
        if len(exact_name) == 1:
            return exact_name[0]
        partial = [
            p
            for p in projects
            if t in (p.get("name") or "").lower() or p["project_id"].lower().startswith(t)
        ]
        if len(partial) == 1:
            return partial[0]
        return None

    if query:
        hit = match_one(query)
        if hit:
            return hit
        avail = "\n".join(f"  - {p['project_id']}  {p.get('name', '')}" for p in projects)
        raise SystemExit(f"Could not uniquely match project '{query}'. Authorized projects:\n{avail}")

    for h in hints or []:
        hit = match_one(h)
        if hit:
            return hit

    if len(projects) == 1:
        return projects[0]

    avail = "\n".join(f"  - {p['project_id']}  {p.get('name', '')}" for p in projects)
    raise SystemExit(
        "Multiple authorized projects found; pass --project <id_or_name>:\n" + avail
    )


def resolve_project_id(
    url: str,
    cred: AuthCredential,
    ws_cfg: dict[str, Any],
    project_arg: Optional[str],
) -> tuple[str, str]:
    ols_pid = (os.getenv("OLS_PROJECT_ID") or "").strip()
    ols_pname = (os.getenv("OLS_PROJECT_NAME") or "").strip()

    if project_arg:
        if re.match(r"^[0-9a-fA-F]{24}$", project_arg.strip()):
            pid = project_arg.strip().lower()
            return pid, ols_pname or ws_cfg.get("project_name") or pid
        data = api_request(url, cred, "GET", "/projects")
        proj = pick_project(data.get("projects") or [], project_arg)
        return proj["project_id"], proj.get("name") or proj["project_id"]

    if ols_pid and re.match(r"^[0-9a-fA-F]{24}$", ols_pid):
        return ols_pid.lower(), ols_pname or ws_cfg.get("project_name") or ols_pid.lower()

    if ols_pname:
        data = api_request(url, cred, "GET", "/projects")
        proj = pick_project(data.get("projects") or [], ols_pname)
        return proj["project_id"], proj.get("name") or proj["project_id"]

    pid = (ws_cfg.get("project_id") or "").strip().lower()
    if pid:
        return pid, ws_cfg.get("project_name") or pid

    # Fallback: try .olsync-state.json in workspace root
    _, hints = detect_olsync_hints(get_workspace_root())
    if hints:
        data = api_request(url, cred, "GET", "/projects")
        proj = pick_project(data.get("projects") or [], None, hints=hints)
        return proj["project_id"], proj.get("name") or proj["project_id"]

    raise SystemExit(
        f"No {WORKSPACE_CONFIG_NAME} or OLS_PROJECT_ID found. "
        "Run `ol-comments init ...` first or pass `--project <id_or_name>`."
    )


# ---------------------------------------------------------------------------
# AGY / AI Agent inbox.md Rendering (Forward-Slash Local Absolute Paths)
# ---------------------------------------------------------------------------
def _group_key(comment: dict[str, Any]) -> tuple[int, str, str]:
    ttype = comment["target_type"]
    if ttype in ("pdf_region", "pdf_text"):
        page = comment.get("page") or 0
        return (0, f"{page:06d}", f"PDF · Page {page}")
    if ttype == "image_file":
        fpath = comment.get("file_path") or "image"
        return (1, fpath.lower(), f"Image · {fpath}")
    fpath = comment.get("file_path") or "main.tex"
    return (2, fpath.lower(), f"Source · {fpath}")


def _type_label(target_type: str) -> str:
    return {
        "pdf_region": "PDF Region",
        "pdf_text": "PDF Text",
        "image_file": "Image Region",
        "tex_selection": "TeX Selection",
    }.get(target_type, target_type)


def render_local_inbox_md(payload: dict[str, Any], out_dir: Path) -> str:
    abs_posix = out_dir.resolve().as_posix().rstrip("/")
    proj = payload.get("project") or {}
    comments = payload.get("comments") or []

    lines: list[str] = [
        f"# Overleaf Review Comments — {proj.get('name') or proj.get('id', '')}",
        "",
        f"- Project ID: `{proj.get('id', '')}`",
        f"- Status filter: `{payload.get('status_filter', 'open')}`",
        f"- Total comments: `{len(comments)}`",
        f"- Exported at: `{payload.get('exported_at', '')}`",
        f"- Local bundle dir: `{abs_posix}`",
        "",
    ]

    if not comments:
        lines.append("_No open comments._")
        lines.append("")
        return "\n".join(lines)

    groups: dict[tuple[int, str, str], list[dict[str, Any]]] = defaultdict(list)
    for c in comments:
        groups[_group_key(c)].append(c)

    for key in sorted(groups.keys()):
        _, _, heading = key
        lines.append(f"## {heading}")
        lines.append("")
        for c in groups[key]:
            sid = c["short_id"]
            ttype = c["target_type"]
            if ttype in ("pdf_region", "pdf_text"):
                loc = f"Page {c.get('page') or '?'}"
            elif ttype == "image_file":
                loc = c.get("file_path") or "image"
            else:
                sl = c.get("start_line")
                el = c.get("end_line")
                lrange = f"L{sl}-L{el}" if sl and el and sl != el else (f"L{sl}" if sl else "")
                loc = f"{c.get('file_path') or 'main.tex'} {lrange}".strip()

            lines.append(f"### [{sid}] {_type_label(ttype)} — {loc}")
            lines.append("")

            meta = [f"Status: `{c.get('status', 'open')}`"]
            if c.get("visibility") == "private":
                meta.append("Visibility: `private`")
            author = c.get("author") or {}
            if author.get("name"):
                meta.append(f"Author: {author['name']}")
            if c.get("created_at"):
                meta.append(f"Created: `{c['created_at']}`")
            lines.append("- " + " | ".join(meta))

            if c.get("synctex_file"):
                st = c["synctex_file"]
                if c.get("synctex_line"):
                    st += f":{c['synctex_line']}"
                lines.append(f"- SyncTeX: `{st}`")

            if ttype == "tex_selection" and c.get("file_path"):
                sl = c.get("start_line")
                el = c.get("end_line")
                lrange = f"L{sl}-L{el}" if sl and el and sl != el else (f"L{sl}" if sl else "")
                lines.append(f"- Source: `{c['file_path']}` {lrange}".rstrip())

            if c.get("bbox"):
                b = c["bbox"]
                lines.append(
                    f"- Normalized Box: `(x={b['x']:.3f}, y={b['y']:.3f}, w={b['w']:.3f}, h={b['h']:.3f})`"
                )

            if c.get("build_fingerprint"):
                lines.append(f"- PDF Build: `{c['build_fingerprint']}`")

            if c.get("quote"):
                lines.append("- Quote:")
                for qline in str(c["quote"]).splitlines():
                    lines.append(f"  > {qline}")

            if c.get("context_before") or c.get("context_after"):
                ctx_parts = []
                if c.get("context_before"):
                    ctx_parts.append(f"before: `{str(c['context_before']).strip()[:240]}`")
                if c.get("context_after"):
                    ctx_parts.append(f"after: `{str(c['context_after']).strip()[:240]}`")
                lines.append("- Surrounding text: " + " | ".join(ctx_parts))

            if c.get("nearby_text"):
                snippet = " ".join(str(c["nearby_text"]).split())[:300]
                lines.append(f"- Nearby PDF text: `{snippet}`")

            ep = c.get("export_paths") or {}
            if ep.get("crop"):
                lines.append(f"- Crop: {abs_posix}/{ep['crop']}")
            if ep.get("context"):
                lines.append(f"- Context: {abs_posix}/{ep['context']}")
            for ref_rel in ep.get("refs") or []:
                lines.append(f"- Reference: {abs_posix}/{ref_rel}")

            lines.append("")
            lines.append(f"**Comment:** {c.get('comment', '')}")
            replies = c.get("replies") or []
            if replies:
                lines.append("")
                lines.append("- **Replies:**")
                for rep in replies:
                    rauth = (rep.get("author") or {}).get("name") or "User"
                    rts = rep.get("created_at") or ""
                    rbody = " ".join(str(rep.get("body") or "").splitlines()).strip()
                    lines.append(f"  - *{rauth}* (`{rts}`): {rbody}")
            if c.get("resolution_note"):
                lines.append("")
                lines.append(f"**Resolution Note:** {c['resolution_note']}")
            lines.append("")

    return "\n".join(lines)


def build_agent_prompt(payload: dict[str, Any], out_dir: Path, mine_only: bool = False) -> str:
    proj = payload.get("project") or {}
    pname = proj.get("name") or proj.get("id") or "Overleaf Project"
    comments = payload.get("comments") or []
    inbox_md = (out_dir.resolve() / "inbox.md").as_posix()
    resolve_cmd = (
        'ol-comments resolve --all --mine --note "Updated and synced"'
        if mine_only
        else 'ol-comments resolve --all --note "Updated and synced"'
    )

    lines = [
        f'Please inspect the Overleaf review comments pulled for "{pname}" ({len(comments)} comment(s)):',
        f"1. Read `{inbox_md}` and inspect every referenced image in `crops/`, `context/`, and `refs/`.",
        "2. Update the corresponding LaTeX source files and/or figure scripts locally.",
        f"3. After verifying and syncing back to Overleaf, run `{resolve_cmd}` to mark them resolved.",
    ]
    if comments:
        lines.append("")
        lines.append("Open comments summary:")
        for c in comments[:20]:
            ttype = c.get("target_type") or ""
            if ttype in ("pdf_region", "pdf_text"):
                loc = f"PDF p.{c.get('page') or '?'}"
                if c.get("synctex_file"):
                    loc += f" ({c['synctex_file']}:{c.get('synctex_line') or ''})"
            elif ttype == "image_file":
                loc = str(c.get("file_path") or "image")
            else:
                loc = f"{c.get('file_path') or 'main.tex'}:L{c.get('start_line')}-{c.get('end_line')}"
            snippet = " ".join(str(c.get("comment") or "").split())[:120]
            lines.append(f"- [{c.get('short_id')}] ({loc}): {snippet}")
    return "\n".join(lines)


def copy_to_clipboard(text: str) -> tuple[bool, str]:
    """Copy text to system clipboard across Windows, macOS, and Linux."""
    candidates: list[tuple[list[str], bytes]] = []
    encoded = text.encode("utf-8")

    if os.name == "nt":
        candidates.append((["powershell", "-NoProfile", "-Command", "Set-Clipboard"], encoded))
        candidates.append((["clip"], text.encode("utf-16le")))
    elif sys.platform == "darwin":
        candidates.append((["pbcopy"], encoded))
    else:
        if os.getenv("WAYLAND_DISPLAY"):
            candidates.append((["wl-copy"], encoded))
        candidates.append((["xclip", "-selection", "clipboard"], encoded))
        candidates.append((["xsel", "--clipboard", "--input"], encoded))
        if not os.getenv("WAYLAND_DISPLAY"):
            candidates.append((["wl-copy"], encoded))

    for cmd, payload in candidates:
        exe = shutil.which(cmd[0])
        if not exe:
            continue
        try:
            proc = subprocess.run(
                [exe, *cmd[1:]],
                input=payload,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=5,
                check=False,
            )
            if proc.returncode == 0:
                return True, cmd[0]
        except Exception:
            continue
    return False, ""


# ---------------------------------------------------------------------------
# Subcommand Handlers
# ---------------------------------------------------------------------------
def cmd_init(args: argparse.Namespace) -> None:
    cwd = get_workspace_root()
    global_cfg = load_json_file(GLOBAL_CONFIG_PATH)

    auth_file_raw = (args.auth_file or os.getenv("OLS_AUTH_FILE") or "").strip()
    auth_file_resolved: Optional[str] = None
    auth_file_cred: Optional[AuthCredential] = None
    auth_file_url: Optional[str] = None
    if auth_file_raw:
        af_path = Path(auth_file_raw).expanduser().resolve()
        if not af_path.is_file():
            raise SystemExit(f"Error: auth file not found: {af_path}")
        auth_file_cred, auth_file_url = parse_ols_auth_file(str(af_path))
        if auth_file_cred is None:
            raise SystemExit(f"Error: no usable token or cookies found in auth file: {af_path}")
        auth_file_resolved = af_path.as_posix()

    url = (
        args.url
        or auth_file_url
        or os.getenv("OL_COMMENTS_URL")
        or os.getenv("OLS_SERVER_URL")
        or global_cfg.get("url")
        or ""
    ).strip().rstrip("/")
    token = (
        args.token
        or ("" if auth_file_resolved else os.getenv("OL_COMMENTS_TOKEN"))
        or ("" if auth_file_resolved else global_cfg.get("token"))
        or ""
    ).strip()

    cred: Optional[AuthCredential] = (
        AuthCredential("bearer", token) if token else auth_file_cred
    )
    if not url or cred is None:
        raise SystemExit(
            "Provide `--url` + `--token`, OR `--auth-file /path/to/.olauth` on first init."
        )

    resp = api_request(url, cred, "GET", "/projects")
    projects = resp.get("projects") or []
    olsync_dirs, hints = detect_olsync_hints(cwd)

    env_project = (os.getenv("OLS_PROJECT_ID") or os.getenv("OLS_PROJECT_NAME") or "").strip() or None
    if hints and not (args.project or env_project):
        print(f"Detected .olsync-state.json hint(s): {', '.join(hints)}")

    selected = pick_project(projects, args.project or env_project, hints=hints)
    pid = selected["project_id"]
    pname = selected.get("name") or pid

    save_global_config(url, token=token or None, auth_file=auth_file_resolved)

    if args.out:
        out_str = args.out
        out_path = (cwd / out_str).resolve() if not Path(out_str).is_absolute() else Path(out_str).resolve()
    else:
        if any(is_subpath(cwd, d) for d in olsync_dirs) or os.getenv("OLS_LOCAL_PATH"):
            out_path = (cwd.parent / "ol-comments-inbox" / slugify_name(pname)).resolve()
            out_str = os.path.relpath(out_path, cwd).replace("\\", "/")
            print(
                f"Note: Overleaf sync workspace detected; defaulting --out outside sync dir: {out_str}"
            )
        else:
            out_path = (cwd / "ol-comments-inbox").resolve()
            out_str = "ol-comments-inbox"

    for sync_dir in olsync_dirs:
        if is_subpath(out_path, sync_dir):
            print(
                f"WARNING: output directory '{out_path.as_posix()}' is inside Overleaf sync folder "
                f"'{sync_dir.as_posix()}'.\n"
                "         To prevent `ols` from uploading comment images back to Overleaf, "
                "consider re-running init with `--out ../ol-comments-inbox`.",
                file=sys.stderr,
            )
            break

    ws_cfg: dict[str, Any] = {
        "url": url,
        "project_id": pid,
        "project_name": pname,
        "out": out_str,
    }
    if auth_file_resolved:
        ws_cfg["auth_file"] = auth_file_resolved
    ws_file = cwd / WORKSPACE_CONFIG_NAME
    ws_file.write_text(json.dumps(ws_cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"Saved global auth : {GLOBAL_CONFIG_PATH.as_posix()}")
    if auth_file_resolved:
        print(f"Bound auth file   : {auth_file_resolved}")
    print(f"Bound workspace   : {ws_file.as_posix()}")
    print(f"Project           : {pname} ({pid})")
    print(f"Open comments     : {selected.get('open_count', 0)}")
    print(f"Output directory  : {out_path.as_posix()}")
    print("Next step: run `ol-comments pull` to fetch comments and images.")


def cmd_projects(args: argparse.Namespace) -> None:
    url, cred, _, _ = resolve_credentials(args.url, args.token, args.auth_file)
    data = api_request(url, cred, "GET", "/projects")
    projects = data.get("projects") or []

    if args.json:
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return

    if not projects:
        print("No authorized projects.")
        return

    print(f"{'PROJECT ID':<26} {'OPEN':>5} {'RESOLVED':>8}  NAME")
    print("-" * 72)
    for p in projects:
        print(
            f"{p['project_id']:<26} {p.get('open_count', 0):>5} "
            f"{p.get('resolved_count', 0):>8}  {p.get('name', '')}"
        )


def cmd_list(args: argparse.Namespace) -> None:
    url, cred, _, ws_cfg = resolve_credentials(args.url, args.token, args.auth_file)
    pid, pname = resolve_project_id(url, cred, ws_cfg, args.project)
    query: dict[str, Any] = {"status": args.status}
    if getattr(args, "mine", False):
        query["mine"] = "1"
    if getattr(args, "visibility", "all") != "all":
        query["visibility"] = args.visibility
    qs = urllib.parse.urlencode(query)
    data = api_request(url, cred, "GET", f"/projects/{pid}/comments?{qs}")
    comments = data.get("comments") or []

    if args.json:
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return

    print(f"Project: {pname} ({pid}) | filter={args.status} | count={len(comments)}")
    if not comments:
        return

    print(f"{'ID':<6} {'STATUS':<9} {'TYPE':<14} {'LOCATION':<26} COMMENT")
    print("-" * 92)
    for c in comments:
        ttype = c["target_type"]
        if ttype in ("pdf_region", "pdf_text"):
            loc = f"PDF p.{c.get('page') or '?'}"
            if c.get("synctex_file"):
                loc += f" ({c['synctex_file']}:{c.get('synctex_line') or ''})"
        elif ttype == "image_file":
            loc = str(c.get("file_path") or "image")
        else:
            sl = c.get("start_line")
            el = c.get("end_line")
            loc = f"{c.get('file_path') or 'main.tex'}:L{sl}-{el}"
        snippet = " ".join(str(c.get("comment") or "").split())
        if len(snippet) > 48:
            snippet = snippet[:45] + "..."
        print(f"{c['short_id']:<6} {c['status']:<9} {ttype:<14} {loc[:26]:<26} {snippet}")


def cmd_pull(args: argparse.Namespace) -> None:
    url, cred, ws_path, ws_cfg = resolve_credentials(args.url, args.token, args.auth_file)
    pid, pname = resolve_project_id(url, cred, ws_cfg, args.project)

    ws_root = get_workspace_root()
    base_for_rel = ws_path.parent if ws_path else ws_root
    raw_out = args.out or ws_cfg.get("out")
    if raw_out:
        out_dir = Path(raw_out)
        out_dir = (base_for_rel / out_dir).resolve() if not out_dir.is_absolute() else out_dir.resolve()
    elif os.getenv("OLS_LOCAL_PATH"):
        out_dir = (ws_root.parent / "ol-comments-inbox" / slugify_name(pname)).resolve()
    else:
        out_dir = (base_for_rel / "ol-comments-inbox").resolve()

    query: dict[str, Any] = {"status": args.status}
    if getattr(args, "mine", False):
        query["mine"] = "1"
    if getattr(args, "visibility", "all") != "all":
        query["visibility"] = args.visibility
    qs = urllib.parse.urlencode(query)
    zip_bytes = api_request(
        url, cred, "GET", f"/projects/{pid}/export.zip?{qs}", expect_bytes=True
    )

    out_dir.mkdir(parents=True, exist_ok=True)
    for sub in ("crops", "context", "refs"):
        sub_dir = out_dir / sub
        if sub_dir.exists():
            shutil.rmtree(sub_dir)
        sub_dir.mkdir(parents=True, exist_ok=True)

    payload: dict[str, Any] = {}
    extracted_images = 0

    with zipfile.ZipFile(io.BytesIO(zip_bytes), "r") as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            rel = Path(info.filename)
            if rel.is_absolute() or ".." in rel.parts:
                continue
            if info.filename == "inbox.json":
                raw_json = zf.read(info).decode("utf-8")
                payload = json.loads(raw_json)
                (out_dir / "inbox.json").write_text(
                    json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8",
                )
            elif info.filename.startswith(("crops/", "context/", "refs/")):
                dest = (out_dir / rel).resolve()
                if not is_subpath(dest, out_dir):
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(zf.read(info))
                extracted_images += 1

    abs_posix = out_dir.resolve().as_posix().rstrip("/")
    for c in payload.get("comments") or []:
        ep = c.get("export_paths") or {}
        c["local_paths"] = {
            "crop": f"{abs_posix}/{ep['crop']}" if ep.get("crop") else None,
            "context": f"{abs_posix}/{ep['context']}" if ep.get("context") else None,
            "refs": [f"{abs_posix}/{r}" for r in (ep.get("refs") or [])],
        }
    (out_dir / "inbox.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    inbox_md = render_local_inbox_md(payload, out_dir)
    inbox_md_path = out_dir / "inbox.md"
    inbox_md_path.write_text(inbox_md, encoding="utf-8")

    count = len(payload.get("comments") or [])
    print(f"Pulled {count} comment(s) ({extracted_images} image(s)) for '{pname}'.")
    print(f"Inbox Markdown : {inbox_md_path.resolve().as_posix()}")
    print(f"Inbox JSON     : {(out_dir / 'inbox.json').resolve().as_posix()}")

    if getattr(args, "copy", False):
        prompt_text = build_agent_prompt(
            payload, out_dir, mine_only=bool(getattr(args, "mine", False))
        )
        ok, tool_name = copy_to_clipboard(prompt_text)
        if ok:
            print(f"Copied AI prompt to clipboard via {tool_name}.")
        else:
            print("Note: no system clipboard utility found; printing AI prompt below:")
            print("--- AI PROMPT ---")
            print(prompt_text)
            print("--- END AI PROMPT ---")


def cmd_resolve(args: argparse.Namespace) -> None:
    if not args.all and not args.ids:
        raise SystemExit("Provide one or more comment IDs (e.g. `c01 c02`) or pass `--all`.")
    url, cred, _, ws_cfg = resolve_credentials(args.url, args.token, args.auth_file)
    pid, pname = resolve_project_id(url, cred, ws_cfg, args.project)

    body = {
        "ids": list(args.ids or []),
        "all": bool(args.all),
        "mine_only": bool(getattr(args, "mine", False)),
        "resolution_note": args.note or "",
    }
    res = api_request(
        url, cred, "POST", f"/projects/{pid}/comments/resolve-batch", json_body=body
    )
    resolved = res.get("comments") or []
    ids_str = ", ".join(c["short_id"] for c in resolved) or "(none)"
    print(f"Resolved {res.get('resolved_count', 0)} comment(s) in '{pname}': {ids_str}")


# ---------------------------------------------------------------------------
# CLI Argument Parser
# ---------------------------------------------------------------------------
def build_parser(default_prog: Optional[str] = None) -> argparse.ArgumentParser:
    prog_name = default_prog or os.getenv("OL_COMMENTS_PROG") or Path(sys.argv[0]).stem or "ol-comments"
    if prog_name == "ol_comments":
        prog_name = "ol-comments"

    parser = argparse.ArgumentParser(
        prog=prog_name,
        description="Sync Overleaf Annotator comments & high-res crops for local AI coding agents.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_init = sub.add_parser("init", help="Save credentials and bind current workspace to an Overleaf project.")
    p_init.add_argument("--url", help="Overleaf base URL (auto-read from --auth-file 'server' if omitted)")
    p_init.add_argument("--token", help="Personal CLI Token created in Overleaf Comments panel")
    p_init.add_argument("--auth-file", help="Path to .olauth / OLS auth JSON file (reuses Overleaf cookies & server)")
    p_init.add_argument("--project", help="Project ID or name (auto-detected from .olsync-state.json if omitted)")
    p_init.add_argument("--out", help="Output directory for inbox.md and images (keep outside ols sync dir)")
    p_init.set_defaults(func=cmd_init)

    p_proj = sub.add_parser("projects", help="List authorized Overleaf projects and open comment counts.")
    p_proj.add_argument("--url", help="Override Overleaf base URL")
    p_proj.add_argument("--token", help="Override CLI Token")
    p_proj.add_argument("--auth-file", help="Path to .olauth / OLS auth JSON file")
    p_proj.add_argument("--json", action="store_true", help="Output raw JSON")
    p_proj.set_defaults(func=cmd_projects)

    p_pull = sub.add_parser("pull", help="Pull comments and high-res crops/context/refs into local inbox dir.")
    p_pull.add_argument("--status", default="open", choices=("open", "resolved", "all"), help="Filter status (default: open)")
    p_pull.add_argument("--mine", action="store_true", help="Only pull comments authored by the authenticated user")
    p_pull.add_argument("--visibility", default="all", choices=("all", "public", "private"), help="Filter by visibility (default: all)")
    p_pull.add_argument("--project", help="Override project ID or name")
    p_pull.add_argument("--out", help="Override output directory")
    p_pull.add_argument("--url", help="Override Overleaf base URL")
    p_pull.add_argument("--token", help="Override CLI Token")
    p_pull.add_argument("--auth-file", help="Path to .olauth / OLS auth JSON file")
    p_pull.add_argument("--copy", action="store_true", help="Copy an AI agent trigger prompt to the system clipboard")
    p_pull.set_defaults(func=cmd_pull)

    p_list = sub.add_parser("list", help="List comments for the bound project.")
    p_list.add_argument("--status", default="open", choices=("open", "resolved", "all"), help="Filter status (default: open)")
    p_list.add_argument("--mine", action="store_true", help="Only list comments authored by the authenticated user")
    p_list.add_argument("--visibility", default="all", choices=("all", "public", "private"), help="Filter by visibility (default: all)")
    p_list.add_argument("--project", help="Override project ID or name")
    p_list.add_argument("--url", help="Override Overleaf base URL")
    p_list.add_argument("--token", help="Override CLI Token")
    p_list.add_argument("--auth-file", help="Path to .olauth / OLS auth JSON file")
    p_list.add_argument("--json", action="store_true", help="Output raw JSON")
    p_list.set_defaults(func=cmd_list)

    p_res = sub.add_parser("resolve", help="Mark comments as resolved on Overleaf.")
    p_res.add_argument("ids", nargs="*", help="Comment short IDs (e.g. c01 c02) or UUIDs")
    p_res.add_argument("--all", action="store_true", help="Resolve all open comments in the project")
    p_res.add_argument("--mine", action="store_true", help="Only resolve comments authored by the authenticated user")
    p_res.add_argument("--note", default="", help="Optional resolution note")
    p_res.add_argument("--project", help="Override project ID or name")
    p_res.add_argument("--url", help="Override Overleaf base URL")
    p_res.add_argument("--token", help="Override CLI Token")
    p_res.add_argument("--auth-file", help="Path to .olauth / OLS auth JSON file")
    p_res.set_defaults(func=cmd_resolve)

    return parser


def main(argv: Optional[list[str]] = None) -> None:
    parser = build_parser()
    args = parser.parse_args(argv)
    args.func(args)


def main_ols(argv: Optional[list[str]] = None) -> None:
    parser = build_parser(default_prog="ols-comments")
    args = parser.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
