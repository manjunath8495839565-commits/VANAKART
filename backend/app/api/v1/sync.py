import json
import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session as DBSession

from app.api.deps import get_current_artisan
from app.api.v1.media import _read_upload_bounded
from app.api.v1.products import serialize_product
from app.core.config import get_settings
from app.db.database import get_db
from app.db.models import Artisan, Product, ProductImage, SyncQueueItem
from app.schemas.domain import ProductOut, SyncQueueItemOut
from app.services.image_service import process_and_save_product_image
from app.services.voice_service import SUPPORTED_LANGUAGES, transcribe_and_extract

logger = logging.getLogger("vanakart.sync")
router = APIRouter(prefix="/sync", tags=["Offline Synchronization"])


@router.get("/queue", response_model=List[SyncQueueItemOut])
def list_sync_history(
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    rows = (
        db.query(SyncQueueItem)
        .filter(SyncQueueItem.artisan_id == artisan.id)
        .order_by(SyncQueueItem.updated_at.desc())
        .limit(50)
        .all()
    )
    return [
        SyncQueueItemOut(
            id=r.id,
            client_idempotency_key=r.client_idempotency_key,
            payload_type=r.payload_type,
            status=r.status,
            error_message=r.error_message,
            attempts=r.attempts,
            resulting_product_id=r.resulting_product_id,
            created_at=r.created_at,
            updated_at=r.updated_at,
        )
        for r in rows
    ]


@router.post("/capture", response_model=ProductOut)
async def sync_offline_capture(
    idempotency_key: str = Form(..., min_length=8, max_length=64),
    source_language: str = Form(default="en"),
    title_en: Optional[str] = Form(default=None),
    category: Optional[str] = Form(default=None),
    price_inr: Optional[float] = Form(default=None),
    quantity: Optional[int] = Form(default=None),
    unit: str = Form(default="piece"),
    image: Optional[UploadFile] = File(default=None),
    audio: Optional[UploadFile] = File(default=None),
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    if source_language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "UNSUPPORTED_LANGUAGE", "message": "Unsupported language."},
        )

    # Idempotency check: prevent duplicate product listings across retries
    existing_product = (
        db.query(Product)
        .filter(
            Product.artisan_id == artisan.id,
            Product.idempotency_key == idempotency_key,
        )
        .first()
    )
    if existing_product:
        return serialize_product(existing_product)

    sync_row = (
        db.query(SyncQueueItem)
        .filter(SyncQueueItem.client_idempotency_key == idempotency_key)
        .first()
    )
    if sync_row and sync_row.artisan_id != artisan.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Idempotency key conflict.")

    if not sync_row:
        sync_row = SyncQueueItem(
            artisan_id=artisan.id,
            client_idempotency_key=idempotency_key,
            payload_type="product_capture",
            status="syncing",
            attempts=1,
        )
        db.add(sync_row)
    else:
        sync_row.status = "syncing"
        sync_row.attempts += 1
        sync_row.error_message = None
    db.commit()

    settings = get_settings()
    try:
        product = Product(
            artisan_id=artisan.id,
            idempotency_key=idempotency_key,
            status="draft",
            title_en=title_en.strip() if title_en else None,
            category=category.strip() if category else None,
            price_inr=price_inr,
            quantity=quantity,
            unit=unit if unit in {"piece", "kg", "g", "litre", "bundle", "set"} else "piece",
            source_language=source_language,
        )
        db.add(product)
        db.flush()

        synced_image_abs_path = None
        if image is not None:
            img_bytes = await _read_upload_bounded(image, settings.max_image_bytes, "Image")
            processed = await process_and_save_product_image(img_bytes)
            synced_image_abs_path = settings.storage_path / processed.original_rel_path
            db.add(
                ProductImage(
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
            )

        if audio is not None:
            audio_bytes = await _read_upload_bounded(audio, settings.max_audio_bytes, "Voice recording")
            extracted = transcribe_and_extract(audio_bytes, source_language, image_path=synced_image_abs_path)
            product.original_transcript = extracted.original_transcript
            product.title_en = product.title_en or extracted.title_en
            product.category = product.category or extracted.category
            product.material = extracted.material
            if product.price_inr is None and extracted.price_inr is not None:
                product.price_inr = extracted.price_inr
            if product.quantity is None and extracted.quantity is not None:
                product.quantity = extracted.quantity
            product.unit = extracted.unit
            product.description_en = extracted.description_en or extracted.english_translation
            product.maker_story_en = extracted.maker_story_en
            product.ai_uncertain_fields_json = json.dumps(extracted.uncertain_fields)

        sync_row.status = "synced"
        sync_row.resulting_product_id = product.id
        db.commit()
        db.refresh(product)
        return serialize_product(product)
    except Exception as exc:
        db.rollback()
        failed_row = (
            db.query(SyncQueueItem)
            .filter(SyncQueueItem.client_idempotency_key == idempotency_key)
            .first()
        )
        if failed_row:
            failed_row.status = "failed"
            failed_row.error_message = str(exc)[:300]
            db.commit()
        if isinstance(exc, HTTPException):
            raise
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "SYNC_FAILED", "message": str(exc)},
        ) from exc
