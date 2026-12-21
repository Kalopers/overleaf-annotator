from __future__ import annotations

import io
import json
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from .storage import resolve_asset_path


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


def build_export_payload(
    project_id: str,
    project_name: str,
    comments: list[dict[str, Any]],
    status_filter: str = "open",
) -> dict[str, Any]:
    exported_at = (
        datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )
    enriched: list[dict[str, Any]] = []
    for c in comments:
        sid = c["short_id"]
        item = dict(c)
        crop_ext = Path(c["crop_asset"]).suffix.lower() if c.get("crop_asset") else ".png"
        ctx_ext = Path(c["context_asset"]).suffix.lower() if c.get("context_asset") else ".jpg"
        item["export_paths"] = {
            "crop": f"crops/{sid}{crop_ext}" if c.get("crop_asset") else None,
            "context": f"context/{sid}{ctx_ext}" if c.get("context_asset") else None,
            "refs": [
                f"refs/{sid}_{idx}{Path(ref['filename']).suffix.lower() or '.jpg'}"
                for idx, ref in enumerate(c.get("ref_images") or [], start=1)
            ],
        }
        enriched.append(item)

    return {
        "schema_version": 1,
        "exported_at": exported_at,
        "status_filter": status_filter,
        "project": {
            "id": project_id,
            "name": project_name or project_id,
        },
        "count": len(enriched),
        "comments": enriched,
    }


def render_inbox_markdown(
    export_payload: dict[str, Any],
    base_dir_posix: Optional[str] = None,
) -> str:
    proj = export_payload["project"]
    comments = export_payload["comments"]
    prefix = (base_dir_posix.rstrip("/") + "/") if base_dir_posix else ""

    lines: list[str] = [
        f"# Overleaf Review Comments — {proj['name']}",
        "",
        f"- Project ID: `{proj['id']}`",
        f"- Status filter: `{export_payload['status_filter']}`",
        f"- Total comments: `{len(comments)}`",
        f"- Exported at: `{export_payload['exported_at']}`",
        "",
    ]

    if not comments:
        lines.append("_No comments matching the current filter._")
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
            title_loc = ""
            if ttype in ("pdf_region", "pdf_text"):
                title_loc = f"Page {c.get('page') or '?'}"
            elif ttype == "image_file":
                title_loc = c.get("file_path") or "image"
            elif ttype == "tex_selection":
                sl = c.get("start_line")
                el = c.get("end_line")
                lrange = f"L{sl}-L{el}" if sl and el and sl != el else (f"L{sl}" if sl else "")
                title_loc = f"{c.get('file_path') or 'main.tex'} {lrange}".strip()

            lines.append(f"### [{sid}] {_type_label(ttype)} — {title_loc}")
            lines.append("")

            meta_bits = [f"Status: `{c['status']}`"]
            if c.get("visibility") == "private":
                meta_bits.append("Visibility: `private`")
            author = c.get("author") or {}
            if author.get("name"):
                meta_bits.append(f"Author: {author['name']}")
            if c.get("created_at"):
                meta_bits.append(f"Created: `{c['created_at']}`")
            lines.append("- " + " | ".join(meta_bits))

            if c.get("synctex_file"):
                st_loc = c["synctex_file"]
                if c.get("synctex_line"):
                    st_loc += f":{c['synctex_line']}"
                lines.append(f"- SyncTeX: `{st_loc}`")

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
                lines.append(f"- Crop: {prefix}{ep['crop']}")
            if ep.get("context"):
                lines.append(f"- Context: {prefix}{ep['context']}")
            for ref_path in ep.get("refs") or []:
                lines.append(f"- Reference: {prefix}{ref_path}")

            lines.append("")
            lines.append(f"**Comment:** {c['comment']}")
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


def build_export_zip_bytes(
    project_id: str,
    project_name: str,
    comments: list[dict[str, Any]],
    status_filter: str = "open",
) -> bytes:
    payload = build_export_payload(project_id, project_name, comments, status_filter)
    markdown = render_inbox_markdown(payload, base_dir_posix=None)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("inbox.md", markdown.encode("utf-8"))
        zf.writestr(
            "inbox.json",
            json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8"),
        )
        for c in payload["comments"]:
            ep = c.get("export_paths") or {}
            if c.get("crop_asset") and ep.get("crop"):
                p = resolve_asset_path(project_id, c["crop_asset"])
                if p:
                    zf.write(p, arcname=ep["crop"])
            if c.get("context_asset") and ep.get("context"):
                p = resolve_asset_path(project_id, c["context_asset"])
                if p:
                    zf.write(p, arcname=ep["context"])
            ref_paths = ep.get("refs") or []
            for idx, ref in enumerate(c.get("ref_images") or []):
                p = resolve_asset_path(project_id, ref["filename"])
                if p and idx < len(ref_paths):
                    zf.write(p, arcname=ref_paths[idx])

    return buf.getvalue()
