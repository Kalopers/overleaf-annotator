from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


TargetType = Literal["pdf_region", "pdf_text", "image_file", "tex_selection"]
CommentStatus = Literal["open", "resolved"]
CommentVisibility = Literal["public", "private"]


class BBox(BaseModel):
    x: float = Field(..., ge=0.0, le=1.0)
    y: float = Field(..., ge=0.0, le=1.0)
    w: float = Field(..., gt=0.0, le=1.0)
    h: float = Field(..., gt=0.0, le=1.0)


class RefImageMeta(BaseModel):
    filename: str
    url: str
    width: int = 0
    height: int = 0


class CommentCreatePayload(BaseModel):
    target_type: TargetType
    comment: str = Field(..., min_length=1, max_length=20000)
    project_name: Optional[str] = Field(default=None, max_length=300)

    # PDF fields
    page: Optional[int] = Field(default=None, ge=1)
    build_fingerprint: Optional[str] = Field(default=None, max_length=200)
    pdf_url: Optional[str] = Field(default=None, max_length=2000)
    snapshot_id: Optional[str] = Field(default=None, max_length=120)
    nearby_text: Optional[str] = Field(default=None, max_length=4000)

    # Geometry
    bbox: Optional[BBox] = None
    highlight_rects: Optional[list[BBox]] = None

    # File / TeX fields
    file_path: Optional[str] = Field(default=None, max_length=1000)
    start_line: Optional[int] = Field(default=None, ge=1)
    end_line: Optional[int] = Field(default=None, ge=1)

    # Text quote & context
    quote: Optional[str] = Field(default=None, max_length=10000)
    context_before: Optional[str] = Field(default=None, max_length=4000)
    context_after: Optional[str] = Field(default=None, max_length=4000)

    # Optional SyncTeX hints for pdf_text
    synctex_file: Optional[str] = Field(default=None, max_length=1000)
    synctex_line: Optional[int] = Field(default=None, ge=1)

    # Visibility (Isolation / Blind Review Mode private draft)
    visibility: CommentVisibility = "public"

    # Optional base64 images (for JSON submissions)
    crop_image_b64: Optional[str] = None
    context_image_b64: Optional[str] = None
    ref_images_b64: Optional[list[str]] = None

    @field_validator("comment")
    @classmethod
    def strip_comment(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("comment must not be empty")
        return stripped


class CommentUpdatePayload(BaseModel):
    comment: Optional[str] = Field(default=None, min_length=1, max_length=20000)
    status: Optional[CommentStatus] = None
    resolution_note: Optional[str] = Field(default=None, max_length=4000)
    visibility: Optional[CommentVisibility] = None

    @field_validator("comment")
    @classmethod
    def strip_comment(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("comment must not be empty")
        return stripped


class ResolvePayload(BaseModel):
    resolution_note: str = Field(default="", max_length=4000)


class BatchResolvePayload(BaseModel):
    ids: list[str] = Field(default_factory=list)
    all: bool = False
    mine_only: bool = False
    resolution_note: str = Field(default="", max_length=4000)


class BatchPublishPayload(BaseModel):
    ids: list[str] = Field(default_factory=list)
    all_mine: bool = False


class TokenCreatePayload(BaseModel):
    name: str = Field(default="CLI Token", min_length=1, max_length=120)
    project_ids: Optional[list[str]] = None
    current_project_id: Optional[str] = None
    current_project_name: Optional[str] = None


class PdfPrefetchPayload(BaseModel):
    pdf_url: str = Field(..., min_length=1, max_length=2000)
    build_fingerprint: Optional[str] = Field(default=None, max_length=200)


class SnapshotLabelPayload(BaseModel):
    snapshot_id: Optional[str] = Field(default=None, max_length=120)
    label: str = Field(default="", max_length=200)
    sync_overleaf_label: bool = False

    @field_validator("label")
    @classmethod
    def clean_label(cls, value: str) -> str:
        return value.strip()


class ReplyCreatePayload(BaseModel):
    body: str = Field(..., min_length=1, max_length=10000)

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("reply body must not be empty")
        return stripped
