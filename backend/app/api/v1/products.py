import json
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session as DBSession

from app.api.deps import get_current_artisan
from app.db.database import get_db
from app.db.models import Artisan, Product, ProductImage
from app.schemas.domain import (
    ProductCreateDraftRequest,
    ProductImageOut,
    ProductOut,
    ProductUpdateRequest,
    PublicProductOut,
)

router = APIRouter(prefix="/products", tags=["Products"])
public_router = APIRouter(prefix="/public", tags=["Public Storefront Read API"])


def _image_url(path_val: Optional[str]) -> Optional[str]:
    if not path_val:
        return None
    return f"/api/v1/media/files/{path_val}"


def serialize_product(product: Product) -> ProductOut:
    uncertain: List[str] = []
    if product.ai_uncertain_fields_json:
        try:
            parsed = json.loads(product.ai_uncertain_fields_json)
            if isinstance(parsed, list):
                uncertain = [str(x) for x in parsed]
        except Exception:
            uncertain = []

    missing: List[str] = []
    if product.price_inr is None:
        missing.append("price_inr")
    if product.quantity is None:
        missing.append("quantity")
    if not product.title_en:
        missing.append("title_en")

    images_out = [
        ProductImageOut(
            id=img.id,
            original_url=_image_url(img.original_path) or "",
            cleaned_url=_image_url(img.cleaned_path),
            bg_removal_status=img.bg_removal_status,
            bg_removal_note=img.bg_removal_note,
            use_cleaned_as_primary=img.use_cleaned_as_primary,
            is_primary=img.is_primary,
            mime_type=img.mime_type,
            byte_size=img.byte_size,
        )
        for img in product.images
    ]

    return ProductOut(
        id=product.id,
        artisan_id=product.artisan_id,
        idempotency_key=product.idempotency_key,
        status=product.status,  # type: ignore[arg-type]
        title_en=product.title_en,
        category=product.category,
        material=product.material,
        price_inr=float(product.price_inr) if product.price_inr is not None else None,
        quantity=product.quantity,
        unit=product.unit,
        description_en=product.description_en,
        maker_story_en=product.maker_story_en,
        source_language=product.source_language,
        original_transcript=product.original_transcript,
        uncertain_fields=uncertain,
        missing_fields=missing,
        images=images_out,
        published_at=product.published_at,
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


def _get_owned_product(db: DBSession, artisan_id: str, product_id: str) -> Product:
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "PRODUCT_NOT_FOUND", "message": "Product not found."},
        )
    if product.artisan_id != artisan_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "You cannot access another artisan's product."},
        )
    return product


@router.get("", response_model=List[ProductOut])
def list_my_products(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    include_removed: bool = False,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    q = db.query(Product).filter(Product.artisan_id == artisan.id)
    if status_filter:
        q = q.filter(Product.status == status_filter)
    elif not include_removed:
        q = q.filter(Product.status != "removed")
    rows = q.order_by(Product.updated_at.desc()).all()
    return [serialize_product(p) for p in rows]


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_draft_product(
    payload: ProductCreateDraftRequest,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    if payload.idempotency_key:
        existing = (
            db.query(Product)
            .filter(
                Product.artisan_id == artisan.id,
                Product.idempotency_key == payload.idempotency_key,
            )
            .first()
        )
        if existing:
            return serialize_product(existing)

    product = Product(
        artisan_id=artisan.id,
        idempotency_key=payload.idempotency_key,
        status="draft",
        title_en=payload.title_en.strip() if payload.title_en else None,
        category=payload.category.strip() if payload.category else None,
        material=payload.material.strip() if payload.material else None,
        price_inr=payload.price_inr,
        quantity=payload.quantity,
        unit=payload.unit,
        description_en=payload.description_en.strip() if payload.description_en else None,
        maker_story_en=payload.maker_story_en.strip() if payload.maker_story_en else None,
        source_language=payload.source_language,
        original_transcript=payload.original_transcript,
    )
    db.add(product)
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.get("/{product_id}", response_model=ProductOut)
def get_my_product(
    product_id: str,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    product = _get_owned_product(db, artisan.id, product_id)
    return serialize_product(product)


@router.patch("/{product_id}", response_model=ProductOut)
def update_my_product(
    product_id: str,
    payload: ProductUpdateRequest,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    product = _get_owned_product(db, artisan.id, product_id)
    if product.status == "removed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "PRODUCT_REMOVED", "message": "Removed listings cannot be edited."},
        )

    fields = payload.model_fields_set
    if "title_en" in fields:
        product.title_en = payload.title_en.strip() if payload.title_en else None
    if "category" in fields:
        product.category = payload.category.strip() if payload.category else None
    if "material" in fields:
        product.material = payload.material.strip() if payload.material else None
    if "price_inr" in fields:
        product.price_inr = payload.price_inr
    if "quantity" in fields:
        product.quantity = payload.quantity
    if "unit" in fields and payload.unit is not None:
        product.unit = payload.unit
    if "description_en" in fields:
        product.description_en = payload.description_en.strip() if payload.description_en else None
    if "maker_story_en" in fields:
        product.maker_story_en = payload.maker_story_en.strip() if payload.maker_story_en else None
    if "use_cleaned_as_primary" in fields and payload.use_cleaned_as_primary is not None:
        for img in product.images:
            if img.is_primary:
                img.use_cleaned_as_primary = payload.use_cleaned_as_primary

    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.post("/{product_id}/publish", response_model=ProductOut)
def publish_my_product(
    product_id: str,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    product = _get_owned_product(db, artisan.id, product_id)
    if product.status == "removed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "PRODUCT_REMOVED", "message": "Removed listings cannot be published."},
        )
    if not product.title_en or not product.title_en.strip():
        product.title_en = "Handcrafted Tribal Product"
    if product.price_inr is None or float(product.price_inr) <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "MISSING_PRICE", "message": "Please enter a valid price in INR before publishing."},
        )
    if product.quantity is None or product.quantity < 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "MISSING_QUANTITY", "message": "Please enter available quantity (at least 1) before publishing."},
        )

    product.status = "published"
    if not product.published_at:
        product.published_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.post("/{product_id}/sold-out", response_model=ProductOut)
def mark_sold_out(
    product_id: str,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    product = _get_owned_product(db, artisan.id, product_id)
    if product.status == "removed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "PRODUCT_REMOVED", "message": "Removed listings cannot be marked sold out."},
        )
    product.status = "sold_out"
    product.quantity = 0
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@router.delete("/{product_id}", response_model=ProductOut)
def remove_my_product(
    product_id: str,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    product = _get_owned_product(db, artisan.id, product_id)
    product.status = "removed"
    db.commit()
    db.refresh(product)
    return serialize_product(product)


@public_router.get("/products", response_model=List[PublicProductOut])
def list_public_products(db: DBSession = Depends(get_db)):
    rows = (
        db.query(Product)
        .filter(Product.status == "published", Product.quantity > 0)
        .order_by(Product.published_at.desc())
        .limit(100)
        .all()
    )
    out: List[PublicProductOut] = []
    for p in rows:
        primary_img: Optional[ProductImage] = next((i for i in p.images if i.is_primary), None) or (
            p.images[0] if p.images else None
        )
        img_url = None
        if primary_img:
            chosen = (
                primary_img.cleaned_path
                if primary_img.use_cleaned_as_primary and primary_img.cleaned_path
                else primary_img.original_path
            )
            img_url = _image_url(chosen)
        out.append(
            PublicProductOut(
                id=p.id,
                title_en=p.title_en or "Handcrafted Product",
                category=p.category,
                material=p.material,
                price_inr=float(p.price_inr or 0),
                quantity=p.quantity or 0,
                unit=p.unit,
                description_en=p.description_en,
                maker_story_en=p.maker_story_en,
                artisan_display_name=p.artisan.user.display_name,
                artisan_village=p.artisan.village,
                artisan_tribe=p.artisan.community_tribe,
                primary_image_url=img_url,
                published_at=p.published_at or p.created_at,
            )
        )
    return out
