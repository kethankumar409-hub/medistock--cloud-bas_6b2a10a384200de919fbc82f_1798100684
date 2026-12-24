"""MediStock — Cloud-Based Medical Inventory Management & Automated Stock Monitoring."""
import secrets
from flask import Flask, redirect, render_template, request, session, url_for
from config import Config
from routes.auth import auth_bp
from routes.dashboard import dashboard_bp
from routes.inventory import inventory_bp
from routes.reports import reports_bp
from routes.store import store_bp
from routes.users import users_bp
from services.dynamodb_service import get_db_service


def create_app() -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)

    # Ensure mock DB starts seeded when USE_MOCK_DB=true
    db = get_db_service()
    if Config.USE_MOCK_DB and not db.list_medicines():
        from seed_data import seed_mock_database
        seed_mock_database(db)

    # Lightweight CSRF token generation for all templates & state-changing forms
    @app.before_request
    def ensure_csrf_token():
        if "_csrf_token" not in session:
            session["_csrf_token"] = secrets.token_urlsafe(32)

    @app.context_processor
    def inject_globals():
        settings = db.get_settings()
        return {
            "app_name": Config.APP_NAME,
            "use_mock_db": Config.USE_MOCK_DB,
            "csrf_token": session.get("_csrf_token", ""),
            "current_user": session.get("user"),
            "hospital_name": settings.get("hospital_name", Config.DEFAULT_HOSPITAL_NAME),
            "categories_list": Config.MEDICINE_CATEGORIES,
            "units_list": Config.MEDICINE_UNITS,
        }

    # Security response headers
    @app.after_request
    def apply_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    # Register blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(inventory_bp)
    app.register_blueprint(reports_bp)
    app.register_blueprint(store_bp)
    app.register_blueprint(users_bp)

    @app.route("/")
    def index():
        user = session.get("user")
        if user:
            return redirect(url_for("store.store_catalog" if user.get("role") == "Customer" else "dashboard.dashboard_home"))
        return redirect(url_for("auth.login"))

    @app.errorhandler(403)
    def forbidden(_err):
        return (
            render_template(
                "aws_status.html",
                error_code=403,
                error_message="Administrator privileges are required to access this page.",
                status=None,
            )
            if session.get("user")
            else redirect(url_for("auth.login")),
            403,
        )

    @app.errorhandler(404)
    def not_found(_err):
        if request.path.startswith("/api/"):
            return {"error": "Endpoint not found"}, 404
        return redirect(url_for("dashboard.dashboard_home") if session.get("user") else url_for("auth.login"))

    return app


app = create_app()

if __name__ == "__main__":
    import os
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=Config.USE_MOCK_DB)
