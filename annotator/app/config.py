from __future__ import annotations

import os
from pathlib import Path

DATA_DIR = Path(os.getenv("ANNOTATOR_DATA_DIR", "/data"))
DB_PATH = DATA_DIR / "annotator.db"
ASSETS_DIR = DATA_DIR / "assets"
PDF_CACHE_DIR = DATA_DIR / "pdf_cache"
SNAPSHOTS_DIR = DATA_DIR / "snapshots"
DIFF_CACHE_DIR = DATA_DIR / "diff_cache"
PAGE_RENDERS_DIR = DATA_DIR / "page_renders"
STATIC_DIR = Path(os.getenv("ANNOTATOR_STATIC_DIR", "/app/static"))

OVERLEAF_URL = os.getenv(
    "ANNOTATOR_OVERLEAF_URL", "http://overleaf:80"
).rstrip("/")
AUTH_CACHE_TTL = float(os.getenv("ANNOTATOR_AUTH_CACHE_TTL", "15"))

MAX_IMAGE_BYTES = int(os.getenv("ANNOTATOR_MAX_IMAGE_BYTES", str(20 * 1024 * 1024)))
MAX_IMAGE_DIMENSION = 10000
MAX_REF_IMAGES = 10

PDF_CACHE_MAX_FILES = int(os.getenv("ANNOTATOR_PDF_CACHE_MAX_FILES", "16"))
PDF_HD_DPI = int(os.getenv("ANNOTATOR_PDF_HD_DPI", "260"))
PDF_HD_CONTEXT_DPI = int(os.getenv("ANNOTATOR_PDF_HD_CONTEXT_DPI", "150"))
PDF_HD_MAX_DIM = int(os.getenv("ANNOTATOR_PDF_HD_MAX_DIM", "2800"))

SNAPSHOT_MAX_UNLABELED = int(os.getenv("ANNOTATOR_SNAPSHOT_MAX_UNLABELED", "60"))
PAGE_RENDER_DEFAULT_DPI = int(os.getenv("ANNOTATOR_PAGE_RENDER_DPI", "180"))
PAGE_RENDER_CACHE_MAX_FILES = int(os.getenv("ANNOTATOR_PAGE_RENDER_CACHE_MAX_FILES", "600"))
