#!/usr/bin/env python3
"""Generate a realistic multi-page LaTeX demo project zip with two crisp PNG figures."""
from __future__ import annotations

import io
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw


def make_overview_png() -> bytes:
    img = Image.new("RGB", (960, 540), (248, 250, 252))
    d = ImageDraw.Draw(img)
    # Title bar
    d.rectangle([20, 20, 940, 82], fill=(30, 58, 138))
    d.text((44, 42), "System Architecture Overview (Encoder -> Fusion -> Decoder)", fill=(255, 255, 255))

    # Three crisp modules
    boxes = [
        ((60, 150, 300, 370), (219, 234, 254), (37, 99, 235), "Visual Encoder\n(ViT-L/14)\nResolution: 448px"),
        ((360, 150, 600, 370), (220, 252, 231), (22, 163, 74), "Cross-Modal Fusion\n(Attention Layers)\nDim: 1024"),
        ((660, 150, 900, 370), (254, 243, 199), (217, 119, 6), "Structured Decoder\n(LaTeX Patch Gen)\nTop-p Sampling"),
    ]
    for (x1, y1, x2, y2), fill, outline, label in boxes:
        d.rounded_rectangle([x1, y1, x2, y2], radius=14, fill=fill, outline=outline, width=4)
        d.multiline_text((x1 + 24, y1 + 72), label, fill=(15, 23, 42), spacing=10)

    # Arrows
    for ax1, ax2 in ((304, 356), (604, 656)):
        d.line([(ax1, 260), (ax2, 260)], fill=(51, 65, 85), width=6)
        d.polygon([(ax2, 260), (ax2 - 14, 250), (ax2 - 14, 270)], fill=(51, 65, 85))

    # Footer bar
    d.rectangle([60, 420, 900, 495], fill=(241, 245, 249), outline=(148, 163, 184), width=2)
    d.text((88, 450), "Pipeline Latency: 42ms/page | Memory Footprint: 2.4 GB | SyncTeX Alignment Enabled", fill=(30, 41, 59))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def make_ablation_png() -> bytes:
    img = Image.new("RGB", (900, 520), (255, 255, 255))
    d = ImageDraw.Draw(img)
    d.text((40, 24), "Ablation Study: Accuracy vs. Visual Context Resolution", fill=(15, 23, 42))

    # Axes
    d.line([(90, 440), (840, 440)], fill=(30, 41, 59), width=3)
    d.line([(90, 80), (90, 440)], fill=(30, 41, 59), width=3)

    bars = [
        ("Text Only", 0.58, (148, 163, 184)),
        ("Crop Only", 0.76, (96, 165, 250)),
        ("Crop + Context", 0.89, (37, 99, 235)),
        ("Full + Ref Img", 0.95, (22, 163, 74)),
    ]
    for i, (name, score, color) in enumerate(bars):
        x1 = 150 + i * 165
        x2 = x1 + 95
        y2 = 438
        y1 = int(438 - score * 330)
        d.rectangle([x1, y1, x2, y2], fill=color, outline=(15, 23, 42), width=2)
        d.text((x1 + 22, y1 - 22), f"{score * 100:.1f}%", fill=(15, 23, 42))
        d.text((x1 - 4, 454), name, fill=(51, 65, 85))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


MAIN_TEX = r"""\documentclass[11pt,a4paper]{article}
\usepackage[margin=1in]{geometry}
\usepackage{graphicx}
\usepackage{amsmath}
\usepackage{hyperref}

\title{Visual-Grounded Review Workflows for Collaborative Academic Writing}
\author{Alice Chen \and Bob Patel}
\date{December 2026}

\begin{document}
\maketitle

\begin{abstract}
We investigate a unified annotation paradigm for collaborative LaTeX authoring that bridges compiled PDF regions, inline text selections, binary figure assets, and raw source lines. By pairing high-resolution cropped patches with full-page contextual highlights, automated coding assistants can resolve layout defects and textual revisions reliably in a single pass.
\end{abstract}

\section{Introduction}
Scientific manuscripts frequently undergo dozens of layout and wording iterations prior to camera-ready submission. Traditional review comments are scattered across PDF viewers, chat messages, and email threads, causing high friction when mapping visual defects back to the underlying LaTeX source files.

In this benchmark manuscript, we evaluate four complementary annotation anchors: (1) bounding boxes drawn directly on rendered PDF pages, (2) inline text spans with SyncTeX reverse lookup, (3) bounding boxes drawn on standalone image files, and (4) direct LaTeX source line selections. Notice that this introductory sentence intentionally provides a clear textual target for automated PDF selection testing.

\begin{figure}[htbp]
  \centering
  \includegraphics[width=0.92\linewidth]{figures/overview.png}
  \caption{End-to-end architecture illustrating the visual encoder, cross-modal fusion block, and structured LaTeX patch decoder.}
  \label{fig:overview}
\end{figure}

\input{sections/method}

\newpage
\section{Experimental Results}
Table~\ref{tab:summary} and Figure~\ref{fig:ablation} report quantitative accuracy across four visual context configurations. Providing both high-DPR crops and full-page red-box context images improves localization precision substantially over text-only descriptions.

\begin{table}[htbp]
  \centering
  \begin{tabular}{lcc}
    \hline
    Method & Localization Acc. & Revision Pass@1 \\
    \hline
    Text Only & 58.0\% & 51.2\% \\
    Crop Only & 76.0\% & 70.5\% \\
    Crop + Context & 89.0\% & 86.4\% \\
    Crop + Context + Reference & \textbf{95.0\%} & \textbf{93.1\%} \\
    \hline
  \end{tabular}
  \caption{Comparison of agent resolution quality under different visual evidence levels.}
  \label{tab:summary}
\end{table}

\begin{figure}[htbp]
  \centering
  \includegraphics[width=0.85\linewidth]{figures/ablation.png}
  \caption{Ablation results showing steady gains when combining cropped patches, contextual page markers, and pasted reference screenshots.}
  \label{fig:ablation}
\end{figure}

\section{Conclusion}
Integrating non-intrusive visual review overlays directly into Overleaf while exposing a token-authenticated local CLI closes the loop between human reviewers and local AI assistants without altering production compilation workflows.

\end{document}
"""

METHOD_TEX = r"""\section{Methodology}
Given a compiled PDF page rendered at device pixel ratio $\rho \ge 1$, every user-drawn bounding box is stored in normalized page coordinates $(x, y, w, h) \in [0, 1]^4$ alongside the build fingerprint $b$. When a reviewer submits a comment, the client captures:
\begin{equation}
  I_{\text{crop}} = \operatorname{Crop}(C_{\text{native}}, b), \qquad
  I_{\text{ctx}} = \operatorname{DrawRedBox}(C_{\text{page}}, b).
\end{equation}
If a subsequent compilation updates the build fingerprint $b' \neq b$, stale overlays are automatically hidden from the live PDF canvas to avoid misaligned visual clutter while preserving historical crop and context snapshots inside the review drawer.
"""


def main() -> None:
    out_zip = Path(__file__).resolve().parent / "demo_paper.zip"
    out_zip.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("main.tex", MAIN_TEX.encode("utf-8"))
        zf.writestr("sections/method.tex", METHOD_TEX.encode("utf-8"))
        zf.writestr("figures/overview.png", make_overview_png())
        zf.writestr("figures/ablation.png", make_ablation_png())
    print(f"Wrote {out_zip} ({out_zip.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
