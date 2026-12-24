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
from .pdf_hd import PDFIUM_LOCK, _compute_pdf_hashes_sync, _load_cached_hashes
from .storage import ensure_valid_project_id

try:
    import fitz  # type: ignore  # PyMuPDF
except ImportError:  # pragma: no cover - graceful fallback to pypdfium2
    fitz = None

logger = logging.getLogger("annotator.pdf_diff")

DIFF_ALGO_VERSION = "v3"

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
        with PDFIUM_LOCK:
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
    with PDFIUM_LOCK:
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
            finally:
                page.close()
        finally:
            pdf.close()
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest_path.with_name(f".{dest_path.name}.tmp")
    img.save(tmp, format="PNG", compress_level=1)
    tmp.replace(dest_path)
    _prune_page_render_cache()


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


def _has_alpha(text: str) -> bool:
    return any(ch.isalpha() for ch in text)


def _count_distinct_vertical_rows(items: list[dict[str, Any]], min_sep: float = 0.006) -> int:
    if not items:
        return 0
    ymids = sorted((w["y0"] + w["y1"]) * 0.5 for w in items)
    rows = 1
    last_y = ymids[0]
    for y in ymids[1:]:
        if y - last_y >= min_sep:
            rows += 1
            last_y = y
    return rows


def _find_aligned_margin_column_indices(
    page_words: list[dict[str, Any]],
    cand_indices: list[int],
    x_tol: float = 0.025,
    min_rows: int = 4,
) -> set[int]:
    """Identify indices belonging to a vertically aligned margin line-number column."""
    if len(cand_indices) < min_rows:
        return set()
    matched: set[int] = set()
    for key in ("x1", "x0"):
        vals = sorted((page_words[idx][key], idx) for idx in cand_indices)
        n = len(vals)
        right = 0
        for left in range(n):
            anchor_val = vals[left][0]
            while right < n and vals[right][0] - anchor_val <= x_tol:
                right += 1
            if right - left >= min_rows:
                win_indices = [vals[k][1] for k in range(left, right)]
                if _count_distinct_vertical_rows([page_words[i] for i in win_indices]) >= min_rows:
                    matched.update(win_indices)
    return matched


def _filter_page_margin_and_page_nums(page_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Adaptively filter venue review line numbers (ACL / NeurIPS / ICLR) and standalone
    header/footer page numbers (centered or corner) using the page's non-numeric body envelope."""
    if not page_words:
        return []

    # 1. Estimate body horizontal envelope (body_x0, body_x1) from non-pure-digit body words.
    body_words = [
        w
        for w in page_words
        if not _MARGIN_LINE_NUM_RE.match(w["text"])
        and w["y1"] >= 0.055
        and w["y0"] <= 0.91
        and w["x1"] >= 0.05
        and w["x0"] <= 0.95
    ]
    if not body_words:
        body_words = [w for w in page_words if not _MARGIN_LINE_NUM_RE.match(w["text"])]

    has_body = bool(body_words)
    if has_body:
        body_x0 = min(w["x0"] for w in body_words)
        body_x1 = max(w["x1"] for w in body_words)
    else:
        body_x0 = 0.095
        body_x1 = 0.905

    removed: set[int] = set()

    # 2. Adaptive margin line-number column detection: strictly outside body envelope
    #    (nx1 < body_x0 - 0.008 and nx1 < 0.24, or nx0 > body_x1 + 0.008 and nx0 > 0.76)
    #    and vertically aligned (>= 4 pure digits concentrated horizontally).
    if has_body:
        left_cands = [
            i
            for i, w in enumerate(page_words)
            if _MARGIN_LINE_NUM_RE.match(w["text"]) and w["x1"] < body_x0 - 0.008 and w["x1"] < 0.24
        ]
        right_cands = [
            i
            for i, w in enumerate(page_words)
            if _MARGIN_LINE_NUM_RE.match(w["text"]) and w["x0"] > body_x1 + 0.008 and w["x0"] > 0.76
        ]
        removed.update(_find_aligned_margin_column_indices(page_words, left_cands))
        removed.update(_find_aligned_margin_column_indices(page_words, right_cands))

    # 3. Narrow outer-margin safety fallback (for short last pages with < 4 lines)
    for i, w in enumerate(page_words):
        if i in removed:
            continue
        text = w["text"]
        if not _MARGIN_LINE_NUM_RE.match(text):
            continue
        outside_left = (not has_body) or (w["x1"] < body_x0 - 0.004)
        outside_right = (not has_body) or (w["x0"] > body_x1 + 0.004)
        if _THREE_DIGIT_RE.match(text) and (
            (w["x1"] < 0.095 and outside_left) or (w["x0"] > 0.905 and outside_right)
        ):
            removed.add(i)
        elif (w["x1"] < 0.082 and outside_left) or (w["x0"] > 0.918 and outside_right):
            removed.add(i)

    # 4. Header/footer standalone page numbers (centered or corner), only when the line
    #    contains no alphabetic body words (avoids killing titles or section headings).
    alpha_words = [
        (i, w) for i, w in enumerate(page_words) if i not in removed and _has_alpha(w["text"])
    ]
    for i, w in enumerate(page_words):
        if i in removed:
            continue
        if not _PAGE_NUM_RE.match(w["text"]):
            continue
        in_footer = w["y0"] > 0.91
        in_header = w["y1"] < 0.055
        if not (in_footer or in_header):
            continue
        cx = (w["x0"] + w["x1"]) * 0.5
        is_centered = 0.45 < cx < 0.55
        is_corner = w["x1"] < 0.20 or w["x0"] > 0.80
        if not (is_centered or is_corner):
            continue

        wh = max(w["y1"] - w["y0"], 1e-4)
        wcy = (w["y0"] + w["y1"]) * 0.5
        has_same_line_alpha = False
        for j, o in alpha_words:
            if j == i:
                continue
            oh = max(o["y1"] - o["y0"], 1e-4)
            ov = min(w["y1"], o["y1"]) - max(w["y0"], o["y0"])
            ocy = (o["y0"] + o["y1"]) * 0.5
            if ov >= 0.30 * min(wh, oh) or abs(wcy - ocy) <= 0.50 * max(wh, oh):
                has_same_line_alpha = True
                break
        if not has_same_line_alpha:
            removed.add(i)

    return [w for i, w in enumerate(page_words) if i not in removed]


def _group_words_into_line_bands(raw_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Group page words into vertically overlapping horizontal line bands using width-weighted
    reference baselines so subscripts/superscripts stay on their parent line without merging
    adjacent lines."""
    if not raw_words:
        return []
    sorted_ws = sorted(
        raw_words,
        key=lambda w: ((w["y0"] + w["y1"]) * 0.5, w["y0"], w["x0"], w.get("widx", 0)),
    )
    bands: list[dict[str, Any]] = []
    for w in sorted_ws:
        wh = max(w["y1"] - w["y0"], 1e-4)
        weight = max(w["x1"] - w["x0"], 0.005)
        best_band: Optional[dict[str, Any]] = None
        best_ratio = 0.0
        for b in reversed(bands[-8:]):
            bh = max(b["ref_y1"] - b["ref_y0"], 1e-4)
            ov = min(w["y1"], b["ref_y1"]) - max(w["y0"], b["ref_y0"])
            if ov <= 0:
                continue
            ratio = ov / min(wh, bh)
            if ratio >= 0.35 and ratio > best_ratio:
                best_ratio = ratio
                best_band = b
        if best_band is not None:
            best_band["words"].append(w)
            best_band["w_sum"] += weight
            best_band["y0_wsum"] += w["y0"] * weight
            best_band["y1_wsum"] += w["y1"] * weight
            best_band["ref_y0"] = best_band["y0_wsum"] / best_band["w_sum"]
            best_band["ref_y1"] = best_band["y1_wsum"] / best_band["w_sum"]
            best_band["min_x0"] = min(best_band["min_x0"], w["x0"])
        else:
            bands.append(
                {
                    "words": [w],
                    "w_sum": weight,
                    "y0_wsum": w["y0"] * weight,
                    "y1_wsum": w["y1"] * weight,
                    "ref_y0": w["y0"],
                    "ref_y1": w["y1"],
                    "min_x0": w["x0"],
                }
            )
    bands.sort(key=lambda b: (b["ref_y0"], b["min_x0"]))
    return bands


def _order_words_single_column(raw_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Order words on a single-column page in natural reading order (top-to-bottom by line band,
    left-to-right within each band)."""
    ordered: list[dict[str, Any]] = []
    for band in _group_words_into_line_bands(raw_words):
        ws = band["words"]
        ws.sort(key=lambda w: (w["x0"], w["y0"], w.get("widx", 0)))
        ordered.extend(ws)
    return ordered


def _is_two_column_page(block_infos: list[dict[str, Any]]) -> bool:
    """Detect whether a page genuinely uses a two-column layout vs. single-column layout.

    Evaluates both the ratio of full-width/center-crossing spanning blocks ([0.47, 0.53] or
    width > 0.45) and the presence of vertically overlapping strict-left (bx1 <= 0.51) and
    strict-right (bx0 >= 0.49) substantial body column pairs.
    """
    if len(block_infos) < 2:
        return False

    total_blocks = len(block_infos)
    total_words = sum(b["word_count"] for b in block_infos)
    if total_words < 6:
        return False

    spanning: list[dict[str, Any]] = []
    strict_left: list[dict[str, Any]] = []
    strict_right: list[dict[str, Any]] = []

    for b in block_infos:
        if b["bw"] > 0.45 or (b["bx0"] < 0.47 and b["bx1"] > 0.53):
            spanning.append(b)
        elif b["bx1"] <= 0.51:
            strict_left.append(b)
        elif b["bx0"] >= 0.49:
            strict_right.append(b)

    # Ignore single-token narrow right/left tags (e.g. equation numbers "(1)", "[2]")
    left_cand = [b for b in strict_left if b["word_count"] >= 2 or b["bw"] >= 0.08]
    right_cand = [b for b in strict_right if b["word_count"] >= 2 or b["bw"] >= 0.08]
    if not left_cand or not right_cand:
        return False

    overlap_pairs = 0
    paired_left_ids: set[int] = set()
    paired_right_ids: set[int] = set()
    overlap_intervals: list[tuple[float, float]] = []

    for lb in left_cand:
        lh = max(lb["by1"] - lb["by0"], 1e-4)
        for rb in right_cand:
            rh = max(rb["by1"] - rb["by0"], 1e-4)
            ov_y0 = max(lb["by0"], rb["by0"])
            ov_y1 = min(lb["by1"], rb["by1"])
            ov = ov_y1 - ov_y0
            if ov >= max(0.002, 0.25 * min(lh, rh)):
                overlap_pairs += 1
                paired_left_ids.add(lb["bno"])
                paired_right_ids.add(rb["bno"])
                overlap_intervals.append((ov_y0, ov_y1))

    if overlap_pairs == 0:
        return False

    # Right column of a real two-column layout begins close to the center gutter (not far-right notes)
    min_right_x0 = min(b["bx0"] for b in right_cand if b["bno"] in paired_right_ids)
    if min_right_x0 > 0.62:
        return False

    overlap_intervals.sort()
    merged_ov_h = 0.0
    cur_s, cur_e = overlap_intervals[0]
    for s, e in overlap_intervals[1:]:
        if s <= cur_e:
            cur_e = max(cur_e, e)
        else:
            merged_ov_h += cur_e - cur_s
            cur_s, cur_e = s, e
    merged_ov_h += cur_e - cur_s

    paired_left = [b for b in left_cand if b["bno"] in paired_left_ids]
    paired_right = [b for b in right_cand if b["bno"] in paired_right_ids]
    paired_left_words = sum(b["word_count"] for b in paired_left)
    paired_right_words = sum(b["word_count"] for b in paired_right)
    paired_left_lines = sum(b["line_count"] for b in paired_left)
    paired_right_lines = sum(b["line_count"] for b in paired_right)
    max_left_bw = max(b["bw"] for b in paired_left)
    max_right_bw = max(b["bw"] for b in paired_right)

    # Unmistakable parallel two-column prose section (e.g. ACL/IEEE page whose top 60-80%
    # is occupied by a full-width table* and/or figure*, with genuine wide two-column prose below).
    # Must NOT be overridden by a high span_word_ratio from the full-width table/figure above!
    if (
        paired_left_words >= 25
        and paired_right_words >= 25
        and paired_left_lines >= 4
        and paired_right_lines >= 4
        and merged_ov_h >= 0.06
        and max_left_bw >= 0.25
        and max_right_bw >= 0.25
    ):
        return True

    span_block_ratio = len(spanning) / total_blocks
    span_word_ratio = sum(b["word_count"] for b in spanning) / total_words

    # Full-width spanning text dominates weak/short left-right pairs (e.g. single-column paper
    # with a compact 2-column author header or small side-by-side caption)
    if span_word_ratio >= 0.55 or (span_block_ratio >= 0.55 and span_word_ratio >= 0.40):
        return False

    if overlap_pairs >= 2 and paired_left_words >= 6 and paired_right_words >= 6 and merged_ov_h >= 0.025:
        return True
    if (
        overlap_pairs >= 1
        and paired_left_lines >= 2
        and paired_right_lines >= 2
        and paired_left_words >= 8
        and paired_right_words >= 8
        and merged_ov_h >= 0.03
    ):
        return True
    return False


def _order_words_two_column(raw_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Order page words in natural reading order with automatic single- vs. two-column detection.

    Single-column pages are strictly ordered top-to-bottom by line band (left-to-right within
    each band) without splitting at x=0.50. Two-column pages partition full-width spanning
    blocks into vertical bands and read left column before right column inside each band.
    """
    if not raw_words:
        return []

    blocks: dict[int, list[dict[str, Any]]] = {}
    for item in raw_words:
        blocks.setdefault(int(item["block"]), []).append(item)

    block_infos: list[dict[str, Any]] = []
    for bno, items in blocks.items():
        bx0 = min(w["x0"] for w in items)
        by0 = min(w["y0"] for w in items)
        bx1 = max(w["x1"] for w in items)
        by1 = max(w["y1"] for w in items)
        block_infos.append(
            {
                "bno": bno,
                "bx0": bx0,
                "by0": by0,
                "bx1": bx1,
                "by1": by1,
                "bw": bx1 - bx0,
                "word_count": len(items),
                "line_count": max(1, len({w["line"] for w in items})),
            }
        )

    if not _is_two_column_page(block_infos):
        return _order_words_single_column(raw_words)

    spanning: list[tuple[float, float, int]] = []
    left_col: list[tuple[float, float, int]] = []
    right_col: list[tuple[float, float, int]] = []

    for info in block_infos:
        bx0, by0, bx1, by1, bw, bno = (
            info["bx0"],
            info["by0"],
            info["bx1"],
            info["by1"],
            info["bw"],
            info["bno"],
        )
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


def _segment_pypdfium2_words(page_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Group pypdfium2 words into natural horizontal line segments without hardcoding x < 0.5.

    Splits a line into separate column segments only at wide horizontal gaps (> 0.045) or
    a clear center-gutter gap (>= 0.022 spanning x ~ 0.50).
    """
    if not page_words:
        return []
    segmented: list[dict[str, Any]] = []
    seg_id = 0
    for band in _group_words_into_line_bands(page_words):
        ws = sorted(band["words"], key=lambda w: (w["x0"], w["y0"], w.get("widx", 0)))
        widx = 0
        prev: Optional[dict[str, Any]] = None
        for w in ws:
            if prev is not None:
                gap_x = w["x0"] - prev["x1"]
                crosses_gutter = prev["x1"] <= 0.515 and w["x0"] >= 0.485 and gap_x >= 0.022
                if gap_x > 0.045 or crosses_gutter:
                    seg_id += 1
                    widx = 0
            seg_word = dict(w)
            seg_word["block"] = seg_id
            seg_word["line"] = 0
            seg_word["widx"] = widx
            segmented.append(seg_word)
            widx += 1
            prev = w
        seg_id += 1
    return segmented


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
            filtered_words = _filter_page_margin_and_page_nums(page_words)
            ordered = _order_words_two_column(filtered_words)
            all_tokens.extend(_merge_hyphenated_tokens(ordered))
    finally:
        doc.close()
    return all_tokens, raw_rects_by_page


def _extract_words_pypdfium2(pdf_path: Path, page_indices: list[int]) -> tuple[list[dict[str, Any]], dict[int, list[tuple[float, float, float, float]]]]:
    """Fallback word + bbox extractor using pypdfium2 if fitz is unavailable."""
    all_tokens: list[dict[str, Any]] = []
    raw_rects_by_page: dict[int, list[tuple[float, float, float, float]]] = {}
    with PDFIUM_LOCK:
        pdf = pdfium.PdfDocument(str(pdf_path))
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
                            page_words.append(
                                {
                                    "page": pno,
                                    "x0": nx0,
                                    "y0": ny0,
                                    "x1": nx1,
                                    "y1": ny1,
                                    "text": word,
                                    "block": 0,
                                    "line": 0,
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
                        filtered_words = _filter_page_margin_and_page_nums(page_words)
                        segmented_words = _segment_pypdfium2_words(filtered_words)
                        ordered = _order_words_two_column(segmented_words)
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
    with PDFIUM_LOCK:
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
