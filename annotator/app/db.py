from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator, Optional

from .config import (
    ASSETS_DIR,
    DATA_DIR,
    DB_PATH,
    DIFF_CACHE_DIR,
    PAGE_RENDERS_DIR,
    SNAPSHOT_MAX_UNLABELED,
    SNAPSHOTS_DIR,
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    SNAPSHOTS_DIR.mkdir(parents=True, exist_ok=True)
    DIFF_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    PAGE_RENDERS_DIR.mkdir(parents=True, exist_ok=True)
    with get_conn() as conn:
        conn.executescript(
            """
            PRAGMA journal_mode=WAL;
            PRAGMA foreign_keys=ON;

            CREATE TABLE IF NOT EXISTS projects (
                project_id TEXT PRIMARY KEY,
                name TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS project_counters (
                project_id TEXT PRIMARY KEY,
                next_seq INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS project_revisions (
                project_id TEXT PRIMARY KEY,
                revision INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS comments (
                id TEXT PRIMARY KEY,
                short_id TEXT NOT NULL,
                project_id TEXT NOT NULL,
                target_type TEXT NOT NULL,
                page INTEGER,
                build_fingerprint TEXT,
                file_path TEXT,
                start_line INTEGER,
                end_line INTEGER,
                bbox_json TEXT,
                highlight_rects_json TEXT,
                quote TEXT,
                context_before TEXT,
                context_after TEXT,
                nearby_text TEXT,
                synctex_file TEXT,
                synctex_line INTEGER,
                crop_asset TEXT,
                context_asset TEXT,
                ref_images_json TEXT NOT NULL DEFAULT '[]',
                comment TEXT NOT NULL,
                author_id TEXT NOT NULL,
                author_name TEXT NOT NULL,
                author_email TEXT NOT NULL DEFAULT '',
                visibility TEXT NOT NULL DEFAULT 'public',
                status TEXT NOT NULL DEFAULT 'open',
                resolution_note TEXT NOT NULL DEFAULT '',
                resolved_at TEXT,
                resolved_by TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                deleted_at TEXT,
                UNIQUE(project_id, short_id)
            );

            CREATE INDEX IF NOT EXISTS idx_comments_project_status
                ON comments(project_id, status, deleted_at);

            CREATE TABLE IF NOT EXISTS comment_replies (
                id TEXT PRIMARY KEY,
                comment_id TEXT NOT NULL,
                project_id TEXT NOT NULL,
                body TEXT NOT NULL,
                author_id TEXT NOT NULL,
                author_name TEXT NOT NULL,
                author_email TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                deleted_at TEXT,
                FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_replies_project_comment
                ON comment_replies(project_id, comment_id, deleted_at);

            CREATE TABLE IF NOT EXISTS api_tokens (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                token_prefix TEXT NOT NULL,
                salt TEXT NOT NULL,
                token_hash TEXT NOT NULL,
                user_id TEXT NOT NULL,
                user_email TEXT NOT NULL DEFAULT '',
                user_name TEXT NOT NULL DEFAULT '',
                scope TEXT NOT NULL DEFAULT 'projects',
                allowed_project_ids_json TEXT NOT NULL DEFAULT '[]',
                project_permissions_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL,
                last_used_at TEXT,
                revoked_at TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_api_tokens_user
                ON api_tokens(user_id, revoked_at);

            CREATE TABLE IF NOT EXISTS pdf_snapshots (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                page_hashes_json TEXT NOT NULL,
                page_count INTEGER NOT NULL DEFAULT 0,
                file_size INTEGER NOT NULL DEFAULT 0,
                filename TEXT NOT NULL,
                label TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL DEFAULT 'auto',
                history_version INTEGER,
                created_by_id TEXT NOT NULL DEFAULT '',
                created_by_name TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(project_id, content_hash)
            );

            CREATE INDEX IF NOT EXISTS idx_pdf_snapshots_project_time
                ON pdf_snapshots(project_id, created_at DESC);
            """
        )
        # Backward-compatible schema migrations for existing SQLite databases
        tok_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(api_tokens)").fetchall()
        }
        if "project_permissions_json" not in tok_cols:
            conn.execute(
                "ALTER TABLE api_tokens ADD COLUMN project_permissions_json TEXT NOT NULL DEFAULT '{}'"
            )
        comment_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(comments)").fetchall()
        }
        if "visibility" not in comment_cols:
            conn.execute(
                "ALTER TABLE comments ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'"
            )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_comments_project_vis ON comments(project_id, visibility, author_id, deleted_at)"
        )


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000")
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
    finally:
        conn.close()


def upsert_project(project_id: str, name: Optional[str]) -> None:
    clean_name = (name or "").strip()
    now = utc_now_iso()
    with get_conn() as conn:
        if clean_name:
            conn.execute(
                """
                INSERT INTO projects (project_id, name, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(project_id) DO UPDATE SET
                    name = excluded.name,
                    updated_at = excluded.updated_at
                """,
                (project_id, clean_name, now),
            )
        else:
            conn.execute(
                """
                INSERT OR IGNORE INTO projects (project_id, name, updated_at)
                VALUES (?, '', ?)
                """,
                (project_id, now),
            )


def get_project_names(project_ids: list[str]) -> dict[str, str]:
    if not project_ids:
        return {}
    placeholders = ",".join("?" for _ in project_ids)
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT project_id, name FROM projects WHERE project_id IN ({placeholders})",
            project_ids,
        ).fetchall()
    return {row["project_id"]: row["name"] for row in rows}


def get_project_comment_counts(
    project_ids: list[str],
    viewer_user_id: Optional[str] = None,
    mine_only: bool = False,
) -> dict[str, dict[str, int]]:
    if not project_ids:
        return {}
    placeholders = ",".join("?" for _ in project_ids)
    params: list[Any] = list(project_ids)
    if mine_only and viewer_user_id:
        vis_clause = "AND author_id = ?"
        params.append(viewer_user_id)
    elif viewer_user_id:
        vis_clause = "AND (visibility = 'public' OR author_id = ?)"
        params.append(viewer_user_id)
    else:
        vis_clause = "AND visibility = 'public'"

    with get_conn() as conn:
        rows = conn.execute(
            f"""
            SELECT
                project_id,
                SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count,
                SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved_count,
                SUM(CASE WHEN visibility = 'private' THEN 1 ELSE 0 END) AS private_count,
                COUNT(*) AS total_count
            FROM comments
            WHERE deleted_at IS NULL AND project_id IN ({placeholders}) {vis_clause}
            GROUP BY project_id
            """,
            params,
        ).fetchall()
    result: dict[str, dict[str, int]] = {}
    for row in rows:
        result[row["project_id"]] = {
            "open_count": int(row["open_count"] or 0),
            "resolved_count": int(row["resolved_count"] or 0),
            "private_count": int(row["private_count"] or 0),
            "total_count": int(row["total_count"] or 0),
        }
    return result


def allocate_short_id(project_id: str) -> str:
    with get_conn() as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            row = conn.execute(
                "SELECT next_seq FROM project_counters WHERE project_id = ?",
                (project_id,),
            ).fetchone()
            if row is None:
                seq = 1
                conn.execute(
                    "INSERT INTO project_counters (project_id, next_seq) VALUES (?, ?)",
                    (project_id, 2),
                )
            else:
                seq = int(row["next_seq"])
                conn.execute(
                    "UPDATE project_counters SET next_seq = ? WHERE project_id = ?",
                    (seq + 1, project_id),
                )
            conn.execute("COMMIT")
            return f"c{seq:02d}"
        except Exception:
            conn.execute("ROLLBACK")
            raise


def get_project_revision(project_id: str) -> int:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT revision FROM project_revisions WHERE project_id = ?",
            (project_id,),
        ).fetchone()
    return int(row["revision"]) if row else 0


def _bump_revision_in_conn(conn: sqlite3.Connection, project_id: str) -> int:
    now = utc_now_iso()
    conn.execute(
        """
        INSERT INTO project_revisions (project_id, revision, updated_at)
        VALUES (?, 1, ?)
        ON CONFLICT(project_id) DO UPDATE SET
            revision = revision + 1,
            updated_at = excluded.updated_at
        """,
        (project_id, now),
    )
    row = conn.execute(
        "SELECT revision FROM project_revisions WHERE project_id = ?",
        (project_id,),
    ).fetchone()
    return int(row["revision"]) if row else 1


def serialize_reply(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "comment_id": row["comment_id"],
        "body": row["body"],
        "author": {
            "id": row["author_id"],
            "name": row["author_name"],
            "email": row["author_email"],
        },
        "created_at": row["created_at"],
    }


def _load_replies_map(
    conn: sqlite3.Connection,
    project_id: str,
    comment_ids: Optional[list[str]] = None,
    only_author_id: Optional[str] = None,
) -> dict[str, list[dict[str, Any]]]:
    author_clause = " AND author_id = ?" if only_author_id else ""
    if comment_ids is not None:
        if not comment_ids:
            return {}
        placeholders = ",".join("?" for _ in comment_ids)
        params: list[Any] = [project_id, *comment_ids]
        if only_author_id:
            params.append(only_author_id)
        rows = conn.execute(
            f"""
            SELECT * FROM comment_replies
            WHERE project_id = ? AND deleted_at IS NULL AND comment_id IN ({placeholders}){author_clause}
            ORDER BY created_at ASC, rowid ASC
            """,
            params,
        ).fetchall()
    else:
        params = [project_id]
        if only_author_id:
            params.append(only_author_id)
        rows = conn.execute(
            f"""
            SELECT * FROM comment_replies
            WHERE project_id = ? AND deleted_at IS NULL{author_clause}
            ORDER BY created_at ASC, rowid ASC
            """,
            params,
        ).fetchall()

    grouped: dict[str, list[dict[str, Any]]] = {}
    for r in rows:
        grouped.setdefault(r["comment_id"], []).append(serialize_reply(r))
    return grouped


def serialize_comment(
    row: sqlite3.Row,
    replies: Optional[list[dict[str, Any]]] = None,
) -> dict[str, Any]:
    pid = row["project_id"]
    bbox = json.loads(row["bbox_json"]) if row["bbox_json"] else None
    highlight_rects = (
        json.loads(row["highlight_rects_json"]) if row["highlight_rects_json"] else None
    )
    raw_refs = json.loads(row["ref_images_json"] or "[]")
    ref_images = [
        {
            "filename": r["filename"],
            "url": f"/_annotator/api/projects/{pid}/assets/{r['filename']}",
            "width": r.get("width", 0),
            "height": r.get("height", 0),
        }
        for r in raw_refs
    ]
    crop_asset = row["crop_asset"]
    context_asset = row["context_asset"]

    return {
        "id": row["id"],
        "short_id": row["short_id"],
        "project_id": pid,
        "target_type": row["target_type"],
        "page": row["page"],
        "build_fingerprint": row["build_fingerprint"],
        "file_path": row["file_path"],
        "start_line": row["start_line"],
        "end_line": row["end_line"],
        "bbox": bbox,
        "highlight_rects": highlight_rects,
        "quote": row["quote"],
        "context_before": row["context_before"],
        "context_after": row["context_after"],
        "nearby_text": row["nearby_text"],
        "synctex_file": row["synctex_file"],
        "synctex_line": row["synctex_line"],
        "crop_asset": crop_asset,
        "crop_url": f"/_annotator/api/projects/{pid}/assets/{crop_asset}" if crop_asset else None,
        "context_asset": context_asset,
        "context_url": f"/_annotator/api/projects/{pid}/assets/{context_asset}" if context_asset else None,
        "ref_images": ref_images,
        "comment": row["comment"],
        "author": {
            "id": row["author_id"],
            "name": row["author_name"],
            "email": row["author_email"],
        },
        "visibility": (row["visibility"] if "visibility" in row.keys() and row["visibility"] else "public"),
        "status": row["status"],
        "resolution_note": row["resolution_note"] or "",
        "resolved_at": row["resolved_at"],
        "resolved_by": row["resolved_by"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "deleted_at": row["deleted_at"],
        "replies": replies if replies is not None else [],
    }


def insert_comment(record: dict[str, Any]) -> dict[str, Any]:
    cid = record.get("id") or uuid.uuid4().hex
    now = utc_now_iso()
    visibility = "private" if record.get("visibility") == "private" else "public"
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO comments (
                id, short_id, project_id, target_type,
                page, build_fingerprint, file_path, start_line, end_line,
                bbox_json, highlight_rects_json, quote, context_before, context_after,
                nearby_text, synctex_file, synctex_line,
                crop_asset, context_asset, ref_images_json,
                comment, author_id, author_name, author_email, visibility,
                status, resolution_note, created_at, updated_at
            ) VALUES (
                ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?,
                ?, ?, ?,
                ?, ?, ?, ?, ?,
                'open', '', ?, ?
            )
            """,
            (
                cid,
                record["short_id"],
                record["project_id"],
                record["target_type"],
                record.get("page"),
                record.get("build_fingerprint"),
                record.get("file_path"),
                record.get("start_line"),
                record.get("end_line"),
                json.dumps(record["bbox"]) if record.get("bbox") is not None else None,
                json.dumps(record["highlight_rects"]) if record.get("highlight_rects") is not None else None,
                record.get("quote"),
                record.get("context_before"),
                record.get("context_after"),
                record.get("nearby_text"),
                record.get("synctex_file"),
                record.get("synctex_line"),
                record.get("crop_asset"),
                record.get("context_asset"),
                json.dumps(record.get("ref_images") or []),
                record["comment"],
                record["author_id"],
                record["author_name"],
                record.get("author_email") or "",
                visibility,
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM comments WHERE id = ?", (cid,)).fetchone()
        _bump_revision_in_conn(conn, record["project_id"])
    return serialize_comment(row)


def list_comments(
    project_id: str,
    status: str = "all",
    include_deleted: bool = False,
    viewer_user_id: Optional[str] = None,
    mine_only: bool = False,
    visibility: str = "all",
) -> list[dict[str, Any]]:
    clauses = ["project_id = ?"]
    params: list[Any] = [project_id]
    if not include_deleted:
        clauses.append("deleted_at IS NULL")
    if status in ("open", "resolved"):
        clauses.append("status = ?")
        params.append(status)

    # Strict visibility access control: public OR author == viewer
    if viewer_user_id:
        clauses.append("(visibility = 'public' OR author_id = ?)")
        params.append(viewer_user_id)
    else:
        clauses.append("visibility = 'public'")

    if mine_only and viewer_user_id:
        clauses.append("author_id = ?")
        params.append(viewer_user_id)

    if visibility in ("public", "private"):
        clauses.append("visibility = ?")
        params.append(visibility)

    where = " AND ".join(clauses)
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM comments WHERE {where} ORDER BY created_at ASC, short_id ASC",
            params,
        ).fetchall()
        replies_map = (
            _load_replies_map(
                conn,
                project_id,
                only_author_id=viewer_user_id if (mine_only and viewer_user_id) else None,
            )
            if rows
            else {}
        )
    return [serialize_comment(r, replies_map.get(r["id"], [])) for r in rows]


def find_comment(
    project_id: str,
    comment_ref: str,
    include_deleted: bool = False,
    viewer_user_id: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    ref = (comment_ref or "").strip()
    if not ref:
        return None
    del_clause = "" if include_deleted else "AND deleted_at IS NULL"
    params: list[Any] = [project_id, ref, ref]
    if viewer_user_id:
        vis_clause = "AND (visibility = 'public' OR author_id = ?)"
        params.append(viewer_user_id)
    else:
        vis_clause = "AND visibility = 'public'"
    with get_conn() as conn:
        row = conn.execute(
            f"""
            SELECT * FROM comments
            WHERE project_id = ? AND (id = ? OR LOWER(short_id) = LOWER(?)) {del_clause} {vis_clause}
            LIMIT 1
            """,
            params,
        ).fetchone()
        if not row:
            return None
        replies_map = _load_replies_map(conn, project_id, [row["id"]])
    return serialize_comment(row, replies_map.get(row["id"], []))


def is_asset_visible_to_user(project_id: str, filename: str, viewer_user_id: str) -> bool:
    """Block unauthorized viewers from reading image assets belonging to another user's private draft."""
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT visibility, author_id
            FROM comments
            WHERE project_id = ?
              AND (
                crop_asset = ?
                OR context_asset = ?
                OR ref_images_json LIKE ?
              )
            LIMIT 1
            """,
            (project_id, filename, filename, f'%"{filename}"%'),
        ).fetchone()
    if not row:
        return True
    if row["visibility"] == "private" and row["author_id"] != viewer_user_id:
        return False
    return True


def update_comment(
    project_id: str,
    comment_ref: str,
    comment_text: Optional[str] = None,
    status: Optional[str] = None,
    resolution_note: Optional[str] = None,
    visibility: Optional[str] = None,
    actor_name: Optional[str] = None,
    viewer_user_id: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    existing = find_comment(
        project_id, comment_ref, include_deleted=False, viewer_user_id=viewer_user_id
    )
    if not existing:
        return None
    if visibility is not None and viewer_user_id and existing["author"]["id"] != viewer_user_id:
        raise PermissionError("Only the comment author can change visibility")

    now = utc_now_iso()
    sets = ["updated_at = ?"]
    params: list[Any] = [now]

    if comment_text is not None:
        sets.append("comment = ?")
        params.append(comment_text)
    if resolution_note is not None:
        sets.append("resolution_note = ?")
        params.append(resolution_note)
    if visibility is not None:
        sets.append("visibility = ?")
        params.append("private" if visibility == "private" else "public")
    if status is not None:
        sets.append("status = ?")
        params.append(status)
        if status == "resolved":
            sets.append("resolved_at = ?")
            params.append(now)
            sets.append("resolved_by = ?")
            params.append(actor_name or "")
        elif status == "open":
            sets.append("resolved_at = NULL")
            sets.append("resolved_by = NULL")

    params.append(existing["id"])
    with get_conn() as conn:
        conn.execute(f"UPDATE comments SET {', '.join(sets)} WHERE id = ?", params)
        _bump_revision_in_conn(conn, project_id)
        row = conn.execute("SELECT * FROM comments WHERE id = ?", (existing["id"],)).fetchone()
        replies_map = _load_replies_map(conn, project_id, [existing["id"]])
    return serialize_comment(row, replies_map.get(existing["id"], [])) if row else None


def update_comment_build_fingerprint(
    project_id: str,
    comment_id: str,
    build_fingerprint: str,
) -> bool:
    """Silently backfill a deterministic ph1:... content hash onto a newly created PDF comment."""
    if not build_fingerprint:
        return False
    with get_conn() as conn:
        cur = conn.execute(
            """
            UPDATE comments
            SET build_fingerprint = ?
            WHERE project_id = ? AND id = ? AND deleted_at IS NULL
            """,
            (build_fingerprint, project_id, comment_id),
        )
        changed = cur.rowcount > 0
        if changed:
            _bump_revision_in_conn(conn, project_id)
    return changed


def soft_delete_comment(
    project_id: str,
    comment_ref: str,
    viewer_user_id: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    existing = find_comment(
        project_id, comment_ref, include_deleted=False, viewer_user_id=viewer_user_id
    )
    if not existing:
        return None
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            "UPDATE comments SET deleted_at = ?, updated_at = ? WHERE id = ?",
            (now, now, existing["id"]),
        )
        _bump_revision_in_conn(conn, project_id)
        row = conn.execute("SELECT * FROM comments WHERE id = ?", (existing["id"],)).fetchone()
        replies_map = _load_replies_map(conn, project_id, [existing["id"]])
    return serialize_comment(row, replies_map.get(existing["id"], [])) if row else None


def restore_comment(
    project_id: str,
    comment_ref: str,
    viewer_user_id: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    existing = find_comment(
        project_id, comment_ref, include_deleted=True, viewer_user_id=viewer_user_id
    )
    if not existing:
        return None
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            "UPDATE comments SET deleted_at = NULL, updated_at = ? WHERE id = ?",
            (now, existing["id"]),
        )
        _bump_revision_in_conn(conn, project_id)
        row = conn.execute("SELECT * FROM comments WHERE id = ?", (existing["id"],)).fetchone()
        replies_map = _load_replies_map(conn, project_id, [existing["id"]])
    return serialize_comment(row, replies_map.get(existing["id"], [])) if row else None


def insert_reply(
    project_id: str,
    comment_ref: str,
    body: str,
    author_id: str,
    author_name: str,
    author_email: str = "",
    viewer_user_id: Optional[str] = None,
) -> Optional[tuple[dict[str, Any], dict[str, Any]]]:
    existing = find_comment(
        project_id,
        comment_ref,
        include_deleted=False,
        viewer_user_id=viewer_user_id or author_id,
    )
    if not existing:
        return None
    reply_id = uuid.uuid4().hex
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO comment_replies (
                id, comment_id, project_id, body,
                author_id, author_name, author_email, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                reply_id,
                existing["id"],
                project_id,
                body,
                author_id,
                author_name,
                author_email,
                now,
            ),
        )
        conn.execute(
            "UPDATE comments SET updated_at = ? WHERE id = ?",
            (now, existing["id"]),
        )
        _bump_revision_in_conn(conn, project_id)
        reply_row = conn.execute(
            "SELECT * FROM comment_replies WHERE id = ?", (reply_id,)
        ).fetchone()
        comment_row = conn.execute(
            "SELECT * FROM comments WHERE id = ?", (existing["id"],)
        ).fetchone()
        replies_map = _load_replies_map(conn, project_id, [existing["id"]])
    return (
        serialize_reply(reply_row),
        serialize_comment(comment_row, replies_map.get(existing["id"], [])),
    )


def delete_reply(
    project_id: str,
    comment_ref: str,
    reply_id: str,
    viewer_user_id: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    existing = find_comment(
        project_id, comment_ref, include_deleted=False, viewer_user_id=viewer_user_id
    )
    if not existing:
        return None
    now = utc_now_iso()
    with get_conn() as conn:
        cur = conn.execute(
            """
            UPDATE comment_replies
            SET deleted_at = ?
            WHERE id = ? AND comment_id = ? AND project_id = ? AND deleted_at IS NULL
            """,
            (now, reply_id, existing["id"], project_id),
        )
        if cur.rowcount == 0:
            return None
        conn.execute(
            "UPDATE comments SET updated_at = ? WHERE id = ?",
            (now, existing["id"]),
        )
        _bump_revision_in_conn(conn, project_id)
        comment_row = conn.execute(
            "SELECT * FROM comments WHERE id = ?", (existing["id"],)
        ).fetchone()
        replies_map = _load_replies_map(conn, project_id, [existing["id"]])
    return serialize_comment(comment_row, replies_map.get(existing["id"], []))


def publish_private_comments(
    project_id: str,
    author_id: str,
    refs: Optional[list[str]] = None,
    publish_all: bool = False,
) -> list[dict[str, Any]]:
    """Batch-publish specified or all private drafts owned by author_id in project_id."""
    if not author_id:
        return []
    now = utc_now_iso()
    updated_ids: list[str] = []
    with get_conn() as conn:
        if publish_all:
            rows = conn.execute(
                """
                SELECT id FROM comments
                WHERE project_id = ? AND author_id = ? AND visibility = 'private' AND deleted_at IS NULL
                ORDER BY created_at ASC, short_id ASC
                """,
                (project_id, author_id),
            ).fetchall()
            updated_ids = [r["id"] for r in rows]
        else:
            seen: set[str] = set()
            for ref in refs or []:
                clean = (ref or "").strip()
                if not clean:
                    continue
                row = conn.execute(
                    """
                    SELECT id FROM comments
                    WHERE project_id = ? AND author_id = ? AND visibility = 'private' AND deleted_at IS NULL
                      AND (id = ? OR LOWER(short_id) = LOWER(?))
                    LIMIT 1
                    """,
                    (project_id, author_id, clean, clean),
                ).fetchone()
                if row and row["id"] not in seen:
                    seen.add(row["id"])
                    updated_ids.append(row["id"])

        if not updated_ids:
            return []

        placeholders = ",".join("?" for _ in updated_ids)
        conn.execute(
            f"""
            UPDATE comments
            SET visibility = 'public', updated_at = ?
            WHERE id IN ({placeholders})
            """,
            [now, *updated_ids],
        )
        _bump_revision_in_conn(conn, project_id)
        updated_rows = conn.execute(
            f"SELECT * FROM comments WHERE id IN ({placeholders}) ORDER BY created_at ASC, short_id ASC",
            updated_ids,
        ).fetchall()
        replies_map = _load_replies_map(conn, project_id, updated_ids)
    return [serialize_comment(r, replies_map.get(r["id"], [])) for r in updated_rows]


def batch_resolve_comments(
    project_id: str,
    refs: list[str],
    resolve_all: bool,
    resolution_note: str,
    actor_name: str,
    viewer_user_id: Optional[str] = None,
    mine_only: bool = False,
) -> list[dict[str, Any]]:
    now = utc_now_iso()
    updated_ids: list[str] = []
    vis_clause = "AND (visibility = 'public' OR author_id = ?)" if viewer_user_id else "AND visibility = 'public'"
    mine_clause = "AND author_id = ?" if (mine_only and viewer_user_id) else ""
    with get_conn() as conn:
        if resolve_all:
            params: list[Any] = [project_id]
            if viewer_user_id:
                params.append(viewer_user_id)
                if mine_only:
                    params.append(viewer_user_id)
            rows = conn.execute(
                f"""
                SELECT id FROM comments
                WHERE project_id = ? AND deleted_at IS NULL AND status = 'open' {vis_clause} {mine_clause}
                """,
                params,
            ).fetchall()
            updated_ids = [r["id"] for r in rows]
        else:
            seen: set[str] = set()
            for ref in refs:
                clean = (ref or "").strip()
                if not clean:
                    continue
                params = [project_id, clean, clean]
                if viewer_user_id:
                    params.append(viewer_user_id)
                    if mine_only:
                        params.append(viewer_user_id)
                row = conn.execute(
                    f"""
                    SELECT id FROM comments
                    WHERE project_id = ? AND deleted_at IS NULL
                      AND (id = ? OR LOWER(short_id) = LOWER(?)) {vis_clause} {mine_clause}
                    LIMIT 1
                    """,
                    params,
                ).fetchone()
                if row and row["id"] not in seen:
                    seen.add(row["id"])
                    updated_ids.append(row["id"])

        if not updated_ids:
            return []

        placeholders = ",".join("?" for _ in updated_ids)
        conn.execute(
            f"""
            UPDATE comments
            SET status = 'resolved',
                resolution_note = CASE WHEN ? != '' THEN ? ELSE resolution_note END,
                resolved_at = ?,
                resolved_by = ?,
                updated_at = ?
            WHERE id IN ({placeholders})
            """,
            [resolution_note, resolution_note, now, actor_name, now, *updated_ids],
        )
        _bump_revision_in_conn(conn, project_id)
        rows = conn.execute(
            f"SELECT * FROM comments WHERE id IN ({placeholders}) ORDER BY created_at ASC, short_id ASC",
            updated_ids,
        ).fetchall()
        replies_map = _load_replies_map(conn, project_id, updated_ids)
    return [serialize_comment(r, replies_map.get(r["id"], [])) for r in rows]


# ---------------------------------------------------------------------------
# PDF Snapshots (Version History & Diff)
# ---------------------------------------------------------------------------
def serialize_snapshot(row: sqlite3.Row) -> dict[str, Any]:
    try:
        page_hashes = json.loads(row["page_hashes_json"]) if row["page_hashes_json"] else {}
        if not isinstance(page_hashes, dict):
            page_hashes = {}
    except json.JSONDecodeError:
        page_hashes = {}
    return {
        "id": row["id"],
        "project_id": row["project_id"],
        "content_hash": row["content_hash"],
        "page_hashes": page_hashes,
        "page_count": int(row["page_count"] or 0),
        "file_size": int(row["file_size"] or 0),
        "filename": row["filename"],
        "label": row["label"] or "",
        "source": row["source"] or "auto",
        "history_version": row["history_version"],
        "created_by": {
            "id": row["created_by_id"] or "",
            "name": row["created_by_name"] or "",
        },
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _collect_referenced_fingerprints_in_conn(conn: sqlite3.Connection, project_id: str) -> set[str]:
    rows = conn.execute(
        """
        SELECT DISTINCT build_fingerprint
        FROM comments
        WHERE project_id = ? AND deleted_at IS NULL AND build_fingerprint IS NOT NULL AND build_fingerprint != ''
        """,
        (project_id,),
    ).fetchall()
    return {str(r["build_fingerprint"]) for r in rows if r["build_fingerprint"]}


def _snapshot_is_referenced(snap: dict[str, Any], referenced_fps: set[str]) -> bool:
    if not referenced_fps:
        return False
    if snap["content_hash"] in referenced_fps:
        return True
    for ph in (snap.get("page_hashes") or {}).values():
        if ph in referenced_fps:
            return True
    return False


def upsert_pdf_snapshot(
    *,
    project_id: str,
    content_hash: str,
    page_hashes: dict[str, str],
    page_count: int,
    file_size: int,
    filename: str,
    source: str = "auto",
    label: str = "",
    history_version: Optional[int] = None,
    created_by_id: str = "",
    created_by_name: str = "",
    created_at: Optional[str] = None,
) -> tuple[dict[str, Any], bool, list[str]]:
    """Insert or deduplicate a PDF snapshot by (project_id, content_hash).

    Returns (snapshot_dict, created_new, evicted_filenames).
    """
    now = utc_now_iso()
    ts = created_at or now
    evicted_filenames: list[str] = []

    with get_conn() as conn:
        existing = conn.execute(
            "SELECT * FROM pdf_snapshots WHERE project_id = ? AND content_hash = ? LIMIT 1",
            (project_id, content_hash),
        ).fetchone()
        if existing:
            updates: list[str] = []
            params: list[Any] = []
            if history_version is not None and existing["history_version"] is None:
                updates.append("history_version = ?")
                params.append(int(history_version))
            if label and not (existing["label"] or ""):
                updates.append("label = ?")
                params.append(label)
            if created_at and created_at < (existing["created_at"] or ""):
                updates.append("created_at = ?")
                params.append(created_at)
            if file_size and not existing["file_size"]:
                updates.append("file_size = ?")
                params.append(int(file_size))
            if updates:
                updates.append("updated_at = ?")
                params.append(now)
                params.append(existing["id"])
                conn.execute(
                    f"UPDATE pdf_snapshots SET {', '.join(updates)} WHERE id = ?",
                    params,
                )
                existing = conn.execute(
                    "SELECT * FROM pdf_snapshots WHERE id = ?",
                    (existing["id"],),
                ).fetchone()
            return serialize_snapshot(existing), False, []

        snap_id = f"snap_{uuid.uuid4().hex[:16]}"
        conn.execute(
            """
            INSERT INTO pdf_snapshots (
                id, project_id, content_hash, page_hashes_json, page_count,
                file_size, filename, label, source, history_version,
                created_by_id, created_by_name, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                snap_id,
                project_id,
                content_hash,
                json.dumps(page_hashes or {}, ensure_ascii=False, separators=(",", ":")),
                int(page_count or 0),
                int(file_size or 0),
                filename,
                label or "",
                source or "auto",
                int(history_version) if history_version is not None else None,
                created_by_id or "",
                created_by_name or "",
                ts,
                now,
            ),
        )

        # Retention: keep newest SNAPSHOT_MAX_UNLABELED unlabeled auto/backfill snapshots;
        # labeled snapshots and snapshots referenced by any comment are NEVER evicted.
        if SNAPSHOT_MAX_UNLABELED > 0:
            rows = conn.execute(
                """
                SELECT * FROM pdf_snapshots
                WHERE project_id = ?
                ORDER BY created_at DESC, rowid DESC
                """,
                (project_id,),
            ).fetchall()
            if len(rows) > SNAPSHOT_MAX_UNLABELED:
                ref_fps = _collect_referenced_fingerprints_in_conn(conn, project_id)
                unlabeled_kept = 0
                to_delete: list[tuple[str, str]] = []
                for r in rows:
                    s = serialize_snapshot(r)
                    if s["label"] or _snapshot_is_referenced(s, ref_fps):
                        continue
                    unlabeled_kept += 1
                    if unlabeled_kept > SNAPSHOT_MAX_UNLABELED:
                        to_delete.append((s["id"], s["filename"]))
                for del_id, del_fname in to_delete:
                    conn.execute("DELETE FROM pdf_snapshots WHERE id = ?", (del_id,))
                    evicted_filenames.append(del_fname)

        row = conn.execute("SELECT * FROM pdf_snapshots WHERE id = ?", (snap_id,)).fetchone()
    return serialize_snapshot(row), True, evicted_filenames


def list_pdf_snapshots(project_id: str) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT * FROM pdf_snapshots
            WHERE project_id = ?
            ORDER BY created_at DESC, rowid DESC
            """,
            (project_id,),
        ).fetchall()
    return [serialize_snapshot(r) for r in rows]


def get_pdf_snapshot(project_id: str, snapshot_ref: str) -> Optional[dict[str, Any]]:
    clean = (snapshot_ref or "").strip()
    if not clean:
        return None
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT * FROM pdf_snapshots
            WHERE project_id = ? AND (id = ? OR content_hash = ?)
            LIMIT 1
            """,
            (project_id, clean, clean),
        ).fetchone()
    return serialize_snapshot(row) if row else None


def get_latest_pdf_snapshot(project_id: str) -> Optional[dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT * FROM pdf_snapshots
            WHERE project_id = ?
            ORDER BY created_at DESC, rowid DESC
            LIMIT 1
            """,
            (project_id,),
        ).fetchone()
    return serialize_snapshot(row) if row else None


def update_pdf_snapshot_label(
    project_id: str,
    snapshot_id: str,
    label: str,
) -> Optional[dict[str, Any]]:
    now = utc_now_iso()
    with get_conn() as conn:
        existing = conn.execute(
            "SELECT id FROM pdf_snapshots WHERE project_id = ? AND (id = ? OR content_hash = ?) LIMIT 1",
            (project_id, snapshot_id, snapshot_id),
        ).fetchone()
        if not existing:
            return None
        conn.execute(
            "UPDATE pdf_snapshots SET label = ?, updated_at = ? WHERE id = ?",
            (label.strip(), now, existing["id"]),
        )
        row = conn.execute(
            "SELECT * FROM pdf_snapshots WHERE id = ?",
            (existing["id"],),
        ).fetchone()
    return serialize_snapshot(row) if row else None


def update_pdf_snapshot_history_version(
    project_id: str,
    snapshot_id: str,
    history_version: int,
) -> bool:
    now = utc_now_iso()
    with get_conn() as conn:
        cur = conn.execute(
            """
            UPDATE pdf_snapshots
            SET history_version = ?, updated_at = ?
            WHERE project_id = ? AND id = ? AND history_version IS NULL
            """,
            (int(history_version), now, project_id, snapshot_id),
        )
    return cur.rowcount > 0


def _sort_snapshots_chronological(
    snapshots: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    return sorted(
        snapshots,
        key=lambda s: (s.get("created_at") or "", s.get("id") or ""),
    )


def _find_legacy_owner_snapshot(
    comment: dict[str, Any],
    snapshots_asc: list[dict[str, Any]],
) -> Optional[dict[str, Any]]:
    """Attribute a legacy (non-ph1/ch1) PDF comment to the snapshot active when it was created.

    Snapshots are saved when a PDF is compiled/loaded (BEFORE comments are created on that build),
    so a comment created at timestamp T belongs to the latest snapshot with created_at <= T
    (falling back to the earliest snapshot if T predates all recorded snapshots).
    """
    if not snapshots_asc:
        return None
    c_ts = (comment.get("created_at") or "").strip()
    if not c_ts:
        return snapshots_asc[0]
    owner: Optional[dict[str, Any]] = None
    for snap in snapshots_asc:
        s_ts = (snap.get("created_at") or "").strip()
        if s_ts and s_ts <= c_ts:
            owner = snap
        else:
            break
    return owner if owner is not None else snapshots_asc[0]


def comment_matches_snapshot(
    comment: dict[str, Any],
    snapshot: dict[str, Any],
    *,
    allow_legacy_timestamp: bool = True,
    all_snapshots: Optional[list[dict[str, Any]]] = None,
) -> bool:
    """Return True if a PDF comment accurately belongs to (and has valid layout on) the snapshot."""
    if comment.get("target_type") not in ("pdf_region", "pdf_text"):
        return False
    fp = (comment.get("build_fingerprint") or "").strip()
    page_hashes = snapshot.get("page_hashes") or {}
    snap_content_hash = snapshot.get("content_hash") or ""
    page = comment.get("page")

    if fp.startswith("ph1:"):
        if page is not None:
            return page_hashes.get(str(page)) == fp
        return fp in page_hashes.values()
    if fp.startswith("ch1:"):
        return bool(snap_content_hash and fp == snap_content_hash)

    # Legacy pre-ph1 raw buildId (or missing fingerprint):
    # Attribute to the snapshot active when the comment was created; only match another
    # snapshot when that exact page's content hash is unchanged (zero layout shift).
    if not allow_legacy_timestamp:
        return False

    if all_snapshots is not None:
        snaps_asc = _sort_snapshots_chronological(all_snapshots)
        owner = _find_legacy_owner_snapshot(comment, snaps_asc)
        if not owner:
            return False
        if owner.get("id") == snapshot.get("id") or (
            snap_content_hash and owner.get("content_hash") == snap_content_hash
        ):
            return True
        if page is not None:
            owner_ph = (owner.get("page_hashes") or {}).get(str(page))
            snap_ph = page_hashes.get(str(page))
            if owner_ph and snap_ph and owner_ph == snap_ph:
                return True
        return False

    # Fallback if caller did not supply the full snapshot timeline
    c_ts = (comment.get("created_at") or "").strip()
    s_ts = (snapshot.get("created_at") or "").strip()
    if c_ts and s_ts and c_ts >= s_ts:
        return True
    return False


def get_snapshot_comment_counts(
    project_id: str,
    snapshots: list[dict[str, Any]],
    *,
    viewer_user_id: Optional[str] = None,
    mine_only: bool = False,
) -> dict[str, dict[str, int]]:
    """Compute visible PDF comment counts per snapshot in a single query."""
    if not snapshots:
        return {}
    all_comments = list_comments(
        project_id,
        status="all",
        include_deleted=False,
        viewer_user_id=viewer_user_id,
        mine_only=mine_only,
    )
    pdf_comments = [
        c for c in all_comments if c.get("target_type") in ("pdf_region", "pdf_text")
    ]
    snaps_asc = _sort_snapshots_chronological(snapshots)
    out: dict[str, dict[str, int]] = {}
    for snap in snapshots:
        total = 0
        open_n = 0
        resolved_n = 0
        for c in pdf_comments:
            if comment_matches_snapshot(
                c, snap, allow_legacy_timestamp=True, all_snapshots=snaps_asc
            ):
                total += 1
                if c.get("status") == "resolved":
                    resolved_n += 1
                else:
                    open_n += 1
        out[snap["id"]] = {"total": total, "open": open_n, "resolved": resolved_n}
    return out


def partition_comments_for_diff(
    project_id: str,
    base_snapshot: dict[str, Any],
    head_snapshot: dict[str, Any],
    *,
    viewer_user_id: Optional[str] = None,
    mine_only: bool = False,
) -> dict[str, list[dict[str, Any]]]:
    """Partition visible PDF comments into left (base), right (head), and resolved_between.

    A comment appears on a side ONLY when its page content hash matches that snapshot
    (ph1:/ch1:) or, for legacy pre-ph1 comments, when that snapshot is its chronological
    owner (or shares the exact same page content hash with zero layout shift).
    """
    all_comments = list_comments(
        project_id,
        status="all",
        include_deleted=False,
        viewer_user_id=viewer_user_id,
        mine_only=mine_only,
    )
    pdf_comments = [
        c for c in all_comments if c.get("target_type") in ("pdf_region", "pdf_text")
    ]

    all_snapshots = list_pdf_snapshots(project_id)
    known_ids = {s.get("id") for s in all_snapshots}
    for snap in (base_snapshot, head_snapshot):
        if snap and snap.get("id") not in known_ids:
            all_snapshots.append(snap)
            known_ids.add(snap.get("id"))
    snaps_asc = _sort_snapshots_chronological(all_snapshots)

    base_ts = base_snapshot.get("created_at") or ""
    head_ts = head_snapshot.get("created_at") or ""

    base_comments: list[dict[str, Any]] = []
    head_comments: list[dict[str, Any]] = []
    resolved_between: list[dict[str, Any]] = []

    for c in pdf_comments:
        in_base = comment_matches_snapshot(
            c, base_snapshot, allow_legacy_timestamp=True, all_snapshots=snaps_asc
        )
        in_head = comment_matches_snapshot(
            c, head_snapshot, allow_legacy_timestamp=True, all_snapshots=snaps_asc
        )
        c_status = c.get("status") or "open"
        c_resolved_at = c.get("resolved_at") or c.get("updated_at") or ""

        if in_base:
            base_comments.append(c)

        if in_head:
            head_comments.append(c)

        # Track comments that existed on base (or got resolved in the base..head interval)
        if c_status == "resolved":
            if in_base and (not base_ts or not c_resolved_at or c_resolved_at >= base_ts):
                resolved_between.append(c)
            elif (
                base_ts
                and head_ts
                and base_ts <= c_resolved_at <= head_ts
                and not in_base
            ):
                resolved_between.append(c)

    return {
        "base_comments": base_comments,
        "head_comments": head_comments,
        "resolved_between": resolved_between,
    }
