#!/usr/bin/env python3
"""Unit & integration tests for PDF snapshots, two-column word-level diff, backfill, and privacy."""
from __future__ import annotations

import asyncio
import os
import sys
import tempfile
from pathlib import Path

import fitz  # PyMuPDF


def _make_two_column_acl_pdf(
    dest: Path,
    *,
    left_paragraphs: list[str],
    right_paragraphs: list[str],
    line_num_offset: int = 0,
    draw_figure_color: tuple[float, float, float] = (0.15, 0.45, 0.85),
    page2_text: str = "Second page appendix content remains completely unchanged across revisions.",
) -> None:
    """Create a realistic 2-page ACL-style two-column PDF with 3-digit review line numbers."""
    doc = fitz.open()
    pw, ph = 595.0, 842.0  # A4 points

    # --- Page 1: Full-width title + Left col + Right col + 3-digit ACL review line numbers ---
    p1 = doc.new_page(width=pw, height=ph)
    # Full-width title spanning across both columns
    p1.insert_textbox(
        fitz.Rect(65, 42, pw - 65, 95),
        "Visual-Grounded Version Comparison for Collaborative Academic Writing\nAlice Chen and Bob Patel",
        fontsize=13,
        align=fitz.TEXT_ALIGN_CENTER,
    )

    # ACL review line numbers along extreme left margin (x < 0.08) and right margin (x > 0.915)
    for i in range(42):
        y = 118 + i * 15
        p1.insert_text((24, y), f"{i + 1 + line_num_offset:03d}", fontsize=8)
        p1.insert_text((pw - 44, y), f"{i + 51 + line_num_offset:03d}", fontsize=8)

    # Left column body (x: 72..282 -> norm 0.12..0.474)
    p1.insert_textbox(
        fitz.Rect(72, 110, 282, 560),
        "\n\n".join(left_paragraphs),
        fontsize=10,
    )

    # Right column body (x: 313..523 -> norm 0.526..0.879)
    p1.insert_textbox(
        fitz.Rect(313, 110, 523, 560),
        "\n\n".join(right_paragraphs),
        fontsize=10,
    )

    # Bottom figure rectangle (non-text visual region)
    fig_rect = fitz.Rect(90, 590, 505, 730)
    shape = p1.new_shape()
    shape.draw_rect(fig_rect)
    shape.finish(color=(0.1, 0.1, 0.1), fill=draw_figure_color, width=2)
    shape.commit()

    # Centered footer page number (y > 0.93)
    p1.insert_text((pw * 0.495, ph - 32), "1", fontsize=10)

    # --- Page 2: Unchanged appendix page ---
    p2 = doc.new_page(width=pw, height=ph)
    p2.insert_textbox(fitz.Rect(72, 90, pw - 72, 300), page2_text, fontsize=11)
    p2.insert_text((pw * 0.495, ph - 32), "2", fontsize=10)

    doc.save(str(dest))
    doc.close()


def _make_tiny_figure_pdf(dest: Path) -> None:
    """Create a small single-page cropped figure PDF (< 27KB, height < 300pt) that backfill must skip."""
    doc = fitz.open()
    page = doc.new_page(width=320, height=200)
    page.draw_rect(fitz.Rect(10, 10, 310, 190), color=(0.2, 0.2, 0.8), fill=(0.9, 0.95, 1.0))
    page.insert_text((40, 100), "Figure 1 standalone crop", fontsize=12)
    doc.save(str(dest))
    doc.close()


def _make_neurips_single_column_pdf(
    dest: Path,
    *,
    body_lines: list[str],
    start_line_num: int = 1,
) -> None:
    """Create a NeurIPS/ICLR-style wide-margin single-column PDF with left line numbers at x ~ 0.14."""
    doc = fitz.open()
    pw, ph = 612.0, 792.0  # US Letter
    page = doc.new_page(width=pw, height=ph)

    # Full-width centered title
    page.insert_textbox(
        fitz.Rect(108, 48, 504, 88),
        "Adaptive Single-Column Layout Analysis for Conference Manuscripts",
        fontsize=13,
        align=fitz.TEXT_ALIGN_CENTER,
    )

    # Wide-margin single-column body (x: 108..504 -> 0.176..0.824)
    # Left review line numbers right-aligned near x ~ 88pt (norm ~ 0.144)
    for idx, line in enumerate(body_lines):
        y = 118.0 + idx * 18.0
        ln_str = str(start_line_num + idx)
        ln_w = fitz.get_text_length(ln_str, fontsize=8.5)
        page.insert_text((90.0 - ln_w, y), ln_str, fontsize=8.5)
        page.insert_text((108.0, y), line, fontsize=10.5)

    # Centered footer page number
    page.insert_text((pw * 0.495, ph - 32), "1", fontsize=10)
    doc.save(str(dest))
    doc.close()


def _make_single_col_equations_and_pseudocode_pdf(
    dest: Path,
    *,
    eq1_text: str,
    eq1_center_norm: float,
    eq2_center_norm: float,
) -> None:
    """Create a single-column PDF with short text, centered equations crossing x=0.50,
    right-aligned equation numbers (1)(2)(3), and short pseudocode lines."""
    doc = fitz.open()
    pw, ph = 612.0, 792.0
    page = doc.new_page(width=pw, height=ph)

    # Short intro line (strictly in left half)
    page.insert_text((108.0, 96.0), "Consider the following optimization step:", fontsize=10.5)

    def _insert_centered_eq(y: float, text: str, center_norm: float, tag: str) -> None:
        tw = fitz.get_text_length(text, fontsize=11.0)
        x0 = pw * center_norm - tw * 0.5
        page.insert_text((x0, y), text, fontsize=11.0)
        page.insert_text((488.0, y), tag, fontsize=10.5)

    # Three short centered equations with right-aligned tags (1), (2), (3)
    _insert_centered_eq(142.0, eq1_text, eq1_center_norm, "(1)")
    _insert_centered_eq(178.0, "z = f(u) + c", eq2_center_norm, "(2)")
    _insert_centered_eq(214.0, "g = h(v)", 0.501, "(3)")

    # Short pseudocode lines on left half
    pseudo_lines = [
        "Algorithm 1: Proximal Update",
        "for step in range(T):",
        "    sample minibatch B",
        "    compute gradient g",
        "    update weights w",
        "return weights w",
    ]
    for i, line in enumerate(pseudo_lines):
        page.insert_text((112.0, 270.0 + i * 20.0), line, fontsize=10.0)

    doc.save(str(dest))
    doc.close()


def _make_corner_pagenum_pdf(
    dest: Path,
    *,
    p1_footer_num: str,
    p2_header_num: str,
    p3_section_num: str = "1",
) -> None:
    """Create a 3-page single-column PDF testing bottom-right/top-right corner page numbers
    and verifying header section numbers alongside alphabetic text are NOT stripped."""
    doc = fitz.open()
    pw, ph = 612.0, 792.0

    # Page 1: bottom-right corner page number
    p1 = doc.new_page(width=pw, height=ph)
    p1.insert_textbox(
        fitz.Rect(108, 120, 504, 300),
        "Single-column page one body remains completely unchanged across revisions.",
        fontsize=11,
    )
    p1.insert_text((518.0, ph - 32), p1_footer_num, fontsize=10)  # x ~ 0.846, y ~ 0.96

    # Page 2: top-right corner page number
    p2 = doc.new_page(width=pw, height=ph)
    p2.insert_text((518.0, 28.0), p2_header_num, fontsize=10)  # x ~ 0.846, y ~ 0.035
    p2.insert_textbox(
        fitz.Rect(108, 120, 504, 300),
        "Single-column page two body also remains completely unchanged across revisions.",
        fontsize=11,
    )

    # Page 3: top header with section number + alphabetic heading (MUST NOT be stripped!)
    p3 = doc.new_page(width=pw, height=ph)
    p3.insert_text((108.0, 32.0), f"{p3_section_num} Preliminaries", fontsize=10.5)
    p3.insert_textbox(
        fitz.Rect(108, 120, 504, 300),
        "Single-column page three checks that section numbering in top band is preserved.",
        fontsize=11,
    )

    doc.save(str(dest))
    doc.close()


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="ola_diff_test_") as tmp:
        os.environ["ANNOTATOR_DATA_DIR"] = tmp
        # Ensure app imports read the temp ANNOTATOR_DATA_DIR (works both on host repo and inside /app)
        repo_annotator = Path(__file__).resolve().parent.parent / "annotator"
        if (repo_annotator / "app").is_dir():
            sys.path.insert(0, str(repo_annotator))
        elif Path("/app/app").is_dir():
            sys.path.insert(0, "/app")
        from app import config, db, history_bridge, pdf_diff, pdf_hd

        db.init_db()
        pid = "6b26c7119a6f0ea44c9c3207"
        tmp_path = Path(tmp)

        base_pdf = tmp_path / "base.pdf"
        head_pdf = tmp_path / "head.pdf"

        unchanged_left_para = (
            "This entire second paragraph stays word-for-word identical even though it reflows "
            "downward by several lines after edits above it. Shifted text must never trigger false red or green highlights."
        )
        unchanged_right_para = (
            "Right column baseline experiments evaluate latency and memory footprint across twelve benchmark datasets."
        )

        _make_two_column_acl_pdf(
            base_pdf,
            left_paragraphs=[
                "We propose a legacy baseline heuristic for document alignment that relies on obsolete manual rules.",
                unchanged_left_para,
            ],
            right_paragraphs=[
                unchanged_right_para,
                "Our ablation study compares single resolution cropping against naive text matching.",
            ],
            line_num_offset=0,
            draw_figure_color=(0.15, 0.45, 0.85),
        )
        _make_two_column_acl_pdf(
            head_pdf,
            left_paragraphs=[
                "We propose a deterministic neural pipeline with cross-page attention and robust hyphen merging for document alignment that relies on automated visual rules.",
                unchanged_left_para,
            ],
            right_paragraphs=[
                unchanged_right_para,
                "Our ablation study compares high-resolution cropping against naive text matching.",
            ],
            line_num_offset=3,  # Every single ACL margin line number shifted by +3!
            draw_figure_color=(0.85, 0.25, 0.20),  # Figure color changed -> visual diff!
        )

        base_hashes = pdf_hd._compute_pdf_hashes_sync(base_pdf)
        head_hashes = pdf_hd._compute_pdf_hashes_sync(head_pdf)
        assert base_hashes["page_hashes"]["2"] == head_hashes["page_hashes"]["2"], "Unchanged Page 2 hash must match!"
        assert base_hashes["page_hashes"]["1"] != head_hashes["page_hashes"]["1"], "Modified Page 1 hash must differ!"

        # 1. Test two-column word-level diff with PyMuPDF
        diff_res = pdf_diff.compute_pdf_diff_sync(
            base_pdf, head_pdf, base_hashes["page_hashes"], head_hashes["page_hashes"]
        )
        assert diff_res["algo_version"] == "v3", f"Expected algo_version v3, got {diff_res['algo_version']}"
        assert diff_res["engine"] == "pymupdf", f"Expected pymupdf engine, got {diff_res['engine']}"
        assert diff_res["summary"]["changed_pages"] == [1], f"Only page 1 should change, got {diff_res['summary']}"
        assert "2" not in diff_res["deletions_by_page"]
        assert "2" not in diff_res["insertions_by_page"]

        dels = diff_res["deletions_by_page"].get("1", [])
        inss = diff_res["insertions_by_page"].get("1", [])
        vis = diff_res["visual_diffs_by_page"].get("1", [])

        assert len(dels) > 0, "Expected deletion highlight bars on Page 1"
        assert len(inss) > 0, "Expected insertion highlight bars on Page 1"
        assert len(vis) > 0, "Expected non-text visual diff box for changed figure on Page 1"

        # Verify ACL review line numbers (x < 0.095 or x > 0.905) and footer page numbers (y > 0.91) were NOT highlighted!
        for r in dels + inss:
            assert r["x"] >= 0.095, f"Left ACL margin line number leaked into diff: {r}"
            assert r["x"] + r["w"] <= 0.905, f"Right ACL margin line number leaked into diff: {r}"
            assert r["y"] <= 0.90, f"Footer page number leaked into diff: {r}"
            # Verify no bar bridges across the two-column gutter (0.474..0.526)
            assert not (r["x"] < 0.46 and (r["x"] + r["w"]) > 0.54), f"Bar bridged two-column gutter: {r}"

        # Verify pure reflow paragraph (unchanged_left_para) was NOT falsely highlighted!
        # In Head, unchanged_left_para starts below y ~ 0.25; deleted words are only in paragraph 1 (y < 0.23)
        # and right column paragraph 2 ("single resolution" -> "high-resolution").
        assert diff_res["summary"]["deleted_words"] <= 8, (
            f"Too many deleted words (reflow false positives?): {diff_res['summary']}"
        )
        assert diff_res["summary"]["inserted_words"] <= 18, (
            f"Too many inserted words (reflow false positives?): {diff_res['summary']}"
        )
        # Verify adjacent same-line words merged into fewer bars than total inserted words
        assert len(inss) < diff_res["summary"]["inserted_words"], (
            f"Expected same-line word merging ({len(inss)} bars vs {diff_res['summary']['inserted_words']} words)"
        )
        print(
            f"[TEST] Two-column word diff OK: -{diff_res['summary']['deleted_words']}/+{diff_res['summary']['inserted_words']} words -> "
            f"{len(dels)} del bars, {len(inss)} ins bars, {len(vis)} visual diff box(es)"
        )

        # 2. Test pypdfium2 fallback extractor directly
        fb_tokens, _ = pdf_diff._extract_words_pypdfium2(base_pdf, [1])
        assert len(fb_tokens) > 25, f"pypdfium2 fallback extracted too few tokens: {len(fb_tokens)}"
        print(f"[TEST] pypdfium2 fallback extractor OK ({len(fb_tokens)} tokens)")

        # 3. Test pdf_cache backfill migration (rescues multi-page PDFs, skips 1-page tiny figure PDF)
        config.PDF_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        fig_cache = config.PDF_CACHE_DIR / f"{pid}_111111111111111111111111.pdf"
        p_base_cache = config.PDF_CACHE_DIR / f"{pid}_222222222222222222222222.pdf"
        p_head_cache = config.PDF_CACHE_DIR / f"{pid}_333333333333333333333333.pdf"
        _make_tiny_figure_pdf(fig_cache)
        p_base_cache.write_bytes(base_pdf.read_bytes())
        p_head_cache.write_bytes(head_pdf.read_bytes())
        os.utime(p_base_cache, (1700000100, 1700000100))
        os.utime(p_head_cache, (1700000200, 1700000200))

        imported = pdf_diff.backfill_snapshots_from_pdf_cache_sync(pid)
        assert imported == 2, f"Expected backfill to import 2 paper PDFs and skip 1 figure PDF, got {imported}"
        snaps = db.list_pdf_snapshots(pid)
        assert len(snaps) == 2
        assert all(s["page_count"] == 2 for s in snaps), f"Figure PDF leaked into snapshots: {snaps}"
        head_snap, base_snap = snaps[0], snaps[1]
        assert head_snap["content_hash"] == head_hashes["content_hash"]
        assert base_snap["content_hash"] == base_hashes["content_hash"]
        print("[TEST] pdf_cache backfill migration OK (2 papers rescued, 1 figure PDF skipped)")

        # 4. Test page PNG rendering + caching
        png_path = asyncio.run(pdf_diff.render_snapshot_page_png(pid, head_snap, 1, dpi=180))
        assert png_path.is_file() and png_path.stat().st_size > 2000
        print(f"[TEST] Page PNG renderer OK ({png_path.name}, {png_path.stat().st_size} bytes)")

        # 5. Test diff comment attribution, stale-leak prevention, legacy timestamps & private draft isolation
        c_base_resolved = db.insert_comment(
            {
                "short_id": db.allocate_short_id(pid),
                "project_id": pid,
                "target_type": "pdf_region",
                "page": 1,
                "build_fingerprint": base_hashes["page_hashes"]["1"],
                "bbox": {"x": 0.12, "y": 0.14, "w": 0.35, "h": 0.08},
                "comment": "Old review comment resolved after revision",
                "author_id": "userA",
                "author_name": "Alice",
                "visibility": "public",
            }
        )
        db.update_comment(pid, c_base_resolved["id"], status="resolved", actor_name="Alice", viewer_user_id="userA")

        # Open ph1: comment on modified Page 1 of Base (created AFTER base_snap.created_at)
        # MUST stay on Base ONLY and MUST NEVER leak onto Head!
        c_base_open_changed = db.insert_comment(
            {
                "short_id": db.allocate_short_id(pid),
                "project_id": pid,
                "target_type": "pdf_region",
                "page": 1,
                "build_fingerprint": base_hashes["page_hashes"]["1"],
                "bbox": {"x": 0.12, "y": 0.28, "w": 0.35, "h": 0.08},
                "comment": "Open comment on Base modified page 1",
                "author_id": "userA",
                "author_name": "Alice",
                "visibility": "public",
            }
        )

        # Open ph1: comment on UNCHANGED Page 2 of Base -> valid on BOTH Base and Head
        c_base_open_unchanged = db.insert_comment(
            {
                "short_id": db.allocate_short_id(pid),
                "project_id": pid,
                "target_type": "pdf_region",
                "page": 2,
                "build_fingerprint": base_hashes["page_hashes"]["2"],
                "bbox": {"x": 0.15, "y": 0.15, "w": 0.50, "h": 0.10},
                "comment": "Open comment on unchanged page 2",
                "author_id": "userA",
                "author_name": "Alice",
                "visibility": "public",
            }
        )

        # Legacy pre-ph1 raw buildId comments created BETWEEN base_snap and head_snap:
        # - On modified Page 1: MUST belong to Base ONLY, NOT Head
        # - On unchanged Page 2: valid on BOTH Base and Head (zero layout shift)
        c_legacy_p1 = db.insert_comment(
            {
                "short_id": db.allocate_short_id(pid),
                "project_id": pid,
                "target_type": "pdf_text",
                "page": 1,
                "build_fingerprint": "1a29760cd1d-legacybuild",
                "bbox": {"x": 0.12, "y": 0.20, "w": 0.30, "h": 0.03},
                "quote": "legacy baseline heuristic",
                "comment": "Legacy pre-ph1 comment on modified page 1",
                "author_id": "userA",
                "author_name": "Alice",
                "visibility": "public",
            }
        )
        c_legacy_p2 = db.insert_comment(
            {
                "short_id": db.allocate_short_id(pid),
                "project_id": pid,
                "target_type": "pdf_text",
                "page": 2,
                "build_fingerprint": "1a29760cd1d-legacybuild",
                "bbox": {"x": 0.15, "y": 0.18, "w": 0.40, "h": 0.03},
                "quote": "Second page appendix content",
                "comment": "Legacy pre-ph1 comment on unchanged page 2",
                "author_id": "userA",
                "author_name": "Alice",
                "visibility": "public",
            }
        )
        # Set legacy comments' created_at strictly between base_snap (1700000100) and head_snap (1700000200)
        between_ts = "2023-11-14T22:15:50Z"
        with db.get_conn() as conn:
            conn.execute(
                "UPDATE comments SET created_at = ? WHERE id IN (?, ?)",
                (between_ts, c_legacy_p1["id"], c_legacy_p2["id"]),
            )

        c_head_priv = db.insert_comment(
            {
                "short_id": db.allocate_short_id(pid),
                "project_id": pid,
                "target_type": "pdf_region",
                "page": 1,
                "build_fingerprint": head_hashes["page_hashes"]["1"],
                "bbox": {"x": 0.52, "y": 0.18, "w": 0.35, "h": 0.08},
                "comment": "Alice private blind-review note on Head",
                "author_id": "userA",
                "author_name": "Alice",
                "visibility": "private",
            }
        )

        part_a = db.partition_comments_for_diff(pid, base_snap, head_snap, viewer_user_id="userA")
        part_b = db.partition_comments_for_diff(pid, base_snap, head_snap, viewer_user_id="userB")

        base_ids_a = {c["id"] for c in part_a["base_comments"]}
        head_ids_a = {c["id"] for c in part_a["head_comments"]}
        head_ids_b = {c["id"] for c in part_b["head_comments"]}
        base_ids_b = {c["id"] for c in part_b["base_comments"]}

        assert c_base_resolved["id"] in base_ids_a, "Base must include historical resolved comment"
        assert c_base_resolved["id"] not in head_ids_a, "Head must NOT include Base resolved comment on changed page"
        assert any(c["id"] == c_base_resolved["id"] for c in part_a["resolved_between"]), "resolved_between must track resolved base comment"

        assert c_base_open_changed["id"] in base_ids_a, "Base must include open ph1: comment from Base"
        assert c_base_open_changed["id"] not in head_ids_a, "Head must NEVER include stale open ph1: comment from modified page!"

        assert c_base_open_unchanged["id"] in base_ids_a, "Base must include comment on unchanged Page 2"
        assert c_base_open_unchanged["id"] in head_ids_a, "Head must include comment on unchanged Page 2 (identical ph1:)"

        assert c_legacy_p1["id"] in base_ids_a, "Base must preserve legacy pre-ph1 comment created between base and head"
        assert c_legacy_p1["id"] not in head_ids_a, "Head must NEVER include legacy pre-ph1 comment on modified Page 1!"
        assert c_legacy_p2["id"] in base_ids_a, "Base must include legacy comment on unchanged Page 2"
        assert c_legacy_p2["id"] in head_ids_a, "Head may keep legacy comment on byte-identical Page 2"

        assert c_head_priv["id"] in head_ids_a, "Author A must see own private comment on Head"
        assert c_head_priv["id"] not in base_ids_a, "Head comment must not leak to Base"
        assert c_head_priv["id"] not in head_ids_b, "User B must NEVER see A's private comment!"
        assert c_head_priv["id"] not in base_ids_b, "User B must NEVER see A's private comment in Base!"

        # Verify snapshot comment counts match exact attribution
        snap_counts = db.get_snapshot_comment_counts(pid, snaps, viewer_user_id="userA")
        assert snap_counts[base_snap["id"]]["total"] == 5, f"Expected 5 Base comments, got {snap_counts[base_snap['id']]}"
        assert snap_counts[head_snap["id"]]["total"] == 3, f"Expected 3 Head comments (2 unchanged p2 + 1 head p1), got {snap_counts[head_snap['id']]}"

        # Verify symmetric behavior when Base and Head are swapped
        part_swapped = db.partition_comments_for_diff(pid, head_snap, base_snap, viewer_user_id="userA")
        assert {c["id"] for c in part_swapped["base_comments"]} == head_ids_a
        assert {c["id"] for c in part_swapped["head_comments"]} == base_ids_a
        print("[TEST] Comment partitioning, stale-leak prevention, legacy timestamps & private draft isolation OK")

        # 6. Test Overleaf History graceful fallback when no Cookie (e.g. CLI Token)
        h_meta = asyncio.run(history_bridge.fetch_overleaf_history_meta(pid, None))
        h_diff = asyncio.run(history_bridge.fetch_overleaf_tex_diff(pid, 1, 5, None))
        assert h_meta["available"] is False and h_meta["reason"] == "cookie_required"
        assert h_diff["available"] is False and h_diff["reason"] == "cookie_required"
        print("[TEST] Overleaf History cookie-less graceful fallback OK")

        # 7. Test snapshot_id / snapshot PDF URL parsing & local snapshot 260 DPI HD crop upgrade
        from PIL import Image

        snap_url_1 = f"/_annotator/api/projects/{pid}/snapshots/{base_snap['id']}/pdf"
        snap_url_2 = f"/api/projects/{pid}/snapshots/{head_snap['id']}/pdf"
        assert pdf_hd.extract_snapshot_id_from_pdf_url(pid, snap_url_1) == base_snap["id"]
        assert pdf_hd.extract_snapshot_id_from_pdf_url(pid, snap_url_2) == head_snap["id"]
        # Reject cross-project, external URL, and path traversal
        assert pdf_hd.extract_snapshot_id_from_pdf_url("aaaaaaaaaaaaaaaaaaaaaaaa", snap_url_1) is None
        assert pdf_hd.extract_snapshot_id_from_pdf_url(pid, f"https://evil.example{snap_url_1}") is None
        assert pdf_hd.extract_snapshot_id_from_pdf_url(pid, f"/_annotator/api/projects/{pid}/snapshots/../pdf") is None

        # Schedule HD crop upgrade directly on BASE snapshot (blue figure!) and HEAD snapshot (red figure!)
        # without any cookie_header or Overleaf live PDF fetch, and verify exact pixel colors & 260 DPI resolution!
        fig_bbox = {"x": 90.0 / 595.0, "y": 590.0 / 842.0, "w": 415.0 / 595.0, "h": 140.0 / 842.0}
        asset_dir = config.ASSETS_DIR / pid
        asset_dir.mkdir(parents=True, exist_ok=True)
        base_crop_path = asset_dir / "c91_crop.png"
        base_ctx_path = asset_dir / "c91_context.jpg"
        head_crop_path = asset_dir / "c92_crop.png"
        # Write tiny 10x10 dummy placeholders (simulating low-res browser canvas upload)
        Image.new("RGB", (10, 10), (255, 255, 255)).save(base_crop_path, format="PNG")
        Image.new("RGB", (400, 560), (255, 255, 255)).save(base_ctx_path, format="JPEG")
        Image.new("RGB", (10, 10), (255, 255, 255)).save(head_crop_path, format="PNG")

        async def _run_snapshot_hd_test() -> None:
            ok_base = pdf_hd.schedule_hd_crop_upgrade(
                project_id=pid,
                short_id="c91",
                page_num=1,
                bbox=fig_bbox,
                build_fingerprint=base_hashes["page_hashes"]["1"],
                pdf_url=None,
                cookie_header=None,
                crop_filename="c91_crop.png",
                context_filename="c91_context.jpg",
                existing_context_width=400,
                local_pdf_path=pdf_diff.snapshot_pdf_path(pid, base_snap["filename"]),
            )
            ok_head = pdf_hd.schedule_hd_crop_upgrade(
                project_id=pid,
                short_id="c92",
                page_num=1,
                bbox=fig_bbox,
                build_fingerprint=head_hashes["page_hashes"]["1"],
                pdf_url=None,
                cookie_header=None,
                crop_filename="c92_crop.png",
                context_filename=None,
                existing_context_width=1200,
                local_pdf_path=pdf_diff.snapshot_pdf_path(pid, head_snap["filename"]),
            )
            assert ok_base is True and ok_head is True
            await pdf_hd.await_hd_for_asset(pid, "c91_crop.png", timeout=5.0)
            await pdf_hd.await_hd_for_asset(pid, "c92_crop.png", timeout=5.0)

        asyncio.run(_run_snapshot_hd_test())

        with Image.open(base_crop_path) as im_b:
            assert im_b.width >= 1200, f"Expected 260 DPI BASE HD crop width >= 1200, got {im_b.size}"
            br, bg, bb = im_b.getpixel((im_b.width // 2, im_b.height // 2))
            assert bb > br + 80, f"BASE snapshot HD crop must preserve BLUE figure, got RGB={(br, bg, bb)}"
        with Image.open(base_ctx_path) as im_ctx:
            assert im_ctx.width >= 1100, f"Expected upgraded BASE context width >= 1100, got {im_ctx.size}"
        with Image.open(head_crop_path) as im_h:
            assert im_h.width >= 1200, f"Expected 260 DPI HEAD HD crop width >= 1200, got {im_h.size}"
            hr, hg, hb = im_h.getpixel((im_h.width // 2, im_h.height // 2))
            assert hr > hb + 80, f"HEAD snapshot HD crop must preserve RED figure, got RGB={(hr, hg, hb)}"
        print("[TEST] Local snapshot 260 DPI HD crop upgrade OK (BASE=blue, HEAD=red, zero live PDF leak)")

        # 8. Single-column regression #1: NeurIPS/ICLR wide-margin single-column + left x ~ 0.14 line numbers
        neurips_base = tmp_path / "neurips_base.pdf"
        neurips_head = tmp_path / "neurips_head.pdf"
        shared_neurips_lines = [
            "Modern machine learning manuscripts submitted to NeurIPS and ICLR use wide single-column margins.",
            "Every body line is accompanied by a review line number placed near x equals 0.14 on the left.",
            "When authors insert one line near the top, every subsequent margin line number increments by one.",
            "Our adaptive envelope detector computes the horizontal body bounds from non-numeric body words.",
            "In 2026 we benchmarked 42 models across twelve datasets without dropping in-body integers.",
            "Shifted unchanged sentences must never trigger false red deletions or green insertions in diff view.",
            "Even if ten lines shift downward, only the genuinely added words should be highlighted.",
            "Furthermore, wide tables and figures retain their numeric metrics inside the body envelope.",
        ]
        added_line = "Inserted motivation sentence at the top."
        _make_neurips_single_column_pdf(neurips_base, body_lines=shared_neurips_lines, start_line_num=1)
        _make_neurips_single_column_pdf(
            neurips_head,
            body_lines=[added_line] + shared_neurips_lines,
            start_line_num=1,
        )
        nb_hashes = pdf_hd._compute_pdf_hashes_sync(neurips_base)
        nh_hashes = pdf_hd._compute_pdf_hashes_sync(neurips_head)
        n_diff = pdf_diff.compute_pdf_diff_sync(
            neurips_base, neurips_head, nb_hashes["page_hashes"], nh_hashes["page_hashes"]
        )
        assert n_diff["algo_version"] == "v3"
        assert n_diff["summary"]["deleted_words"] == 0, f"Expected 0 deletions on NeurIPS insert, got {n_diff['summary']}"
        assert n_diff["summary"]["inserted_words"] == len(added_line.split()), (
            f"Expected exactly {len(added_line.split())} inserted words (0 line-number false positives), got {n_diff['summary']}"
        )
        n_inss = n_diff["insertions_by_page"].get("1", [])
        assert len(n_inss) >= 1
        for r in n_inss:
            assert r["x"] >= 0.165, f"NeurIPS left-margin line number leaked into diff: {r}"
            assert r["y"] <= 0.17, f"Shifted unchanged body line leaked into diff: {r}"
        # Verify pypdfium2 fallback also filters NeurIPS x~0.14 line numbers and preserves single-col order
        n_fb_tokens, _ = pdf_diff._extract_words_pypdfium2(neurips_base, [1])
        n_fb_texts = [t["text"] for t in n_fb_tokens]
        assert "2026" in n_fb_texts and "42" in n_fb_texts, f"In-body numbers lost in pypdfium2: {n_fb_texts}"
        assert "Modern" in n_fb_texts and "margins." in n_fb_texts
        assert n_fb_texts.index("Modern") < n_fb_texts.index("margins."), "pypdfium2 split single-column line!"
        # Margin line numbers 1..8 must not appear before "Modern"
        assert "1" not in n_fb_texts[:15] and "2" not in n_fb_texts[:25], f"Margin line numbers leaked in pypdfium2: {n_fb_texts[:25]}"
        print("[TEST] NeurIPS/ICLR single-column + x~0.14 line-number filtering OK (0 false positives)")

        # 9. Single-column regression #2: short lines + centered equations (bcx 0.499 -> 0.501) + (1)(2)(3) + pseudocode
        eq_base = tmp_path / "eq_base.pdf"
        eq_head = tmp_path / "eq_head.pdf"
        _make_single_col_equations_and_pseudocode_pdf(
            eq_base,
            eq1_text="L_t = a x + b",
            eq1_center_norm=0.499,
            eq2_center_norm=0.499,
        )
        _make_single_col_equations_and_pseudocode_pdf(
            eq_head,
            eq1_text="L_k = a x + b",
            eq1_center_norm=0.501,
            eq2_center_norm=0.501,
        )
        eq_diff = pdf_diff.compute_pdf_diff_sync(eq_base, eq_head)
        assert eq_diff["summary"]["deleted_words"] == 1, f"Expected exactly 1 deleted token (L_t), got {eq_diff['summary']}"
        assert eq_diff["summary"]["inserted_words"] == 1, f"Expected exactly 1 inserted token (L_k), got {eq_diff['summary']}"
        assert len(eq_diff["deletions_by_page"].get("1", [])) == 1
        assert len(eq_diff["insertions_by_page"].get("1", [])) == 1
        # Verify natural top-to-bottom left-to-right reading order in BOTH PyMuPDF and pypdfium2
        for label, extractor in (("pymupdf", pdf_diff._extract_words_fitz), ("pypdfium2", pdf_diff._extract_words_pypdfium2)):
            toks, _ = extractor(eq_head, [1])
            seq = [t["text"] for t in toks]
            idx_intro = seq.index("Consider")
            idx_eq1 = seq.index("L_k")
            idx_tag1 = seq.index("(1)")
            idx_eq2 = seq.index("f(u)")
            idx_tag2 = seq.index("(2)")
            idx_eq3 = seq.index("h(v)")
            idx_tag3 = seq.index("(3)")
            idx_algo = seq.index("Algorithm")
            idx_ret = seq.index("return")
            assert idx_intro < idx_eq1 < idx_tag1 < idx_eq2 < idx_tag2 < idx_eq3 < idx_tag3 < idx_algo < idx_ret, (
                f"{label} broke single-column natural reading order: {seq}"
            )
        print("[TEST] Single-column centered equations (0.499->0.501) + (1)(2)(3) + pseudocode OK (exact 1-word diff)")

        # 10. Single-column regression #3: corner page numbers (bottom-right & top-right) + section number safety
        corner_base = tmp_path / "corner_base.pdf"
        corner_head = tmp_path / "corner_head.pdf"
        _make_corner_pagenum_pdf(corner_base, p1_footer_num="1", p2_header_num="1", p3_section_num="1")
        _make_corner_pagenum_pdf(corner_head, p1_footer_num="2", p2_header_num="2", p3_section_num="1")
        corner_diff = pdf_diff.compute_pdf_diff_sync(corner_base, corner_head)
        assert corner_diff["summary"]["deleted_words"] == 0 and corner_diff["summary"]["inserted_words"] == 0, (
            f"Corner page numbers leaked into diff: {corner_diff['summary']}"
        )
        assert corner_diff["deletions_by_page"] == {} and corner_diff["insertions_by_page"] == {}

        # Verify section number on same header line as alphabetic heading IS preserved (not stripped)
        corner_sec_head = tmp_path / "corner_sec_head.pdf"
        _make_corner_pagenum_pdf(corner_sec_head, p1_footer_num="2", p2_header_num="2", p3_section_num="2")
        sec_diff = pdf_diff.compute_pdf_diff_sync(corner_base, corner_sec_head)
        assert sec_diff["summary"]["deleted_words"] == 1 and sec_diff["summary"]["inserted_words"] == 1, (
            f"Header section number next to alphabetic heading should be preserved: {sec_diff['summary']}"
        )
        assert "3" in sec_diff["deletions_by_page"] and "3" in sec_diff["insertions_by_page"]
        print("[TEST] Single-column corner page numbers (0 false positives) & header section-number safety OK")

        # 11. Two-column regression #4: BrewFormer static/demo/v1.pdf vs v2.pdf
        demo_dir_candidates = [
            Path(__file__).resolve().parent.parent / "annotator" / "static" / "demo",
            Path("/app/static/demo"),
        ]
        demo_dir = next((d for d in demo_dir_candidates if (d / "v1.pdf").is_file() and (d / "v2.pdf").is_file()), None)
        assert demo_dir is not None, f"Demo PDFs not found in {demo_dir_candidates}"
        demo_v1 = demo_dir / "v1.pdf"
        demo_v2 = demo_dir / "v2.pdf"
        d1_hashes = pdf_hd._compute_pdf_hashes_sync(demo_v1)
        d2_hashes = pdf_hd._compute_pdf_hashes_sync(demo_v2)
        demo_diff_12 = pdf_diff.compute_pdf_diff_sync(
            demo_v1, demo_v2, d1_hashes["page_hashes"], d2_hashes["page_hashes"]
        )
        demo_diff_21 = pdf_diff.compute_pdf_diff_sync(
            demo_v2, demo_v1, d2_hashes["page_hashes"], d1_hashes["page_hashes"]
        )
        assert demo_diff_12["algo_version"] == "v3" and demo_diff_21["algo_version"] == "v3"
        assert demo_diff_12["summary"]["changed_pages"] == [1, 2, 3], f"Unexpected demo changed_pages: {demo_diff_12['summary']}"
        assert demo_diff_12["summary"]["visual_diff_pages"] == [1, 2, 3]
        for pkey, bars in list(demo_diff_12["deletions_by_page"].items()) + list(demo_diff_12["insertions_by_page"].items()):
            for r in bars:
                assert r["x"] >= 0.095, f"Demo p{pkey} left ACL line num leaked: {r}"
                assert r["x"] + r["w"] <= 0.905, f"Demo p{pkey} right ACL line num leaked: {r}"
                assert not (r["x"] < 0.46 and (r["x"] + r["w"]) > 0.54), f"Demo p{pkey} bar bridged gutter: {r}"
        # Verify persisted static/demo/diff_v1_v2.json and diff_v2_v1.json match algo_version v3
        import json as _json
        for fname, expected in (("diff_v1_v2.json", demo_diff_12), ("diff_v2_v1.json", demo_diff_21)):
            fpath = demo_dir / fname
            assert fpath.is_file(), f"Missing demo diff JSON: {fpath}"
            loaded = _json.loads(fpath.read_text(encoding="utf-8"))
            assert loaded.get("algo_version") == "v3", f"{fname} must use algo_version v3, got {loaded.get('algo_version')}"
            assert loaded == expected, f"{fname} is out of sync with v3 diff engine!"
        print(
            f"[TEST] BrewFormer two-column demo regression OK: -{demo_diff_12['summary']['deleted_words']}/+{demo_diff_12['summary']['inserted_words']} words, "
            f"visual pages={demo_diff_12['summary']['visual_diff_pages']}, algo_version=v3"
        )

        # 12. Two-column page dominated (>60% words) by a full-width top table* + figure*
        #     with genuine two-column prose underneath must STILL be detected as two-column!
        _th_tmp = tempfile.TemporaryDirectory()
        top_heavy_v1 = Path(_th_tmp.name) / "two_col_top_heavy_v1.pdf"
        top_heavy_v2 = Path(_th_tmp.name) / "two_col_top_heavy_v2.pdf"

        def _make_top_heavy_two_col(out_path: Path, include_second_float: bool, edit_left_word: str) -> None:
            doc = fitz.open()
            page = doc.new_page(width=595, height=842)
            # Large full-width spanning table* at the top (>200 words across wide lines)
            y = 50.0
            for row in range(18):
                line = (
                    f"BrewModel-{row:02d}  98.{row%9}  5.{row%7}  0.0{row%5}  0.1{row%6}  "
                    f"RoastColumnAlpha  RoastColumnBeta  PressureMetric-{row:02d}  "
                    f"ConfidenceBound-{row:02d}  FullWidthSummaryNotesColumn"
                )
                page.insert_text((50, y), line, fontsize=8)
                y += 12.0
            if include_second_float:
                # Extra spanning figure* caption block pushing span_word_ratio well above 0.65
                for cap_i in range(6):
                    cap_line = (
                        f"Figure 3 caption line {cap_i}: comprehensive multi-panel comparison across "
                        f"extraction pressure curves, roast profiles, and thermal stability trajectories."
                    )
                    page.insert_text((50, y + 10 + cap_i * 12), cap_line, fontsize=8)
                body_top = y + 110
            else:
                body_top = y + 30

            # Genuine two-column prose below the spanning floats
            left_lines = [
                f"5 Main Results and {edit_left_word} Analysis",
                "Porous coffee beds evolve continuously as soluble",
                "aromatics dissolve and trapped carbon dioxide",
                "escapes under nine-bar hydraulic extraction across",
                "light and dark roast regimes tested on multi-origin",
                "espresso shots collected across four calibration",
                "stations and standardized blind tasting panels.",
            ]
            right_lines = [
                "Static pressure controllers rely on fixed profiles",
                "and ignore real-time hydraulic impedance changes,",
                "leading to severe puck channeling whenever bean",
                "age or ambient humidity drifts beyond the initial",
                "calibration window used during morning dial-in",
                "across high-volume cafe deployments evaluated on",
                "held-out seasonal harvests without manual retuning.",
            ]
            for i, ln in enumerate(left_lines):
                page.insert_text((50, body_top + i * 14), ln, fontsize=9)
            for i, ln in enumerate(right_lines):
                page.insert_text((310, body_top + i * 14), ln, fontsize=9)
            doc.save(str(out_path))
            doc.close()

        _make_top_heavy_two_col(top_heavy_v1, include_second_float=True, edit_left_word="Baseline")
        _make_top_heavy_two_col(top_heavy_v2, include_second_float=False, edit_left_word="Primary")
        th_diff = pdf_diff.compute_pdf_diff_sync(top_heavy_v1, top_heavy_v2)
        assert th_diff["algo_version"] == "v3"
        assert th_diff["summary"]["inserted_words"] <= 3, (
            f"Top-heavy two-column page misclassified! Unexpected insertions: {th_diff['summary']}"
        )
        assert th_diff["summary"]["deleted_words"] <= 110, (
            f"Top-heavy two-column page scrambled body text! Summary: {th_diff['summary']}"
        )
        _th_tmp.cleanup()
        print(
            f"[TEST] Top-heavy two-column page (span_ratio>0.65) OK: "
            f"-{th_diff['summary']['deleted_words']}/+{th_diff['summary']['inserted_words']} words"
        )

    print("[TEST] ALL PDF DIFF UNIT TESTS PASSED!")


if __name__ == "__main__":
    main()
