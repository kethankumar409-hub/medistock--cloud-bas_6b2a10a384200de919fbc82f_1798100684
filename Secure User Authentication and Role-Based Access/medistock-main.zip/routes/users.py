"""Admin user management, activity logs, and application settings routes."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from flask import Blueprint, flash, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash
from routes.auth import admin_required, login_required, verify_csrf
from services.dynamodb_service import StockConflictError, get_db_service

users_bp = Blueprint("users", __name__)


@users_bp.route("/users")
@admin_required
def users_list():
    users = get_db_service().list_users()
    users.sort(key=lambda u: u.get("full_name", "").lower())
    return render_template("users.html", users=users)


@users_bp.route("/users/add", methods=["POST"])
@admin_required
def add_user():
    if not verify_csrf():
        flash("Invalid session token.", "danger")
        return redirect(url_for("users.users_list"))

    full_name = request.form.get("full_name", "").strip()
    email = request.form.get("email", "").strip().lower()
    mobile = request.form.get("mobile", "").strip()
    password = request.form.get("password", "")
    role = request.form.get("role", "Pharmacy Staff")
    if role not in ("Admin", "Pharmacy Staff"):
        role = "Pharmacy Staff"

    if not all([full_name, email, password]) or len(password) < 8:
        flash("Name, email, and an 8+ character password are required.", "danger")
        return redirect(url_for("users.users_list"))

    db = get_db_service()
    if db.get_user_by_email(email):
        flash("User email already exists.", "danger")
        return redirect(url_for("users.users_list"))

    new_user = {
        "user_id": f"USR-{uuid.uuid4().hex[:6].upper()}",
        "full_name": full_name,
        "email": email,
        "mobile": mobile,
        "password_hash": generate_password_hash(password),
        "role": role,
        "status": "Active",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        db.create_user(new_user)
    except StockConflictError as exc:
        flash(str(exc), "danger")
        return redirect(url_for("users.users_list"))

    actor = session["user"]
    db.log_activity(actor["full_name"], f"Added user {full_name} ({role})", actor["user_id"])
    flash(f"Added user {full_name}.", "success")
    return redirect(url_for("users.users_list"))


@users_bp.route("/users/<user_id>/update", methods=["POST"])
@admin_required
def update_user(user_id: str):
    if not verify_csrf():
        flash("Invalid session token.", "danger")
        return redirect(url_for("users.users_list"))

    role = request.form.get("role", "Pharmacy Staff")
    status = request.form.get("status", "Active")
    if role not in ("Admin", "Pharmacy Staff"):
        role = "Pharmacy Staff"
    if status not in ("Active", "Inactive"):
        status = "Active"

    db = get_db_service()
    updated = db.update_user(user_id, {"role": role, "status": status})
    if updated:
        actor = session["user"]
        db.log_activity(actor["full_name"], f"Updated {updated['full_name']} ({role}, {status})", actor["user_id"])
        flash(f"Updated {updated['full_name']}.", "success")
    return redirect(url_for("users.users_list"))


@users_bp.route("/users/<user_id>/delete", methods=["POST"])
@admin_required
def delete_user(user_id: str):
    if not verify_csrf():
        flash("Invalid session token.", "danger")
        return redirect(url_for("users.users_list"))

    actor = session["user"]
    if user_id == actor["user_id"]:
        flash("You cannot delete your own active account.", "danger")
        return redirect(url_for("users.users_list"))

    db = get_db_service()
    target = db.get_user(user_id)
    if target:
        db.delete_user(user_id)
        db.log_activity(actor["full_name"], f"Deleted user {target['full_name']}", actor["user_id"])
        flash(f"Deleted user {target['full_name']}.", "info")
    return redirect(url_for("users.users_list"))


@users_bp.route("/activity-logs")
@login_required
def activity_logs():
    logs = get_db_service().list_logs()
    return render_template("activity_logs.html", logs=logs)


@users_bp.route("/settings", methods=["GET", "POST"])
@login_required
def settings_page():
    db = get_db_service()
    user = session["user"]

    if request.method == "POST":
        if not verify_csrf():
            flash("Invalid session token.", "danger")
            return redirect(url_for("users.settings_page"))

        action = request.form.get("action", "system")
        if action == "system":
            if user.get("role") != "Admin":
                flash("Only administrators can modify global hospital settings.", "danger")
                return redirect(url_for("users.settings_page"))
            try:
                threshold = max(1, int(request.form.get("default_threshold", "25")))
                expiry_days = max(7, int(request.form.get("expiry_warning_days", "30")))
            except ValueError:
                flash("Thresholds must be numeric values.", "danger")
                return redirect(url_for("users.settings_page"))

            db.save_settings(
                {
                    "hospital_name": request.form.get("hospital_name", "").strip(),
                    "notification_email": request.form.get("notification_email", "").strip(),
                    "default_threshold": threshold,
                    "expiry_warning_days": expiry_days,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            )
            db.log_activity(user["full_name"], "Updated system inventory settings", user["user_id"])
            flash("Settings saved.", "success")
        elif action == "profile":
            current_pw = request.form.get("current_password", "")
            new_pw = request.form.get("new_password", "")
            full_name = request.form.get("full_name", user["full_name"]).strip()
            mobile = request.form.get("mobile", user.get("mobile", "")).strip()
            record = db.get_user(user["user_id"])
            updates = {"full_name": full_name, "mobile": mobile}
            if new_pw:
                if len(new_pw) < 8:
                    flash("New password must be at least 8 characters.", "danger")
                    return redirect(url_for("users.settings_page"))
                if record and record.get("password_hash") and not check_password_hash(record["password_hash"], current_pw):
                    flash("Current password is incorrect.", "danger")
                    return redirect(url_for("users.settings_page"))
                updates["password_hash"] = generate_password_hash(new_pw)
            db.update_user(user["user_id"], updates)
            session["user"] = {**user, "full_name": full_name, "mobile": mobile}
            db.log_activity(full_name, "Updated profile settings", user["user_id"])
            flash("Profile updated.", "success")

        return redirect(url_for("users.settings_page"))

    return render_template("settings.html", settings=db.get_settings())
