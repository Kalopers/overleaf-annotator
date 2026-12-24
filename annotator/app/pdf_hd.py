from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import threading
from pathlib import Path
from typing import Any, Callable, Optional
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

# libpdfium is NOT thread-safe across concurrent threads; guard all pdfium calls process-wide
PDFIUM_LOCK = threading.Lock()

# Maps "{project_id}:{short_id}" -> asyncio.Task currently upgrading crop/context to HD
_inflight_hd_tasks: dict[str, asyncio.Task] = {}
# Maps cache_key -> asyncio.Lock so concurrent requests don't double-download the same PDF
_pdf_fetch_locks: dict[str, asyncio.Lock] = {}
# Maps cache_key -> asyncio.Lock so concurrent hash requests don't double-render the same PDF
_pdf_hash_locks: dict[str, asyncio.Lock] = {}
# In-memory cache of per-page deterministic PDF content hashes keyed by cached PDF filename
_pdf_hashes_cache: dict[str, dict[str, Any]] = {}

_HASH_SCHEMA_VERSION = 1
_PDF_HASH_CACHE_MAX_MEM = 128
_BUILD_SEG_RE = re.compile(r"/build/([^/]+)/output/output\.pdf$", re.IGNORECASE)
_UUID_PREFIX_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(.+)$",
    re.IGNORECASE,
)


def _extract_build_id_from_url(pdf_url: Optional[str]) -> Optional[str]:
    if not pdf_url:
        return None
    path = urlparse(pdf_url.strip()).path or ""
    m = _BUILD_SEG_RE.search(path)
    if not m:
        return None
    seg = m.group(1)
    um = _UUID_PREFIX_RE.match(seg)
    return um.group(1) if um else seg


def validate_pdf_url(project_id: str, pdf_url: Optional[str]) -> Optional[str]:
    """Strictly validate that pdf_url is the same-origin Overleaf main output.pdf for project_id."""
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
    pattern = re.compile(
        rf"^/(?:download/)?project/{re.escape(pid)}/(?:build/[^/]+/)?output/output\.pdf$",
        re.IGNORECASE,
    )
    if not pattern.match(path):
        return None
    return raw


def extract_snapshot_id_from_pdf_url(project_id: str, pdf_url: Optional[str]) -> Optional[str]:
    """Extract snapshot_id if pdf_url points to this project's local snapshot PDF endpoint."""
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
    pattern = re.compile(
        rf"^/(?:_annotator/)?api/projects/{re.escape(pid)}/snapshots/([A-Za-z0-9_.:-]{{1,120}})/pdf$",
        re.IGNORECASE,
    )
    m = pattern.match(path)
    return m.group(1) if m else None


def _pdf_cache_path(project_id: str, build_fingerprint: Optional[str], pdf_url: str) -> Path:
    PDF_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    # Prefer Overleaf's actual buildId from pdf_url so prefetch-pdf and HD crop
    # always hit the same cached main output.pdf (and bypass any older figure-PDF cache entries).
    url_build_id = _extract_build_id_from_url(pdf_url)
    raw_fp = (
        None
        if (build_fingerprint and build_fingerprint.startswith(("ph1:", "ch1:")))
        else build_fingerprint
    )
    key_src = f"{project_id}:output.pdf:{url_build_id or raw_fp or pdf_url}"
    digest = hashlib.sha256(key_src.encode("utf-8")).hexdigest()[:24]
    return PDF_CACHE_DIR / f"{project_id}_{digest}.pdf"


def _hashes_sidecar_path(cache_path: Path) -> Path:
    return cache_path.with_suffix(".hashes.json")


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
                _hashes_sidecar_path(old).unlink(missing_ok=True)
                _pdf_hashes_cache.pop(old.name, None)
            except OSError:
                pass
    except OSError:
        pass


def _load_cached_hashes(cache_path: Path) -> Optional[dict[str, Any]]:
    mem = _pdf_hashes_cache.get(cache_path.name)
    if mem is not None:
        return mem
    sidecar = _hashes_sidecar_path(cache_path)
    if sidecar.is_file():
        try:
            data = json.loads(sidecar.read_text(encoding="utf-8"))
            if isinstance(data, dict) and data.get("v") == _HASH_SCHEMA_VERSION:
                _remember_hashes_in_mem(cache_path.name, data)
                return data
        except Exception:
            pass
    return None


def _remember_hashes_in_mem(key: str, data: dict[str, Any]) -> None:
    _pdf_hashes_cache[key] = data
    while len(_pdf_hashes_cache) > _PDF_HASH_CACHE_MAX_MEM:
        oldest_key = next(iter(_pdf_hashes_cache))
        _pdf_hashes_cache.pop(oldest_key, None)


def _save_cached_hashes(cache_path: Path, data: dict[str, Any]) -> None:
    _remember_hashes_in_mem(cache_path.name, data)
    try:
        sidecar = _hashes_sidecar_path(cache_path)
        tmp = sidecar.with_name(f".{sidecar.name}.tmp")
        tmp.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
        tmp.replace(sidecar)
    except OSError:
        pass


def _compute_pdf_hashes_sync(pdf_path: Path) -> dict[str, Any]:
    """Compute deterministic per-page visual+text content hashes via pypdfium2.

    Ignores volatile PDF metadata (/CreationDate, /ModDate, /ID, Overleaf buildId)
    so identical recompiles always produce identical hashes, while any text, figure,
    or layout change immediately invalidates only the affected page(s).
    """
    with PDFIUM_LOCK:
        pdf = pdfium.PdfDocument(str(pdf_path))
        try:
            total_pages = len(pdf)
            page_hashes: dict[str, str] = {}
            doc_hasher = hashlib.sha256()
            doc_hasher.update(f"v{_HASH_SCHEMA_VERSION}|pages:{total_pages}\n".encode("utf-8"))

            for idx in range(total_pages):
                page = pdf[idx]
                try:
                    pw, ph = page.get_size()
                    text_str = ""
                    try:
                        textpage = page.get_textpage()
                        try:
                            text_str = textpage.get_text_bounded() or ""
                        finally:
                            textpage.close()
                    except Exception:
                        text_str = ""

                    # 72 DPI (1px = 1pt) grayscale bitmap: fast (~4-8ms/page) and deterministic
                    scale = 1.0
                    max_dim = max(pw, ph, 1.0)
                    if max_dim > 1200.0:
                        scale = 1200.0 / max_dim

                    bitmap = page.render(
                        scale=scale,
                        grayscale=True,
                        fill_color=(255, 255, 255, 255),
                    )
                    try:
                        pil_gray = bitmap.to_pil().convert("L")
                        bw, bh = pil_gray.size
                        raw_bytes = pil_gray.tobytes()
                    finally:
                        bitmap.close()

                    h = hashlib.sha256()
                    h.update(f"{round(pw, 1)}x{round(ph, 1)}|{bw}x{bh}\n".encode("utf-8"))
                    h.update(text_str.encode("utf-8", errors="ignore"))
                    h.update(b"\x00")
                    h.update(raw_bytes)
                    phash = f"ph1:{h.hexdigest()[:16]}"
                    page_hashes[str(idx + 1)] = phash
                    doc_hasher.update(f"{idx + 1}:{phash}\n".encode("utf-8"))
                finally:
                    page.close()

            return {
                "v": _HASH_SCHEMA_VERSION,
                "page_count": total_pages,
                "content_hash": f"ch1:{doc_hasher.hexdigest()[:16]}",
                "page_hashes": page_hashes,
            }
        finally:
            pdf.close()


def get_cached_pdf_path(
    project_id: str,
    build_fingerprint: Optional[str],
    pdf_url: Optional[str],
) -> Optional[Path]:
    """Return existing cached PDF path on disk if present."""
    safe_url = validate_pdf_url(project_id, pdf_url)
    if not safe_url:
        return None
    p = _pdf_cache_path(project_id, build_fingerprint, safe_url)
    return p if (p.is_file() and p.stat().st_size > 100) else None


def get_cached_page_hash(
    project_id: str,
    build_fingerprint: Optional[str],
    pdf_url: Optional[str],
    page_num: Optional[int],
) -> Optional[str]:
    """Instant non-blocking lookup of a previously computed page content hash."""
    if not pdf_url or not page_num or page_num < 1:
        return None
    safe_url = validate_pdf_url(project_id, pdf_url)
    if not safe_url:
        return None
    cache_path = _pdf_cache_path(project_id, build_fingerprint, safe_url)
    cached = _load_cached_hashes(cache_path)
    if not cached:
        return None
    return (cached.get("page_hashes") or {}).get(str(page_num))


async def get_pdf_content_hashes(
    project_id: str,
    build_fingerprint: Optional[str],
    pdf_url: str,
    cookie_header: str,
) -> Optional[dict[str, Any]]:
    """Fetch/cache the PDF and return deterministic per-page + document content hashes."""
    safe_url = validate_pdf_url(project_id, pdf_url)
    if not safe_url or not cookie_header:
        return None

    pdf_path = await fetch_or_get_cached_pdf(
        project_id, build_fingerprint, safe_url, cookie_header
    )
    if not pdf_path:
        return None

    cached = _load_cached_hashes(pdf_path)
    if cached is not None:
        return {
            "cached": True,
            "build_id": _extract_build_id_from_url(safe_url) or build_fingerprint,
            "page_count": cached.get("page_count", 0),
            "content_hash": cached.get("content_hash"),
            "page_hashes": cached.get("page_hashes") or {},
        }

    lock = _pdf_hash_locks.setdefault(pdf_path.name, asyncio.Lock())
    async with lock:
        cached = _load_cached_hashes(pdf_path)
        if cached is None:
            try:
                cached = await asyncio.to_thread(_compute_pdf_hashes_sync, pdf_path)
                _save_cached_hashes(pdf_path, cached)
            except Exception as exc:
                logger.warning("PDF content hash computation failed for %s: %s", pdf_path.name, exc)
                return None

    return {
        "cached": True,
        "build_id": _extract_build_id_from_url(safe_url) or build_fingerprint,
        "page_count": cached.get("page_count", 0),
        "content_hash": cached.get("content_hash"),
        "page_hashes": cached.get("page_hashes") or {},
    }


def schedule_page_hash_backfill(
    project_id: str,
    comment_id: str,
    page_num: int,
    build_fingerprint: Optional[str],
    pdf_url: str,
    cookie_header: str,
    on_resolved: Callable[[str, str, str], Any],
) -> None:
    """Background backfill if a PDF comment was submitted before prefetch-pdf returned hashes."""
    safe_url = validate_pdf_url(project_id, pdf_url)
    if not safe_url or not cookie_header or page_num < 1:
        return

    async def _runner() -> None:
        try:
            info = await get_pdf_content_hashes(
                project_id, build_fingerprint, safe_url, cookie_header
            )
            phash = ((info or {}).get("page_hashes") or {}).get(str(page_num))
            if phash:
                on_resolved(project_id, comment_id, phash)
        except Exception as exc:
            logger.warning("Page hash backfill failed for %s/%s: %s", project_id, comment_id, exc)

    asyncio.create_task(_runner())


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
    bx = max(0.0, min(1.0, float(bbox["x"])))
    by = max(0.0, min(1.0, float(bbox["y"])))
    bw = max(0.002, min(1.0 - bx, float(bbox["w"])))
    bh = max(0.002, min(1.0 - by, float(bbox["h"])))

    with PDFIUM_LOCK:
        pdf = pdfium.PdfDocument(str(pdf_path))
        try:
            total_pages = len(pdf)
            if page_num < 1 or page_num > total_pages:
                raise ValueError(f"Page {page_num} out of bounds (1..{total_pages})")
            page = pdf[page_num - 1]
            try:
                pw, ph = page.get_size()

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

                ctx_img: Optional[Image.Image] = None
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
            finally:
                page.close()
        finally:
            pdf.close()

    tmp_crop = crop_dest.with_name(f".{crop_dest.name}.hd.tmp")
    crop_img.save(tmp_crop, format="PNG", compress_level=1)
    tmp_crop.replace(crop_dest)

    result = {"crop_w": crop_img.width, "crop_h": crop_img.height}

    if ctx_img is not None and context_dest is not None:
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
    local_pdf_path: Optional[Path] = None,
) -> bool:
    if not crop_filename:
        return False

    safe_url: Optional[str] = None
    if local_pdf_path is not None:
        if not local_pdf_path.is_file():
            return False
    else:
        if not pdf_url or not cookie_header:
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
            if local_pdf_path is not None:
                pdf_path: Optional[Path] = local_pdf_path
            else:
                pdf_path = await fetch_or_get_cached_pdf(
                    pid, build_fingerprint, safe_url or "", cookie_header or ""
                )
            if not pdf_path or not pdf_path.is_file():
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
