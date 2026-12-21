from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from typing import Any, Optional

import httpx
from fastapi import HTTPException, Request

from .config import AUTH_CACHE_TTL, OVERLEAF_URL
from .db import get_conn, upsert_project, utc_now_iso
from .storage import ensure_valid_project_id

PBKDF2_ITERATIONS = 120_000
# Overleaf CE /user/projects emits 'readWrite' for invited editors and 'readAndWrite' for token editors
WRITE_ACCESS_LEVELS = frozenset({"owner", "readWrite", "readAndWrite", "review"})


def can_write_access_level(access_level: Optional[str]) -> bool:
    return (access_level or "") in WRITE_ACCESS_LEVELS


@dataclass
class AuthPrincipal:
    user_id: str
    user_name: str
    user_email: str
    auth_mode: str  # "cookie" | "token"
    cookie_header: Optional[str] = None
    token_id: Optional[str] = None
    allowed_project_ids: Optional[set[str]] = None
    project_permissions: Optional[dict[str, str]] = None


class _TTLCache:
    def __init__(self, ttl_seconds: float):
        self.ttl = max(1.0, ttl_seconds)
        self._store: dict[str, tuple[float, Any]] = {}

    def get(self, key: str) -> Any:
        item = self._store.get(key)
        if not item:
            return None
        expires_at, value = item
        if time.monotonic() > expires_at:
            self._store.pop(key, None)
            return None
        return value

    def set(self, key: str, value: Any) -> None:
        if len(self._store) > 2048:
            now = time.monotonic()
            expired = [k for k, (exp, _) in self._store.items() if now > exp]
            for k in expired:
                self._store.pop(k, None)
        self._store[key] = (time.monotonic() + self.ttl, value)


_user_cache = _TTLCache(AUTH_CACHE_TTL)
_user_projects_cache = _TTLCache(AUTH_CACHE_TTL)
_project_access_cache = _TTLCache(AUTH_CACHE_TTL)

_http_client: Optional[httpx.AsyncClient] = None


def get_http_client() -> httpx.AsyncClient:
    global _http_client
    if _http_client is None:
        _http_client = httpx.AsyncClient(
            base_url=OVERLEAF_URL,
            timeout=httpx.Timeout(10.0, connect=5.0),
            follow_redirects=False,
        )
    return _http_client


async def close_http_client() -> None:
    global _http_client
    if _http_client is not None:
        await _http_client.aclose()
        _http_client = None


def _hash_secret(secret: str, salt_hex: str) -> str:
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        secret.encode("utf-8"),
        bytes.fromhex(salt_hex),
        PBKDF2_ITERATIONS,
    )
    return dk.hex()


def _cookie_fingerprint(cookie_header: str) -> str:
    return hashlib.sha256(cookie_header.encode("utf-8")).hexdigest()


async def _fetch_overleaf_user(cookie_header: str) -> dict[str, str]:
    key = _cookie_fingerprint(cookie_header)
    cached = _user_cache.get(key)
    if cached is not None:
        return cached

    client = get_http_client()
    try:
        resp = await client.get(
            "/user/personal_info",
            headers={
                "Cookie": cookie_header,
                "Accept": "application/json",
            },
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=503,
            detail="Unable to reach Overleaf authentication service",
        ) from exc

    if resp.status_code != 200:
        raise HTTPException(status_code=401, detail="Not authenticated with Overleaf")

    try:
        data = resp.json()
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid Overleaf auth response") from exc

    user_id = str(data.get("id") or "").strip()
    if not user_id:
        raise HTTPException(status_code=401, detail="Not authenticated with Overleaf")

    first = (data.get("first_name") or "").strip()
    last = (data.get("last_name") or "").strip()
    email = (data.get("email") or "").strip()
    full_name = " ".join(part for part in (first, last) if part) or email or user_id

    user_info = {"id": user_id, "name": full_name, "email": email}
    _user_cache.set(key, user_info)
    return user_info


async def fetch_overleaf_user_projects(cookie_header: str) -> list[dict[str, str]]:
    client = get_http_client()
    try:
        resp = await client.get(
            "/user/projects",
            headers={
                "Cookie": cookie_header,
                "Accept": "application/json",
            },
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=503,
            detail="Unable to reach Overleaf project service",
        ) from exc

    if resp.status_code == 401 or resp.status_code in (301, 302, 303, 307, 308):
        raise HTTPException(status_code=401, detail="Not authenticated with Overleaf")
    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail="Failed to query Overleaf projects")

    try:
        payload = resp.json()
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="Invalid Overleaf projects response") from exc

    projects_raw = payload.get("projects") or []
    projects: list[dict[str, str]] = []
    level_map: dict[str, str] = {}
    fp = _cookie_fingerprint(cookie_header)
    for item in projects_raw:
        pid = str(item.get("_id") or item.get("id") or "").strip().lower()
        name = str(item.get("name") or "").strip()
        access_level = str(item.get("accessLevel") or "").strip() or "readOnly"
        if pid and len(pid) == 24:
            upsert_project(pid, name)
            level_map[pid] = access_level
            _project_access_cache.set(f"{fp}:{pid}", access_level)
            projects.append(
                {
                    "project_id": pid,
                    "name": name or pid,
                    "access_level": access_level,
                }
            )
    _user_projects_cache.set(fp, level_map)
    return projects


def _verify_bearer_token(raw_token: str) -> AuthPrincipal:
    # Expected format: olc_<token_id>_<secret>
    token = raw_token.strip()
    if not token.startswith("olc_"):
        raise HTTPException(status_code=401, detail="Invalid API token")
    parts = token.split("_", 2)
    if len(parts) != 3 or not parts[1] or not parts[2]:
        raise HTTPException(status_code=401, detail="Invalid API token format")
    token_id, secret = parts[1], parts[2]

    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM api_tokens WHERE id = ? AND revoked_at IS NULL",
            (token_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=401, detail="Invalid or revoked API token")

        computed = _hash_secret(secret, row["salt"])
        if not hmac.compare_digest(computed, row["token_hash"]):
            raise HTTPException(status_code=401, detail="Invalid or revoked API token")

        conn.execute(
            "UPDATE api_tokens SET last_used_at = ? WHERE id = ?",
            (utc_now_iso(), token_id),
        )

    allowed_ids = {
        str(pid).lower()
        for pid in json.loads(row["allowed_project_ids_json"] or "[]")
        if pid
    }
    raw_perms = row["project_permissions_json"] if "project_permissions_json" in row.keys() else "{}"
    project_perms = {
        str(k).lower(): str(v)
        for k, v in (json.loads(raw_perms or "{}") or {}).items()
        if k and v
    }
    return AuthPrincipal(
        user_id=row["user_id"],
        user_name=row["user_name"] or row["user_email"] or row["user_id"],
        user_email=row["user_email"] or "",
        auth_mode="token",
        token_id=row["id"],
        allowed_project_ids=allowed_ids,
        project_permissions=project_perms,
    )


async def authenticate_request(request: Request) -> AuthPrincipal:
    auth_header = (request.headers.get("authorization") or "").strip()
    if auth_header:
        scheme, _, value = auth_header.partition(" ")
        if scheme.lower() != "bearer" or not value.strip():
            raise HTTPException(status_code=401, detail="Invalid Authorization header")
        return _verify_bearer_token(value)

    cookie_header = (request.headers.get("cookie") or "").strip()
    if not cookie_header:
        raise HTTPException(status_code=401, detail="Authentication required")

    user_info = await _fetch_overleaf_user(cookie_header)
    return AuthPrincipal(
        user_id=user_info["id"],
        user_name=user_info["name"],
        user_email=user_info["email"],
        auth_mode="cookie",
        cookie_header=cookie_header,
    )


async def require_cookie_principal(request: Request) -> AuthPrincipal:
    auth_header = (request.headers.get("authorization") or "").strip()
    if auth_header:
        raise HTTPException(
            status_code=403,
            detail="Token management requires an authenticated Overleaf browser session",
        )
    principal = await authenticate_request(request)
    if principal.auth_mode != "cookie":
        raise HTTPException(
            status_code=403,
            detail="Token management requires an authenticated Overleaf browser session",
        )
    return principal


async def get_project_access_level(principal: AuthPrincipal, project_id: str) -> tuple[str, str]:
    pid = ensure_valid_project_id(project_id)

    if principal.auth_mode == "token":
        if not principal.allowed_project_ids or pid not in principal.allowed_project_ids:
            raise HTTPException(
                status_code=403,
                detail="API token is not authorized for this project",
            )
        # Legacy tokens created prior to project_permissions_json default to readAndWrite
        level = (principal.project_permissions or {}).get(pid) or "readAndWrite"
        return pid, level

    cookie_header = principal.cookie_header or ""
    fp = _cookie_fingerprint(cookie_header)
    cache_key = f"{fp}:{pid}"
    cached_level = _project_access_cache.get(cache_key)
    if isinstance(cached_level, str) and cached_level:
        return pid, cached_level

    # 1) Check cached /user/projects map first (authoritative accessLevel)
    level_map = _user_projects_cache.get(fp)
    if isinstance(level_map, dict) and pid in level_map:
        level = level_map[pid]
        _project_access_cache.set(cache_key, level)
        return pid, level

    # 2) Refresh /user/projects once to pick up newly created/shared projects & exact accessLevel
    try:
        await fetch_overleaf_user_projects(cookie_header)
    except HTTPException as exc:
        if exc.status_code == 401:
            raise
    refreshed_map = _user_projects_cache.get(fp)
    if isinstance(refreshed_map, dict) and pid in refreshed_map:
        level = refreshed_map[pid]
        _project_access_cache.set(cache_key, level)
        return pid, level

    # 3) Fallback: verify link-shared or archived project via /project/{pid}/entities (fail-closed readOnly)
    client = get_http_client()
    try:
        resp = await client.get(
            f"/project/{pid}/entities",
            headers={
                "Cookie": cookie_header,
                "Accept": "application/json",
            },
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=503,
            detail="Unable to verify project access with Overleaf",
        ) from exc

    if resp.status_code == 200:
        _project_access_cache.set(cache_key, "readOnly")
        return pid, "readOnly"
    if resp.status_code == 401:
        raise HTTPException(status_code=401, detail="Not authenticated with Overleaf")
    raise HTTPException(status_code=403, detail="No access to this Overleaf project")


async def require_project_access(
    principal: AuthPrincipal,
    project_id: str,
    require_write: bool = False,
) -> str:
    pid, access_level = await get_project_access_level(principal, project_id)
    if require_write and not can_write_access_level(access_level):
        raise HTTPException(status_code=403, detail="Read-only access")
    return pid


def create_api_token(
    principal: AuthPrincipal,
    name: str,
    allowed_project_ids: list[str],
    scope: str = "projects",
    project_permissions: Optional[dict[str, str]] = None,
) -> dict[str, Any]:
    token_id = secrets.token_hex(6)  # 12 hex chars
    secret = secrets.token_urlsafe(32)
    raw_token = f"olc_{token_id}_{secret}"
    token_prefix = raw_token[:16] + "..."
    salt_hex = secrets.token_hex(16)
    token_hash = _hash_secret(secret, salt_hex)
    now = utc_now_iso()
    clean_pids = sorted({pid.lower() for pid in allowed_project_ids})
    clean_perms = {
        pid: (project_permissions or {}).get(pid, "readAndWrite")
        for pid in clean_pids
    }

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO api_tokens (
                id, name, token_prefix, salt, token_hash,
                user_id, user_email, user_name, scope,
                allowed_project_ids_json, project_permissions_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                token_id,
                name.strip() or "CLI Token",
                token_prefix,
                salt_hex,
                token_hash,
                principal.user_id,
                principal.user_email,
                principal.user_name,
                scope,
                json.dumps(clean_pids),
                json.dumps(clean_perms),
                now,
            ),
        )

    return {
        "id": token_id,
        "name": name.strip() or "CLI Token",
        "token": raw_token,  # Shown ONCE only
        "token_prefix": token_prefix,
        "scope": scope,
        "allowed_project_ids": clean_pids,
        "project_permissions": clean_perms,
        "created_at": now,
    }


def list_user_tokens(user_id: str) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, name, token_prefix, scope, allowed_project_ids_json,
                   project_permissions_json, created_at, last_used_at, revoked_at
            FROM api_tokens
            WHERE user_id = ? AND revoked_at IS NULL
            ORDER BY created_at DESC, rowid DESC
            """,
            (user_id,),
        ).fetchall()
    return [
        {
            "id": r["id"],
            "name": r["name"],
            "token_prefix": r["token_prefix"],
            "scope": r["scope"],
            "allowed_project_ids": json.loads(r["allowed_project_ids_json"] or "[]"),
            "project_permissions": json.loads(r["project_permissions_json"] or "{}"),
            "created_at": r["created_at"],
            "last_used_at": r["last_used_at"],
        }
        for r in rows
    ]


def revoke_user_token(user_id: str, token_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute(
            """
            UPDATE api_tokens
            SET revoked_at = ?
            WHERE id = ? AND user_id = ? AND revoked_at IS NULL
            """,
            (utc_now_iso(), token_id, user_id),
        )
        return cur.rowcount > 0
