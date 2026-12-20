from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator, Optional

from .config import ASSETS_DIR, DATA_DIR, DB_PATH


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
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
            """
        )
        # Backward-compatible schema migration for existing SQLite databases
        tok_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(api_tokens)").fetchall()
        }
        if "project_permissions_json" not in tok_cols:
            conn.execute(
                "ALTER TABLE api_tokens ADD COLUMN project_permissions_json TEXT NOT NULL DEFAULT '{}'"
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


def get_project_comment_counts(project_ids: list[str]) -> dict[str, dict[str, int]]:
    if not project_ids:
        return {}
    placeholders = ",".join("?" for _ in project_ids)
    with get_conn() as conn:
        rows = conn.execute(
            f"""
            SELECT
                project_id,
                SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count,
                SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved_count,
                COUNT(*) AS total_count
            FROM comments
            WHERE deleted_at IS NULL AND project_id IN ({placeholders})
            GROUP BY project_id
            """,
            project_ids,
        ).fetchall()
    result: dict[str, dict[str, int]] = {}
    for row in rows:
        result[row["project_id"]] = {
            "open_count": int(row["open_count"] or 0),
            "resolved_count": int(row["resolved_count"] or 0),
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
) -> dict[str, list[dict[str, Any]]]:
    if comment_ids is not None:
        if not comment_ids:
            return {}
        placeholders = ",".join("?" for _ in comment_ids)
        rows = conn.execute(
            f"""
            SELECT * FROM comment_replies
            WHERE project_id = ? AND deleted_at IS NULL AND comment_id IN ({placeholders})
            ORDER BY created_at ASC, rowid ASC
            """,
            [project_id, *comment_ids],
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT * FROM comment_replies
            WHERE project_id = ? AND deleted_at IS NULL
            ORDER BY created_at ASC, rowid ASC
            """,
            (project_id,),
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
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO comments (
                id, short_id, project_id, target_type,
                page, build_fingerprint, file_path, start_line, end_line,
                bbox_json, highlight_rects_json, quote, context_before, context_after,
                nearby_text, synctex_file, synctex_line,
                crop_asset, context_asset, ref_images_json,
                comment, author_id, author_name, author_email,
                status, resolution_note, created_at, updated_at
            ) VALUES (
                ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?,
                ?, ?, ?,
                ?, ?, ?, ?,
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
) -> list[dict[str, Any]]:
    clauses = ["project_id = ?"]
    params: list[Any] = [project_id]
    if not include_deleted:
        clauses.append("deleted_at IS NULL")
    if status in ("open", "resolved"):
        clauses.append("status = ?")
        params.append(status)

    where = " AND ".join(clauses)
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM comments WHERE {where} ORDER BY created_at ASC, short_id ASC",
            params,
        ).fetchall()
        replies_map = _load_replies_map(conn, project_id) if rows else {}
    return [serialize_comment(r, replies_map.get(r["id"], [])) for r in rows]


def find_comment(
    project_id: str,
    comment_ref: str,
    include_deleted: bool = False,
) -> Optional[dict[str, Any]]:
    ref = (comment_ref or "").strip()
    if not ref:
        return None
    del_clause = "" if include_deleted else "AND deleted_at IS NULL"
    with get_conn() as conn:
        row = conn.execute(
            f"""
            SELECT * FROM comments
            WHERE project_id = ? AND (id = ? OR LOWER(short_id) = LOWER(?)) {del_clause}
            LIMIT 1
            """,
            (project_id, ref, ref),
        ).fetchone()
        if not row:
            return None
        replies_map = _load_replies_map(conn, project_id, [row["id"]])
    return serialize_comment(row, replies_map.get(row["id"], []))


def update_comment(
    project_id: str,
    comment_ref: str,
    comment_text: Optional[str] = None,
    status: Optional[str] = None,
    resolution_note: Optional[str] = None,
    actor_name: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    existing = find_comment(project_id, comment_ref, include_deleted=False)
    if not existing:
        return None
    now = utc_now_iso()
    sets = ["updated_at = ?"]
    params: list[Any] = [now]

    if comment_text is not None:
        sets.append("comment = ?")
        params.append(comment_text)
    if resolution_note is not None:
        sets.append("resolution_note = ?")
        params.append(resolution_note)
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


def soft_delete_comment(project_id: str, comment_ref: str) -> Optional[dict[str, Any]]:
    existing = find_comment(project_id, comment_ref, include_deleted=False)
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


def restore_comment(project_id: str, comment_ref: str) -> Optional[dict[str, Any]]:
    existing = find_comment(project_id, comment_ref, include_deleted=True)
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
) -> Optional[tuple[dict[str, Any], dict[str, Any]]]:
    existing = find_comment(project_id, comment_ref, include_deleted=False)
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
) -> Optional[dict[str, Any]]:
    existing = find_comment(project_id, comment_ref, include_deleted=False)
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


def batch_resolve_comments(
    project_id: str,
    refs: list[str],
    resolve_all: bool,
    resolution_note: str,
    actor_name: str,
) -> list[dict[str, Any]]:
    now = utc_now_iso()
    updated_ids: list[str] = []
    with get_conn() as conn:
        if resolve_all:
            rows = conn.execute(
                """
                SELECT id FROM comments
                WHERE project_id = ? AND deleted_at IS NULL AND status = 'open'
                """,
                (project_id,),
            ).fetchall()
            updated_ids = [r["id"] for r in rows]
        else:
            seen: set[str] = set()
            for ref in refs:
                clean = (ref or "").strip()
                if not clean:
                    continue
                row = conn.execute(
                    """
                    SELECT id FROM comments
                    WHERE project_id = ? AND deleted_at IS NULL
                      AND (id = ? OR LOWER(short_id) = LOWER(?))
                    LIMIT 1
                    """,
                    (project_id, clean, clean),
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
