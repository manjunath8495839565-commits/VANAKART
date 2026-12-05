from datetime import date, datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

ProductStatus = Literal["draft", "published", "sold_out", "removed"]
ProductUnit = Literal["piece", "kg", "g", "litre", "bundle", "set"]
OrderStatus = Literal["pending_confirmation", "confirmed", "shipped", "delivered", "cancelled"]


class ProductImageOut(BaseModel):
    id: str
    original_url: str
    cleaned_url: Optional[str] = None
    bg_removal_status: str
    bg_removal_note: Optional[str] = None
    use_cleaned_as_primary: bool
    is_primary: bool
    mime_type: str
    byte_size: int


class ProductOut(BaseModel):
    id: str
    artisan_id: str
    idempotency_key: Optional[str] = None
    status: ProductStatus
    title_en: Optional[str] = None
    category: Optional[str] = None
    material: Optional[str] = None
    price_inr: Optional[float] = None
    quantity: Optional[int] = None
    unit: str = "piece"
    description_en: Optional[str] = None
    maker_story_en: Optional[str] = None
    source_language: str
    original_transcript: Optional[str] = None
    uncertain_fields: List[str] = Field(default_factory=list)
    missing_fields: List[str] = Field(default_factory=list)
    images: List[ProductImageOut] = Field(default_factory=list)
    published_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class ProductCreateDraftRequest(BaseModel):
    idempotency_key: Optional[str] = Field(default=None, max_length=64)
    title_en: Optional[str] = Field(default=None, max_length=200)
    category: Optional[str] = Field(default=None, max_length=80)
    material: Optional[str] = Field(default=None, max_length=120)
    price_inr: Optional[float] = Field(default=None, ge=0, le=1000000)
    quantity: Optional[int] = Field(default=None, ge=0, le=100000)
    unit: ProductUnit = "piece"
    description_en: Optional[str] = Field(default=None, max_length=2000)
    maker_story_en: Optional[str] = Field(default=None, max_length=2000)
    source_language: str = "en"
    original_transcript: Optional[str] = Field(default=None, max_length=2000)


class ProductUpdateRequest(BaseModel):
    title_en: Optional[str] = Field(default=None, min_length=1, max_length=200)
    category: Optional[str] = Field(default=None, max_length=80)
    material: Optional[str] = Field(default=None, max_length=120)
    price_inr: Optional[float] = Field(default=None, ge=0, le=1000000)
    quantity: Optional[int] = Field(default=None, ge=0, le=100000)
    unit: Optional[ProductUnit] = None
    description_en: Optional[str] = Field(default=None, max_length=2000)
    maker_story_en: Optional[str] = Field(default=None, max_length=2000)
    use_cleaned_as_primary: Optional[bool] = None


class PublicProductOut(BaseModel):
    id: str
    title_en: str
    category: Optional[str] = None
    material: Optional[str] = None
    price_inr: float
    quantity: int
    unit: str
    description_en: Optional[str] = None
    maker_story_en: Optional[str] = None
    artisan_display_name: str
    artisan_village: Optional[str] = None
    artisan_tribe: Optional[str] = None
    primary_image_url: Optional[str] = None
    published_at: datetime


class ShipmentOut(BaseModel):
    carrier: str
    tracking_number: Optional[str] = None
    shipped_date: Optional[date] = None
    status: str


class PaymentOut(BaseModel):
    method: str
    status: str
    amount_inr: float
    upi_reference: Optional[str] = None


class OrderOut(BaseModel):
    id: str
    order_number: str
    product_id: str
    product_title_en: Optional[str] = None
    quantity: int
    unit_price_inr: float
    total_inr: float
    status: str
    buyer_name: Optional[str] = None
    delivery_address: Optional[str] = None
    buyer_contact: Optional[str] = None
    is_demo_fixture: bool
    cancellation_reason: Optional[str] = None
    payment: Optional[PaymentOut] = None
    shipment: Optional[ShipmentOut] = None
    created_at: datetime
    updated_at: datetime


class CancelOrderRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=200)


class UpdateShipmentRequest(BaseModel):
    carrier: str = Field(default="India Post", min_length=2, max_length=64)
    tracking_number: str = Field(min_length=4, max_length=80)
    shipped_date: date


class SyncQueueItemOut(BaseModel):
    id: str
    client_idempotency_key: str
    payload_type: str
    status: str
    error_message: Optional[str] = None
    attempts: int
    resulting_product_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime
