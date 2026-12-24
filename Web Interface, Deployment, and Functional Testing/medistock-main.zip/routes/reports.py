"""Reports, analytics filters, printable view, and CSV export routes."""
from __future__ import annotations

import csv
import io
from flask import Blueprint, Response, render_template, request
from routes.auth import login_required
from services.dynamodb_service import get_db_service
from services.inventory_service import enrich_medicine

reports_bp = Blueprint("reports", __name__)


def _gather_report_rows(report_type: str, date_from: str, date_to: str):
    db = get_db_service()
    warning_days = int(db.get_settings().get("expiry_warning_days", 30))
    meds = [enrich_medicine(m, warning_days) for m in db.list_medicines()]

    if report_type == "low_stock":
        rows = [m for m in meds if m["stock_status"] in ("LOW_STOCK", "OUT_OF_STOCK")]
    elif report_type == "expired":
        rows = [m for m in meds if m["expiry_status"] == "EXPIRED"]
    elif report_type == "near_expiry":
        rows = [m for m in meds if m["expiry_status"] in ("EXPIRING_30", "EXPIRING_60")]
    elif report_type in ("transactions", "monthly"):
        txns = db.list_transactions()
        if date_from:
            txns = [t for t in txns if str(t.get("timestamp", ""))[:10] >= date_from]
        if date_to:
            txns = [t for t in txns if str(t.get("timestamp", ""))[:10] <= date_to]
        return txns
    else:
        rows = meds

    if date_from:
        rows = [m for m in rows if str(m.get("expiry_date", "")) >= date_from]
    if date_to:
        rows = [m for m in rows if str(m.get("expiry_date", "")) <= date_to]
    return rows


@reports_bp.route("/reports")
@login_required
def reports_home():
    report_type = request.args.get("type", "inventory")
    date_from = request.args.get("from", "").strip()
    date_to = request.args.get("to", "").strip()
    rows = _gather_report_rows(report_type, date_from, date_to)
    return render_template(
        "reports.html",
        report_type=report_type,
        date_from=date_from,
        date_to=date_to,
        rows=rows,
    )


@reports_bp.route("/reports/export.csv")
@login_required
def export_csv():
    report_type = request.args.get("type", "inventory")
    date_from = request.args.get("from", "").strip()
    date_to = request.args.get("to", "").strip()
    rows = _gather_report_rows(report_type, date_from, date_to)

    output = io.StringIO()
    writer = csv.writer(output)
    if report_type in ("transactions", "monthly"):
        writer.writerow(["Transaction ID", "Medicine ID", "Type", "Quantity Changed", "Previous", "New", "User ID", "Timestamp"])
        for t in rows:
            writer.writerow([
                t.get("transaction_id", ""),
                t.get("medicine_id", ""),
                t.get("transaction_type", ""),
                t.get("quantity_changed", 0),
                t.get("previous_quantity", 0),
                t.get("new_quantity", 0),
                t.get("user_id", ""),
                t.get("timestamp", ""),
            ])
    else:
        writer.writerow(["Medicine ID", "Medicine Name", "Batch", "Category", "Quantity", "Unit", "Threshold", "Stock Status", "Expiry Date", "Expiry Status"])
        for m in rows:
            writer.writerow([
                m.get("medicine_id", ""),
                m.get("medicine_name", ""),
                m.get("batch_number", ""),
                m.get("category", ""),
                m.get("quantity", 0),
                m.get("unit", ""),
                m.get("threshold", 0),
                m.get("stock_status", ""),
                m.get("expiry_date", ""),
                m.get("expiry_status", ""),
            ])

    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": f'attachment; filename="medistock_{report_type}_report.csv"'},
    )
