"""Amazon SNS notification service for MediStock_LowStock_Alerts."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Optional
from config import Config

try:
    import boto3
    from botocore.exceptions import BotoCoreError, ClientError
except ImportError:  # pragma: no cover
    boto3 = None  # type: ignore
    BotoCoreError = Exception  # type: ignore
    ClientError = Exception  # type: ignore


class SNSService:
    """Publishes low-stock and out-of-stock notifications via Amazon SNS IAM role."""

    def __init__(self) -> None:
        self._topic_arn: Optional[str] = Config.SNS_TOPIC_ARN or None
        self._client = None
        if not Config.USE_MOCK_DB and boto3 is not None:
            self._client = boto3.client("sns", region_name=Config.AWS_REGION)

    def _resolve_topic_arn(self) -> Optional[str]:
        if self._topic_arn:
            return self._topic_arn
        if not self._client:
            return None
        response = self._client.list_topics()
        for topic in response.get("Topics", []):
            arn = topic.get("TopicArn", "")
            if arn.endswith(f":{Config.SNS_TOPIC_NAME}"):
                self._topic_arn = arn
                return arn
        return None

    def send_low_stock_alert(self, medicine: Dict[str, Any]) -> Dict[str, Any]:
        qty = int(medicine.get("quantity", 0))
        threshold = int(medicine.get("threshold", 0))
        severity = "OUT OF STOCK" if qty == 0 else "LOW STOCK"
        subject = f"[MediStock] {severity}: {medicine['medicine_name']}"
        message = (
            f"MediStock Automated Inventory Alert ({severity})\n"
            f"-----------------------------------------------\n"
            f"Medicine Name     : {medicine['medicine_name']}\n"
            f"Medicine ID       : {medicine['medicine_id']}\n"
            f"Batch Number      : {medicine.get('batch_number', 'N/A')}\n"
            f"Available Quantity: {qty} {medicine.get('unit', 'Units')}\n"
            f"Minimum Threshold : {threshold} {medicine.get('unit', 'Units')}\n"
            f"Expiry Date       : {medicine.get('expiry_date', 'N/A')}\n"
            f"Timestamp (UTC)   : {datetime.now(timezone.utc).isoformat()}\n"
        )

        if Config.USE_MOCK_DB:
            return {
                "sent": True,
                "mode": "mock",
                "topic": Config.SNS_TOPIC_NAME,
                "subject": subject,
                "message": message,
                "message_id": f"MOCK-SNS-{datetime.now(timezone.utc).strftime('%H%M%S')}",
            }

        try:
            topic_arn = self._resolve_topic_arn()
            if not topic_arn:
                return {"sent": False, "mode": "aws", "error": f"Topic {Config.SNS_TOPIC_NAME} not found."}
            res = self._client.publish(TopicArn=topic_arn, Subject=subject[:100], Message=message)
            return {
                "sent": True,
                "mode": "aws",
                "topic": Config.SNS_TOPIC_NAME,
                "message_id": res.get("MessageId"),
            }
        except (ClientError, BotoCoreError) as exc:
            return {"sent": False, "mode": "aws", "error": str(exc)}

    def check_health(self) -> Dict[str, Any]:
        if Config.USE_MOCK_DB:
            return {
                "mode": "mock",
                "connected": False,
                "topic": Config.SNS_TOPIC_NAME,
                "detail": "Simulated SNS alert dispatch (USE_MOCK_DB=true).",
            }
        try:
            topic_arn = self._resolve_topic_arn()
            if not topic_arn:
                return {
                    "mode": "aws",
                    "connected": False,
                    "topic": Config.SNS_TOPIC_NAME,
                    "detail": f"Topic {Config.SNS_TOPIC_NAME} not discovered in {Config.AWS_REGION}.",
                }
            self._client.get_topic_attributes(TopicArn=topic_arn)
            return {
                "mode": "aws",
                "connected": True,
                "topic": Config.SNS_TOPIC_NAME,
                "topic_arn": topic_arn,
                "detail": "Connected to Amazon SNS topic via IAM Role.",
            }
        except (ClientError, BotoCoreError) as exc:
            return {
                "mode": "aws",
                "connected": False,
                "topic": Config.SNS_TOPIC_NAME,
                "detail": f"Disconnected ({exc.__class__.__name__})",
            }


_sns_instance: Optional[SNSService] = None


def get_sns_service() -> SNSService:
    global _sns_instance
    if _sns_instance is None:
        _sns_instance = SNSService()
    return _sns_instance
