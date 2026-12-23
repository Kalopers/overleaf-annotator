from __future__ import annotations

import asyncio
import difflib
import json
import logging
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import pypdfium2 as pdfium
from PIL import Image, ImageChops, ImageDraw

from .config import (
    DIFF_CACHE_DIR,
    PAGE_RENDER_CACHE_MAX_FILES,
    PAGE_RENDER_DEFAULT_DPI,
    PAGE_RENDERS_DIR,
    PDF_CACHE_DIR,
    SNAPSHOTS_DIR,
)
from .db import list_pdf_snapshots, upsert_pdf_snapshot
from .pdf_hd import _compute_pdf_hashes_sync, _load_cached_hashes
from .storage import ensure_valid_project_id

try:
    import fitz  # type: ignore  # PyMuPDF
except ImportError:  # pragma: no cover - graceful fallback to pypdfium2
    fitz = None

logger = logging.getLogger("annotator.pdf_diff")

DIFF_ALGO_VERSION = "v1"

_page_render_locks: dict[str, asyncio.Lock] = {}
_diff_compute_locks: dict[str, asyncio.Lock] = {}
_backfilled_projects: set[str] = set()
_backfill_locks: dict[str, asyncio.Lock] = {}

_CACHE_FILE_RE = re.compile(r"^([0-9a-fA-F]{24})_[0-9a-fA-F]+\.pdf$")
_SAFE_NAME_RE = re.compile(r"^[A-Za-z0-9_.-]+$")
_THREE_DIGIT_RE = re.compile(r"^\d{3}$")
_MARGIN_LINE_NUM_RE = re.compile(r"^\d{1,4}$")
_PAGE_NUM_RE = re.compile(r"^\d+$")
_HYPHEN_PREFIX_RE = re.compile(r"^[A-Za-z]{2,}-$")
_HYPHEN_SUFFIX_RE = re.compile(r"^[a-z]{2,}")

_LIGATURE_TRANS = str.maketrans(
    {
        "\ufb00": "ff",
        "\ufb01": "fi",
        "\ufb02": "fl",
        "\ufb03": "ffi",
        "\ufb04": "ffl",
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u00a0": " ",
        "\u00ad": "",
        "\u200b": "",
    }
)


def safe_hash_filename(content_hash: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_.-]+", "_", (content_hash or "").strip())
    if not cleaned:
        raise ValueError("Invalid content_hash")
    return f"{cleaned}.pdf"


def snapshot_pdf_path(project_id: str, filename: str) -> Path:
    pid = ensure_valid_project_id(project_id)
    if not filename or "/" in filename or "\\" in filename or ".." in filename or not _SAFE_NAME_RE.match(filename):
        raise ValueError("Invalid snapshot filename")
    proj_dir = (SNAPSHOTS_DIR / pid).resolve()
    target = (proj_dir / filename).resolve()
    if proj_dir not in target.parents:
        raise ValueError("Invalid snapshot path traversal")
    return target


def _cleanup_evicted_snapshots(project_id: str, filenames: list[str]) -> None:
    if not filenames:
        return
    pid = ensure_valid_project_id(project_id)
    for fname in filenames:
        try:
            p = snapshot_pdf_path(pid, fname)
            p.unlink(missing_ok=True)
            stem = Path(fname).stem
            for png in PAGE_RENDERS_DIR.glob(f"{pid}_{stem}_p*.png"):
                png.unlink(missing_ok=True)
        except Exception:
            pass


def save_snapshot_from_pdf_sync(
    *,
    project_id: str,
    pdf_path: Path,
    hash_info: dict[str, Any],
    source: str = "auto",
    label: str = "",
    history_version: Optional[int] = None,
    created_by_id: str = "",
    created_by_name: str = "",
    created_at: Optional[str] = None,
) -> Optional[tuple[dict[str, Any], bool]]:
    """Persist a deduplicated PDF snapshot to /data/snapshots/{pid}/{safe_hash}.pdf and SQLite."""
    content_hash = (hash_info.get("content_hash") or "").strip()
    page_hashes = hash_info.get("page_hashes") or {}
    page_count = int(hash_info.get("page_count") or len(page_hashes) or 0)
    if not content_hash or page_count < 1 or not pdf_path.is_file():
        return None

    pid = ensure_valid_project_id(project_id)
    fname = safe_hash_filename(content_hash)
    dest = snapshot_pdf_path(pid, fname)
    dest.parent.mkdir(parents=True, exist_ok=True)

    file_size = pdf_path.stat().st_size
    if not dest.is_file() or dest.stat().st_size < 100:
        tmp = dest.with_name(f".{dest.name}.tmp")
        shutil.copy2(pdf_path, tmp)
        tmp.replace(dest)

    snap, created_new, evicted = upsert_pdf_snapshot(
        project_id=pid,
        content_hash=content_hash,
        page_hashes=page_hashes,
        page_count=page_count,
        file_size=file_size,
        filename=fname,
        source=source,
        label=label,
        history_version=history_version,
        created_by_id=created_by_id,
        created_by_name=created_by_name,
        created_at=created_at,
    )
    if evicted:
        _cleanup_evicted_snapshots(pid, evicted)
    return snap, created_new


def _inspect_pdf_basic_sync(pdf_path: Path) -> Optional[tuple[int, float, float]]:
    """Return (page_count, page1_width_pt, page1_height_pt) or None if invalid PDF."""
    try:
        if fitz is not None:
            doc = fitz.open(str(pdf_path))
            try:
                n = len(doc)
                if n < 1:
                    return None
                r = doc[0].rect
                return n, float(r.width), float(r.height)
            finally:
                doc.close()
        pdf = pdfium.PdfDocument(str(pdf_path))
        try:
            n = len(pdf)
            if n < 1:
                return None
            page = pdf[0]
            try:
                pw, ph = page.get_size()
                return n, float(pw), float(ph)
            finally:
                page.close()
        finally:
            pdf.close()
    except Exception:
        return None


def backfill_snapshots_from_pdf_cache_sync(project_id: Optional[str] = None) -> int:
    """Rescue legitimate historical paper PDFs from /data/pdf_cache into /data/snapshots.

    Skips small single-page figure PDFs (e.g. 27KB polluted figure caches) whenever
    multi-page PDFs exist for the project or page dimensions look like a cropped figure.
    """
    if not PDF_CACHE_DIR.is_dir():
        return 0

    by_project: dict[str, list[Path]] = {}
    if project_id:
        pid = ensure_valid_project_id(project_id)
        for p in PDF_CACHE_DIR.glob(f"{pid}_*.pdf"):
            if p.is_file():
                by_project.setdefault(pid, []).append(p)
    else:
        for p in PDF_CACHE_DIR.glob("*.pdf"):
            if not p.is_file():
                continue
            m = _CACHE_FILE_RE.match(p.name)
            if m:
                by_project.setdefault(m.group(1), []).append(p)

    imported = 0
    for pid, files in by_project.items():
        if not files:
            continue
        existing_snaps = list_pdf_snapshots(pid)
        existing_has_multipage = any(int(s.get("page_count") or 0) >= 2 for s in existing_snaps)

        inspected: list[tuple[float, Path, int, int, float, float]] = []
        for p in files:
            try:
                st = p.stat()
            except OSError:
                continue
            if st.st_size < 512:
                continue
            basic = _inspect_pdf_basic_sync(p)
            if not basic:
                continue
            page_count, pw, ph = basic
            inspected.append((st.st_mtime, p, st.st_size, page_count, pw, ph))

        if not inspected:
            continue

        has_multipage = existing_has_multipage or any(item[3] >= 2 for item in inspected)
        # Oldest first so deduplication preserves the earliest observed timestamp
        inspected.sort(key=lambda x: x[0])

        for mtime, p, fsize, page_count, pw, ph in inspected:
            # Filter out polluted single-page figure PDFs
            if page_count <= 1:
                if has_multipage and fsize < 100 * 1024:
                    continue
                if fsize < 100 * 1024 and max(pw, ph) < 600.0:
                    continue

            hash_info = _load_cached_hashes(p)
            if not hash_info or int(hash_info.get("page_count") or 0) != page_count:
                try:
                    hash_info = _compute_pdf_hashes_sync(p)
                except Exception as exc:
                    logger.warning("Backfill hash failed for %s: %s", p.name, exc)
                    continue

            ts = (
                datetime.fromtimestamp(mtime, tz=timezone.utc)
                .replace(microsecond=0)
                .isoformat()
                .replace("+00:00", "Z")
            )
            res = save_snapshot_from_pdf_sync(
                project_id=pid,
                pdf_path=p,
                hash_info=hash_info,
                source="backfill",
                created_at=ts,
            )
            if res and res[1]:
                imported += 1

        _backfilled_projects.add(pid)
    return imported


async def ensure_project_backfilled(project_id: str) -> int:
    pid = ensure_valid_project_id(project_id)
    if pid in _backfilled_projects:
        return 0
    lock = _backfill_locks.setdefault(pid, asyncio.Lock())
    async with lock:
        if pid in _backfilled_projects:
            return 0
        return await asyncio.to_thread(backfill_snapshots_from_pdf_cache_sync, pid)


# ---------------------------------------------------------------------------
# High-Resolution Page PNG Renderer (180-200 DPI, lazy + disk cached)
# ---------------------------------------------------------------------------
def _prune_page_render_cache() -> None:
    try:
        files = sorted(
            (p for p in PAGE_RENDERS_DIR.glob("*.png") if p.is_file()),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for old in files[PAGE_RENDER_CACHE_MAX_FILES:]:
            try:
                old.unlink(missing_ok=True)
            except OSError:
                pass
    except OSError:
        pass


def _render_page_png_sync(pdf_path: Path, page_num: int, dpi: int, dest_path: Path) -> None:
    pdf = pdfium.PdfDocument(str(pdf_path))
    try:
        total = len(pdf)
        if page_num < 1 or page_num > total:
            raise ValueError(f"Page {page_num} out of bounds (1..{total})")
        page = pdf[page_num - 1]
        try:
            pw, ph = page.get_size()
            scale = float(dpi) / 72.0
            max_est = max(pw * scale, ph * scale, 1.0)
            if max_est > 2600.0:
                scale *= 2600.0 / max_est
            bitmap = page.render(scale=scale, fill_color=(255, 255, 255, 255))
            try:
                img = bitmap.to_pil().convert("RGB")
            finally:
                bitmap.close()
            dest_path.parent.mkdir(parents=True, exist_ok=True)
            tmp = dest_path.with_name(f".{dest_path.name}.tmp")
            img.save(tmp, format="PNG", compress_level=1)
            tmp.replace(dest_path)
            _prune_page_render_cache()
        finally:
            page.close()
    finally:
        pdf.close()


async def render_snapshot_page_png(
    project_id: str,
    snapshot: dict[str, Any],
    page_num: int,
    dpi: int = PAGE_RENDER_DEFAULT_DPI,
) -> Path:
    pid = ensure_valid_project_id(project_id)
    clamped_dpi = max(72, min(240, int(dpi or PAGE_RENDER_DEFAULT_DPI)))
    pdf_path = snapshot_pdf_path(pid, snapshot["filename"])
    if not pdf_path.is_file():
        raise FileNotFoundError("Snapshot PDF file missing on disk")

    stem = Path(snapshot["filename"]).stem
    cache_png = PAGE_RENDERS_DIR / f"{pid}_{stem}_p{page_num}_d{clamped_dpi}.png"
    if cache_png.is_file() and cache_png.stat().st_size > 100:
        try:
            cache_png.touch()
        except OSError:
            pass
        return cache_png

    lock = _page_render_locks.setdefault(cache_png.name, asyncio.Lock())
    async with lock:
        if cache_png.is_file() and cache_png.stat().st_size > 100:
            return cache_png
        await asyncio.to_thread(_render_page_png_sync, pdf_path, page_num, clamped_dpi, cache_png)
        return cache_png


# ---------------------------------------------------------------------------
# Word-Level Two-Column PDF Diff Engine
# ---------------------------------------------------------------------------
def _normalize_word(raw: str) -> str:
    return (raw or "").translate(_LIGATURE_TRANS).strip()


def _is_filtered_margin_or_page_num(
    word: str,
    nx0: float,
    ny0: float,
    nx1: float,
    ny1: float,
) -> bool:
    w = word.strip()
    if not w:
        return True
    cx = (nx0 + nx1) * 0.5
    # ACL / venue review line numbers in extreme left/right margins (e.g. 001..999 or 1000+)
    if (nx1 < 0.095 or nx0 > 0.905) and _THREE_DIGIT_RE.match(w):
        return True
    if (nx1 < 0.082 or nx0 > 0.918) and _MARGIN_LINE_NUM_RE.match(w):
        return True
    # Centered footer (or top header) page numbers
    if ny0 > 0.91 and 0.45 < cx < 0.55 and _PAGE_NUM_RE.match(w):
        return True
    if ny1 < 0.055 and 0.45 < cx < 0.55 and _PAGE_NUM_RE.match(w):
        return True
    return False


def _order_words_two_column(raw_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Order page words in natural reading order for both single- and two-column papers.

    Full-width spanning blocks (w > 0.45 or crossing [0.46, 0.54]) partition the page
    into vertical bands; within each band, left-column blocks precede right-column blocks.
    """
    if not raw_words:
        return []

    blocks: dict[int, list[dict[str, Any]]] = {}
    for item in raw_words:
        blocks.setdefault(int(item["block"]), []).append(item)

    spanning: list[tuple[float, float, int]] = []
    left_col: list[tuple[float, float, int]] = []
    right_col: list[tuple[float, float, int]] = []

    for bno, items in blocks.items():
        bx0 = min(w["x0"] for w in items)
        by0 = min(w["y0"] for w in items)
        bx1 = max(w["x1"] for w in items)
        by1 = max(w["y1"] for w in items)
        bw = bx1 - bx0
        bcx = (bx0 + bx1) * 0.5

        if bw > 0.45 or (bx0 < 0.46 and bx1 > 0.54):
            spanning.append((by0, by1, bno))
        elif bcx < 0.50:
            left_col.append((by0, by1, bno))
        else:
            right_col.append((by0, by1, bno))

    spanning.sort(key=lambda t: (t[0], t[1], t[2]))
    left_col.sort(key=lambda t: (t[0], t[1], t[2]))
    right_col.sort(key=lambda t: (t[0], t[1], t[2]))

    def _sort_block_words(bno: int) -> list[dict[str, Any]]:
        ws = blocks[bno]
        ws.sort(key=lambda w: (w["line"], round(w["y0"], 3), w["x0"], w["widx"]))
        return ws

    ordered: list[dict[str, Any]] = []
    if not spanning:
        for _, _, bno in left_col:
            ordered.extend(_sort_block_words(bno))
        for _, _, bno in right_col:
            ordered.extend(_sort_block_words(bno))
        return ordered

    # Partition left/right blocks into vertical bands separated by spanning blocks
    used_left: set[int] = set()
    used_right: set[int] = set()

    for s_y0, _, s_bno in spanning:
        band_left = [b for b in left_col if b[2] not in used_left and b[0] < s_y0]
        band_right = [b for b in right_col if b[2] not in used_right and b[0] < s_y0]
        for _, _, bno in band_left:
            used_left.add(bno)
            ordered.extend(_sort_block_words(bno))
        for _, _, bno in band_right:
            used_right.add(bno)
            ordered.extend(_sort_block_words(bno))
        ordered.extend(_sort_block_words(s_bno))

    # Remaining blocks below the last spanning block
    for _, _, bno in left_col:
        if bno not in used_left:
            ordered.extend(_sort_block_words(bno))
    for _, _, bno in right_col:
        if bno not in used_right:
            ordered.extend(_sort_block_words(bno))

    return ordered


def _merge_hyphenated_tokens(ordered_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Combine line-broken hyphenated words (e.g. 'optimiza-' + 'tion' -> 'optimization')
    so column reflow does not produce false red/green diffs."""
    tokens: list[dict[str, Any]] = []
    i = 0
    n = len(ordered_words)
    while i < n:
        cur = ordered_words[i]
        text = cur["text"]
        if (
            i + 1 < n
            and _HYPHEN_PREFIX_RE.match(text)
            and _HYPHEN_SUFFIX_RE.match(ordered_words[i + 1]["text"])
            and ordered_words[i + 1]["page"] == cur["page"]
            and ordered_words[i + 1]["block"] == cur["block"]
            and ordered_words[i + 1]["y0"] > cur["y0"] + 0.002
        ):
            nxt = ordered_words[i + 1]
            tokens.append(
                {
                    "text": text[:-1] + nxt["text"],
                    "page": cur["page"],
                    "rects": [
                        (cur["page"], cur["x0"], cur["y0"], cur["x1"], cur["y1"]),
                        (nxt["page"], nxt["x0"], nxt["y0"], nxt["x1"], nxt["y1"]),
                    ],
                }
            )
            i += 2
            continue
        tokens.append(
            {
                "text": text,
                "page": cur["page"],
                "rects": [(cur["page"], cur["x0"], cur["y0"], cur["x1"], cur["y1"])],
            }
        )
        i += 1
    return tokens


def _extract_words_fitz(pdf_path: Path, page_indices: list[int]) -> tuple[list[dict[str, Any]], dict[int, list[tuple[float, float, float, float]]]]:
    """Extract ordered tokens and raw word rects per page via PyMuPDF (fitz)."""
    doc = fitz.open(str(pdf_path))
    all_tokens: list[dict[str, Any]] = []
    raw_rects_by_page: dict[int, list[tuple[float, float, float, float]]] = {}
    try:
        total = len(doc)
        for pno in page_indices:
            if pno < 1 or pno > total:
                continue
            page = doc[pno - 1]
            rect = page.rect
            pw = max(float(rect.width), 1.0)
            ph = max(float(rect.height), 1.0)
            words = page.get_text("words") or []

            page_words: list[dict[str, Any]] = []
            page_raw_rects: list[tuple[float, float, float, float]] = []
            for x0, y0, x1, y1, word, bno, lno, wno in words:
                norm_w = _normalize_word(str(word))
                if not norm_w:
                    continue
                nx0 = max(0.0, min(1.0, float(x0) / pw))
                ny0 = max(0.0, min(1.0, float(y0) / ph))
                nx1 = max(0.0, min(1.0, float(x1) / pw))
                ny1 = max(0.0, min(1.0, float(y1) / ph))
                if nx1 <= nx0 or ny1 <= ny0:
                    continue
                page_raw_rects.append((nx0, ny0, nx1, ny1))
                if _is_filtered_margin_or_page_num(norm_w, nx0, ny0, nx1, ny1):
                    continue
                page_words.append(
                    {
                        "page": pno,
                        "x0": nx0,
                        "y0": ny0,
                        "x1": nx1,
                        "y1": ny1,
                        "text": norm_w,
                        "block": int(bno),
                        "line": int(lno),
                        "widx": int(wno),
                    }
                )

            raw_rects_by_page[pno] = page_raw_rects
            ordered = _order_words_two_column(page_words)
            all_tokens.extend(_merge_hyphenated_tokens(ordered))
    finally:
        doc.close()
    return all_tokens, raw_rects_by_page


def _extract_words_pypdfium2(pdf_path: Path, page_indices: list[int]) -> tuple[list[dict[str, Any]], dict[int, list[tuple[float, float, float, float]]]]:
    """Fallback word + bbox extractor using pypdfium2 if fitz is unavailable."""
    pdf = pdfium.PdfDocument(str(pdf_path))
    all_tokens: list[dict[str, Any]] = []
    raw_rects_by_page: dict[int, list[tuple[float, float, float, float]]] = {}
    try:
        total = len(pdf)
        for pno in page_indices:
            if pno < 1 or pno > total:
                continue
            page = pdf[pno - 1]
            try:
                pw, ph = page.get_size()
                pw = max(float(pw), 1.0)
                ph = max(float(ph), 1.0)
                textpage = page.get_textpage()
                try:
                    nchars = textpage.count_chars()
                    page_words: list[dict[str, Any]] = []
                    page_raw_rects: list[tuple[float, float, float, float]] = []
                    cur_chars: list[str] = []
                    cur_box: Optional[list[float]] = None
                    wseq = 0

                    def _flush_word() -> None:
                        nonlocal cur_chars, cur_box, wseq
                        if not cur_chars or cur_box is None:
                            cur_chars = []
                            cur_box = None
                            return
                        word = _normalize_word("".join(cur_chars))
                        nx0, ny0, nx1, ny1 = cur_box
                        cur_chars = []
                        cur_box = None
                        if not word or nx1 <= nx0 or ny1 <= ny0:
                            return
                        page_raw_rects.append((nx0, ny0, nx1, ny1))
                        if _is_filtered_margin_or_page_num(word, nx0, ny0, nx1, ny1):
                            return
                        col_block = 0 if (nx0 + nx1) * 0.5 < 0.5 else 1
                        line_bucket = int(ny0 * 80)
                        page_words.append(
                            {
                                "page": pno,
                                "x0": nx0,
                                "y0": ny0,
                                "x1": nx1,
                                "y1": ny1,
                                "text": word,
                                "block": col_block,
                                "line": line_bucket,
                                "widx": wseq,
                            }
                        )
                        wseq += 1

                    for ci in range(nchars):
                        ch = textpage.get_text_range(ci, 1)
                        if not ch or ch.isspace():
                            _flush_word()
                            continue
                        left, bottom, right, top = textpage.get_charbox(ci)
                        nx0 = max(0.0, min(1.0, float(left) / pw))
                        nx1 = max(0.0, min(1.0, float(right) / pw))
                        # PDF coordinates have y=0 at bottom
                        ny0 = max(0.0, min(1.0, 1.0 - float(top) / ph))
                        ny1 = max(0.0, min(1.0, 1.0 - float(bottom) / ph))
                        if cur_box is not None and abs(ny0 - cur_box[1]) > 0.015:
                            _flush_word()
                        cur_chars.append(ch)
                        if cur_box is None:
                            cur_box = [nx0, ny0, nx1, ny1]
                        else:
                            cur_box[0] = min(cur_box[0], nx0)
                            cur_box[1] = min(cur_box[1], ny0)
                            cur_box[2] = max(cur_box[2], nx1)
                            cur_box[3] = max(cur_box[3], ny1)
                    _flush_word()
                    raw_rects_by_page[pno] = page_raw_rects
                    ordered = _order_words_two_column(page_words)
                    all_tokens.extend(_merge_hyphenated_tokens(ordered))
                finally:
                    textpage.close()
            finally:
                page.close()
    finally:
        pdf.close()
    return all_tokens, raw_rects_by_page


def _extract_tokens(pdf_path: Path, page_indices: list[int]) -> tuple[list[dict[str, Any]], dict[int, list[tuple[float, float, float, float]]]]:
    if fitz is not None:
        return _extract_words_fitz(pdf_path, page_indices)
    return _extract_words_pypdfium2(pdf_path, page_indices)


def _merge_line_rects(raw_rects: list[tuple[float, float, float, float]]) -> list[dict[str, float]]:
    """Merge adjacent same-line word rectangles into smooth highlight bars."""
    if not raw_rects:
        return []
    # Sort into approximate horizontal bands then left-to-right
    sorted_rects = sorted(raw_rects, key=lambda r: (round(r[1], 3), r[0]))
    merged: list[list[float]] = []

    for x0, y0, x1, y1 in sorted_rects:
        h = max(y1 - y0, 1e-4)
        placed = False
        # Check against the last few merged bars (handles slight baseline jitter)
        for idx in range(len(merged) - 1, max(-1, len(merged) - 8), -1):
            mx0, my0, mx1, my1 = merged[idx]
            mh = max(my1 - my0, 1e-4)
            overlap_y = min(y1, my1) - max(y0, my0)
            if overlap_y < 0.35 * min(h, mh):
                continue
            gap_x = x0 - mx1
            if -0.008 <= gap_x <= 0.018:
                merged[idx][0] = min(mx0, x0)
                merged[idx][1] = min(my0, y0)
                merged[idx][2] = max(mx1, x1)
                merged[idx][3] = max(my1, y1)
                placed = True
                break
        if not placed:
            merged.append([x0, y0, x1, y1])

    # Second pass in case baseline jitter left two adjacent bars mergeable
    merged.sort(key=lambda r: (r[1], r[0]))
    final_bars: list[list[float]] = []
    for bar in merged:
        if final_bars:
            prev = final_bars[-1]
            overlap_y = min(bar[3], prev[3]) - max(bar[1], prev[1])
            min_h = min(max(bar[3] - bar[1], 1e-4), max(prev[3] - prev[1], 1e-4))
            if overlap_y >= 0.35 * min_h and -0.008 <= (bar[0] - prev[2]) <= 0.018:
                prev[0] = min(prev[0], bar[0])
                prev[1] = min(prev[1], bar[1])
                prev[2] = max(prev[2], bar[2])
                prev[3] = max(prev[3], bar[3])
                continue
        final_bars.append(bar)

    pad_x = 0.0015
    pad_y = 0.0015
    result: list[dict[str, float]] = []
    for x0, y0, x1, y1 in final_bars:
        px0 = max(0.0, x0 - pad_x)
        py0 = max(0.0, y0 - pad_y)
        px1 = min(1.0, x1 + pad_x)
        py1 = min(1.0, y1 + pad_y)
        if px1 > px0 and py1 > py0:
            result.append(
                {
                    "x": round(px0, 4),
                    "y": round(py0, 4),
                    "w": round(px1 - px0, 4),
                    "h": round(py1 - py0, 4),
                }
            )
    return result


def _render_lowres_masked_rgb(
    pdf_path: Path,
    page_num: int,
    word_rects: list[tuple[float, float, float, float]],
    target_w: int = 360,
) -> Optional[Image.Image]:
    """Render a fast RGB page image with text word boxes masked white so only figures/graphics remain."""
    pdf = pdfium.PdfDocument(str(pdf_path))
    try:
        if page_num < 1 or page_num > len(pdf):
            return None
        page = pdf[page_num - 1]
        try:
            pw, ph = page.get_size()
            scale = float(target_w) / max(float(pw), 1.0)
            bitmap = page.render(scale=scale, fill_color=(255, 255, 255, 255))
            try:
                img = bitmap.to_pil().convert("RGB")
            finally:
                bitmap.close()
        finally:
            page.close()
    finally:
        pdf.close()

    w, h = img.size
    draw = ImageDraw.Draw(img)
    pad = 3
    for x0, y0, x1, y1 in word_rects:
        draw.rectangle(
            [
                max(0, int(x0 * w) - pad),
                max(0, int(y0 * h) - pad),
                min(w, int(x1 * w) + pad),
                min(h, int(y1 * h) + pad),
            ],
            fill=(255, 255, 255),
        )
    return img


def _compute_visual_diff_rects_for_page(
    base_pdf: Path,
    head_pdf: Path,
    page_num: int,
    base_word_rects: list[tuple[float, float, float, float]],
    head_word_rects: list[tuple[float, float, float, float]],
) -> list[dict[str, float]]:
    """Detect non-text figure/formula/diagram pixel changes (RGB) using masked coarse-grid diff."""
    try:
        img_a = _render_lowres_masked_rgb(base_pdf, page_num, base_word_rects)
        img_b = _render_lowres_masked_rgb(head_pdf, page_num, head_word_rects)
        if img_a is None or img_b is None:
            return []
        if img_a.size != img_b.size:
            img_b = img_b.resize(img_a.size, Image.Resampling.BILINEAR)

        diff_img = ImageChops.difference(img_a, img_b)
        w, h = diff_img.size
        # Max across R, G, B channels so color-only figure changes (e.g. blue -> red) are caught too
        r_ch, g_ch, b_ch = diff_img.split()
        max_diff = ImageChops.lighter(ImageChops.lighter(r_ch, g_ch), b_ch)
        pix = max_diff.tobytes()

        cols, rows = 24, 32
        cell_w = w / cols
        cell_h = h / rows
        active = [[False] * cols for _ in range(rows)]

        for r in range(rows):
            y_start = int(r * cell_h)
            y_end = min(h, int((r + 1) * cell_h))
            for c in range(cols):
                x_start = int(c * cell_w)
                x_end = min(w, int((c + 1) * cell_w))
                changed_px = 0
                total_px = max(1, (y_end - y_start) * (x_end - x_start))
                for yy in range(y_start, y_end):
                    row_off = yy * w
                    for xx in range(x_start, x_end):
                        if pix[row_off + xx] > 28:
                            changed_px += 1
                if changed_px >= max(6, int(total_px * 0.04)):
                    active[r][c] = True

        # Connected-component flood fill on active grid cells (8-connected)
        visited = [[False] * cols for _ in range(rows)]
        boxes: list[dict[str, float]] = []
        for r in range(rows):
            for c in range(cols):
                if not active[r][c] or visited[r][c]:
                    continue
                stack = [(r, c)]
                visited[r][c] = True
                min_r = max_r = r
                min_c = max_c = c
                count = 0
                while stack:
                    cr, cc = stack.pop()
                    count += 1
                    min_r = min(min_r, cr)
                    max_r = max(max_r, cr)
                    min_c = min(min_c, cc)
                    max_c = max(max_c, cc)
                    for dr in (-1, 0, 1):
                        for dc in (-1, 0, 1):
                            nr, nc = cr + dr, cc + dc
                            if 0 <= nr < rows and 0 <= nc < cols and active[nr][nc] and not visited[nr][nc]:
                                visited[nr][nc] = True
                                stack.append((nr, nc))
                if count < 2:
                    continue
                bx0 = max(0.0, min_c / cols)
                by0 = max(0.0, min_r / rows)
                bx1 = min(1.0, (max_c + 1) / cols)
                by1 = min(1.0, (max_r + 1) / rows)
                # Ignore tiny edge margin artifacts
                if bx1 < 0.09 or bx0 > 0.91 or by0 > 0.92:
                    continue
                boxes.append(
                    {
                        "x": round(bx0, 4),
                        "y": round(by0, 4),
                        "w": round(bx1 - bx0, 4),
                        "h": round(by1 - by0, 4),
                    }
                )
        return boxes[:12]
    except Exception as exc:
        logger.debug("Visual diff skipped for page %s: %s", page_num, exc)
        return []


def compute_pdf_diff_sync(
    base_pdf_path: Path,
    head_pdf_path: Path,
    base_page_hashes: Optional[dict[str, str]] = None,
    head_page_hashes: Optional[dict[str, str]] = None,
) -> dict[str, Any]:
    """Compute word-level two-column PDF diff + optional non-text visual diffs."""
    base_info = _inspect_pdf_basic_sync(base_pdf_path)
    head_info = _inspect_pdf_basic_sync(head_pdf_path)
    if not base_info or not head_info:
        raise ValueError("Unable to inspect base or head PDF")
    base_pages = base_info[0]
    head_pages = head_info[0]

    b_hashes = base_page_hashes or {}
    h_hashes = head_page_hashes or {}

    # Identify unchanged prefix and suffix pages via deterministic ph1: page hashes
    prefix = 0
    min_pages = min(base_pages, head_pages)
    while prefix < min_pages:
        pstr = str(prefix + 1)
        if b_hashes.get(pstr) and b_hashes.get(pstr) == h_hashes.get(pstr):
            prefix += 1
        else:
            break

    suffix = 0
    while (prefix + suffix) < min_pages:
        bp = str(base_pages - suffix)
        hp = str(head_pages - suffix)
        if b_hashes.get(bp) and b_hashes.get(bp) == h_hashes.get(hp):
            suffix += 1
        else:
            break

    base_diff_pages = list(range(prefix + 1, base_pages - suffix + 1))
    head_diff_pages = list(range(prefix + 1, head_pages - suffix + 1))

    if not base_diff_pages and not head_diff_pages:
        return {
            "algo_version": DIFF_ALGO_VERSION,
            "engine": "pymupdf" if fitz is not None else "pypdfium2",
            "base_page_count": base_pages,
            "head_page_count": head_pages,
            "summary": {
                "changed_pages": [],
                "base_changed_pages": [],
                "head_changed_pages": [],
                "deleted_words": 0,
                "inserted_words": 0,
                "visual_diff_pages": [],
                "identical": True,
            },
            "deletions_by_page": {},
            "insertions_by_page": {},
            "visual_diffs_by_page": {},
        }

    base_tokens, base_raw_rects = _extract_tokens(base_pdf_path, base_diff_pages)
    head_tokens, head_raw_rects = _extract_tokens(head_pdf_path, head_diff_pages)

    base_words = [t["text"] for t in base_tokens]
    head_words = [t["text"] for t in head_tokens]

    matcher = difflib.SequenceMatcher(None, base_words, head_words, autojunk=False)
    raw_del_by_page: dict[int, list[tuple[float, float, float, float]]] = {}
    raw_ins_by_page: dict[int, list[tuple[float, float, float, float]]] = {}
    deleted_words = 0
    inserted_words = 0

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            continue
        if tag in ("delete", "replace"):
            deleted_words += i2 - i1
            for idx in range(i1, i2):
                for pno, x0, y0, x1, y1 in base_tokens[idx]["rects"]:
                    raw_del_by_page.setdefault(pno, []).append((x0, y0, x1, y1))
        if tag in ("insert", "replace"):
            inserted_words += j2 - j1
            for idx in range(j1, j2):
                for pno, x0, y0, x1, y1 in head_tokens[idx]["rects"]:
                    raw_ins_by_page.setdefault(pno, []).append((x0, y0, x1, y1))

    deletions_by_page: dict[str, list[dict[str, float]]] = {}
    for pno, rects in sorted(raw_del_by_page.items()):
        bars = _merge_line_rects(rects)
        if bars:
            deletions_by_page[str(pno)] = bars

    insertions_by_page: dict[str, list[dict[str, float]]] = {}
    for pno, rects in sorted(raw_ins_by_page.items()):
        bars = _merge_line_rects(rects)
        if bars:
            insertions_by_page[str(pno)] = bars

    # Optional non-text visual/figure diff supplement on changed overlapping pages
    visual_diffs_by_page: dict[str, list[dict[str, float]]] = {}
    common_changed = sorted(set(base_diff_pages) & set(head_diff_pages))
    for pno in common_changed:
        if b_hashes.get(str(pno)) and b_hashes.get(str(pno)) == h_hashes.get(str(pno)):
            continue
        vboxes = _compute_visual_diff_rects_for_page(
            base_pdf_path,
            head_pdf_path,
            pno,
            base_raw_rects.get(pno, []),
            head_raw_rects.get(pno, []),
        )
        if vboxes:
            visual_diffs_by_page[str(pno)] = vboxes

    base_changed_pages = sorted(
        {int(p) for p in deletions_by_page.keys()} | {int(p) for p in visual_diffs_by_page.keys()}
    )
    head_changed_pages = sorted(
        {int(p) for p in insertions_by_page.keys()} | {int(p) for p in visual_diffs_by_page.keys()}
    )
    changed_pages = sorted(set(base_changed_pages) | set(head_changed_pages))

    return {
        "algo_version": DIFF_ALGO_VERSION,
        "engine": "pymupdf" if fitz is not None else "pypdfium2",
        "base_page_count": base_pages,
        "head_page_count": head_pages,
        "summary": {
            "changed_pages": changed_pages,
            "base_changed_pages": base_changed_pages,
            "head_changed_pages": head_changed_pages,
            "deleted_words": deleted_words,
            "inserted_words": inserted_words,
            "visual_diff_pages": sorted(int(p) for p in visual_diffs_by_page.keys()),
            "identical": len(changed_pages) == 0 and deleted_words == 0 and inserted_words == 0,
        },
        "deletions_by_page": deletions_by_page,
        "insertions_by_page": insertions_by_page,
        "visual_diffs_by_page": visual_diffs_by_page,
    }


async def get_or_compute_pdf_diff(
    project_id: str,
    base_snapshot: dict[str, Any],
    head_snapshot: dict[str, Any],
) -> dict[str, Any]:
    """Return cached or freshly computed PDF diff between two project snapshots."""
    pid = ensure_valid_project_id(project_id)
    base_hash = Path(base_snapshot["filename"]).stem
    head_hash = Path(head_snapshot["filename"]).stem

    DIFF_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = DIFF_CACHE_DIR / f"{pid}_{base_hash}__{head_hash}_{DIFF_ALGO_VERSION}.json"
    if cache_file.is_file():
        try:
            data = json.loads(cache_file.read_text(encoding="utf-8"))
            if isinstance(data, dict) and data.get("algo_version") == DIFF_ALGO_VERSION:
                return data
        except Exception:
            pass

    lock = _diff_compute_locks.setdefault(cache_file.name, asyncio.Lock())
    async with lock:
        if cache_file.is_file():
            try:
                data = json.loads(cache_file.read_text(encoding="utf-8"))
                if isinstance(data, dict) and data.get("algo_version") == DIFF_ALGO_VERSION:
                    return data
            except Exception:
                pass

        base_path = snapshot_pdf_path(pid, base_snapshot["filename"])
        head_path = snapshot_pdf_path(pid, head_snapshot["filename"])
        if not base_path.is_file() or not head_path.is_file():
            raise FileNotFoundError("One or both snapshot PDFs are missing on disk")

        result = await asyncio.to_thread(
            compute_pdf_diff_sync,
            base_path,
            head_path,
            base_snapshot.get("page_hashes"),
            head_snapshot.get("page_hashes"),
        )
        try:
            tmp = cache_file.with_name(f".{cache_file.name}.tmp")
            tmp.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
            tmp.replace(cache_file)
        except OSError:
            pass
        return result
