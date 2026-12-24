import os
import secrets
from datetime import timedelta
from dotenv import load_dotenv

load_dotenv()


def _str_to_bool(value: str, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in ("true", "1", "yes", "on")


class Config:
    """Centralized MediStock configuration.

    Uses IAM Instance Role on AWS EC2 — never hardcode AWS access keys or
    secret keys in source code or environment files.
    """

    APP_NAME = "MediStock"
    SECRET_KEY = os.environ.get("FLASK_SECRET_KEY") or secrets.token_hex(32)
    USE_MOCK_DB = _str_to_bool(os.environ.get("USE_MOCK_DB", "true"), default=True)

    # AWS Configuration (resolved via EC2 IAM Instance Role / default credential chain)
    AWS_REGION = os.environ.get("AWS_REGION", "us-east-1")
    DYNAMODB_USERS_TABLE = os.environ.get("DYNAMODB_USERS_TABLE", "MediStock_Users")
    DYNAMODB_INVENTORY_TABLE = os.environ.get("DYNAMODB_INVENTORY_TABLE", "MediStock_Inventory")
    DYNAMODB_TRANSACTIONS_TABLE = os.environ.get(
        "DYNAMODB_TRANSACTIONS_TABLE", "MediStock_StockTransactions"
    )
    DYNAMODB_LOGS_TABLE = os.environ.get("DYNAMODB_LOGS_TABLE", "MediStock_ActivityLogs")
    DYNAMODB_SETTINGS_TABLE = os.environ.get("DYNAMODB_SETTINGS_TABLE", "MediStock_Settings")
    DYNAMODB_ORDERS_TABLE = os.environ.get("DYNAMODB_ORDERS_TABLE", "MediStock_Orders")

    SNS_TOPIC_NAME = os.environ.get("SNS_TOPIC_NAME", "MediStock_LowStock_Alerts")
    SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")

    # Session hardening
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = _str_to_bool(os.environ.get("SESSION_COOKIE_SECURE", "false"))
    PERMANENT_SESSION_LIFETIME = timedelta(hours=12)

    # Default domain settings
    DEFAULT_HOSPITAL_NAME = os.environ.get("HOSPITAL_NAME", "Cedar Valley General Hospital")
    DEFAULT_NOTIFICATION_EMAIL = os.environ.get("NOTIFICATION_EMAIL", "pharmacy-alerts@example.org")
    DEFAULT_LOW_STOCK_THRESHOLD = int(os.environ.get("DEFAULT_LOW_STOCK_THRESHOLD", "25"))
    DEFAULT_EXPIRY_WARNING_DAYS = int(os.environ.get("EXPIRY_WARNING_DAYS", "30"))

    MEDICINE_CATEGORIES = [
        "Antibiotics",
        "Analgesics",
        "Cardiovascular",
        "Endocrine & Diabetes",
        "Respiratory",
        "Gastrointestinal",
        "Vaccines & Biologics",
        "IV Fluids & Electrolytes",
        "Emergency & Critical Care",
        "Vitamins & Supplements",
    ]
    MEDICINE_UNITS = [
        "Tablets",
        "Capsules",
        "Vials",
        "Ampoules",
        "Bottles",
        "Syringes",
        "Bags",
        "Boxes",
        "Inhalers",
    ]
