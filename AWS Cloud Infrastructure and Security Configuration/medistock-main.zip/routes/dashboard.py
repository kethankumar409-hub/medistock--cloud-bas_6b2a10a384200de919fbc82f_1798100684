"""Dashboard KPIs, analytics endpoints, and AWS Cloud Status route."""
from __future__ import annotations

import platform
from collections import defaultdict
from datetime import datetime, timezone
from flask import Blueprint, jsonify, render_template
from config import Config
from routes.auth import login_required
from services.dynamodb_service import get_db_service
from services.inventory_service import compute_dashboard_kpis
from services.sns_service import get_sns_service

dashboard_bp = Blueprint("dashboard", __name__)


@dashboard_bp.route("/dashboard")
@login_required
def dashboard_home():
    db = get_db_service()
    summary = compute_dashboard_kpis()
    meds = summary["medicines"]
    txns = db.list_transactions()[:8]

    low_alerts = [m for m in meds if m["stock_status"] in ("LOW_STOCK", "OUT_OF_STOCK")]
    expiry_alerts = [m for m in meds if m["expiry_status"] in ("EXPIRED", "EXPIRING_30", "EXPIRING_60")]

    # Build monthly stock movement chart data
    monthly_in = defaultdict(int)
    monthly_out = defaultdict(int)
    for t in db.list_transactions():
        month_label = str(t.get("timestamp", ""))[:7] or datetime.now(timezone.utc).strftime("%Y-%m")
        chg = int(t.get("quantity_changed", 0))
        if chg >= 0:
            monthly_in[month_label] += chg
        else:
            monthly_out[month_label] += abs(chg)
    months = sorted(set(monthly_in.keys()) | set(monthly_out.keys()))[-6:] or [
        datetime.now(timezone.utc).strftime("%Y-%m")
    ]

    stock_dist = {
        "In Stock": sum(1 for m in meds if m["stock_status"] == "IN_STOCK"),
        "Low Stock": summary["low_stock"],
        "Out of Stock": summary["out_of_stock"],
    }

    return render_template(
        "dashboard.html",
        kpis=summary,
        low_alerts=low_alerts[:6],
        expiry_alerts=expiry_alerts[:6],
        recent_txns=txns,
        stock_dist=stock_dist,
        chart_months=months,
        chart_in=[monthly_in[m] for m in months],
        chart_out=[monthly_out[m] for m in months],
    )


@dashboard_bp.route("/api/dashboard/metrics")
@login_required
def dashboard_metrics_api():
    summary = compute_dashboard_kpis()
    summary.pop("medicines", None)
    return jsonify(summary)


@dashboard_bp.route("/aws-status")
@login_required
def aws_status():
    db_health = get_db_service().check_health()
    sns_health = get_sns_service().check_health()
    status = {
        "mode": "mock" if Config.USE_MOCK_DB else "aws",
        "ec2": {
            "connected": not Config.USE_MOCK_DB,
            "instance_host": platform.node(),
            "region": Config.AWS_REGION,
            "auth_mode": "IAM Instance Role (no hardcoded keys)" if not Config.USE_MOCK_DB else "Local Mock Preview",
        },
        "dynamodb": db_health,
        "sns": sns_health,
    }
    return render_template("aws_status.html", status=status, error_code=None, error_message=None)
