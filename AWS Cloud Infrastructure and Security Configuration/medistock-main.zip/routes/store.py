"""Customer storefront ('Buy Medicines') and order management routes."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal
from flask import Blueprint, abort, flash, redirect, render_template, request, session, url_for
from routes.auth import login_required, verify_csrf
from services.dynamodb_service import StockConflictError, get_db_service
from services.inventory_service import adjust_medicine_stock, enrich_medicine

store_bp = Blueprint("store", __name__)

ALLOWED_STATUSES = (
    "Confirmed",
    "Packed",
    "Ready for Pickup",
    "Out for Delivery",
    "Delivered",
    "Cancelled",
)

DEFAULT_STATUS_NOTES = {
    "Confirmed": "Order received and inventory reserved.",
    "Packed": "Pharmacist verified and packed medicines.",
    "Ready for Pickup": "Ready for collection at the pharmacy pickup counter.",
    "Out for Delivery": "Dispatched with the pharmacy delivery courier.",
    "Delivered": "Order handed over to the customer.",
    "Cancelled": "Order cancelled and reserved stock restored to inventory.",
}


def _default_eta(status: str, fulfillment_type: str) -> str:
    if status == "Cancelled":
        return "Cancelled"
    if status == "Delivered":
        return "Completed"
    if status == "Ready for Pickup":
        return "Ready now at Counter B"
    if status == "Out for Delivery":
        return "Arriving today"
    if status == "Packed":
        return "Ready within 1 hour" if fulfillment_type == "Pickup" else "Dispatching shortly"
    return "Ready in 2–4 hours" if fulfillment_type == "Pickup" else "Estimated delivery: 1–2 business days"


def _build_tracking_event(status: str, note: str, actor: str, timestamp: str) -> dict:
    return {
        "status": status,
        "note": (note or DEFAULT_STATUS_NOTES.get(status, "")).strip(),
        "updated_by": actor,
        "timestamp": timestamp,
    }


def _restock_order(order: dict, actor: dict) -> None:
    for item in order.get("items", []):
        adjust_medicine_stock(item["medicine_id"], int(item["quantity"]), actor, transaction_type="Stock In")


@store_bp.route("/store")
@login_required
def store_catalog():
    db = get_db_service()
    warning_days = int(db.get_settings().get("expiry_warning_days", 30))
    q = request.args.get("q", "").strip().lower()
    category = request.args.get("category", "").strip()

    meds = [
        enrich_medicine(m, warning_days)
        for m in db.list_medicines()
    ]
    meds = [m for m in meds if m["expiry_status"] != "EXPIRED" and int(m.get("quantity", 0)) > 0]
    if q:
        meds = [
            m for m in meds
            if q in m.get("medicine_name", "").lower()
            or q in m.get("category", "").lower()
            or q in m.get("manufacturer", "").lower()
        ]
    if category:
        meds = [m for m in meds if m.get("category") == category]
    meds.sort(key=lambda x: x.get("medicine_name", "").lower())

    return render_template("store.html", medicines=meds, search=q, selected_category=category)


@store_bp.route("/store/order", methods=["POST"])
@login_required
def place_order():
    if not verify_csrf():
        flash("Invalid session token.", "danger")
        return redirect(url_for("store.store_catalog"))

    db = get_db_service()
    user = session["user"]
    med_id = request.form.get("medicine_id", "").strip()
    try:
        qty = int(request.form.get("quantity", "0"))
    except ValueError:
        qty = 0

    fulfillment = request.form.get("fulfillment_type", "Pickup")
    if fulfillment not in ("Pickup", "Delivery"):
        fulfillment = "Pickup"
    address = request.form.get("delivery_address", "").strip()
    phone = request.form.get("customer_phone", user.get("mobile", "")).strip()
    notes = request.form.get("notes", "").strip()

    if not med_id or qty <= 0:
        flash("Select a medicine and positive quantity.", "danger")
        return redirect(url_for("store.store_catalog"))
    if fulfillment == "Delivery" and not address:
        flash("Delivery address is required for home delivery.", "danger")
        return redirect(url_for("store.store_catalog"))

    med = db.get_medicine(med_id)
    if not med:
        flash("Medicine not found.", "danger")
        return redirect(url_for("store.store_catalog"))

    # Always compute price server-side from the authoritative inventory record
    unit_price = Decimal(str(med.get("unit_price", 1.00)))
    line_total = (unit_price * qty).quantize(Decimal("0.01"))
    order_id = f"ORD-{uuid.uuid4().hex[:6].upper()}"

    try:
        adjust_medicine_stock(med_id, -qty, user, transaction_type="Stock Out")
    except StockConflictError as exc:
        flash(str(exc), "danger")
        return redirect(url_for("store.store_catalog"))

    now_iso = datetime.now(timezone.utc).isoformat()
    order = {
        "order_id": order_id,
        "customer_id": user["user_id"],
        "customer_name": user["full_name"],
        "customer_email": user["email"],
        "customer_phone": phone,
        "fulfillment_type": fulfillment,
        "delivery_address": address if fulfillment == "Delivery" else "Pharmacy Counter Pickup",
        "notes": notes,
        "items": [
            {
                "medicine_id": med["medicine_id"],
                "medicine_name": med["medicine_name"],
                "batch_number": med.get("batch_number", ""),
                "unit": med.get("unit", "Units"),
                "unit_price": float(unit_price),
                "quantity": qty,
                "line_total": float(line_total),
            }
        ],
        "total_amount": float(line_total),
        "status": "Confirmed",
        "estimated_ready": _default_eta("Confirmed", fulfillment),
        "tracking_history": [
            _build_tracking_event("Confirmed", "", user["full_name"], now_iso),
        ],
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    db.create_order(order)
    db.log_activity(user["full_name"], f"Placed order {order_id} (${line_total:.2f})", user["user_id"])
    flash(f"Order {order_id} confirmed (${line_total:.2f}).", "success")
    return redirect(url_for("store.track_order", order_id=order_id))


@store_bp.route("/orders")
@login_required
def orders_list():
    db = get_db_service()
    user = session["user"]
    is_staff = user.get("role") in ("Admin", "Pharmacy Staff")
    all_orders = db.list_orders(None if is_staff else user["user_id"])

    stats = {
        "total": len(all_orders),
        "in_progress": sum(
            1 for o in all_orders if o.get("status") in ("Confirmed", "Packed", "Ready for Pickup", "Out for Delivery")
        ),
        "completed": sum(1 for o in all_orders if o.get("status") == "Delivered"),
        "spend": sum(float(o.get("total_amount", 0)) for o in all_orders if o.get("status") != "Cancelled"),
    }

    q = request.args.get("q", "").strip().lower()
    status_filter = request.args.get("status", "").strip()
    orders = all_orders
    if status_filter and status_filter in ALLOWED_STATUSES:
        orders = [o for o in orders if o.get("status") == status_filter]
    if q:
        orders = [
            o for o in orders
            if q in o.get("order_id", "").lower()
            or q in o.get("customer_name", "").lower()
            or any(q in i.get("medicine_name", "").lower() for i in o.get("items", []))
        ]

    return render_template(
        "orders.html",
        orders=orders,
        stats=stats,
        statuses=ALLOWED_STATUSES,
        search=q,
        status_filter=status_filter,
        is_staff=is_staff,
    )


@store_bp.route("/orders/track")
@login_required
def track_order():
    db = get_db_service()
    user = session["user"]
    is_staff = user.get("role") in ("Admin", "Pharmacy Staff")
    recent_orders = db.list_orders(None if is_staff else user["user_id"])[:8]

    query_id = request.args.get("order_id", "").strip().upper()
    tracked_order = None
    lookup_error = ""

    if query_id:
        candidate = next((o for o in db.list_orders(None if is_staff else user["user_id"]) if o.get("order_id", "").upper() == query_id), None)
        if candidate:
            tracked_order = candidate
        else:
            lookup_error = f"Order {query_id} was not found in your account."

    steps = []
    current_step_idx = -1
    timeline = []
    if tracked_order:
        if tracked_order.get("fulfillment_type") == "Delivery":
            steps = ["Confirmed", "Packed", "Out for Delivery", "Delivered"]
        else:
            steps = ["Confirmed", "Packed", "Ready for Pickup", "Delivered"]
        st = tracked_order.get("status", "Confirmed")
        current_step_idx = steps.index(st) if st in steps else -1
        history = tracked_order.get("tracking_history") or [
            _build_tracking_event(st, "", "MediStock System", tracked_order.get("updated_at", ""))
        ]
        timeline = list(reversed(history))

    return render_template(
        "track_order.html",
        order=tracked_order,
        query_id=query_id,
        lookup_error=lookup_error,
        recent_orders=recent_orders,
        steps=steps,
        current_step_idx=current_step_idx,
        timeline=timeline,
        statuses=ALLOWED_STATUSES,
        is_staff=is_staff,
    )


@store_bp.route("/orders/<order_id>/cancel", methods=["POST"])
@login_required
def cancel_order(order_id: str):
    return_to = request.form.get("return_to", "orders")
    target = url_for("store.track_order", order_id=order_id) if return_to == "track" else url_for("store.orders_list")

    if not verify_csrf():
        flash("Invalid session token.", "danger")
        return redirect(target)

    db = get_db_service()
    user = session["user"]
    is_staff = user.get("role") in ("Admin", "Pharmacy Staff")
    order = db.get_order(order_id)
    if not order or (not is_staff and order.get("customer_id") != user["user_id"]):
        flash("Order not found.", "danger")
        return redirect(url_for("store.orders_list"))

    if order.get("status") == "Cancelled":
        flash("Order is already cancelled.", "info")
        return redirect(target)
    if not is_staff and order.get("status") != "Confirmed":
        flash("Only Confirmed orders can be cancelled online. Contact the pharmacy for assistance.", "danger")
        return redirect(target)

    now_iso = datetime.now(timezone.utc).isoformat()
    note = request.form.get("note", "").strip()
    history = list(order.get("tracking_history") or [])
    history.append(_build_tracking_event("Cancelled", note, user["full_name"], now_iso))

    db.update_order_status(order_id, "Cancelled", estimated_ready="Cancelled", tracking_history=history)
    _restock_order(order, user)
    db.log_activity(user["full_name"], f"Cancelled order {order_id}", user["user_id"])
    flash(f"Order {order_id} cancelled and stock restored.", "success")
    return redirect(target)


@store_bp.route("/orders/<order_id>/status", methods=["POST"])
@login_required
def update_status(order_id: str):
    return_to = request.form.get("return_to", "orders")
    target = url_for("store.track_order", order_id=order_id) if return_to == "track" else url_for("store.orders_list")

    if not verify_csrf():
        flash("Invalid session token.", "danger")
        return redirect(target)

    user = session["user"]
    if user.get("role") not in ("Admin", "Pharmacy Staff"):
        abort(403)

    next_status = request.form.get("status", "")
    if next_status not in ALLOWED_STATUSES:
        flash("Invalid order status.", "danger")
        return redirect(target)

    db = get_db_service()
    order = db.get_order(order_id)
    if not order:
        flash("Order not found.", "danger")
        return redirect(target)

    prev_status = order.get("status")
    if prev_status == "Cancelled" and next_status != "Cancelled":
        flash("Cancelled orders cannot be reopened.", "danger")
        return redirect(target)

    now_iso = datetime.now(timezone.utc).isoformat()
    note = request.form.get("note", "").strip()
    history = list(order.get("tracking_history") or [])
    history.append(_build_tracking_event(next_status, note, user["full_name"], now_iso))
    eta = _default_eta(next_status, order.get("fulfillment_type", "Pickup"))

    db.update_order_status(order_id, next_status, estimated_ready=eta, tracking_history=history)
    if next_status == "Cancelled" and prev_status != "Cancelled":
        _restock_order(order, user)

    db.log_activity(user["full_name"], f"Updated order {order_id} to {next_status}", user["user_id"])
    flash(f"Order {order_id} marked as {next_status}.", "success")
    return redirect(target)
