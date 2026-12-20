from __future__ import annotations

import base64
import io
import re
from pathlib import Path
from typing import Literal, Optional

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError

from .config import ASSETS_DIR, MAX_IMAGE_BYTES, MAX_IMAGE_DIMENSION

PROJECT_ID_RE = re.compile(r"^[0-9a-fA-F]{24}$")
SAFE_FILENAME_RE = re.compile(r"^[a-zA-Z0-9._-]{1,128}$")

AssetKind = Literal["crop", "context", "ref"]


def ensure_valid_project_id(project_id: str) -> str:
    if not PROJECT_ID_RE.match(project_id or ""):
        raise HTTPException(status_code=400, detail="Invalid project_id format")
    return project_id.lower()


def media_type_for_filename(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext in (".jpg", ".jpeg"):
        return "image/jpeg"
    if ext == ".webp":
        return "image/webp"
    return "image/png"


def decode_base64_image(data_url_or_b64: str) -> bytes:
    raw = data_url_or_b64.strip()
    if "," in raw and raw.lower().startswith("data:"):
        raw = raw.split(",", 1)[1]
    try:
        decoded = base64.b64decode(raw, validate=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 image data") from exc
    if len(decoded) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds maximum allowed size")
    return decoded


def _flatten_to_rgb(img: Image.Image) -> Image.Image:
    if img.mode == "RGB":
        return img
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, mask=rgba.split()[3])
        return bg
    return img.convert("RGB")


def save_image_asset(
    project_id: str,
    stem: str,
    raw_bytes: bytes,
    kind: AssetKind = "crop",
) -> dict:
    """Validate and save an uploaded image with latency-optimized encoding.

    - crop: lossless PNG with compress_level=1 (fast & razor-sharp text/vectors)
    - context / ref: WebP (q=88, method=1) if uploaded as WebP, otherwise JPEG (q=88)
      (10x-20x faster than PNG optimize=True and ~10x smaller payload)
    """
    pid = ensure_valid_project_id(project_id)
    if not SAFE_FILENAME_RE.match(stem):
        raise HTTPException(status_code=400, detail="Invalid asset stem")
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Empty image upload")
    if len(raw_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds maximum allowed size")

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            src_fmt = (img.format or "").upper()
            img.load()
            if kind == "ref":
                img = ImageOps.exif_transpose(img)
            width, height = img.size
            if (
                width <= 0
                or height <= 0
                or width > MAX_IMAGE_DIMENSION
                or height > MAX_IMAGE_DIMENSION
            ):
                raise HTTPException(status_code=400, detail="Invalid image dimensions")

            project_dir = (ASSETS_DIR / pid).resolve()
            project_dir.mkdir(parents=True, exist_ok=True)

            if kind == "crop":
                filename = f"{stem}.png"
                if img.mode not in ("RGB", "RGBA", "L", "LA"):
                    img = img.convert("RGBA")
                dest = (project_dir / filename).resolve()
                if not dest.is_relative_to(project_dir):
                    raise HTTPException(status_code=400, detail="Invalid asset path")
                tmp_dest = dest.with_name(f".{filename}.tmp")
                img.save(tmp_dest, format="PNG", compress_level=1)
                tmp_dest.replace(dest)
                return {"filename": filename, "width": width, "height": height}

            # context or ref: fast WebP or JPEG q=88
            if src_fmt == "WEBP":
                filename = f"{stem}.webp"
                if img.mode not in ("RGB", "RGBA"):
                    img = img.convert("RGBA")
                dest = (project_dir / filename).resolve()
                if not dest.is_relative_to(project_dir):
                    raise HTTPException(status_code=400, detail="Invalid asset path")
                tmp_dest = dest.with_name(f".{filename}.tmp")
                img.save(tmp_dest, format="WEBP", quality=88, method=1)
                tmp_dest.replace(dest)
                return {"filename": filename, "width": width, "height": height}

            filename = f"{stem}.jpg"
            rgb = _flatten_to_rgb(img)
            dest = (project_dir / filename).resolve()
            if not dest.is_relative_to(project_dir):
                raise HTTPException(status_code=400, detail="Invalid asset path")
            tmp_dest = dest.with_name(f".{filename}.tmp")
            rgb.save(tmp_dest, format="JPEG", quality=88)
            tmp_dest.replace(dest)
            return {"filename": filename, "width": width, "height": height}
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Unsupported or corrupted image file") from exc


def save_png_asset(project_id: str, filename: str, raw_bytes: bytes) -> dict:
    stem = Path(filename).stem
    return save_image_asset(project_id, stem, raw_bytes, kind="crop")


def resolve_asset_path(project_id: str, filename: str) -> Optional[Path]:
    pid = ensure_valid_project_id(project_id)
    if not SAFE_FILENAME_RE.match(filename):
        raise HTTPException(status_code=400, detail="Invalid asset filename")
    project_dir = (ASSETS_DIR / pid).resolve()
    candidate = (project_dir / filename).resolve()
    if not candidate.is_relative_to(project_dir):
        raise HTTPException(status_code=400, detail="Invalid asset path")
    if not candidate.is_file():
        return None
    return candidate
