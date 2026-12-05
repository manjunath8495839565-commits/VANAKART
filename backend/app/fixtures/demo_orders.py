import json
import secrets
from datetime import datetime, timezone
from typing import List

from sqlalchemy.orm import Session as DBSession

from app.core.crypto import encrypt_pii
from app.db.models import Artisan, Buyer, Order, Payment, Product, Shipment, User


def create_demo_orders_for_artisan(db: DBSession, artisan: Artisan) -> List[Order]:
    """
    Create clearly labelled development/demonstration order fixtures (`is_demo_fixture=True`)
    for testing the Artisan Orders fulfillment UI while the Buyer Module is not yet built.
    """
    existing = (
        db.query(Order)
        .filter(Order.artisan_id == artisan.id, Order.is_demo_fixture.is_(True))
        .all()
    )
    if existing:
        return existing

    # Use artisan's own product if present, otherwise create a clearly labelled demo draft product
    product = (
        db.query(Product)
        .filter(Product.artisan_id == artisan.id, Product.status != "removed")
        .first()
    )
    if not product:
        product = Product(
            artisan_id=artisan.id,
            status="published",
            title_en="[DEMO] Handwoven Bamboo Basket",
            category="Bamboo & Cane",
            material="Natural Bamboo",
            price_inr=450,
            quantity=5,
            unit="piece",
            description_en="Development test fixture product for Artisan Order testing.",
            source_language=artisan.user.preferred_language,
            published_at=datetime.now(timezone.utc),
        )
        db.add(product)
        db.flush()

    demo_buyer_user = User(
        role="buyer",
        display_name="[DEMO] Meera Nair",
        preferred_language="en",
        is_active=True,
    )
    db.add(demo_buyer_user)
    db.flush()

    demo_buyer = Buyer(
        user_id=demo_buyer_user.id,
        full_name="[DEMO] Meera Nair",
        phone_encrypted=encrypt_pii("9000000001"),
        default_address_encrypted=encrypt_pii("12 MG Road, Indiranagar, Bengaluru 560038"),
    )
    db.add(demo_buyer)
    db.flush()

    unit_price = float(product.price_inr or 450)
    suffix = secrets.token_hex(2).upper()

    o1 = Order(
        order_number=f"DEMO-{suffix}-01",
        product_id=product.id,
        artisan_id=artisan.id,
        buyer_id=demo_buyer.id,
        quantity=2,
        unit_price_inr=unit_price,
        total_inr=unit_price * 2,
        status="pending_confirmation",
        delivery_contact_encrypted=encrypt_pii(
            json.dumps(
                {
                    "buyer_name": "[DEMO] Meera Nair",
                    "phone": "9000000001 (Demo Fixture)",
                    "address": "12 MG Road, Indiranagar, Bengaluru 560038",
                }
            )
        ),
        is_demo_fixture=True,
    )
    db.add(o1)
    db.flush()
    db.add(
        Payment(
            order_id=o1.id,
            method="upi",
            status="pending_verification",
            amount_inr=o1.total_inr,
            upi_reference="DEMO-UPI-REF-001",
            is_demo_fixture=True,
        )
    )
    db.add(Shipment(order_id=o1.id, carrier="India Post", status="pending"))

    o2 = Order(
        order_number=f"DEMO-{suffix}-02",
        product_id=product.id,
        artisan_id=artisan.id,
        buyer_id=demo_buyer.id,
        quantity=1,
        unit_price_inr=unit_price,
        total_inr=unit_price,
        status="confirmed",
        delivery_contact_encrypted=encrypt_pii(
            json.dumps(
                {
                    "buyer_name": "[DEMO] Karthik Rao",
                    "phone": "9000000002 (Demo Fixture)",
                    "address": "44 Beach Road, Kozhikode 673001",
                }
            )
        ),
        is_demo_fixture=True,
    )
    db.add(o2)
    db.flush()
    db.add(
        Payment(
            order_id=o2.id,
            method="cod",
            status="pending",
            amount_inr=o2.total_inr,
            is_demo_fixture=True,
        )
    )
    db.add(Shipment(order_id=o2.id, carrier="India Post", status="pending"))

    db.commit()
    return [o1, o2]
