"""DynamoDB storage adapter supporting both USE_MOCK_DB=true and live AWS IAM Role access."""
from __future__ import annotations

import threading
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from config import Config

try:
    import boto3
    from botocore.exceptions import BotoCoreError, ClientError
except ImportError:  # pragma: no cover
    boto3 = None  # type: ignore
    BotoCoreError = Exception  # type: ignore
    ClientError = Exception  # type: ignore


class StockConflictError(ValueError):
    """Raised when a conditional stock update fails (negative stock or overwrite conflict)."""


def _convert_decimals(obj: Any) -> Any:
    if isinstance(obj, list):
        return [_convert_decimals(i) for i in obj]
    if isinstance(obj, dict):
        return {k: _convert_decimals(v) for k, v in obj.items()}
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    return obj


class MockDynamoDBService:
    """Thread-safe in-memory store mirroring MediStock DynamoDB table schemas."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.users: Dict[str, Dict[str, Any]] = {}
        self.inventory: Dict[str, Dict[str, Any]] = {}
        self.transactions: List[Dict[str, Any]] = []
        self.logs: List[Dict[str, Any]] = []
        self.settings: Dict[str, Any] = {}
        self.alerts_history: List[Dict[str, Any]] = []
        self.orders: Dict[str, Dict[str, Any]] = {}

    # Users
    def list_users(self) -> List[Dict[str, Any]]:
        with self._lock:
            return [dict(u) for u in self.users.values()]

    def get_user(self, user_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            u = self.users.get(user_id)
            return dict(u) if u else None

    def get_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        norm = email.strip().lower()
        with self._lock:
            for u in self.users.values():
                if u.get("email", "").strip().lower() == norm:
                    return dict(u)
            return None

    def create_user(self, user: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if user["user_id"] in self.users:
                raise StockConflictError("User ID already exists.")
            self.users[user["user_id"]] = dict(user)
            return dict(user)

    def update_user(self, user_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        with self._lock:
            if user_id not in self.users:
                return None
            self.users[user_id].update(updates)
            return dict(self.users[user_id])

    def delete_user(self, user_id: str) -> bool:
        with self._lock:
            return self.users.pop(user_id, None) is not None

    # Inventory
    def list_medicines(self) -> List[Dict[str, Any]]:
        with self._lock:
            return [dict(m) for m in self.inventory.values()]

    def get_medicine(self, medicine_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            m = self.inventory.get(medicine_id)
            return dict(m) if m else None

    def put_medicine(self, item: Dict[str, Any], prevent_overwrite: bool = False) -> Dict[str, Any]:
        with self._lock:
            mid = item["medicine_id"]
            if prevent_overwrite and mid in self.inventory:
                raise StockConflictError(f"Medicine {mid} already exists.")
            self.inventory[mid] = dict(item)
            return dict(item)

    def delete_medicine(self, medicine_id: str) -> bool:
        with self._lock:
            return self.inventory.pop(medicine_id, None) is not None

    def atomic_adjust_stock(
        self, medicine_id: str, delta: int, expected_updated_at: Optional[str] = None
    ) -> Dict[str, Any]:
        with self._lock:
            item = self.inventory.get(medicine_id)
            if not item:
                raise StockConflictError("Medicine not found.")
            if expected_updated_at and item.get("updated_at") != expected_updated_at:
                raise StockConflictError("Record was modified concurrently. Please refresh and retry.")
            new_qty = int(item["quantity"]) + int(delta)
            if new_qty < 0:
                raise StockConflictError("Insufficient stock. Quantity cannot become negative.")
            item["quantity"] = new_qty
            item["updated_at"] = datetime.now(timezone.utc).isoformat()
            return dict(item)

    def set_alert_sent(self, medicine_id: str, sent: bool) -> None:
        with self._lock:
            if medicine_id in self.inventory:
                self.inventory[medicine_id]["alert_sent"] = bool(sent)

    # Transactions
    def log_transaction(self, txn: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            self.transactions.insert(0, dict(txn))
            return dict(txn)

    def list_transactions(self) -> List[Dict[str, Any]]:
        with self._lock:
            return [dict(t) for t in self.transactions]

    # Activity logs
    def log_activity(self, username: str, action: str, user_id: str = "") -> Dict[str, Any]:
        entry = {
            "log_id": f"LOG-{uuid.uuid4().hex[:8].upper()}",
            "username": username,
            "user_id": user_id,
            "action": action,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        with self._lock:
            self.logs.insert(0, entry)
            return dict(entry)

    def list_logs(self) -> List[Dict[str, Any]]:
        with self._lock:
            return [dict(l) for l in self.logs]

    # Settings
    def get_settings(self) -> Dict[str, Any]:
        with self._lock:
            return dict(self.settings)

    def save_settings(self, data: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            self.settings.update(data)
            return dict(self.settings)

    # Orders
    def create_order(self, order: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            self.orders[order["order_id"]] = dict(order)
            return dict(order)

    def get_order(self, order_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            o = self.orders.get(order_id)
            return dict(o) if o else None

    def list_orders(self, customer_id: Optional[str] = None) -> List[Dict[str, Any]]:
        with self._lock:
            items = [dict(o) for o in self.orders.values()]
        if customer_id:
            items = [o for o in items if o.get("customer_id") == customer_id]
        items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
        return items

    def update_order_status(
        self,
        order_id: str,
        status: str,
        estimated_ready: Optional[str] = None,
        tracking_history: Optional[List[Dict[str, Any]]] = None,
    ) -> Optional[Dict[str, Any]]:
        with self._lock:
            if order_id not in self.orders:
                return None
            self.orders[order_id]["status"] = status
            if estimated_ready is not None:
                self.orders[order_id]["estimated_ready"] = estimated_ready
            if tracking_history is not None:
                self.orders[order_id]["tracking_history"] = list(tracking_history)
            self.orders[order_id]["updated_at"] = datetime.now(timezone.utc).isoformat()
            return dict(self.orders[order_id])

    # Cloud connectivity check
    def check_health(self) -> Dict[str, Any]:
        return {
            "mode": "mock",
            "connected": False,
            "detail": "Running in local USE_MOCK_DB=true preview mode (no AWS calls made).",
            "region": Config.AWS_REGION,
            "tables": {
                "users": Config.DYNAMODB_USERS_TABLE,
                "inventory": Config.DYNAMODB_INVENTORY_TABLE,
                "transactions": Config.DYNAMODB_TRANSACTIONS_TABLE,
            },
        }


class AWSDynamoDBService:
    """Production Amazon DynamoDB adapter using Boto3 and the EC2 IAM Instance Role."""

    def __init__(self) -> None:
        if boto3 is None:
            raise RuntimeError("boto3 is required when USE_MOCK_DB=false.")
        # Uses default AWS credential chain (IAM instance role on EC2) — zero hardcoded keys.
        self._resource = boto3.resource("dynamodb", region_name=Config.AWS_REGION)
        self._client = self._resource.meta.client
        self._users = self._resource.Table(Config.DYNAMODB_USERS_TABLE)
        self._inventory = self._resource.Table(Config.DYNAMODB_INVENTORY_TABLE)
        self._transactions = self._resource.Table(Config.DYNAMODB_TRANSACTIONS_TABLE)
        self._logs = self._resource.Table(Config.DYNAMODB_LOGS_TABLE)
        self._settings = self._resource.Table(Config.DYNAMODB_SETTINGS_TABLE)
        self._orders = self._resource.Table(Config.DYNAMODB_ORDERS_TABLE)

    def _scan_all(self, table) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        response = table.scan()
        items.extend(response.get("Items", []))
        while "LastEvaluatedKey" in response:
            response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
            items.extend(response.get("Items", []))
        return _convert_decimals(items)

    # Users
    def list_users(self) -> List[Dict[str, Any]]:
        return self._scan_all(self._users)

    def get_user(self, user_id: str) -> Optional[Dict[str, Any]]:
        res = self._users.get_item(Key={"user_id": user_id})
        item = res.get("Item")
        return _convert_decimals(item) if item else None

    def get_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        norm = email.strip().lower()
        for u in self.list_users():
            if u.get("email", "").strip().lower() == norm:
                return u
        return None

    def create_user(self, user: Dict[str, Any]) -> Dict[str, Any]:
        try:
            self._users.put_item(
                Item=user,
                ConditionExpression="attribute_not_exists(user_id)",
            )
            return user
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise StockConflictError("User ID already exists.") from exc
            raise

    def update_user(self, user_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if not updates:
            return self.get_user(user_id)
        expr_parts = []
        names: Dict[str, str] = {}
        values: Dict[str, Any] = {}
        for idx, (k, v) in enumerate(updates.items()):
            nk, vk = f"#k{idx}", f":v{idx}"
            names[nk] = k
            values[vk] = v
            expr_parts.append(f"{nk} = {vk}")
        try:
            res = self._users.update_item(
                Key={"user_id": user_id},
                UpdateExpression="SET " + ", ".join(expr_parts),
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ConditionExpression="attribute_exists(user_id)",
                ReturnValues="ALL_NEW",
            )
            return _convert_decimals(res.get("Attributes"))
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return None
            raise

    def delete_user(self, user_id: str) -> bool:
        self._users.delete_item(Key={"user_id": user_id})
        return True

    # Inventory
    def list_medicines(self) -> List[Dict[str, Any]]:
        return self._scan_all(self._inventory)

    def get_medicine(self, medicine_id: str) -> Optional[Dict[str, Any]]:
        res = self._inventory.get_item(Key={"medicine_id": medicine_id})
        item = res.get("Item")
        return _convert_decimals(item) if item else None

    def put_medicine(self, item: Dict[str, Any], prevent_overwrite: bool = False) -> Dict[str, Any]:
        kwargs: Dict[str, Any] = {"Item": item}
        if prevent_overwrite:
            kwargs["ConditionExpression"] = "attribute_not_exists(medicine_id)"
        try:
            self._inventory.put_item(**kwargs)
            return _convert_decimals(item)
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise StockConflictError(f"Medicine {item['medicine_id']} already exists.") from exc
            raise

    def delete_medicine(self, medicine_id: str) -> bool:
        self._inventory.delete_item(Key={"medicine_id": medicine_id})
        return True

    def atomic_adjust_stock(
        self, medicine_id: str, delta: int, expected_updated_at: Optional[str] = None
    ) -> Dict[str, Any]:
        """Use DynamoDB conditional UpdateExpression to prevent negative stock and lost updates."""
        now_iso = datetime.now(timezone.utc).isoformat()
        expr_values: Dict[str, Any] = {":delta": int(delta), ":now": now_iso}
        conditions = ["attribute_exists(medicine_id)"]
        if delta < 0:
            expr_values[":needed"] = abs(int(delta))
            conditions.append("quantity >= :needed")
        if expected_updated_at:
            expr_values[":expected"] = expected_updated_at
            conditions.append("updated_at = :expected")

        try:
            res = self._inventory.update_item(
                Key={"medicine_id": medicine_id},
                UpdateExpression="SET quantity = quantity + :delta, updated_at = :now",
                ConditionExpression=" AND ".join(conditions),
                ExpressionAttributeValues=expr_values,
                ReturnValues="ALL_NEW",
            )
            return _convert_decimals(res["Attributes"])
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise StockConflictError(
                    "Stock update rejected: insufficient stock or concurrent modification."
                ) from exc
            raise

    def set_alert_sent(self, medicine_id: str, sent: bool) -> None:
        self._inventory.update_item(
            Key={"medicine_id": medicine_id},
            UpdateExpression="SET alert_sent = :sent",
            ExpressionAttributeValues={":sent": bool(sent)},
        )

    # Transactions
    def log_transaction(self, txn: Dict[str, Any]) -> Dict[str, Any]:
        self._transactions.put_item(Item=txn)
        return txn

    def list_transactions(self) -> List[Dict[str, Any]]:
        items = self._scan_all(self._transactions)
        items.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
        return items

    # Activity logs
    def log_activity(self, username: str, action: str, user_id: str = "") -> Dict[str, Any]:
        entry = {
            "log_id": f"LOG-{uuid.uuid4().hex[:8].upper()}",
            "username": username,
            "user_id": user_id,
            "action": action,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        self._logs.put_item(Item=entry)
        return entry

    def list_logs(self) -> List[Dict[str, Any]]:
        items = self._scan_all(self._logs)
        items.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
        return items

    # Settings
    def get_settings(self) -> Dict[str, Any]:
        res = self._settings.get_item(Key={"setting_id": "global"})
        item = res.get("Item")
        return _convert_decimals(item) if item else {}

    def save_settings(self, data: Dict[str, Any]) -> Dict[str, Any]:
        payload = dict(data)
        payload["setting_id"] = "global"
        self._settings.put_item(Item=payload)
        return payload

    # Orders
    def create_order(self, order: Dict[str, Any]) -> Dict[str, Any]:
        self._orders.put_item(
            Item=order,
            ConditionExpression="attribute_not_exists(order_id)",
        )
        return _convert_decimals(order)

    def get_order(self, order_id: str) -> Optional[Dict[str, Any]]:
        res = self._orders.get_item(Key={"order_id": order_id})
        item = res.get("Item")
        return _convert_decimals(item) if item else None

    def list_orders(self, customer_id: Optional[str] = None) -> List[Dict[str, Any]]:
        items = self._scan_all(self._orders)
        if customer_id:
            items = [o for o in items if o.get("customer_id") == customer_id]
        items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
        return items

    def update_order_status(
        self,
        order_id: str,
        status: str,
        estimated_ready: Optional[str] = None,
        tracking_history: Optional[List[Dict[str, Any]]] = None,
    ) -> Optional[Dict[str, Any]]:
        now_iso = datetime.now(timezone.utc).isoformat()
        expr_parts = ["#s = :s", "updated_at = :now"]
        expr_values: Dict[str, Any] = {":s": status, ":now": now_iso}
        if estimated_ready is not None:
            expr_parts.append("estimated_ready = :est")
            expr_values[":est"] = estimated_ready
        if tracking_history is not None:
            expr_parts.append("tracking_history = :th")
            expr_values[":th"] = tracking_history
        try:
            res = self._orders.update_item(
                Key={"order_id": order_id},
                UpdateExpression="SET " + ", ".join(expr_parts),
                ExpressionAttributeNames={"#s": "status"},
                ExpressionAttributeValues=expr_values,
                ConditionExpression="attribute_exists(order_id)",
                ReturnValues="ALL_NEW",
            )
            return _convert_decimals(res.get("Attributes"))
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return None
            raise

    def check_health(self) -> Dict[str, Any]:
        table_statuses = {}
        all_ok = True
        for key, name in [
            ("users", Config.DYNAMODB_USERS_TABLE),
            ("inventory", Config.DYNAMODB_INVENTORY_TABLE),
            ("transactions", Config.DYNAMODB_TRANSACTIONS_TABLE),
        ]:
            try:
                desc = self._client.describe_table(TableName=name)
                table_statuses[key] = desc["Table"]["TableStatus"]
            except (ClientError, BotoCoreError) as exc:
                table_statuses[key] = f"Disconnected ({exc.__class__.__name__})"
                all_ok = False
        return {
            "mode": "aws",
            "connected": all_ok,
            "detail": "Connected to Amazon DynamoDB via IAM Role." if all_ok else "One or more tables unreachable.",
            "region": Config.AWS_REGION,
            "tables": table_statuses,
        }


_db_instance: Optional[MockDynamoDBService | AWSDynamoDBService] = None


def get_db_service():
    global _db_instance
    if _db_instance is None:
        _db_instance = MockDynamoDBService() if Config.USE_MOCK_DB else AWSDynamoDBService()
    return _db_instance
