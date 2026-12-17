"""Visual harness: confirmation receipt breakdown (maintainer 12-18 00:00).

Route-mocks GET /orders/:id with two orders (physical w/ address + COD,
digital w/ download + card paid) and captures the confirmation page.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "e2e"))
from _serve_helpers import serve_out  # noqa: E402

from playwright.sync_api import sync_playwright  # noqa: E402

BASE = "http://127.0.0.1:4193"
SHOTS = Path("/tmp/confirm_shots")

ORDER_PHYSICAL = {
    "id": "ord-1",
    "orderNumber": "ES-2026-8455",
    "customerId": "cus-1",
    "storeId": "store-a",
    "storeName": "Atelier North",
    "storeSlug": "atelier-north",
    "storeCurrency": "USD",
    "status": "confirmed",
    "paymentMethod": "cod",
    "paymentStatus": "pending",
    "subtotalCents": 17600,
    "discountCents": 1500,
    "shippingCents": 500,
    "taxCents": 1127,
    "totalCents": 17727,
    "discountCode": "WELCOME15",
    "shippingAddress": {"label": "Home", "line1": "12 Fjord Lane", "line2": "Apt 4B", "city": "Portland", "state": "OR", "postalCode": "97201", "country": "US", "isDefault": True},
    "trackingNumber": None,
    "notes": None,
    "items": [
        {"id": "oi-1", "productId": "p1", "variantId": "v1", "title": "Merino Wool Field Jacket", "variantTitle": "Olive / M", "fulfillmentType": "physical", "quantity": 1, "unitPriceCents": 12800, "lineTotalCents": 12800, "digitalDownloadUrl": None, "serviceSlot": None, "imageUrl": None},
        {"id": "oi-2", "productId": "p2", "variantId": None, "title": "Cedar Trail Socks (3-pack)", "variantTitle": None, "fulfillmentType": "physical", "quantity": 2, "unitPriceCents": 2400, "lineTotalCents": 4800, "digitalDownloadUrl": None, "serviceSlot": None, "imageUrl": None},
    ],
    "createdAt": "2026-12-17T18:04:11.000Z",
    "updatedAt": "2026-12-17T18:04:11.000Z",
}

ORDER_DIGITAL = {
    "id": "ord-2",
    "orderNumber": "ES-2026-8456",
    "customerId": "cus-1",
    "storeId": "store-b",
    "storeName": "Peak Pixels",
    "storeSlug": "peak-pixels",
    "storeCurrency": "EUR",
    "status": "paid",
    "paymentMethod": "simulated_card",
    "paymentStatus": "paid",
    "subtotalCents": 4200,
    "discountCents": 0,
    "shippingCents": 0,
    "taxCents": 0,
    "totalCents": 4200,
    "discountCode": None,
    "shippingAddress": None,
    "trackingNumber": None,
    "notes": None,
    "items": [
        {"id": "oi-3", "productId": "p3", "variantId": None, "title": "Lightroom Preset Pack - Nordic", "variantTitle": None, "fulfillmentType": "digital", "quantity": 1, "unitPriceCents": 4200, "lineTotalCents": 4200, "digitalDownloadUrl": "/downloads/preset-pack-nordic.zip", "serviceSlot": None, "imageUrl": None},
    ],
    "createdAt": "2026-12-17T18:04:12.000Z",
    "updatedAt": "2026-12-17T18:04:12.000Z",
}


def route_orders(route):
    url = route.request.url
    if url.endswith("/orders/ord-1") or url.endswith("/orders/ord-1?"):
        body = {"ok": True, "data": {"order": ORDER_PHYSICAL, "returns": [], "statusHistory": []}}
    elif url.endswith("/orders/ord-2") or url.endswith("/orders/ord-2?"):
        body = {"ok": True, "data": {"order": ORDER_DIGITAL, "returns": [], "statusHistory": []}}
    else:
        body = {"ok": True, "data": {"order": ORDER_PHYSICAL, "returns": [], "statusHistory": []}}
    route.fulfill(status=200, content_type="application/json", body=json.dumps(body))


def route_ok(route):
    route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "data": {}}))


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    with serve_out(4193) as base, sync_playwright() as pw:
        browser = pw.chromium.launch()
        for name, viewport, mobile in (("desktop", {"width": 1440, "height": 1100}, False), ("mobile", {"width": 390, "height": 844}, True)):
            ctx = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
            pg = ctx.new_page()
            pg.route("**/api/v1/orders/*", route_orders)
            pg.route("**/api/v1/events*", route_ok)
            pg.route("**/api/v1/me*", route_ok)
            pg.goto(f"{base}/checkout/confirmation?orders=ord-1,ord-2", wait_until="networkidle")
            pg.wait_for_timeout(900)

            # receipt facts present?
            placed = pg.get_by_text("placed", exact=False).count()
            payment = pg.get_by_text("Cash on delivery", exact=False).count()
            card = pg.get_by_text("Card (simulated)", exact=False).count()
            ship_to = pg.get_by_text("Shipping to", exact=False).count()
            customer = pg.get_by_text("No address was needed", exact=False).count()
            discounts = pg.get_by_text("Discount (WELCOME15)", exact=False).count()
            summaries = pg.get_by_text("Summary", exact=False).count()
            print(f"{name}: placed={placed} cod={payment} card={card} shipTo={ship_to} noAddr={customer} discountRow={discounts} summary={summaries}")
            assert placed >= 2 and payment >= 1 and card >= 1 and ship_to >= 1 and customer >= 1 and discounts >= 1 and summaries >= 2

            pg.screenshot(path=str(SHOTS / f"01_confirmation_{name}.png"), full_page=True)
            ctx.close()
        browser.close()
    print("ALL_CHECKS_PASS")


if __name__ == "__main__":
    main()
