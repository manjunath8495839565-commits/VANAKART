import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session as DBSession

from app.api.deps import get_current_artisan
from app.core.crypto import decrypt_pii
from app.db.database import get_db
from app.db.models import Artisan, Order, Shipment
from app.fixtures.demo_orders import create_demo_orders_for_artisan
from app.schemas.domain import (
    CancelOrderRequest,
    OrderOut,
    PaymentOut,
    ShipmentOut,
    UpdateShipmentRequest,
)

router = APIRouter(prefix="/orders", tags=["Artisan Orders"])


def _serialize_order(order: Order) -> OrderOut:
    # Reveal buyer contact/delivery info only when order requires fulfillment (confirmed/shipped)
    buyer_name = None
    delivery_address = None
    buyer_contact = None
    if order.status in ("confirmed", "shipped", "delivered") and order.delivery_contact_encrypted:
        raw = decrypt_pii(order.delivery_contact_encrypted)
        if raw:
            try:
                parsed = json.loads(raw)
                buyer_name = parsed.get("buyer_name")
                delivery_address = parsed.get("address")
                buyer_contact = parsed.get("phone")
            except Exception:
                pass
    elif order.delivery_contact_encrypted:
        raw = decrypt_pii(order.delivery_contact_encrypted)
        if raw:
            try:
                buyer_name = json.loads(raw).get("buyer_name")
            except Exception:
                pass

    return OrderOut(
        id=order.id,
        order_number=order.order_number,
        product_id=order.product_id,
        product_title_en=order.product.title_en if order.product else None,
        quantity=order.quantity,
        unit_price_inr=float(order.unit_price_inr),
        total_inr=float(order.total_inr),
        status=order.status,
        buyer_name=buyer_name,
        delivery_address=delivery_address,
        buyer_contact=buyer_contact,
        is_demo_fixture=order.is_demo_fixture,
        cancellation_reason=order.cancellation_reason,
        payment=(
            PaymentOut(
                method=order.payment.method,
                status=order.payment.status,
                amount_inr=float(order.payment.amount_inr),
                upi_reference=order.payment.upi_reference,
            )
            if order.payment
            else None
        ),
        shipment=(
            ShipmentOut(
                carrier=order.shipment.carrier,
                tracking_number=order.shipment.tracking_number,
                shipped_date=order.shipment.shipped_date,
                status=order.shipment.status,
            )
            if order.shipment
            else None
        ),
        created_at=order.created_at,
        updated_at=order.updated_at,
    )


def _get_owned_order(db: DBSession, artisan_id: str, order_id: str) -> Order:
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ORDER_NOT_FOUND", "message": "Order not found."},
        )
    if order.artisan_id != artisan_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "You cannot access another artisan's order."},
        )
    return order


@router.get("", response_model=List[OrderOut])
def list_my_orders(
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    rows = (
        db.query(Order)
        .filter(Order.artisan_id == artisan.id)
        .order_by(Order.created_at.desc())
        .all()
    )
    return [_serialize_order(o) for o in rows]


@router.post("/demo-seed", response_model=List[OrderOut])
def seed_demo_orders(
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    rows = create_demo_orders_for_artisan(db, artisan)
    return [_serialize_order(o) for o in rows]


@router.get("/{order_id}", response_model=OrderOut)
def get_my_order(
    order_id: str,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    return _serialize_order(_get_owned_order(db, artisan.id, order_id))


@router.post("/{order_id}/confirm", response_model=OrderOut)
def confirm_order(
    order_id: str,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    order = _get_owned_order(db, artisan.id, order_id)
    if order.status != "pending_confirmation":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_ORDER_TRANSITION", "message": "Only pending orders can be confirmed."},
        )
    order.status = "confirmed"
    db.commit()
    db.refresh(order)
    return _serialize_order(order)


@router.post("/{order_id}/cancel", response_model=OrderOut)
def cancel_order(
    order_id: str,
    payload: CancelOrderRequest,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    order = _get_owned_order(db, artisan.id, order_id)
    if order.status in ("shipped", "delivered", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_ORDER_TRANSITION", "message": "This order can no longer be cancelled."},
        )
    order.status = "cancelled"
    order.cancellation_reason = payload.reason.strip() if payload.reason else "Cancelled by artisan"
    db.commit()
    db.refresh(order)
    return _serialize_order(order)


@router.patch("/{order_id}/shipment", response_model=OrderOut)
def update_order_shipment(
    order_id: str,
    payload: UpdateShipmentRequest,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    order = _get_owned_order(db, artisan.id, order_id)
    if order.status not in ("confirmed", "shipped"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "ORDER_NOT_CONFIRMED", "message": "Confirm the order before adding shipping details."},
        )
    if not order.shipment:
        order.shipment = Shipment(order_id=order.id)
    order.shipment.carrier = payload.carrier.strip()
    order.shipment.tracking_number = payload.tracking_number.strip()
    order.shipment.shipped_date = payload.shipped_date
    order.shipment.status = "dispatched"
    order.status = "shipped"
    db.commit()
    db.refresh(order)
    return _serialize_order(order)
