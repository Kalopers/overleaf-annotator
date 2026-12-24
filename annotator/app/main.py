from __future__ import annotations

import asyncio
import json
import mimetypes
from contextlib import asynccontextmanager
from typing import Any, Optional

mimetypes.add_type("application/javascript", ".mjs", strict=True)

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from .auth import (
    AuthPrincipal,
    authenticate_request,
    can_write_access_level,
    close_http_client,
    create_api_token,
    fetch_overleaf_user_projects,
    get_project_access_level,
    list_user_tokens,
    require_cookie_principal,
    require_project_access,
    revoke_user_token,
)
from .config import MAX_REF_IMAGES, STATIC_DIR
from .db import (
    allocate_short_id,
    batch_resolve_comments,
    delete_reply,
    find_comment,
    get_latest_pdf_snapshot,
    get_pdf_snapshot,
    get_project_comment_counts,
    get_project_names,
    get_project_revision,
    get_snapshot_comment_counts,
    init_db,
    insert_comment,
    insert_reply,
    is_asset_visible_to_user,
    list_comments,
    list_pdf_snapshots,
    partition_comments_for_diff,
    publish_private_comments,
    restore_comment,
    soft_delete_comment,
    update_comment,
    update_comment_build_fingerprint,
    update_pdf_snapshot_history_version,
    update_pdf_snapshot_label,
    upsert_project,
)
from .export import build_export_payload, build_export_zip_bytes
from .history_bridge import (
    create_overleaf_history_label,
    enrich_snapshots_with_history,
    fetch_latest_history_version,
    fetch_overleaf_history_meta,
    fetch_overleaf_tex_diff,
)
from .models import (
    BatchPublishPayload,
    BatchResolvePayload,
    CommentCreatePayload,
    CommentUpdatePayload,
    PdfPrefetchPayload,
    ReplyCreatePayload,
    ResolvePayload,
    SnapshotLabelPayload,
    TokenCreatePayload,
)
from .pdf_diff import (
    backfill_snapshots_from_pdf_cache_sync,
    ensure_project_backfilled,
    get_or_compute_pdf_diff,
    render_snapshot_page_png,
    save_snapshot_from_pdf_sync,
    snapshot_pdf_path,
)
from .pdf_hd import (
    await_hd_for_asset,
    await_hd_for_project,
    extract_snapshot_id_from_pdf_url,
    get_cached_page_hash,
    get_cached_pdf_path,
    get_pdf_content_hashes,
    schedule_hd_crop_upgrade,
    schedule_page_hash_backfill,
    validate_pdf_url,
)
from .storage import (
    decode_base64_image,
    ensure_valid_project_id,
    media_type_for_filename,
    resolve_asset_path,
    save_image_asset,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    # Rescue any legacy cached multi-page paper PDFs into persistent snapshots in the background
    asyncio.create_task(asyncio.to_thread(backfill_snapshots_from_pdf_cache_sync))
    try:
        yield
    finally:
        await close_http_client()


app = FastAPI(
    title="Overleaf Annotator Sidecar",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan,
)


@app.middleware("http")
async def add_security_and_cache_headers(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-cache"
        if request.url.path.lower().endswith(".mjs") and response.status_code == 200:
            response.headers["Content-Type"] = "application/javascript; charset=utf-8"
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    return response


if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/demo")
async def demo_redirect() -> RedirectResponse:
    return RedirectResponse(url="/_annotator/static/diff.html?demo=1", status_code=302)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/me")
async def get_me(principal: AuthPrincipal = Depends(authenticate_request)) -> dict[str, Any]:
    return {
        "user": {
            "id": principal.user_id,
            "name": principal.user_name,
            "email": principal.user_email,
        },
        "auth_mode": principal.auth_mode,
    }


@app.get("/api/projects")
async def get_projects(
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    if principal.auth_mode == "cookie":
        ol_projects = await fetch_overleaf_user_projects(principal.cookie_header or "")
        pids = [p["project_id"] for p in ol_projects]
        counts = get_project_comment_counts(pids, viewer_user_id=principal.user_id)
        result = []
        for p in ol_projects:
            c = counts.get(p["project_id"], {})
            result.append(
                {
                    "project_id": p["project_id"],
                    "name": p["name"],
                    "access_level": p["access_level"],
                    "open_count": c.get("open_count", 0),
                    "resolved_count": c.get("resolved_count", 0),
                    "total_count": c.get("total_count", 0),
                }
            )
        return {"projects": result}

    pids = sorted(principal.allowed_project_ids or set())
    names = get_project_names(pids)
    counts = get_project_comment_counts(pids, viewer_user_id=principal.user_id)
    perms = principal.project_permissions or {}
    result = []
    for pid in pids:
        c = counts.get(pid, {})
        result.append(
            {
                "project_id": pid,
                "name": names.get(pid) or pid,
                "access_level": perms.get(pid, "readAndWrite"),
                "open_count": c.get("open_count", 0),
                "resolved_count": c.get("resolved_count", 0),
                "total_count": c.get("total_count", 0),
            }
        )
    return {"projects": result}


def _etag_matches(if_none_match: Optional[str], current_etag: str) -> bool:
    """Compare If-None-Match header against current_etag (tolerant of proxy W/ weakening)."""
    if not if_none_match:
        return False
    norm_cur = current_etag.strip()
    if norm_cur.startswith("W/"):
        norm_cur = norm_cur[2:].strip()
    for part in if_none_match.split(","):
        token = part.strip()
        if token == "*":
            return True
        if token.startswith("W/"):
            token = token[2:].strip()
        if token == norm_cur:
            return True
    return False


@app.get("/api/projects/{project_id}/comments")
async def get_project_comments(
    project_id: str,
    request: Request,
    status: str = Query(default="all", pattern="^(open|resolved|all)$"),
    mine: bool = Query(default=False),
    visibility: str = Query(default="all", pattern="^(all|public|private)$"),
    principal: AuthPrincipal = Depends(authenticate_request),
) -> Response:
    pid, access_level = await get_project_access_level(principal, project_id)
    can_write = can_write_access_level(access_level)
    rev = get_project_revision(pid)
    etag = f'"p-{pid}-u{principal.user_id}-r{rev}-{status}-{visibility}-m{int(mine)}-{"rw" if can_write else "ro"}"'
    headers = {"ETag": etag, "Cache-Control": "private, no-cache"}

    if _etag_matches(request.headers.get("if-none-match"), etag):
        return Response(status_code=304, headers=headers)

    items = list_comments(
        pid,
        status=status,
        include_deleted=False,
        viewer_user_id=principal.user_id,
        mine_only=mine,
        visibility=visibility,
    )
    counts = get_project_comment_counts(
        [pid], viewer_user_id=principal.user_id, mine_only=mine
    ).get(pid, {"open_count": 0, "resolved_count": 0, "private_count": 0, "total_count": 0})
    return JSONResponse(
        content={
            "project_id": pid,
            "revision": rev,
            "access_level": access_level,
            "can_write": can_write,
            "current_user": {
                "id": principal.user_id,
                "name": principal.user_name,
                "email": principal.user_email,
            },
            "counts": counts,
            "comments": items,
        },
        headers=headers,
    )


@app.post("/api/projects/{project_id}/comments", status_code=201)
async def create_project_comment(
    project_id: str,
    request: Request,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    content_type = (request.headers.get("content-type") or "").lower()

    crop_bytes: Optional[bytes] = None
    context_bytes: Optional[bytes] = None
    ref_bytes_list: list[bytes] = []

    if content_type.startswith("multipart/form-data"):
        form = await request.form()
        raw_payload = form.get("payload")
        if not raw_payload or not isinstance(raw_payload, str):
            raise HTTPException(status_code=400, detail="Missing JSON payload field")
        try:
            payload_dict = json.loads(raw_payload)
            payload = CommentCreatePayload.model_validate(payload_dict)
        except (ValueError, ValidationError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        crop_file = form.get("crop_image")
        if crop_file is not None and hasattr(crop_file, "read"):
            crop_bytes = await crop_file.read()

        context_file = form.get("context_image")
        if context_file is not None and hasattr(context_file, "read"):
            context_bytes = await context_file.read()

        for item in form.getlist("ref_images"):
            if hasattr(item, "read"):
                data = await item.read()
                if data:
                    ref_bytes_list.append(data)
    else:
        try:
            body = await request.json()
            payload = CommentCreatePayload.model_validate(body)
        except (ValueError, ValidationError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    # Also allow base64 image fields in payload
    if crop_bytes is None and payload.crop_image_b64:
        crop_bytes = decode_base64_image(payload.crop_image_b64)
    if context_bytes is None and payload.context_image_b64:
        context_bytes = decode_base64_image(payload.context_image_b64)
    if payload.ref_images_b64:
        for b64_item in payload.ref_images_b64:
            if b64_item:
                ref_bytes_list.append(decode_base64_image(b64_item))

    if len(ref_bytes_list) > MAX_REF_IMAGES:
        raise HTTPException(
            status_code=400,
            detail=f"At most {MAX_REF_IMAGES} reference images are allowed per comment",
        )

    # Validate target-specific required fields
    if payload.target_type == "pdf_region":
        if payload.page is None or payload.bbox is None:
            raise HTTPException(status_code=422, detail="pdf_region requires page and bbox")
    elif payload.target_type == "pdf_text":
        if payload.page is None or not (payload.quote or "").strip():
            raise HTTPException(status_code=422, detail="pdf_text requires page and quote")
    elif payload.target_type == "image_file":
        if not (payload.file_path or "").strip() or payload.bbox is None:
            raise HTTPException(status_code=422, detail="image_file requires file_path and bbox")
    elif payload.target_type == "tex_selection":
        if not (payload.file_path or "").strip() or payload.start_line is None:
            raise HTTPException(
                status_code=422,
                detail="tex_selection requires file_path and start_line",
            )

    effective_snapshot_id = (
        (payload.snapshot_id or "").strip()
        or extract_snapshot_id_from_pdf_url(pid, payload.pdf_url)
    )
    target_snapshot: Optional[dict[str, Any]] = None
    target_snapshot_pdf_path = None
    if effective_snapshot_id:
        target_snapshot = get_pdf_snapshot(pid, effective_snapshot_id)
        if not target_snapshot:
            raise HTTPException(status_code=404, detail="Snapshot not found")
        try:
            candidate_snap_pdf = snapshot_pdf_path(pid, target_snapshot["filename"])
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if candidate_snap_pdf.is_file():
            target_snapshot_pdf_path = candidate_snap_pdf

    upsert_project(pid, payload.project_name)
    short_id = allocate_short_id(pid)

    crop_asset: Optional[str] = None
    context_asset: Optional[str] = None
    context_width = 0
    ref_images_meta: list[dict[str, Any]] = []

    if crop_bytes:
        meta = await asyncio.to_thread(
            save_image_asset, pid, f"{short_id}_crop", crop_bytes, "crop"
        )
        crop_asset = meta["filename"]
    if context_bytes:
        meta = await asyncio.to_thread(
            save_image_asset, pid, f"{short_id}_context", context_bytes, "context"
        )
        context_asset = meta["filename"]
        context_width = int(meta.get("width") or 0)
    for idx, rb in enumerate(ref_bytes_list, start=1):
        meta = await asyncio.to_thread(
            save_image_asset, pid, f"{short_id}_ref_{idx}", rb, "ref"
        )
        ref_images_meta.append(meta)

    effective_build_fp = payload.build_fingerprint
    need_page_hash_backfill = False
    if payload.target_type in ("pdf_region", "pdf_text") and payload.page is not None:
        if target_snapshot is not None:
            if not effective_build_fp or not effective_build_fp.startswith("ph1:"):
                snap_phash = (target_snapshot.get("page_hashes") or {}).get(str(payload.page))
                if snap_phash:
                    effective_build_fp = snap_phash
        elif payload.pdf_url and (not effective_build_fp or not effective_build_fp.startswith("ph1:")):
            cached_phash = get_cached_page_hash(
                pid, payload.build_fingerprint, payload.pdf_url, payload.page
            )
            if cached_phash:
                effective_build_fp = cached_phash
            elif principal.cookie_header:
                need_page_hash_backfill = True

    record = {
        "short_id": short_id,
        "project_id": pid,
        "target_type": payload.target_type,
        "page": payload.page,
        "build_fingerprint": effective_build_fp,
        "file_path": payload.file_path,
        "start_line": payload.start_line,
        "end_line": payload.end_line or payload.start_line,
        "bbox": payload.bbox.model_dump() if payload.bbox else None,
        "highlight_rects": (
            [r.model_dump() for r in payload.highlight_rects]
            if payload.highlight_rects
            else None
        ),
        "quote": payload.quote,
        "context_before": payload.context_before,
        "context_after": payload.context_after,
        "nearby_text": payload.nearby_text,
        "synctex_file": payload.synctex_file,
        "synctex_line": payload.synctex_line,
        "crop_asset": crop_asset,
        "context_asset": context_asset,
        "ref_images": ref_images_meta,
        "comment": payload.comment,
        "author_id": principal.user_id,
        "author_name": principal.user_name,
        "author_email": principal.user_email,
        "visibility": payload.visibility,
    }
    created = insert_comment(record)

    if (
        need_page_hash_backfill
        and payload.page is not None
        and payload.pdf_url
        and principal.cookie_header
    ):
        schedule_page_hash_backfill(
            project_id=pid,
            comment_id=created["id"],
            page_num=payload.page,
            build_fingerprint=payload.build_fingerprint,
            pdf_url=payload.pdf_url,
            cookie_header=principal.cookie_header,
            on_resolved=update_comment_build_fingerprint,
        )

    # Non-blocking pypdfium2 260 DPI HD upgrade for pdf_region crops (zero latency added to POST!)
    hd_scheduled = False
    if (
        payload.target_type == "pdf_region"
        and payload.page is not None
        and payload.bbox is not None
        and crop_asset
    ):
        if target_snapshot is not None:
            # Always render HD crop directly from the targeted local snapshot PDF,
            # NEVER from Overleaf's live compiled output.pdf!
            if target_snapshot_pdf_path is not None:
                hd_scheduled = schedule_hd_crop_upgrade(
                    project_id=pid,
                    short_id=short_id,
                    page_num=payload.page,
                    bbox=payload.bbox.model_dump(),
                    build_fingerprint=effective_build_fp,
                    pdf_url=None,
                    cookie_header=None,
                    crop_filename=crop_asset,
                    context_filename=context_asset,
                    existing_context_width=context_width,
                    local_pdf_path=target_snapshot_pdf_path,
                )
        elif payload.pdf_url and principal.cookie_header:
            hd_scheduled = schedule_hd_crop_upgrade(
                project_id=pid,
                short_id=short_id,
                page_num=payload.page,
                bbox=payload.bbox.model_dump(),
                build_fingerprint=payload.build_fingerprint,
                pdf_url=payload.pdf_url,
                cookie_header=principal.cookie_header,
                crop_filename=crop_asset,
                context_filename=context_asset,
                existing_context_width=context_width,
            )

    created["hd_upgrade_scheduled"] = hd_scheduled
    return {"comment": created}


@app.patch("/api/projects/{project_id}/comments/{comment_id}")
async def patch_project_comment(
    project_id: str,
    comment_id: str,
    payload: CommentUpdatePayload,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    try:
        updated = update_comment(
            pid,
            comment_id,
            comment_text=payload.comment,
            status=payload.status,
            resolution_note=payload.resolution_note,
            visibility=payload.visibility,
            actor_name=principal.user_name,
            viewer_user_id=principal.user_id,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Comment not found")
    return {"comment": updated}


@app.delete("/api/projects/{project_id}/comments/{comment_id}")
async def delete_project_comment(
    project_id: str,
    comment_id: str,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    deleted = soft_delete_comment(pid, comment_id, viewer_user_id=principal.user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Comment not found")
    return {"deleted": True, "comment": deleted}


@app.post("/api/projects/{project_id}/comments/{comment_id}/restore")
async def restore_project_comment(
    project_id: str,
    comment_id: str,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    restored = restore_comment(pid, comment_id, viewer_user_id=principal.user_id)
    if not restored:
        raise HTTPException(status_code=404, detail="Comment not found")
    return {"restored": True, "comment": restored}


@app.post("/api/projects/{project_id}/comments/{comment_id}/resolve")
async def resolve_project_comment(
    project_id: str,
    comment_id: str,
    payload: Optional[ResolvePayload] = None,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    note = payload.resolution_note if payload else ""
    updated = update_comment(
        pid,
        comment_id,
        status="resolved",
        resolution_note=note if note else None,
        actor_name=principal.user_name,
        viewer_user_id=principal.user_id,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Comment not found")
    return {"comment": updated}


@app.post("/api/projects/{project_id}/comments/{comment_id}/reopen")
async def reopen_project_comment(
    project_id: str,
    comment_id: str,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    updated = update_comment(
        pid,
        comment_id,
        status="open",
        actor_name=principal.user_name,
        viewer_user_id=principal.user_id,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Comment not found")
    return {"comment": updated}


@app.post("/api/projects/{project_id}/comments/{comment_id}/replies", status_code=201)
async def create_comment_reply(
    project_id: str,
    comment_id: str,
    payload: ReplyCreatePayload,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    result = insert_reply(
        pid,
        comment_id,
        body=payload.body,
        author_id=principal.user_id,
        author_name=principal.user_name,
        author_email=principal.user_email,
        viewer_user_id=principal.user_id,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Comment not found")
    reply, updated_comment = result
    return {"reply": reply, "comment": updated_comment}


@app.delete("/api/projects/{project_id}/comments/{comment_id}/replies/{reply_id}")
async def delete_comment_reply(
    project_id: str,
    comment_id: str,
    reply_id: str,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    updated_comment = delete_reply(
        pid, comment_id, reply_id, viewer_user_id=principal.user_id
    )
    if not updated_comment:
        raise HTTPException(status_code=404, detail="Reply or comment not found")
    return {"deleted": True, "reply_id": reply_id, "comment": updated_comment}


@app.post("/api/projects/{project_id}/comments/publish")
async def publish_project_comments(
    project_id: str,
    payload: BatchPublishPayload,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    if not payload.all_mine and not payload.ids:
        raise HTTPException(status_code=400, detail="Provide either ids or all_mine=true")
    published = publish_private_comments(
        pid,
        author_id=principal.user_id,
        refs=payload.ids,
        publish_all=payload.all_mine,
    )
    return {"published_count": len(published), "comments": published}


@app.post("/api/projects/{project_id}/comments/resolve-batch")
async def resolve_project_comments_batch(
    project_id: str,
    payload: BatchResolvePayload,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    if not payload.all and not payload.ids:
        raise HTTPException(status_code=400, detail="Provide either ids or all=true")
    resolved = batch_resolve_comments(
        pid,
        refs=payload.ids,
        resolve_all=payload.all,
        resolution_note=payload.resolution_note,
        actor_name=principal.user_name,
        viewer_user_id=principal.user_id,
        mine_only=payload.mine_only,
    )
    return {"resolved_count": len(resolved), "comments": resolved}


@app.post("/api/projects/{project_id}/prefetch-pdf")
async def prefetch_project_pdf(
    project_id: str,
    payload: PdfPrefetchPayload,
    principal: AuthPrincipal = Depends(require_cookie_principal),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id)
    safe_url = validate_pdf_url(pid, payload.pdf_url)
    if not safe_url:
        raise HTTPException(status_code=400, detail="Invalid pdf_url for this project")
    info = await get_pdf_content_hashes(
        pid,
        payload.build_fingerprint,
        safe_url,
        principal.cookie_header or "",
    )
    if not info:
        return {
            "scheduled": True,
            "cached": False,
            "build_id": payload.build_fingerprint,
            "page_count": 0,
            "content_hash": None,
            "page_hashes": {},
        }

    # Automatically persist deduplicated PDF snapshot & asynchronously attach Overleaf History toV
    snapshot_id: Optional[str] = None
    cached_pdf = get_cached_pdf_path(pid, payload.build_fingerprint, safe_url)
    if cached_pdf is not None and info.get("content_hash"):
        try:
            saved = await asyncio.to_thread(
                save_snapshot_from_pdf_sync,
                project_id=pid,
                pdf_path=cached_pdf,
                hash_info=info,
                source="auto",
                created_by_id=principal.user_id,
                created_by_name=principal.user_name,
            )
            if saved:
                snap, _created_new = saved
                snapshot_id = snap["id"]
                if snap.get("history_version") is None and principal.cookie_header:
                    cookie_hdr = principal.cookie_header

                    async def _attach_history_v(target_pid: str, target_snap_id: str, ck: str) -> None:
                        ver = await fetch_latest_history_version(target_pid, ck, timeout=2.0)
                        if ver is not None:
                            await asyncio.to_thread(
                                update_pdf_snapshot_history_version,
                                target_pid,
                                target_snap_id,
                                ver,
                            )

                    asyncio.create_task(_attach_history_v(pid, snapshot_id, cookie_hdr))
        except Exception:
            pass

    return {
        "scheduled": True,
        "snapshot_id": snapshot_id,
        **info,
    }


# ---------------------------------------------------------------------------
# PDF Snapshots, Side-by-Side Diff & Overleaf History Integration
# ---------------------------------------------------------------------------
@app.get("/api/projects/{project_id}/snapshots")
async def get_project_snapshots(
    project_id: str,
    mine: bool = Query(default=False),
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid, access_level = await get_project_access_level(principal, project_id)
    can_write = can_write_access_level(access_level)

    await ensure_project_backfilled(pid)
    snapshots = list_pdf_snapshots(pid)
    counts_map = get_snapshot_comment_counts(
        pid,
        snapshots,
        viewer_user_id=principal.user_id,
        mine_only=mine,
    )
    history_meta = await fetch_overleaf_history_meta(pid, principal.cookie_header)
    enriched = enrich_snapshots_with_history(snapshots, history_meta)
    for item in enriched:
        item["comment_counts"] = counts_map.get(
            item["id"], {"total": 0, "open": 0, "resolved": 0}
        )

    project_name = get_project_names([pid]).get(pid) or pid
    if project_name == pid and principal.cookie_header:
        try:
            projs = await fetch_overleaf_user_projects(principal.cookie_header)
            for p in projs:
                if p.get("id") == pid and p.get("name"):
                    project_name = p["name"]
                    upsert_project(pid, project_name)
                    break
        except Exception:
            pass

    return {
        "project_id": pid,
        "project_name": project_name,
        "access_level": access_level,
        "can_write": can_write,
        "current_user": {
            "id": principal.user_id,
            "name": principal.user_name,
            "email": principal.user_email,
        },
        "snapshots": enriched,
        "history": history_meta,
    }


@app.post("/api/projects/{project_id}/snapshots")
async def label_project_snapshot(
    project_id: str,
    payload: SnapshotLabelPayload,
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id, require_write=True)
    await ensure_project_backfilled(pid)

    target = (
        get_pdf_snapshot(pid, payload.snapshot_id)
        if payload.snapshot_id
        else get_latest_pdf_snapshot(pid)
    )
    if not target:
        raise HTTPException(status_code=404, detail="Snapshot not found")

    updated = update_pdf_snapshot_label(pid, target["id"], payload.label)
    if not updated:
        raise HTTPException(status_code=404, detail="Snapshot not found")

    overleaf_sync: dict[str, Any] = {"synced_to_overleaf": False}
    if payload.sync_overleaf_label and payload.label:
        ver = updated.get("history_version")
        if ver is None and principal.cookie_header:
            ver = await fetch_latest_history_version(pid, principal.cookie_header, timeout=2.5)
            if ver is not None:
                update_pdf_snapshot_history_version(pid, updated["id"], ver)
                updated["history_version"] = ver
        overleaf_sync = await create_overleaf_history_label(
            pid,
            ver,
            payload.label,
            principal.cookie_header,
        )

    return {
        "snapshot": updated,
        "synced_to_overleaf": bool(overleaf_sync.get("synced_to_overleaf")),
        "overleaf_sync": overleaf_sync,
    }


@app.get("/api/projects/{project_id}/snapshots/{snapshot_id}/pdf")
async def get_project_snapshot_pdf(
    project_id: str,
    snapshot_id: str,
    principal: AuthPrincipal = Depends(authenticate_request),
):
    pid = await require_project_access(principal, project_id)
    snap = get_pdf_snapshot(pid, snapshot_id)
    if not snap:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    try:
        pdf_path = snapshot_pdf_path(pid, snap["filename"])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not pdf_path.is_file():
        raise HTTPException(status_code=404, detail="Snapshot PDF file not found")
    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        headers={"Cache-Control": "private, max-age=86400"},
    )


@app.get("/api/projects/{project_id}/snapshots/{snapshot_id}/pages/{page_num}.png")
async def get_project_snapshot_page_png(
    project_id: str,
    snapshot_id: str,
    page_num: int,
    dpi: int = Query(default=180, ge=72, le=240),
    principal: AuthPrincipal = Depends(authenticate_request),
):
    pid = await require_project_access(principal, project_id)
    snap = get_pdf_snapshot(pid, snapshot_id)
    if not snap:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    if page_num < 1 or page_num > int(snap.get("page_count") or 0):
        raise HTTPException(status_code=404, detail="Page out of bounds")
    try:
        png_path = await render_snapshot_page_png(pid, snap, page_num, dpi=dpi)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return FileResponse(
        path=str(png_path),
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=86400"},
    )


@app.get("/api/projects/{project_id}/diff")
async def get_project_pdf_diff(
    project_id: str,
    base: str = Query(..., min_length=1),
    head: str = Query(..., min_length=1),
    mine: bool = Query(default=False),
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id)
    await ensure_project_backfilled(pid)

    base_snap = get_pdf_snapshot(pid, base)
    head_snap = get_pdf_snapshot(pid, head)
    if not base_snap or not head_snap:
        raise HTTPException(status_code=404, detail="Base or head snapshot not found")

    try:
        diff_data = await get_or_compute_pdf_diff(pid, base_snap, head_snap)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    partitioned = partition_comments_for_diff(
        pid,
        base_snap,
        head_snap,
        viewer_user_id=principal.user_id,
        mine_only=mine,
    )
    return {
        "project_id": pid,
        "base_snapshot": base_snap,
        "head_snapshot": head_snap,
        **diff_data,
        **partitioned,
    }


@app.get("/api/projects/{project_id}/history/tex-diff")
async def get_project_history_tex_diff(
    project_id: str,
    from_v: int = Query(..., ge=0),
    to_v: int = Query(..., ge=0),
    pathname: Optional[str] = Query(default=None),
    principal: AuthPrincipal = Depends(authenticate_request),
) -> dict[str, Any]:
    pid = await require_project_access(principal, project_id)
    return await fetch_overleaf_tex_diff(
        pid,
        from_v,
        to_v,
        principal.cookie_header,
        pathname=pathname,
    )


@app.get("/api/projects/{project_id}/assets/{filename}")
async def get_project_asset(
    project_id: str,
    filename: str,
    principal: AuthPrincipal = Depends(authenticate_request),
):
    pid = await require_project_access(principal, project_id)
    if not is_asset_visible_to_user(pid, filename, principal.user_id):
        raise HTTPException(status_code=404, detail="Asset not found")
    await await_hd_for_asset(pid, filename)
    asset_path = resolve_asset_path(pid, filename)
    if asset_path is None:
        raise HTTPException(status_code=404, detail="Asset not found")
    return FileResponse(
        path=str(asset_path),
        media_type=media_type_for_filename(filename),
        headers={"Cache-Control": "private, no-cache"},
    )


@app.get("/api/projects/{project_id}/export")
async def export_project_json(
    project_id: str,
    status: str = Query(default="open", pattern="^(open|resolved|all)$"),
    mine: bool = Query(default=False),
    visibility: str = Query(default="all", pattern="^(all|public|private)$"),
    principal: AuthPrincipal = Depends(authenticate_request),
) -> JSONResponse:
    pid = await require_project_access(principal, project_id)
    name = get_project_names([pid]).get(pid) or pid
    comments = list_comments(
        pid,
        status=status,
        include_deleted=False,
        viewer_user_id=principal.user_id,
        mine_only=mine,
        visibility=visibility,
    )
    payload = build_export_payload(pid, name, comments, status_filter=status)
    return JSONResponse(content=payload)


@app.get("/api/projects/{project_id}/export.zip")
async def export_project_zip(
    project_id: str,
    status: str = Query(default="open", pattern="^(open|resolved|all)$"),
    mine: bool = Query(default=False),
    visibility: str = Query(default="all", pattern="^(all|public|private)$"),
    principal: AuthPrincipal = Depends(authenticate_request),
) -> Response:
    pid = await require_project_access(principal, project_id)
    await await_hd_for_project(pid)
    name = get_project_names([pid]).get(pid) or pid
    comments = list_comments(
        pid,
        status=status,
        include_deleted=False,
        viewer_user_id=principal.user_id,
        mine_only=mine,
        visibility=visibility,
    )
    zip_bytes = build_export_zip_bytes(pid, name, comments, status_filter=status)
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="overleaf-comments-{pid[:8]}-{status}.zip"'
        },
    )


@app.get("/api/tokens")
async def get_tokens(
    principal: AuthPrincipal = Depends(require_cookie_principal),
) -> dict[str, Any]:
    tokens = list_user_tokens(principal.user_id)
    all_pids = sorted({pid for t in tokens for pid in t["allowed_project_ids"]})
    names = get_project_names(all_pids)
    for t in tokens:
        t["allowed_projects"] = [
            {"project_id": pid, "name": names.get(pid) or pid}
            for pid in t["allowed_project_ids"]
        ]
    return {"tokens": tokens}


@app.post("/api/tokens", status_code=201)
async def post_token(
    payload: TokenCreatePayload,
    principal: AuthPrincipal = Depends(require_cookie_principal),
) -> dict[str, Any]:
    accessible_projects = await fetch_overleaf_user_projects(
        principal.cookie_header or ""
    )
    accessible_map = {p["project_id"]: p["name"] for p in accessible_projects}
    level_map = {
        p["project_id"]: (p.get("access_level") or "readOnly")
        for p in accessible_projects
    }

    if payload.current_project_id:
        cur_pid = ensure_valid_project_id(payload.current_project_id)
        if cur_pid not in accessible_map:
            # Verify via project entities in case of shared/collaborator project
            _, cur_level = await get_project_access_level(principal, cur_pid)
            accessible_map[cur_pid] = payload.current_project_name or cur_pid
            level_map[cur_pid] = cur_level
            upsert_project(cur_pid, payload.current_project_name)
        elif payload.current_project_name:
            upsert_project(cur_pid, payload.current_project_name)

    if payload.project_ids is not None:
        requested = [ensure_valid_project_id(p) for p in payload.project_ids]
        unauthorized = [p for p in requested if p not in accessible_map]
        if unauthorized:
            raise HTTPException(
                status_code=403,
                detail="Cannot grant token access to unauthorized projects",
            )
        allowed_pids = requested
        scope = "selected"
    else:
        allowed_pids = sorted(accessible_map.keys())
        scope = "all_accessible"

    if not allowed_pids:
        raise HTTPException(
            status_code=400,
            detail="No accessible projects found to authorize this token",
        )

    token_perms = {pid: level_map.get(pid, "readOnly") for pid in allowed_pids}
    created = create_api_token(
        principal=principal,
        name=payload.name,
        allowed_project_ids=allowed_pids,
        scope=scope,
        project_permissions=token_perms,
    )
    created["allowed_projects"] = [
        {
            "project_id": pid,
            "name": accessible_map.get(pid) or pid,
            "access_level": token_perms.get(pid, "readOnly"),
        }
        for pid in created["allowed_project_ids"]
    ]
    return {"token": created}


@app.delete("/api/tokens/{token_id}")
async def delete_token(
    token_id: str,
    principal: AuthPrincipal = Depends(require_cookie_principal),
) -> dict[str, Any]:
    revoked = revoke_user_token(principal.user_id, token_id)
    if not revoked:
        raise HTTPException(status_code=404, detail="Token not found")
    return {"revoked": True, "id": token_id}
