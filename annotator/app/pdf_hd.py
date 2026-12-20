from __future__ import annotations

import asyncio
import hashlib
import logging
import re
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

import pypdfium2 as pdfium
from PIL import Image, ImageDraw

from .auth import get_http_client
from .config import (
    ASSETS_DIR,
    PDF_CACHE_DIR,
    PDF_CACHE_MAX_FILES,
    PDF_HD_CONTEXT_DPI,
    PDF_HD_DPI,
    PDF_HD_MAX_DIM,
)
from .storage import ensure_valid_project_id

logger = logging.getLogger("annotator.pdf_hd")

# Maps "{project_id}:{short_id}" -> asyncio.Task currently upgrading crop/context to HD
_inflight_hd_tasks: dict[str, asyncio.Task] = {}
# Maps cache_key -> asyncio.Lock so concurrent requests don't double-download the same PDF
_pdf_fetch_locks: dict[str, asyncio.Lock] = {}


def validate_pdf_url(project_id: str, pdf_url: Optional[str]) -> Optional[str]:
    """Strictly validate that pdf_url is a same-origin Overleaf PDF output path for project_id."""
    if not pdf_url or not isinstance(pdf_url, str):
        return None
    raw = pdf_url.strip()
    if not raw.startswith("/") or raw.startswith("//"):
        return None
    parsed = urlparse(raw)
    if parsed.scheme or parsed.netloc:
        return None
    path = parsed.path or ""
    if ".." in path.split("/"):
        return None
    pid = ensure_valid_project_id(project_id)
    pattern = re.compile(rf"^/(?:download/)?project/{re.escape(pid)}/.+\.pdf$", re.IGNORECASE)
    if not pattern.match(path):
        return None
    return raw


def _pdf_cache_path(project_id: str, build_fingerprint: Optional[str], pdf_url: str) -> Path:
    PDF_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    key_src = f"{project_id}:{build_fingerprint or pdf_url}"
    digest = hashlib.sha256(key_src.encode("utf-8")).hexdigest()[:24]
    return PDF_CACHE_DIR / f"{project_id}_{digest}.pdf"


def _prune_pdf_cache() -> None:
    try:
        files = sorted(
            (p for p in PDF_CACHE_DIR.glob("*.pdf") if p.is_file()),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for old in files[PDF_CACHE_MAX_FILES:]:
            try:
                old.unlink(missing_ok=True)
            except OSError:
                pass
    except OSError:
        pass


async def fetch_or_get_cached_pdf(
    project_id: str,
    build_fingerprint: Optional[str],
    pdf_url: str,
    cookie_header: str,
) -> Optional[Path]:
    safe_url = validate_pdf_url(project_id, pdf_url)
    if not safe_url or not cookie_header:
        return None

    cache_path = _pdf_cache_path(project_id, build_fingerprint, safe_url)
    if cache_path.is_file() and cache_path.stat().st_size > 100:
        try:
            cache_path.touch()
        except OSError:
            pass
        return cache_path

    lock_key = cache_path.name
    lock = _pdf_fetch_locks.setdefault(lock_key, asyncio.Lock())
    async with lock:
        if cache_path.is_file() and cache_path.stat().st_size > 100:
            return cache_path
        try:
            client = get_http_client()
            resp = await client.get(
                safe_url,
                headers={"Cookie": cookie_header, "Accept": "application/pdf,*/*"},
            )
            if resp.status_code != 200 or not resp.content.startswith(b"%PDF"):
                logger.warning(
                    "PDF prefetch failed status=%s len=%s url=%s",
                    resp.status_code,
                    len(resp.content),
                    safe_url,
                )
                return None
            tmp_path = cache_path.with_suffix(".tmp")
            tmp_path.write_bytes(resp.content)
            tmp_path.replace(cache_path)
            _prune_pdf_cache()
            return cache_path
        except Exception as exc:
            logger.warning("PDF fetch exception for %s: %s", safe_url, exc)
            return None


def _render_hd_sync(
    pdf_path: Path,
    page_num: int,
    bbox: dict,
    crop_dest: Path,
    context_dest: Optional[Path],
    upgrade_context: bool,
) -> dict:
    """Render 260 DPI clipped crop (and optional 150 DPI red-boxed context) via pypdfium2 (Apache-2.0/BSD)."""
    pdf = pdfium.PdfDocument(str(pdf_path))
    try:
        total_pages = len(pdf)
        if page_num < 1 or page_num > total_pages:
            raise ValueError(f"Page {page_num} out of bounds (1..{total_pages})")
        page = pdf[page_num - 1]
        try:
            pw, ph = page.get_size()
            bx = max(0.0, min(1.0, float(bbox["x"])))
            by = max(0.0, min(1.0, float(bbox["y"])))
            bw = max(0.002, min(1.0 - bx, float(bbox["w"])))
            bh = max(0.002, min(1.0 - by, float(bbox["h"])))

            # pypdfium2 crop=(left, bottom, right, top) trims margins from each page edge in PDF points
            left_trim = bx * pw
            right_trim = max(0.0, (1.0 - bx - bw) * pw)
            top_trim = by * ph
            bottom_trim = max(0.0, (1.0 - by - bh) * ph)

            clip_w_pt = max(1.0, pw - left_trim - right_trim)
            clip_h_pt = max(1.0, ph - top_trim - bottom_trim)

            base_scale = PDF_HD_DPI / 72.0
            max_est = max(clip_w_pt * base_scale, clip_h_pt * base_scale, 1.0)
            scale = (
                base_scale * (PDF_HD_MAX_DIM / max_est)
                if max_est > PDF_HD_MAX_DIM
                else base_scale
            )

            bitmap = page.render(
                scale=scale,
                crop=(left_trim, bottom_trim, right_trim, top_trim),
                fill_color=(255, 255, 255, 255),
            )
            try:
                crop_img = bitmap.to_pil().convert("RGB")
            finally:
                bitmap.close()

            tmp_crop = crop_dest.with_name(f".{crop_dest.name}.hd.tmp")
            crop_img.save(tmp_crop, format="PNG", compress_level=1)
            tmp_crop.replace(crop_dest)

            result = {"crop_w": crop_img.width, "crop_h": crop_img.height}

            # Also upgrade full-page context image if browser canvas was low-res (e.g. 65% zoom)
            if upgrade_context and context_dest is not None:
                ctx_scale = PDF_HD_CONTEXT_DPI / 72.0
                max_page_est = max(pw * ctx_scale, ph * ctx_scale, 1.0)
                if max_page_est > 1800:
                    ctx_scale *= 1800.0 / max_page_est

                cbitmap = page.render(
                    scale=ctx_scale,
                    fill_color=(255, 255, 255, 255),
                )
                try:
                    ctx_img = cbitmap.to_pil().convert("RGB")
                finally:
                    cbitmap.close()

                cw, ch = ctx_img.size
                overlay = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
                draw = ImageDraw.Draw(overlay)
                rx1 = int(bx * cw)
                ry1 = int(by * ch)
                rx2 = int((bx + bw) * cw)
                ry2 = int((by + bh) * ch)
                lw = max(3, int(cw * 0.004))

                draw.rectangle([rx1, ry1, rx2, ry2], fill=(239, 68, 68, 28))
                draw.rectangle(
                    [rx1 - 1, ry1 - 1, rx2 + 1, ry2 + 1],
                    outline=(255, 255, 255, 235),
                    width=lw + 2,
                )
                draw.rectangle([rx1, ry1, rx2, ry2], outline=(239, 68, 68, 255), width=lw)

                composited = Image.alpha_composite(ctx_img.convert("RGBA"), overlay).convert("RGB")
                tmp_ctx = context_dest.with_name(f".{context_dest.name}.hd.tmp")
                if context_dest.suffix.lower() == ".webp":
                    composited.save(tmp_ctx, format="WEBP", quality=88, method=1)
                elif context_dest.suffix.lower() == ".png":
                    composited.save(tmp_ctx, format="PNG", compress_level=1)
                else:
                    composited.save(tmp_ctx, format="JPEG", quality=88)
                tmp_ctx.replace(context_dest)
                result["ctx_w"] = cw
                result["ctx_h"] = ch

            return result
        finally:
            page.close()
    finally:
        pdf.close()


def schedule_hd_crop_upgrade(
    project_id: str,
    short_id: str,
    page_num: int,
    bbox: dict,
    build_fingerprint: Optional[str],
    pdf_url: Optional[str],
    cookie_header: Optional[str],
    crop_filename: Optional[str],
    context_filename: Optional[str],
    existing_context_width: int = 0,
) -> bool:
    if not pdf_url or not cookie_header or not crop_filename:
        return False
    safe_url = validate_pdf_url(project_id, pdf_url)
    if not safe_url:
        return False

    pid = ensure_valid_project_id(project_id)
    project_dir = (ASSETS_DIR / pid).resolve()
    crop_dest = (project_dir / crop_filename).resolve()
    context_dest = (project_dir / context_filename).resolve() if context_filename else None
    upgrade_context = bool(context_dest) and existing_context_width < 1100

    task_key = f"{pid}:{short_id.lower()}"

    async def _runner() -> None:
        try:
            pdf_path = await fetch_or_get_cached_pdf(
                pid, build_fingerprint, safe_url, cookie_header
            )
            if not pdf_path:
                return
            await asyncio.to_thread(
                _render_hd_sync,
                pdf_path,
                page_num,
                bbox,
                crop_dest,
                context_dest,
                upgrade_context,
            )
        except Exception as exc:
            logger.warning("HD PDF crop upgrade failed for %s: %s", task_key, exc)
        finally:
            if _inflight_hd_tasks.get(task_key) is asyncio.current_task():
                _inflight_hd_tasks.pop(task_key, None)

    task = asyncio.create_task(_runner())
    _inflight_hd_tasks[task_key] = task
    return True


async def await_hd_for_asset(project_id: str, filename: str, timeout: float = 2.5) -> None:
    """If an HD crop render for this asset is currently running, wait briefly so reads get crisp HD."""
    pid = ensure_valid_project_id(project_id)
    m = re.match(r"^(c\d+)_(?:crop|context)\.", filename, re.IGNORECASE)
    if not m:
        return
    task = _inflight_hd_tasks.get(f"{pid}:{m.group(1).lower()}")
    if task and not task.done():
        try:
            await asyncio.wait_for(asyncio.shield(task), timeout=timeout)
        except (asyncio.TimeoutError, Exception):
            pass


async def await_hd_for_project(project_id: str, timeout: float = 3.0) -> None:
    """Wait for any in-flight HD renders in this project before zipping export.zip."""
    pid = ensure_valid_project_id(project_id)
    prefix = f"{pid}:"
    tasks = [t for k, t in list(_inflight_hd_tasks.items()) if k.startswith(prefix) and not t.done()]
    if not tasks:
        return
    try:
        await asyncio.wait_for(
            asyncio.gather(*(asyncio.shield(t) for t in tasks), return_exceptions=True),
            timeout=timeout,
        )
    except asyncio.TimeoutError:
        pass
