"""Seed realistic hospital pharmacy data into MediStock (mock DB or DynamoDB)."""
import os
import uuid
from datetime import datetime, timedelta, timezone
from werkzeug.security import generate_password_hash
from config import Config
from services.dynamodb_service import get_db_service


def _iso_days_from_now(days: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%d")


def _iso_now(hours_ago: int = 0) -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=hours_ago)).isoformat()


SAMPLE_MEDICINES = [
    {
        "medicine_id": "MED-1001",
        "medicine_name": "Amoxicillin 500mg",
        "batch_number": "AMX-2026-041",
        "category": "Antibiotics",
        "manufacturer": "Novartis Sandoz",
        "quantity": 18,
        "unit": "Capsules",
        "threshold": 40,
        "manufacturing_date": _iso_days_from_now(-240),
        "expiry_date": _iso_days_from_now(210),
        "supplier_name": "Apex Medical Supply",
        "supplier_contact": "+1 (555) 234-8910",
        "description": "Broad-spectrum beta-lactam antibiotic capsules.",
        "alert_sent": True,
    },
    {
        "medicine_id": "MED-1002",
        "medicine_name": "Paracetamol 650mg",
        "batch_number": "PCM-2026-118",
        "category": "Analgesics",
        "manufacturer": "GSK Pharma",
        "quantity": 640,
        "unit": "Tablets",
        "threshold": 150,
        "manufacturing_date": _iso_days_from_now(-90),
        "expiry_date": _iso_days_from_now(460),
        "supplier_name": "MedCore Logistics",
        "supplier_contact": "+1 (555) 391-4420",
        "description": "Antipyretic and analgesic tablets for inpatient wards.",
        "alert_sent": False,
    },
    {
        "medicine_id": "MED-1003",
        "medicine_name": "Insulin Glargine 100 IU/mL",
        "batch_number": "INS-2026-019",
        "category": "Endocrine & Diabetes",
        "manufacturer": "Sanofi",
        "quantity": 12,
        "unit": "Vials",
        "threshold": 25,
        "manufacturing_date": _iso_days_from_now(-300),
        "expiry_date": _iso_days_from_now(19),
        "supplier_name": "ColdChain BioDist",
        "supplier_contact": "+1 (555) 812-7703",
        "description": "Long-acting basal insulin; maintain 2-8 C cold storage.",
        "alert_sent": True,
    },
    {
        "medicine_id": "MED-1004",
        "medicine_name": "Ceftriaxone 1g IV",
        "batch_number": "CEF-2026-082",
        "category": "Antibiotics",
        "manufacturer": "Roche",
        "quantity": 0,
        "unit": "Vials",
        "threshold": 30,
        "manufacturing_date": _iso_days_from_now(-180),
        "expiry_date": _iso_days_from_now(310),
        "supplier_name": "Apex Medical Supply",
        "supplier_contact": "+1 (555) 234-8910",
        "description": "Third-generation cephalosporin powder for injection.",
        "alert_sent": True,
    },
    {
        "medicine_id": "MED-1005",
        "medicine_name": "Salbutamol Inhaler 100mcg",
        "batch_number": "SLB-2025-204",
        "category": "Respiratory",
        "manufacturer": "AstraZeneca",
        "quantity": 44,
        "unit": "Inhalers",
        "threshold": 20,
        "manufacturing_date": _iso_days_from_now(-420),
        "expiry_date": _iso_days_from_now(-12),
        "supplier_name": "Helios Health Distributors",
        "supplier_contact": "+1 (555) 609-2214",
        "description": "Metered-dose bronchodilator — quarantine expired batch.",
        "alert_sent": False,
    },
    {
        "medicine_id": "MED-1006",
        "medicine_name": "Normal Saline 0.9% 500mL",
        "batch_number": "NSL-2026-509",
        "category": "IV Fluids & Electrolytes",
        "manufacturer": "Baxter Healthcare",
        "quantity": 320,
        "unit": "Bags",
        "threshold": 100,
        "manufacturing_date": _iso_days_from_now(-60),
        "expiry_date": _iso_days_from_now(540),
        "supplier_name": "MedCore Logistics",
        "supplier_contact": "+1 (555) 391-4420",
        "description": "Sterile isotonic sodium chloride intravenous infusion.",
        "alert_sent": False,
    },
    {
        "medicine_id": "MED-1007",
        "medicine_name": "Atorvastatin 20mg",
        "batch_number": "ATV-2026-073",
        "category": "Cardiovascular",
        "manufacturer": "Pfizer",
        "quantity": 210,
        "unit": "Tablets",
        "threshold": 60,
        "manufacturing_date": _iso_days_from_now(-140),
        "expiry_date": _iso_days_from_now(48),
        "supplier_name": "Pacific Care Wholesale",
        "supplier_contact": "+1 (555) 478-9021",
        "description": "HMG-CoA reductase inhibitor for lipid management.",
        "alert_sent": False,
    },
    {
        "medicine_id": "MED-1008",
        "medicine_name": "Epinephrine 1mg/mL",
        "batch_number": "EPI-2026-031",
        "category": "Emergency & Critical Care",
        "manufacturer": "Viatris",
        "quantity": 9,
        "unit": "Ampoules",
        "threshold": 20,
        "manufacturing_date": _iso_days_from_now(-195),
        "expiry_date": _iso_days_from_now(14),
        "supplier_name": "EmergencyRx Direct",
        "supplier_contact": "+1 (555) 901-3345",
        "description": "Crash-cart resuscitation ampoules for anaphylaxis and cardiac arrest.",
        "alert_sent": True,
    },
    {
        "medicine_id": "MED-1009",
        "medicine_name": "Omeprazole 20mg",
        "batch_number": "OMP-2026-144",
        "category": "Gastrointestinal",
        "manufacturer": "Dr. Reddy's",
        "quantity": 295,
        "unit": "Capsules",
        "threshold": 80,
        "manufacturing_date": _iso_days_from_now(-110),
        "expiry_date": _iso_days_from_now(390),
        "supplier_name": "Pacific Care Wholesale",
        "supplier_contact": "+1 (555) 478-9021",
        "description": "Proton pump inhibitor delayed-release capsules.",
        "alert_sent": False,
    },
    {
        "medicine_id": "MED-1010",
        "medicine_name": "Hepatitis B Vaccine 20mcg",
        "batch_number": "HBV-2025-092",
        "category": "Vaccines & Biologics",
        "manufacturer": "Merck",
        "quantity": 16,
        "unit": "Syringes",
        "threshold": 20,
        "manufacturing_date": _iso_days_from_now(-380),
        "expiry_date": _iso_days_from_now(-4),
        "supplier_name": "ColdChain BioDist",
        "supplier_contact": "+1 (555) 812-7703",
        "description": "Recombinant prefilled syringe — expired lot pending disposal.",
        "alert_sent": True,
    },
]


def seed_mock_database(db=None) -> None:
    db = db or get_db_service()

    admin_pass = os.environ.get("SEED_ADMIN_PASSWORD")
    staff_pass = os.environ.get("SEED_STAFF_PASSWORD")
    # If running interactively without env passwords, generate secure placeholder notice
    # Operators should override SEED_ADMIN_PASSWORD / SEED_STAFF_PASSWORD in .env
    if not db.get_user_by_email("admin@medistock.health"):
        db.create_user(
            {
                "user_id": "USR-001",
                "full_name": "Dr. Maya Patel",
                "email": "admin@medistock.health",
                "mobile": "+1 (555) 201-8840",
                "password_hash": generate_password_hash(admin_pass) if admin_pass else "",
                "role": "Admin",
                "status": "Active",
                "created_at": _iso_now(720),
            }
        )
    if not db.get_user_by_email("staff@medistock.health"):
        db.create_user(
            {
                "user_id": "USR-002",
                "full_name": "Liam Chen",
                "email": "staff@medistock.health",
                "mobile": "+1 (555) 201-9124",
                "password_hash": generate_password_hash(staff_pass) if staff_pass else "",
                "role": "Pharmacy Staff",
                "status": "Active",
                "created_at": _iso_now(480),
            }
        )
    if not db.get_user_by_email("customer@medistock.health"):
        customer_pass = os.environ.get("SEED_CUSTOMER_PASSWORD")
        db.create_user(
            {
                "user_id": "USR-003",
                "full_name": "Aarav Sharma",
                "email": "customer@medistock.health",
                "mobile": "+1 (555) 340-7712",
                "password_hash": generate_password_hash(customer_pass) if customer_pass else "",
                "role": "Customer",
                "status": "Active",
                "created_at": _iso_now(240),
            }
        )

    for med in SAMPLE_MEDICINES:
        if not db.get_medicine(med["medicine_id"]):
            item = dict(med)
            item.setdefault("unit_price", 2.50)
            item["updated_at"] = _iso_now(12)
            db.put_medicine(item)

    if not db.list_transactions():
        samples = [
            ("MED-1002", "Stock In", 200, 440, 640, "USR-001", 48),
            ("MED-1001", "Stock Out", -22, 40, 18, "USR-002", 26),
            ("MED-1004", "Stock Out", -15, 15, 0, "USR-002", 18),
            ("MED-1006", "Stock In", 120, 200, 320, "USR-001", 10),
            ("MED-1008", "Stock Out", -6, 15, 9, "USR-002", 4),
        ]
        for med_id, t_type, changed, prev_q, new_q, uid, hrs in samples:
            db.log_transaction(
                {
                    "transaction_id": f"TXN-{uuid.uuid4().hex[:8].upper()}",
                    "medicine_id": med_id,
                    "transaction_type": t_type,
                    "quantity_changed": changed,
                    "previous_quantity": prev_q,
                    "new_quantity": new_q,
                    "user_id": uid,
                    "timestamp": _iso_now(hrs),
                }
            )

    if not db.list_logs():
        db.log_activity("Dr. Maya Patel", "Initialized MediStock catalog with 10 sample medicines", "USR-001")
        db.log_activity("Liam Chen", "Dispensed 15 vials of Ceftriaxone 1g IV (auto alert queued)", "USR-002")

    if not db.get_settings().get("hospital_name"):
        db.save_settings(
            {
                "hospital_name": Config.DEFAULT_HOSPITAL_NAME,
                "notification_email": Config.DEFAULT_NOTIFICATION_EMAIL,
                "default_threshold": Config.DEFAULT_LOW_STOCK_THRESHOLD,
                "expiry_warning_days": Config.DEFAULT_EXPIRY_WARNING_DAYS,
                "updated_at": _iso_now(1),
            }
        )


if __name__ == "__main__":
    seed_mock_database()
    print("MediStock seed complete.")
