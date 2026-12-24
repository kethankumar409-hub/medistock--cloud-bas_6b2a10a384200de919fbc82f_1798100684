"""Domain logic for stock status, expiry evaluation, KPI calculations, and alert deduplication."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Tuple
from services.dynamodb_service import StockConflictError, get_db_service
from services.sns_service import get_sns_service


def parse_iso_date(value: str) -> date | None:
    if not value:
        return None
    try:
        return datetime.strptime(value[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def evaluate_expiry(expiry_date_str: str, warning_days: int = 30) -> Tuple[str, int | None]:
    exp = parse_iso_date(expiry_date_str)
    if exp is None:
        return "UNKNOWN", None
    days_left = (exp - date.today()).days
    if days_left < 0:
        return "EXPIRED", days_left
    if days_left <= warning_days:
        return "EXPIRING_30", days_left
    if days_left <= 60:
        return "EXPIRING_60", days_left
    return "VALID", days_left


def evaluate_stock_status(quantity: int, threshold: int) -> str:
    qty = int(quantity)
    thr = int(threshold)
    if qty <= 0:
        return "OUT_OF_STOCK"
    if qty <= thr:
        return "LOW_STOCK"
    return "IN_STOCK"


def enrich_medicine(med: Dict[str, Any], warning_days: int = 30) -> Dict[str, Any]:
    item = dict(med)
    item["stock_status"] = evaluate_stock_status(item.get("quantity", 0), item.get("threshold", 0))
    expiry_status, days_left = evaluate_expiry(item.get("expiry_date", ""), warning_days)
    item["expiry_status"] = expiry_status
    item["days_to_expiry"] = days_left
    return item


def generate_medicine_id(existing: List[Dict[str, Any]]) -> str:
    nums = []
    for item in existing:
        mid = str(item.get("medicine_id", ""))
        if mid.startswith("MED-") and mid[4:].isdigit():
            nums.append(int(mid[4:]))
    next_num = max(nums, default=1000) + 1
    return f"MED-{next_num}"


def compute_dashboard_kpis() -> Dict[str, Any]:
    db = get_db_service()
    settings = db.get_settings()
    warning_days = int(settings.get("expiry_warning_days", 30))
    meds = [enrich_medicine(m, warning_days) for m in db.list_medicines()]
    users = db.list_users()
    categories = sorted({m.get("category", "Uncategorized") for m in meds if m.get("category")})

    total_stock = sum(int(m.get("quantity", 0)) for m in meds)
    low_stock = sum(1 for m in meds if m["stock_status"] == "LOW_STOCK")
    out_of_stock = sum(1 for m in meds if m["stock_status"] == "OUT_OF_STOCK")
    expiring = sum(1 for m in meds if m["expiry_status"] in ("EXPIRING_30", "EXPIRING_60"))
    expired = sum(1 for m in meds if m["expiry_status"] == "EXPIRED")

    return {
        "total_medicines": len(meds),
        "total_available_stock": total_stock,
        "low_stock": low_stock,
        "out_of_stock": out_of_stock,
        "expiring": expiring,
        "expired": expired,
        "total_categories": len(categories),
        "registered_users": len(users),
        "medicines": meds,
        "categories": categories,
    }


def adjust_medicine_stock(
    medicine_id: str,
    delta: int,
    user: Dict[str, Any],
    transaction_type: str | None = None,
) -> Dict[str, Any]:
    """Perform conditional stock adjustment, block expired issuance, log transaction, and trigger SNS alert."""
    db = get_db_service()
    sns = get_sns_service()
    current = db.get_medicine(medicine_id)
    if not current:
        raise StockConflictError("Medicine not found.")

    if delta < 0:
        exp_status, _ = evaluate_expiry(current.get("expiry_date", ""))
        if exp_status == "EXPIRED":
            raise StockConflictError(
                f"Blocked: {current['medicine_name']} (Batch {current.get('batch_number')}) is expired "
                "and cannot be issued as available stock."
            )

    prev_qty = int(current["quantity"])
    updated = db.atomic_adjust_stock(
        medicine_id=medicine_id,
        delta=delta,
        expected_updated_at=current.get("updated_at"),
    )
    new_qty = int(updated["quantity"])
    txn_type = transaction_type or ("Stock In" if delta >= 0 else "Stock Out")

    txn = {
        "transaction_id": f"TXN-{uuid.uuid4().hex[:8].upper()}",
        "medicine_id": medicine_id,
        "medicine_name": updated["medicine_name"],
        "transaction_type": txn_type,
        "quantity_changed": delta,
        "previous_quantity": prev_qty,
        "new_quantity": new_qty,
        "user_id": user.get("user_id", ""),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    db.log_transaction(txn)
    db.log_activity(
        username=user.get("full_name", user.get("email", "System")),
        action=f"{txn_type} ({delta:+d} {updated.get('unit', 'units')}) for {updated['medicine_name']}",
        user_id=user.get("user_id", ""),
    )

    alert_result = None
    threshold = int(updated.get("threshold", 0))
    if new_qty <= threshold:
        if not updated.get("alert_sent", False):
            alert_result = sns.send_low_stock_alert(updated)
            if alert_result.get("sent"):
                db.set_alert_sent(medicine_id, True)
                updated["alert_sent"] = True
    else:
        # Reset alert_sent flag once stock recovers above threshold so future drops trigger alerts
        if updated.get("alert_sent", False):
            db.set_alert_sent(medicine_id, False)
            updated["alert_sent"] = False

    return {"medicine": enrich_medicine(updated), "transaction": txn, "alert": alert_result}
