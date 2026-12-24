"""Medicine inventory CRUD, stock monitoring, expiry tracking, alerts, and categories routes."""
from __future__ import annotations

from datetime import datetime, timezone
from math import ceil
from flask import Blueprint, flash, redirect, render_template, request, session, url_for
from config import Config
from routes.auth import login_required, verify_csrf
from services.dynamodb_service import StockConflictError, get_db_service
from services.inventory_service import (
    adjust_medicine_stock,
    enrich_medicine,
    generate_medicine_id,
)
from services.sns_service import get_sns_service

inventory_bp = Blueprint("inventory", __name__)


def _parse_int(value: str, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


@inventory_bp.route("/inventory")
@login_required
def inventory_list():
    db = get_db_service()
    settings = db.get_settings()
    warning_days = int(settings.get("expiry_warning_days", 30))

    search = request.args.get("q", "").strip().lower()
    category = request.args.get("category", "").strip()
    sort_by = request.args.get("sort", "medicine_name")
    page = max(1, _parse_int(request.args.get("page", "1"), 1))
    per_page = 10

    meds = [enrich_medicine(m, warning_days) for m in db.list_medicines()]
    if search:
        meds = [
            m
            for m in meds
            if search in m.get("medicine_name", "").lower()
            or search in m.get("medicine_id", "").lower()
            or search in m.get("batch_number", "").lower()
            or search in m.get("manufacturer", "").lower()
        ]
    if category:
        meds = [m for m in meds if m.get("category") == category]

    sort_key_map = {
        "medicine_name": lambda x: x.get("medicine_name", "").lower(),
        "quantity": lambda x: int(x.get("quantity", 0)),
        "expiry_date": lambda x: x.get("expiry_date", "9999-12-31"),
        "updated_at": lambda x: x.get("updated_at", ""),
    }
    meds.sort(key=sort_key_map.get(sort_by, sort_key_map["medicine_name"]))

    total = len(meds)
    total_pages = max(1, ceil(total / per_page))
    page = min(page, total_pages)
    items = meds[(page - 1) * per_page : page * per_page]

    return render_template(
        "inventory.html",
        medicines=items,
        total=total,
        page=page,
        total_pages=total_pages,
        search=search,
        selected_category=category,
        sort_by=sort_by,
    )


@inventory_bp.route("/inventory/add", methods=["GET", "POST"])
@login_required
def add_medicine():
    db = get_db_service()
    settings = db.get_settings()
    default_threshold = int(settings.get("default_threshold", Config.DEFAULT_LOW_STOCK_THRESHOLD))

    if request.method == "POST":
        if not verify_csrf():
            flash("Invalid session token.", "danger")
            return redirect(url_for("inventory.add_medicine"))

        med_id = request.form.get("medicine_id", "").strip() or generate_medicine_id(db.list_medicines())
        name = request.form.get("medicine_name", "").strip()
        batch = request.form.get("batch_number", "").strip()
        category = request.form.get("category", "").strip()
        quantity = _parse_int(request.form.get("quantity", "0"), -1)
        threshold = _parse_int(request.form.get("threshold", str(default_threshold)), -1)
        expiry_date = request.form.get("expiry_date", "").strip()

        if not all([name, batch, category, expiry_date]) or quantity < 0 or threshold < 0:
            flash("Please complete all required fields with valid non-negative quantities.", "danger")
            return render_template("add_medicine.html", medicine=request.form, default_threshold=default_threshold), 400

        item = {
            "medicine_id": med_id,
            "medicine_name": name,
            "batch_number": batch,
            "category": category,
            "manufacturer": request.form.get("manufacturer", "").strip(),
            "quantity": quantity,
            "unit": request.form.get("unit", "Tablets").strip(),
            "threshold": threshold,
            "manufacturing_date": request.form.get("manufacturing_date", "").strip(),
            "expiry_date": expiry_date,
            "supplier_name": request.form.get("supplier_name", "").strip(),
            "supplier_contact": request.form.get("supplier_contact", "").strip(),
            "description": request.form.get("description", "").strip(),
            "alert_sent": False,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        try:
            db.put_medicine(item, prevent_overwrite=True)
        except StockConflictError as exc:
            flash(str(exc), "danger")
            return render_template("add_medicine.html", medicine=request.form, default_threshold=default_threshold), 409

        user = session["user"]
        db.log_activity(user["full_name"], f"Added medicine {name} ({med_id})", user["user_id"])

        if quantity <= threshold:
            res = get_sns_service().send_low_stock_alert(item)
            if res.get("sent"):
                db.set_alert_sent(med_id, True)
                flash(f"Added {name}. Low-stock SNS alert dispatched.", "warning")
            else:
                flash(f"Added {name} (below threshold).", "warning")
        else:
            flash(f"Added {name} ({med_id}) to inventory.", "success")
        return redirect(url_for("inventory.inventory_list"))

    return render_template("add_medicine.html", medicine=None, default_threshold=default_threshold)


@inventory_bp.route("/inventory/<medicine_id>/edit", methods=["GET", "POST"])
@login_required
def edit_medicine(medicine_id: str):
    db = get_db_service()
    existing = db.get_medicine(medicine_id)
    if not existing:
        flash("Medicine not found.", "danger")
        return redirect(url_for("inventory.inventory_list"))

    if request.method == "POST":
        if not verify_csrf():
            flash("Invalid session token.", "danger")
            return redirect(url_for("inventory.inventory_list"))

        updated = dict(existing)
        updated.update(
            {
                "medicine_name": request.form.get("medicine_name", existing["medicine_name"]).strip(),
                "batch_number": request.form.get("batch_number", existing["batch_number"]).strip(),
                "category": request.form.get("category", existing["category"]).strip(),
                "manufacturer": request.form.get("manufacturer", "").strip(),
                "unit": request.form.get("unit", existing.get("unit", "Tablets")).strip(),
                "threshold": max(0, _parse_int(request.form.get("threshold", str(existing["threshold"])), existing["threshold"])),
                "manufacturing_date": request.form.get("manufacturing_date", "").strip(),
                "expiry_date": request.form.get("expiry_date", existing["expiry_date"]).strip(),
                "supplier_name": request.form.get("supplier_name", "").strip(),
                "supplier_contact": request.form.get("supplier_contact", "").strip(),
                "description": request.form.get("description", "").strip(),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        )
        db.put_medicine(updated)
        user = session["user"]
        db.log_activity(user["full_name"], f"Updated medicine {updated['medicine_name']} ({medicine_id})", user["user_id"])
        flash(f"Updated {updated['medicine_name']}.", "success")
        return redirect(url_for("inventory.inventory_list"))

    return render_template("add_medicine.html", medicine=existing, default_threshold=existing.get("threshold", 25))


@inventory_bp.route("/inventory/<medicine_id>/adjust", methods=["POST"])
@login_required
def adjust_stock(medicine_id: str):
    if not verify_csrf():
        flash("Invalid session token.", "danger")
        return redirect(request.referrer or url_for("inventory.inventory_list"))

    direction = request.form.get("direction", "in")
    amount = _parse_int(request.form.get("amount", "0"), 0)
    if amount <= 0:
        flash("Quantity adjustment must be a positive integer.", "danger")
        return redirect(request.referrer or url_for("inventory.stock_monitoring"))

    delta = amount if direction == "in" else -amount
    try:
        result = adjust_medicine_stock(medicine_id, delta, session["user"])
        msg = f"Updated stock for {result['medicine']['medicine_name']} to {result['medicine']['quantity']}."
        if result.get("alert") and result["alert"].get("sent"):
            msg += " Automated low-stock SNS alert sent."
        flash(msg, "success")
    except StockConflictError as exc:
        flash(str(exc), "danger")

    return redirect(request.referrer or url_for("inventory.stock_monitoring"))


@inventory_bp.route("/inventory/<medicine_id>/delete", methods=["POST"])
@login_required
def delete_medicine(medicine_id: str):
    if not verify_csrf():
        flash("Invalid session token.", "danger")
        return redirect(url_for("inventory.inventory_list"))

    db = get_db_service()
    existing = db.get_medicine(medicine_id)
    if existing:
        db.delete_medicine(medicine_id)
        user = session["user"]
        db.log_activity(user["full_name"], f"Deleted medicine {existing['medicine_name']} ({medicine_id})", user["user_id"])
        flash(f"Removed {existing['medicine_name']} from inventory.", "info")
    return redirect(url_for("inventory.inventory_list"))


@inventory_bp.route("/stock-monitoring")
@login_required
def stock_monitoring():
    db = get_db_service()
    warning_days = int(db.get_settings().get("expiry_warning_days", 30))
    meds = [enrich_medicine(m, warning_days) for m in db.list_medicines()]
    meds.sort(key=lambda x: (0 if x["stock_status"] == "OUT_OF_STOCK" else 1 if x["stock_status"] == "LOW_STOCK" else 2, x["quantity"]))
    return render_template("stock_monitoring.html", medicines=meds)


@inventory_bp.route("/expiry-management")
@login_required
def expiry_management():
    db = get_db_service()
    warning_days = int(db.get_settings().get("expiry_warning_days", 30))
    meds = [enrich_medicine(m, warning_days) for m in db.list_medicines()]
    expired = [m for m in meds if m["expiry_status"] == "EXPIRED"]
    exp_30 = [m for m in meds if m["expiry_status"] == "EXPIRING_30"]
    exp_60 = [m for m in meds if m["expiry_status"] == "EXPIRING_60"]
    valid = [m for m in meds if m["expiry_status"] == "VALID"]
    return render_template(
        "expiry_management.html",
        expired=expired,
        exp_30=exp_30,
        exp_60=exp_60,
        valid=valid,
        warning_days=warning_days,
    )


@inventory_bp.route("/alerts")
@login_required
def low_stock_alerts():
    db = get_db_service()
    warning_days = int(db.get_settings().get("expiry_warning_days", 30))
    meds = [enrich_medicine(m, warning_days) for m in db.list_medicines()]
    alerts = [m for m in meds if m["stock_status"] in ("LOW_STOCK", "OUT_OF_STOCK")]
    return render_template("alerts.html", alerts=alerts, topic_name=Config.SNS_TOPIC_NAME)


@inventory_bp.route("/alerts/<medicine_id>/notify", methods=["POST"])
@login_required
def trigger_manual_alert(medicine_id: str):
    if not verify_csrf():
        flash("Invalid session token.", "danger")
        return redirect(url_for("inventory.low_stock_alerts"))
    db = get_db_service()
    med = db.get_medicine(medicine_id)
    if not med:
        flash("Medicine not found.", "danger")
        return redirect(url_for("inventory.low_stock_alerts"))

    res = get_sns_service().send_low_stock_alert(med)
    if res.get("sent"):
        db.set_alert_sent(medicine_id, True)
        user = session["user"]
        db.log_activity(user["full_name"], f"Dispatched SNS alert for {med['medicine_name']}", user["user_id"])
        flash(f"SNS alert sent for {med['medicine_name']}.", "success")
    else:
        flash(f"SNS alert failed: {res.get('error', 'Unknown error')}", "danger")
    return redirect(url_for("inventory.low_stock_alerts"))


@inventory_bp.route("/categories")
@login_required
def categories_view():
    db = get_db_service()
    meds = [enrich_medicine(m) for m in db.list_medicines()]
    summary = {}
    for m in meds:
        cat = m.get("category", "Uncategorized")
        entry = summary.setdefault(cat, {"name": cat, "count": 0, "total_qty": 0, "low_count": 0})
        entry["count"] += 1
        entry["total_qty"] += int(m.get("quantity", 0))
        if m["stock_status"] in ("LOW_STOCK", "OUT_OF_STOCK"):
            entry["low_count"] += 1
    return render_template("inventory.html", medicines=meds, categories_summary=list(summary.values()), is_categories_page=True, total=len(meds), page=1, total_pages=1, search="", selected_category="", sort_by="medicine_name")
