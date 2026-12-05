import asyncio
import io
import logging
import threading
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple

from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import get_settings

logger = logging.getLogger("vanakart.image")

# Protect against image decompression bombs
Image.MAX_IMAGE_PIXELS = 25_000_000

ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}
_REMBG_LOCK = threading.Lock()
_REMBG_SESSION = None
_REMBG_SEMAPHORE = asyncio.Semaphore(1)


@dataclass
class ProcessedImageResult:
    original_rel_path: str
    cleaned_rel_path: Optional[str]
    bg_removal_status: str  # succeeded | failed | skipped
    bg_removal_note: Optional[str]
    mime_type: str
    byte_size: int


def _sniff_image_bytes(raw_bytes: bytes) -> Image.Image:
    if not raw_bytes:
        raise ValueError("Empty image upload.")
    if raw_bytes.lstrip()[:20].lower().startswith((b"<svg", b"<?xml")):
        raise ValueError("SVG images are not allowed for security reasons.")
    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            probe.verify()
        img = Image.open(io.BytesIO(raw_bytes))
        img.load()
    except (UnidentifiedImageError, Exception) as exc:
        raise ValueError("Invalid or corrupted image file. Please capture a JPEG, PNG, or WebP photo.") from exc

    if img.format not in ALLOWED_PIL_FORMATS:
        raise ValueError("Unsupported image format. Please use JPEG, PNG, or WebP.")
    return img


def _normalize_original_image(img: Image.Image, dest_path: Path) -> int:
    # Apply EXIF orientation then drop all EXIF/GPS metadata by converting cleanly
    oriented = ImageOps.exif_transpose(img)
    rgb = oriented.convert("RGB")
    rgb.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    rgb.save(dest_path, format="JPEG", quality=88, optimize=True)
    return dest_path.stat().st_size


def _get_rembg_session(model_name: str):
    global _REMBG_SESSION
    with _REMBG_LOCK:
        if _REMBG_SESSION is None:
            from rembg import new_session

            _REMBG_SESSION = new_session(model_name)
        return _REMBG_SESSION


def _run_rembg_sync(original_path: Path, cleaned_path: Path, model_name: str) -> None:
    from rembg import remove

    with Image.open(original_path) as src:
        work_img = src.convert("RGBA")
        work_img.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        work_img.save(buf, format="PNG")
        session = _get_rembg_session(model_name)
        output_bytes = remove(buf.getvalue(), session=session)

    with Image.open(io.BytesIO(output_bytes)) as fg:
        fg_rgba = fg.convert("RGBA")
        # Composite onto a clean warm-ivory studio canvas for clear preview contrast
        bg = Image.new("RGBA", fg_rgba.size, (255, 253, 248, 255))
        composited = Image.alpha_composite(bg, fg_rgba).convert("RGB")
        cleaned_path.parent.mkdir(parents=True, exist_ok=True)
        composited.save(cleaned_path, format="JPEG", quality=90, optimize=True)


async def process_and_save_product_image(raw_bytes: bytes) -> ProcessedImageResult:
    settings = get_settings()
    if len(raw_bytes) > settings.max_image_bytes:
        raise ValueError(
            f"Image is too large ({len(raw_bytes) // 1024} KB). Maximum allowed is {settings.max_image_bytes // (1024 * 1024)} MB."
        )

    img = _sniff_image_bytes(raw_bytes)
    file_id = str(uuid.uuid4())
    orig_rel = f"originals/{file_id}.jpg"
    orig_abs = settings.storage_path / orig_rel
    saved_bytes = _normalize_original_image(img, orig_abs)

    if not settings.rembg_enabled:
        return ProcessedImageResult(
            original_rel_path=orig_rel,
            cleaned_rel_path=None,
            bg_removal_status="skipped",
            bg_removal_note="Background removal is disabled; original photo preserved.",
            mime_type="image/jpeg",
            byte_size=saved_bytes,
        )

    cleaned_rel = f"cleaned/{file_id}.jpg"
    cleaned_abs = settings.storage_path / cleaned_rel

    try:
        async with _REMBG_SEMAPHORE:
            await asyncio.wait_for(
                asyncio.to_thread(_run_rembg_sync, orig_abs, cleaned_abs, settings.rembg_model),
                timeout=settings.rembg_timeout_seconds,
            )
        return ProcessedImageResult(
            original_rel_path=orig_rel,
            cleaned_rel_path=cleaned_rel,
            bg_removal_status="succeeded",
            bg_removal_note=f"Background cleaned locally ({settings.rembg_model}). Original preserved.",
            mime_type="image/jpeg",
            byte_size=saved_bytes,
        )
    except Exception as exc:
        logger.warning("Background removal fallback triggered: %s", type(exc).__name__)
        if cleaned_abs.exists():
            cleaned_abs.unlink(missing_ok=True)
        return ProcessedImageResult(
            original_rel_path=orig_rel,
            cleaned_rel_path=None,
            bg_removal_status="failed",
            bg_removal_note="Background cleanup could not complete; original photo retained safely.",
            mime_type="image/jpeg",
            byte_size=saved_bytes,
        )
