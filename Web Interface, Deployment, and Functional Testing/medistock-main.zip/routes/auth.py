"""Authentication, session management, CSRF helper, and RBAC decorators."""
from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from functools import wraps
from flask import (
    Blueprint,
    abort,
    flash,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from werkzeug.security import check_password_hash, generate_password_hash
from config import Config
from services.dynamodb_service import StockConflictError, get_db_service

auth_bp = Blueprint("auth", __name__)


def verify_csrf() -> bool:
    token = request.form.get("csrf_token") or request.headers.get("X-CSRF-Token", "")
    expected = session.get("_csrf_token", "")
    return bool(expected and token and secrets.compare_digest(token, expected))


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get("user"):
            flash("Please sign in to access MediStock.", "warning")
            return redirect(url_for("auth.login"))
        return view(*args, **kwargs)

    return wrapped


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        user = session.get("user")
        if not user:
            flash("Please sign in to continue.", "warning")
            return redirect(url_for("auth.login"))
        if user.get("role") != "Admin":
            abort(403)
        return view(*args, **kwargs)

    return wrapped


def _public_user(user: dict) -> dict:
    return {
        "user_id": user["user_id"],
        "full_name": user["full_name"],
        "email": user["email"],
        "mobile": user.get("mobile", ""),
        "role": user.get("role", "Pharmacy Staff"),
        "status": user.get("status", "Active"),
    }


@auth_bp.route("/login", methods=["GET", "POST"])
def login():
    if session.get("user"):
        return redirect(url_for("dashboard.dashboard_home"))

    if request.method == "POST":
        if not verify_csrf():
            flash("Invalid or expired session token. Please try again.", "danger")
            return render_template("login.html"), 400

        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")
        remember = request.form.get("remember") == "on"

        if not email or not password:
            flash("Email and password are required.", "danger")
            return render_template("login.html"), 400

        db = get_db_service()
        user = db.get_user_by_email(email)
        if not user or not user.get("password_hash") or not check_password_hash(user["password_hash"], password):
            flash("Invalid email or password.", "danger")
            return render_template("login.html"), 401

        if user.get("status") != "Active":
            flash("This account is deactivated. Contact an administrator.", "danger")
            return render_template("login.html"), 403

        session.clear()
        session["_csrf_token"] = secrets.token_urlsafe(32)
        session["user"] = _public_user(user)
        session.permanent = remember
        db.log_activity(user["full_name"], "Signed in to MediStock", user["user_id"])
        flash(f"Welcome back, {user['full_name']}.", "success")
        target = "store.store_catalog" if user.get("role") == "Customer" else "dashboard.dashboard_home"
        return redirect(url_for(target))

    return render_template("login.html")


@auth_bp.route("/demo-login/<role>", methods=["POST"])
def demo_login(role: str):
    """Enabled strictly when USE_MOCK_DB=true for local preview exploration."""
    if not Config.USE_MOCK_DB:
        abort(404)
    if not verify_csrf():
        flash("Invalid request token.", "danger")
        return redirect(url_for("auth.login"))

    db = get_db_service()
    if role == "customer":
        target_email = "customer@medistock.health"
    elif role == "staff":
        target_email = "staff@medistock.health"
    else:
        target_email = "admin@medistock.health"
    user = db.get_user_by_email(target_email)
    if not user:
        flash("Demo user not found in mock store.", "danger")
        return redirect(url_for("auth.login"))

    session.clear()
    session["_csrf_token"] = secrets.token_urlsafe(32)
    session["user"] = _public_user(user)
    db.log_activity(user["full_name"], f"Signed in via local mock preview ({user['role']})", user["user_id"])
    return redirect(url_for("store.store_catalog" if user.get("role") == "Customer" else "dashboard.dashboard_home"))


@auth_bp.route("/register", methods=["GET", "POST"])
def register():
    if session.get("user"):
        return redirect(url_for("dashboard.dashboard_home"))

    if request.method == "POST":
        if not verify_csrf():
            flash("Invalid or expired session token. Please try again.", "danger")
            return render_template("register.html"), 400

        full_name = request.form.get("full_name", "").strip()
        email = request.form.get("email", "").strip().lower()
        mobile = request.form.get("mobile", "").strip()
        password = request.form.get("password", "")
        confirm = request.form.get("confirm_password", "")
        role = request.form.get("role", "Customer")

        if role not in ("Admin", "Pharmacy Staff", "Customer"):
            role = "Customer"
        if not all([full_name, email, mobile, password, confirm]):
            flash("All fields are required.", "danger")
            return render_template("register.html"), 400
        if len(password) < 8:
            flash("Password must be at least 8 characters long.", "danger")
            return render_template("register.html"), 400
        if password != confirm:
            flash("Password and confirm password do not match.", "danger")
            return render_template("register.html"), 400

        db = get_db_service()
        if db.get_user_by_email(email):
            flash("An account with this email already exists.", "danger")
            return render_template("register.html"), 409

        user = {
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
            db.create_user(user)
        except StockConflictError as exc:
            flash(str(exc), "danger")
            return render_template("register.html"), 409

        db.log_activity(full_name, f"Registered new {role} account", user["user_id"])
        flash("Account created successfully. You can now sign in.", "success")
        return redirect(url_for("auth.login"))

    return render_template("register.html")


@auth_bp.route("/forgot-password", methods=["POST"])
def forgot_password():
    if not verify_csrf():
        flash("Invalid request token.", "danger")
        return redirect(url_for("auth.login"))
    email = request.form.get("email", "").strip().lower()
    if email:
        get_db_service().log_activity(email, "Requested password reset instructions")
    flash("If an account matches that email, reset instructions have been queued.", "info")
    return redirect(url_for("auth.login"))


@auth_bp.route("/logout", methods=["GET", "POST"])
def logout():
    user = session.get("user")
    if user:
        get_db_service().log_activity(user["full_name"], "Signed out of MediStock", user["user_id"])
    session.clear()
    flash("You have been signed out.", "info")
    return redirect(url_for("auth.login"))
