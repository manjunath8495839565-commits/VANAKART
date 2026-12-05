import io
import json
import logging
from pathlib import Path

import edge_tts
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DBSession

from app.api.deps import get_current_artisan
from app.api.v1.products import _get_owned_product, serialize_product
from app.core.config import get_settings
from app.db.database import get_db
from app.db.models import Artisan, ProductImage
from app.schemas.domain import ProductOut
from app.services.image_service import process_and_save_product_image
from app.services.voice_service import SUPPORTED_LANGUAGES, transcribe_and_extract

logger = logging.getLogger("vanakart.media")
router = APIRouter(tags=["Media & AI Pipeline"])

TTS_VOICES = {
    "en": "en-IN-NeerjaNeural",
    "kn": "kn-IN-SapnaNeural",
    "hi": "hi-IN-SwaraNeural",
    "ml": "ml-IN-SobhanaNeural",
    "te": "te-IN-ShrutiNeural",
}


class SpeakSummaryRequest(BaseModel):
    language: str = Field(default="en")
    text: str = Field(min_length=1, max_length=500)


async def _read_upload_bounded(upload: UploadFile, max_bytes: int, label: str) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(256 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail={
                    "code": "FILE_TOO_LARGE",
                    "message": f"{label} exceeds maximum allowed size ({max_bytes // (1024 * 1024)} MB).",
                },
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.post("/products/{product_id}/image", response_model=ProductOut)
async def upload_product_image(
    product_id: str,
    image: UploadFile = File(...),
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    settings = get_settings()
    product = _get_owned_product(db, artisan.id, product_id)
    if product.status == "removed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "PRODUCT_REMOVED", "message": "Cannot modify a removed product."},
        )

    raw_bytes = await _read_upload_bounded(image, settings.max_image_bytes, "Image")
    try:
        processed = await process_and_save_product_image(raw_bytes)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_IMAGE", "message": str(exc)},
        ) from exc

    # Demote previous primary images
    for existing_img in product.images:
        existing_img.is_primary = False

    db_img = ProductImage(
        product_id=product.id,
        original_path=processed.original_rel_path,
        cleaned_path=processed.cleaned_rel_path,
        bg_removal_status=processed.bg_removal_status,
        bg_removal_note=processed.bg_removal_note,
        use_cleaned_as_primary=processed.cleaned_rel_path is not None,
        is_primary=True,
        mime_type=processed.mime_type,
        byte_size=processed.byte_size,
    )
    db.add(db_img)
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.post("/products/{product_id}/voice-draft", response_model=ProductOut)
async def process_product_voice(
    product_id: str,
    audio: UploadFile = File(...),
    source_language: str = Form(default="en"),
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    settings = get_settings()
    if source_language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "UNSUPPORTED_LANGUAGE", "message": "Selected language is not supported."},
        )

    product = _get_owned_product(db, artisan.id, product_id)
    raw_bytes = await _read_upload_bounded(audio, settings.max_audio_bytes, "Voice recording")

    primary_img = next((img for img in product.images if img.is_primary), None) or (
        product.images[0] if product.images else None
    )
    image_abs_path = (
        settings.storage_path / primary_img.original_path
        if primary_img and primary_img.original_path
        else None
    )

    try:
        extracted = transcribe_and_extract(raw_bytes, source_language, image_path=image_abs_path)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "VOICE_PROCESSING_FAILED", "message": str(exc)},
        ) from exc
    except RuntimeError as exc:
        if "GROQ_API_KEY_MISSING" in str(exc):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={
                    "code": "AI_SERVICE_UNCONFIGURED",
                    "message": "Voice AI service is not configured on the server.",
                },
            ) from exc
        raise
    except Exception as exc:
        logger.warning("Groq voice pipeline error: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "AI_UPSTREAM_ERROR",
                "message": "Voice AI service could not process the recording right now. Please retry.",
            },
        ) from exc

    product.source_language = extracted.source_language
    product.original_transcript = extracted.original_transcript
    product.title_en = extracted.title_en or product.title_en
    product.category = extracted.category or product.category
    product.material = extracted.material
    if extracted.price_inr is not None:
        product.price_inr = extracted.price_inr
    if extracted.quantity is not None:
        product.quantity = extracted.quantity
    product.unit = extracted.unit
    product.description_en = extracted.description_en or extracted.english_translation
    product.maker_story_en = extracted.maker_story_en
    product.ai_uncertain_fields_json = json.dumps(extracted.uncertain_fields)

    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.get("/media/files/{folder}/{filename}")
def serve_media_file(folder: str, filename: str):
    if folder not in {"originals", "cleaned"}:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    safe_name = Path(filename).name
    if safe_name != filename or ".." in filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid filename")

    settings = get_settings()
    file_path = (settings.storage_path / folder / safe_name).resolve()
    root_path = (settings.storage_path / folder).resolve()
    if not str(file_path).startswith(str(root_path)) or not file_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")

    return FileResponse(
        path=str(file_path),
        media_type="image/jpeg",
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=86400"},
    )


@router.post("/voice/speak-summary")
async def speak_dynamic_summary(
    payload: SpeakSummaryRequest,
    _artisan: Artisan = Depends(get_current_artisan),
):
    if payload.language not in TTS_VOICES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported language")
    try:
        comm = edge_tts.Communicate(text=payload.text.strip(), voice=TTS_VOICES[payload.language])
        buf = io.BytesIO()
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                buf.write(chunk["data"])
        audio_bytes = buf.getvalue()
        if not audio_bytes:
            raise RuntimeError("Empty TTS output")
        return StreamingResponse(io.BytesIO(audio_bytes), media_type="audio/mpeg")
    except Exception as exc:
        logger.warning("Dynamic TTS summary unavailable: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "TTS_UNAVAILABLE", "message": "Dynamic speech audio unavailable."},
        ) from exc
