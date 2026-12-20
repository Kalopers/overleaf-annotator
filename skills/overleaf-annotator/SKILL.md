---
name: overleaf-annotator
description: Fetch visual-grounded Overleaf review comments (inbox.md + high-DPI crops, red-boxed page contexts, reference screenshots, and follow-up replies) via ol-comments / ols-comments, apply LaTeX and figure revisions locally, and mark resolved comments back to Overleaf.
---

# Overleaf Annotator Closed-Loop Workflow

Use this skill whenever the user asks you to address Overleaf review comments, pull annotations from Overleaf, or resolve visual/text feedback on a LaTeX paper.

## Prerequisites
- `ol-comments` (or `ols-comments`) is installed (`pip install ./cli` or `uv tool install ./cli`) and the workspace is bound via `.ol-comments.json`, `--auth-file /path/to/.olauth`, or `OLS_*` environment variables.
- Keep the comment output directory (`--out ../ol-comments-inbox`) **outside** any Overleaf-synced repository folder so `ols` never uploads comment images back to Overleaf.

## Step-by-Step Procedure

1. **Sync Latest Remote LaTeX Changes (Optional, if using `overleaf-sync`)**
   - If the workspace is synced with `ols` (`overleaf-sync`), pull the latest `.tex` and figure files from Overleaf first so local edits do not conflict:
     ```bash
     ols -r
     ```

2. **Pull Open Review Comments & Visual Evidence**
   - Run zero-argument pull inside the paper workspace:
     ```bash
     ol-comments pull
     ```
     (Or `ols-comments pull` when invoked via `overleaf-sync` plugin variables, or pass `--auth-file ~/.olauth` if reusing an Overleaf session file.)
   - Note the printed `Inbox Markdown` path (e.g., `../ol-comments-inbox/inbox.md`).

3. **Read `inbox.md` AND Inspect Every Image Before Editing**
   - Open and read `inbox.md` completely. Pay attention to:
     - Anchor type (`PDF Region`, `PDF Text`, `Image Region`, `TeX Selection`), SyncTeX hints (`main.tex:L19`), normalized box coordinates, quoted text, and **follow-up `Replies`**.
   - **Visually inspect every single referenced image** using your image-reading tool before touching code:
     - `Crop:` high-DPI local close-up (exact detail of the figure, equation, or typography defect).
     - `Context:` full-page / full-figure red-boxed image (exact spatial placement on the page).
     - `Reference:` user-pasted screenshots showing desired layout, color palette, or wording.

4. **Apply Revisions Locally & Verify**
   - Edit the targeted `.tex` files, BibTeX entries, or figure generation scripts to address every open comment and its follow-up replies thoroughly.
   - If modifying figure scripts (Python/Matplotlib/TikZ), regenerate the output figure files and visually inspect the updated figure to confirm the issue is fixed.
   - Keep changes scoped strictly to the comments; avoid unrelated reformatting.

5. **Sync Local Changes Back to Overleaf (Optional, if using `overleaf-sync`)**
   - Push the updated `.tex` and figure files back to Overleaf so co-authors see the updated build:
     ```bash
     ols -l
     ```

6. **Resolve Addressed Comments with a Concise Note**
   - Resolve only the comments you actually addressed (never resolve skipped or blocked items):
     ```bash
     ol-comments resolve c01 c02 --note "Adjusted Figure 1 font size and tightened Introduction wording"
     ```
   - Or when every open comment has been fixed and verified:
     ```bash
     ol-comments resolve --all --note "Addressed all open comments and synced back to Overleaf"
     ```
   - Open Overleaf browser tabs will automatically reflect the resolved state within seconds via `ETag/304` sync.

7. **Report Back Clearly**
   - Summarize each comment ID (`c01`, `c02`, ...), which files/lines/figures were changed, and whether any comment was left `open` (with the reason or follow-up question).
