import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="artisan", index=True)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    preferred_language: Mapped[str] = mapped_column(String(8), nullable=False, default="en")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    artisan: Mapped[Optional["Artisan"]] = relationship(
        "Artisan", back_populates="user", uselist=False, foreign_keys="Artisan.user_id"
    )
    buyer: Mapped[Optional["Buyer"]] = relationship("Buyer", back_populates="user", uselist=False)


class Artisan(Base):
    __tablename__ = "artisans"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    artisan_code: Mapped[str] = mapped_column(String(6), nullable=False, unique=True, index=True)
    pin_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    recovery_code_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    failed_pin_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    locked_until: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    community_tribe: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    village: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    whatsapp_encrypted: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    upi_encrypted: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    coordinator_user_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    user: Mapped["User"] = relationship("User", back_populates="artisan", foreign_keys=[user_id])
    sessions: Mapped[list["Session"]] = relationship("Session", back_populates="artisan", cascade="all, delete-orphan")
    products: Mapped[list["Product"]] = relationship("Product", back_populates="artisan", cascade="all, delete-orphan")
    sync_items: Mapped[list["SyncQueueItem"]] = relationship(
        "SyncQueueItem", back_populates="artisan", cascade="all, delete-orphan"
    )
    orders: Mapped[list["Order"]] = relationship("Order", back_populates="artisan")


class Session(Base):
    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    artisan_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("artisans.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    artisan: Mapped["Artisan"] = relationship("Artisan", back_populates="sessions")


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("price_inr IS NULL OR price_inr >= 0", name="ck_products_price_nonneg"),
        CheckConstraint("quantity IS NULL OR quantity >= 0", name="ck_products_qty_nonneg"),
        Index("ix_products_artisan_status", "artisan_id", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    artisan_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("artisans.id", ondelete="CASCADE"), nullable=False, index=True
    )
    idempotency_key: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, unique=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="draft", index=True)

    title_en: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    category: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    material: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    price_inr: Mapped[Optional[float]] = mapped_column(Numeric(10, 2), nullable=True)
    quantity: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    unit: Mapped[str] = mapped_column(String(24), nullable=False, default="piece")
    description_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    maker_story_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    source_language: Mapped[str] = mapped_column(String(8), nullable=False, default="en")
    original_transcript: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ai_uncertain_fields_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    artisan: Mapped["Artisan"] = relationship("Artisan", back_populates="products")
    images: Mapped[list["ProductImage"]] = relationship(
        "ProductImage", back_populates="product", cascade="all, delete-orphan"
    )
    orders: Mapped[list["Order"]] = relationship("Order", back_populates="product")


class ProductImage(Base):
    __tablename__ = "product_images"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    product_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True
    )
    original_path: Mapped[str] = mapped_column(String(255), nullable=False)
    cleaned_path: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    bg_removal_status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending")
    bg_removal_note: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    use_cleaned_as_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    mime_type: Mapped[str] = mapped_column(String(64), nullable=False)
    byte_size: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    product: Mapped["Product"] = relationship("Product", back_populates="images")


class SyncQueueItem(Base):
    __tablename__ = "sync_queue"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    artisan_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("artisans.id", ondelete="CASCADE"), nullable=False, index=True
    )
    client_idempotency_key: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    payload_type: Mapped[str] = mapped_column(String(32), nullable=False, default="product_capture")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending_sync", index=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    resulting_product_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("products.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    artisan: Mapped["Artisan"] = relationship("Artisan", back_populates="sync_items")


class Buyer(Base):
    __tablename__ = "buyers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, unique=True
    )
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone_encrypted: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    default_address_encrypted: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    user: Mapped[Optional["User"]] = relationship("User", back_populates="buyer")
    orders: Mapped[list["Order"]] = relationship("Order", back_populates="buyer")


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_orders_qty_positive"),
        Index("ix_orders_artisan_status", "artisan_id", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_number: Mapped[str] = mapped_column(String(32), nullable=False, unique=True, index=True)
    product_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("products.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    artisan_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("artisans.id", ondelete="CASCADE"), nullable=False, index=True
    )
    buyer_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("buyers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price_inr: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False)
    total_inr: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending_confirmation")
    delivery_contact_encrypted: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_demo_fixture: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    cancellation_reason: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    product: Mapped["Product"] = relationship("Product", back_populates="orders")
    artisan: Mapped["Artisan"] = relationship("Artisan", back_populates="orders")
    buyer: Mapped[Optional["Buyer"]] = relationship("Buyer", back_populates="orders")
    payment: Mapped[Optional["Payment"]] = relationship(
        "Payment", back_populates="order", uselist=False, cascade="all, delete-orphan"
    )
    shipment: Mapped[Optional["Shipment"]] = relationship(
        "Shipment", back_populates="order", uselist=False, cascade="all, delete-orphan"
    )


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    method: Mapped[str] = mapped_column(String(24), nullable=False, default="upi")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    amount_inr: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False)
    upi_reference: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    is_demo_fixture: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    order: Mapped["Order"] = relationship("Order", back_populates="payment")


class Shipment(Base):
    __tablename__ = "shipments"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    carrier: Mapped[str] = mapped_column(String(64), nullable=False, default="India Post")
    tracking_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    shipped_date: Mapped[Optional[datetime]] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    order: Mapped["Order"] = relationship("Order", back_populates="shipment")
