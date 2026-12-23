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


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="ola_diff_test_") as tmp:
        os.environ["ANNOTATOR_DATA_DIR"] = tmp
        # Ensure app imports read the temp ANNOTATOR_DATA_DIR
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

        # 5. Test diff comment attribution & private draft isolation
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

        assert any(c["id"] == c_base_resolved["id"] for c in part_a["base_comments"]), "Base must include historical resolved comment"
        assert any(c["id"] == c_base_resolved["id"] for c in part_a["resolved_between"]), "resolved_between must track resolved base comment"
        assert any(c["id"] == c_head_priv["id"] for c in part_a["head_comments"]), "Author A must see own private comment on Head"
        assert not any(c["id"] == c_head_priv["id"] for c in part_b["head_comments"]), "User B must NEVER see A's private comment!"
        assert not any(c["id"] == c_head_priv["id"] for c in part_b["base_comments"]), "User B must NEVER see A's private comment in Base!"
        print("[TEST] Comment partitioning & private draft isolation OK")

        # 6. Test Overleaf History graceful fallback when no Cookie (e.g. CLI Token)
        h_meta = asyncio.run(history_bridge.fetch_overleaf_history_meta(pid, None))
        h_diff = asyncio.run(history_bridge.fetch_overleaf_tex_diff(pid, 1, 5, None))
        assert h_meta["available"] is False and h_meta["reason"] == "cookie_required"
        assert h_diff["available"] is False and h_diff["reason"] == "cookie_required"
        print("[TEST] Overleaf History cookie-less graceful fallback OK")

    print("[TEST] ALL PDF DIFF UNIT TESTS PASSED!")


if __name__ == "__main__":
    main()
