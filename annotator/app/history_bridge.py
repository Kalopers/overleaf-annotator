from __future__ import annotations

import asyncio
import logging
import re
from datetime import datetime, timezone
from typing import Any, Optional

import httpx

from .auth import get_http_client
from .storage import ensure_valid_project_id

logger = logging.getLogger("annotator.history_bridge")

_CSRF_META_RE = re.compile(
    r"""<meta[^>]+name=["']ol-csrfToken["'][^>]+content=["']([^"']+)["']""",
    re.IGNORECASE,
)
_CSRF_META_ALT_RE = re.compile(
    r"""<meta[^>]+content=["']([^"']+)["'][^>]+name=["']ol-csrfToken["']""",
    re.IGNORECASE,
)


def _iso_to_epoch_ms(iso_str: Optional[str]) -> Optional[int]:
    if not iso_str:
        return None
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp() * 1000)
    except Exception:
        return None


def _normalize_labels(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        ver = item.get("version")
        try:
            ver_int = int(ver) if ver is not None else None
        except (TypeError, ValueError):
            ver_int = None
        if ver_int is None:
            continue
        out.append(
            {
                "id": str(item.get("id") or ""),
                "comment": str(item.get("comment") or ""),
                "version": ver_int,
                "created_at": str(item.get("created_at") or ""),
                "user_id": str(item.get("user_id") or ""),
                "user_display_name": str(item.get("user_display_name") or ""),
            }
        )
    out.sort(key=lambda x: (x["version"], x["created_at"]), reverse=True)
    return out


def _normalize_updates(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, dict) or not isinstance(raw.get("updates"), list):
        return []
    out: list[dict[str, Any]] = []
    for item in raw["updates"]:
        if not isinstance(item, dict):
            continue
        try:
            from_v = int(item.get("fromV"))
            to_v = int(item.get("toV"))
        except (TypeError, ValueError):
            continue
        meta = item.get("meta") if isinstance(item.get("meta"), dict) else {}
        users: list[str] = []
        for u in meta.get("users") or []:
            if isinstance(u, dict):
                name = " ".join(
                    p for p in ((u.get("first_name") or "").strip(), (u.get("last_name") or "").strip()) if p
                ) or (u.get("email") or "").strip()
                if name and name not in users:
                    users.append(name)
        out.append(
            {
                "from_v": from_v,
                "to_v": to_v,
                "start_ts": meta.get("start_ts"),
                "end_ts": meta.get("end_ts"),
                "pathnames": [str(p) for p in (item.get("pathnames") or []) if p],
                "users": users,
            }
        )
    out.sort(key=lambda x: x["to_v"], reverse=True)
    return out


async def fetch_latest_history_version(
    project_id: str,
    cookie_header: Optional[str],
    timeout: float = 2.0,
) -> Optional[int]:
    """Quickly fetch Overleaf's latest History toV version (fails silently)."""
    if not cookie_header:
        return None
    pid = ensure_valid_project_id(project_id)
    client = get_http_client()
    try:
        resp = await client.get(
            f"/project/{pid}/updates",
            params={"min_count": "1"},
            headers={"Cookie": cookie_header, "Accept": "application/json"},
            timeout=timeout,
        )
        if resp.status_code != 200:
            return None
        updates = _normalize_updates(resp.json())
        if not updates:
            return None
        return updates[0]["to_v"]
    except Exception as exc:
        logger.debug("fetch_latest_history_version skipped for %s: %s", pid, exc)
        return None


async def fetch_overleaf_history_meta(
    project_id: str,
    cookie_header: Optional[str],
    min_count: int = 30,
) -> dict[str, Any]:
    """Fetch Overleaf native History labels & recent updates (never raises 500)."""
    if not cookie_header:
        return {
            "available": False,
            "reason": "cookie_required",
            "labels": [],
            "updates": [],
            "latest_version": None,
        }

    pid = ensure_valid_project_id(project_id)
    client = get_http_client()
    headers = {"Cookie": cookie_header, "Accept": "application/json"}

    async def _get_labels() -> Optional[list[dict[str, Any]]]:
        resp = await client.get(f"/project/{pid}/labels", headers=headers, timeout=4.0)
        if resp.status_code != 200:
            return None
        return _normalize_labels(resp.json())

    async def _get_updates() -> Optional[list[dict[str, Any]]]:
        resp = await client.get(
            f"/project/{pid}/updates",
            params={"min_count": str(min_count)},
            headers=headers,
            timeout=4.0,
        )
        if resp.status_code != 200:
            return None
        return _normalize_updates(resp.json())

    labels_res, updates_res = await asyncio.gather(
        _get_labels(), _get_updates(), return_exceptions=True
    )
    labels = labels_res if isinstance(labels_res, list) else None
    updates = updates_res if isinstance(updates_res, list) else None

    if labels is None and updates is None:
        return {
            "available": False,
            "reason": "upstream_unavailable",
            "labels": [],
            "updates": [],
            "latest_version": None,
        }

    labels_list = labels or []
    updates_list = updates or []
    latest_v = updates_list[0]["to_v"] if updates_list else (labels_list[0]["version"] if labels_list else None)
    return {
        "available": True,
        "labels": labels_list,
        "updates": updates_list,
        "latest_version": latest_v,
    }


def enrich_snapshots_with_history(
    snapshots: list[dict[str, Any]],
    history_meta: dict[str, Any],
) -> list[dict[str, Any]]:
    """Attach matching Overleaf native labels & effective history_version to snapshots."""
    labels = history_meta.get("labels") or []
    updates = history_meta.get("updates") or []

    labels_by_ver: dict[int, list[dict[str, Any]]] = {}
    for lb in labels:
        labels_by_ver.setdefault(int(lb["version"]), []).append(lb)

    enriched: list[dict[str, Any]] = []
    for snap in snapshots:
        item = dict(snap)
        hv = item.get("history_version")
        snap_ms = _iso_to_epoch_ms(item.get("created_at"))

        # For backfilled snapshots lacking stored history_version, infer nearest Overleaf update <= snap time
        effective_hv = hv
        if effective_hv is None and snap_ms is not None and updates:
            for upd in updates:
                end_ts = upd.get("end_ts")
                if isinstance(end_ts, (int, float)) and end_ts <= snap_ms + 45_000:
                    effective_hv = int(upd["to_v"])
                    break

        matched_labels: list[dict[str, Any]] = []
        seen_ids: set[str] = set()
        if effective_hv is not None and effective_hv in labels_by_ver:
            for lb in labels_by_ver[effective_hv]:
                if lb["id"] not in seen_ids:
                    seen_ids.add(lb["id"])
                    matched_labels.append(lb)

        # Fallback: ONLY when history version is unknown, match Overleaf labels within 10 minutes
        if not matched_labels and effective_hv is None and snap_ms is not None and labels:
            best_lb = None
            best_delta = 10 * 60 * 1000
            for lb in labels:
                lb_ms = _iso_to_epoch_ms(lb.get("created_at"))
                if lb_ms is None:
                    continue
                delta = abs(lb_ms - snap_ms)
                if delta <= best_delta:
                    best_delta = delta
                    best_lb = lb
            if best_lb is not None:
                matched_labels.append(best_lb)
                if effective_hv is None:
                    effective_hv = int(best_lb["version"])

        item["effective_history_version"] = effective_hv
        item["overleaf_labels"] = matched_labels
        enriched.append(item)
    return enriched


async def fetch_overleaf_tex_diff(
    project_id: str,
    from_v: int,
    to_v: int,
    cookie_header: Optional[str],
    pathname: Optional[str] = None,
) -> dict[str, Any]:
    """Proxy Overleaf native filetree/diff and per-file /diff gracefully."""
    if not cookie_header:
        return {
            "available": False,
            "reason": "cookie_required",
            "from_v": from_v,
            "to_v": to_v,
            "files": [],
            "pathname": pathname,
            "binary": False,
            "chunks": [],
        }

    pid = ensure_valid_project_id(project_id)
    v_from = int(from_v)
    v_to = int(to_v)
    if v_from == v_to:
        return {
            "available": True,
            "from_v": v_from,
            "to_v": v_to,
            "files": [],
            "pathname": pathname,
            "binary": False,
            "chunks": [],
        }

    # Overleaf expects from <= to
    swapped = False
    if v_from > v_to:
        v_from, v_to = v_to, v_from
        swapped = True

    client = get_http_client()
    headers = {"Cookie": cookie_header, "Accept": "application/json"}

    try:
        if pathname:
            clean_path = pathname.strip().lstrip("/")
            if not clean_path or ".." in clean_path.split("/"):
                return {
                    "available": False,
                    "reason": "invalid_pathname",
                    "from_v": v_from,
                    "to_v": v_to,
                    "pathname": pathname,
                    "binary": False,
                    "chunks": [],
                }
            resp = await client.get(
                f"/project/{pid}/diff",
                params={"from": str(v_from), "to": str(v_to), "pathname": clean_path},
                headers=headers,
                timeout=8.0,
            )
            if resp.status_code != 200:
                return {
                    "available": False,
                    "reason": f"upstream_http_{resp.status_code}",
                    "from_v": v_from,
                    "to_v": v_to,
                    "pathname": clean_path,
                    "binary": False,
                    "chunks": [],
                }
            data = resp.json()
            raw_diff = data.get("diff") if isinstance(data, dict) else None
            if isinstance(raw_diff, dict) and raw_diff.get("binary"):
                return {
                    "available": True,
                    "from_v": v_from,
                    "to_v": v_to,
                    "swapped": swapped,
                    "pathname": clean_path,
                    "binary": True,
                    "chunks": [],
                }
            chunks: list[dict[str, Any]] = []
            if isinstance(raw_diff, list):
                for ch in raw_diff:
                    if not isinstance(ch, dict):
                        continue
                    if "u" in ch:
                        chunks.append({"type": "equal", "text": str(ch["u"])})
                    elif "i" in ch:
                        chunks.append({"type": "insert", "text": str(ch["i"])})
                    elif "d" in ch:
                        chunks.append({"type": "delete", "text": str(ch["d"])})
            return {
                "available": True,
                "from_v": v_from,
                "to_v": v_to,
                "swapped": swapped,
                "pathname": clean_path,
                "binary": False,
                "chunks": chunks,
            }

        resp = await client.get(
            f"/project/{pid}/filetree/diff",
            params={"from": str(v_from), "to": str(v_to)},
            headers=headers,
            timeout=8.0,
        )
        if resp.status_code != 200:
            return {
                "available": False,
                "reason": f"upstream_http_{resp.status_code}",
                "from_v": v_from,
                "to_v": v_to,
                "files": [],
            }
        data = resp.json()
        raw_files = data.get("diff") if isinstance(data, dict) else []
        changed_files: list[dict[str, Any]] = []
        if isinstance(raw_files, list):
            for entry in raw_files:
                if not isinstance(entry, dict):
                    continue
                op = entry.get("operation")
                if op not in ("edited", "added", "renamed", "removed"):
                    continue
                changed_files.append(
                    {
                        "pathname": str(entry.get("pathname") or ""),
                        "operation": str(op),
                        "old_pathname": entry.get("oldPathname"),
                        "new_pathname": entry.get("newPathname"),
                        "editable": bool(entry.get("editable", True)),
                    }
                )
        changed_files.sort(key=lambda f: (0 if f["pathname"].endswith(".tex") else 1, f["pathname"]))
        return {
            "available": True,
            "from_v": v_from,
            "to_v": v_to,
            "swapped": swapped,
            "files": changed_files,
            "total_files_count": len(raw_files) if isinstance(raw_files, list) else 0,
        }
    except httpx.HTTPError as exc:
        logger.debug("Overleaf tex-diff error for %s: %s", pid, exc)
        return {
            "available": False,
            "reason": "upstream_error",
            "from_v": v_from,
            "to_v": v_to,
            "files": [],
            "pathname": pathname,
            "binary": False,
            "chunks": [],
        }


async def create_overleaf_history_label(
    project_id: str,
    version: Optional[int],
    comment: str,
    cookie_header: Optional[str],
) -> dict[str, Any]:
    """Best-effort sync of a named snapshot label to Overleaf History Labels."""
    clean_comment = (comment or "").strip()
    if not cookie_header or version is None or not clean_comment:
        return {"synced_to_overleaf": False, "reason": "missing_context"}

    pid = ensure_valid_project_id(project_id)
    client = get_http_client()
    try:
        # Obtain CSRF token from project page HTML (required by Overleaf POST /labels)
        page_resp = await client.get(
            f"/project/{pid}",
            headers={"Cookie": cookie_header, "Accept": "text/html"},
            timeout=4.0,
        )
        if page_resp.status_code != 200:
            return {"synced_to_overleaf": False, "reason": f"csrf_http_{page_resp.status_code}"}

        html = page_resp.text
        m = _CSRF_META_RE.search(html) or _CSRF_META_ALT_RE.search(html)
        if not m:
            return {"synced_to_overleaf": False, "reason": "csrf_not_found"}
        csrf_token = m.group(1)

        resp = await client.post(
            f"/project/{pid}/labels",
            headers={
                "Cookie": cookie_header,
                "X-Csrf-Token": csrf_token,
                "Accept": "application/json",
            },
            json={"comment": clean_comment, "version": int(version)},
            timeout=4.0,
        )
        if resp.status_code not in (200, 201):
            return {"synced_to_overleaf": False, "reason": f"upstream_http_{resp.status_code}"}
        return {"synced_to_overleaf": True, "overleaf_label": resp.json()}
    except Exception as exc:
        logger.debug("create_overleaf_history_label failed for %s: %s", pid, exc)
        return {"synced_to_overleaf": False, "reason": "upstream_error"}
