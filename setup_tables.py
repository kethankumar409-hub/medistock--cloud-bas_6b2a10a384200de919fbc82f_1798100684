"""Create required Amazon DynamoDB tables and SNS topic for MediStock.

Run on an EC2 instance (or environment) configured with an IAM role having
DynamoDB and SNS permissions — never hardcode AWS access keys.

Usage:
    python3 setup_tables.py
"""
import sys
import boto3
from botocore.exceptions import ClientError
from config import Config


def ensure_table(dynamodb, table_name: str, pk_name: str) -> None:
    try:
        dynamodb.meta.client.describe_table(TableName=table_name)
        print(f"[OK] Table already exists: {table_name}")
        return
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "ResourceNotFoundException":
            raise

    print(f"[CREATE] Creating DynamoDB table: {table_name} (PK: {pk_name})")
    table = dynamodb.create_table(
        TableName=table_name,
        KeySchema=[{"AttributeName": pk_name, "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": pk_name, "AttributeType": "S"}],
        BillingMode="PAY_PER_REQUEST",
    )
    table.wait_until_exists()
    print(f"[READY] Table active: {table_name}")


def ensure_sns_topic(sns_client, topic_name: str) -> str:
    response = sns_client.create_topic(Name=topic_name)
    topic_arn = response["TopicArn"]
    print(f"[READY] SNS Topic active: {topic_name} -> {topic_arn}")
    return topic_arn


def main() -> int:
    if Config.USE_MOCK_DB:
        print("USE_MOCK_DB is set to true. Set USE_MOCK_DB=false to provision AWS resources.")
        return 0

    dynamodb = boto3.resource("dynamodb", region_name=Config.AWS_REGION)
    sns_client = boto3.client("sns", region_name=Config.AWS_REGION)

    tables = [
        (Config.DYNAMODB_USERS_TABLE, "user_id"),
        (Config.DYNAMODB_INVENTORY_TABLE, "medicine_id"),
        (Config.DYNAMODB_TRANSACTIONS_TABLE, "transaction_id"),
        (Config.DYNAMODB_LOGS_TABLE, "log_id"),
        (Config.DYNAMODB_SETTINGS_TABLE, "setting_id"),
        (Config.DYNAMODB_ORDERS_TABLE, "order_id"),
    ]
    for name, pk in tables:
        ensure_table(dynamodb, name, pk)

    topic_arn = ensure_sns_topic(sns_client, Config.SNS_TOPIC_NAME)
    print("\nProvisioning complete. Subscribe an email to your SNS topic:")
    print(f"  aws sns subscribe --topic-arn {topic_arn} --protocol email --notification-endpoint you@hospital.org")
    return 0


if __name__ == "__main__":
    sys.exit(main())
