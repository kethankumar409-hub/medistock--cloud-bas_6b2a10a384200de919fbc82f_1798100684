# MediStock — Cloud-Based Medical Inventory Management

MediStock is a responsive healthcare inventory management and automated stock monitoring platform with full support for both local mock preview mode (`USE_MOCK_DB=true`) and production AWS deployment (`USE_MOCK_DB=false` using Amazon DynamoDB, Amazon SNS, and an EC2 IAM Instance Role).

## Features
- **Public Website**: Responsive landing page with live non-expired medicine catalog preview, search and category filtering, fulfillment overview, role portal entry cards, and a validated contact inquiry form.
- **Authentication & RBAC**: Registration (`Customer`, `Pharmacy Staff`, `Admin`), Login, Remember Me, Forgot Password, Werkzeug password hashing, session security, and `@login_required` / `@admin_required` decorators.
- **Customer Storefront, Orders & Tracking**: Browse verified in-stock medicines, cart and checkout with server-side pricing and expiry checks, order receipts with KPI strip and status filters, customer self-cancellation for `Confirmed` orders (with automatic restocking), and a dedicated Track Order page with Order ID lookup, 4-step pickup/delivery progress bar, and timestamped tracking updates.
- **Dashboard & Analytics**: 8 live KPI metrics, Chart.js stock distribution and monthly movement visualizations, low-stock alerts, near-expiry warnings, and recent stock updates.
- **Inventory & Conditional Stock Control**: Full CRUD with auto-generated Medicine IDs, search/filter/sort/pagination, atomic conditional stock updates preventing negative inventory, and automatic expired-stock issuance blocking.
- **Expiry Management**: Flags expired, expiring within 30 days, and expiring within 60 days using accessible color + text status indicators.
- **Amazon SNS Low-Stock Alerts**: Publishes structured notifications to `MediStock_LowStock_Alerts` when quantity `<= threshold` or `== 0`, using the `alert_sent` flag to prevent duplicate alerts.
- **Reports, Audit & Administration**: CSV export, printable views, User Management, Activity Logs, Settings, and live AWS Cloud Status indicators for EC2, DynamoDB, and SNS.

## Project Structure
```text
app.py, config.py, requirements.txt, .env.example, setup_tables.py, seed_data.py
services/   (dynamodb_service.py, sns_service.py, inventory_service.py)
routes/     (auth.py, dashboard.py, inventory.py, store.py, reports.py, users.py)
templates/  (base.html, login.html, register.html, dashboard.html, store.html, orders.html, track_order.html, ...)
static/     (css/style.css, js/script.js)
```

## Quick Start (Local Flask Mock Mode)
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
export USE_MOCK_DB=true
python3 app.py
```

## AWS Production Deployment (Ubuntu EC2 + IAM Role + Gunicorn + Nginx)
1. **Attach an IAM Instance Role** to your Ubuntu EC2 instance granting least-privilege permissions for:
   - `dynamodb:DescribeTable`, `CreateTable`, `GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, `Scan`, `Query` on `MediStock_*` tables.
   - `sns:ListTopics`, `CreateTopic`, `Publish`, `GetTopicAttributes` on `MediStock_LowStock_Alerts`.
   *(Do NOT create or hardcode AWS access keys or secret keys.)*
2. **Install dependencies and configure `.env`:**
   ```bash
   sudo apt update && sudo apt install -y python3-venv python3-pip nginx
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   cp .env.example .env
   # Set USE_MOCK_DB=false, FLASK_SECRET_KEY=<random 64-char hex>, AWS_REGION=<region>
   ```
3. **Provision DynamoDB tables & SNS topic:**
   ```bash
   python3 setup_tables.py
   ```
   Optional: set `SEED_ADMIN_PASSWORD` and `SEED_STAFF_PASSWORD` in your shell and run `python3 seed_data.py`.
4. **Run with Gunicorn:**
   ```bash
   gunicorn --workers 3 --bind 127.0.0.1:8000 app:app
   ```
5. **Configure Nginx reverse proxy** pointing port `80`/`443` to `http://127.0.0.1:8000` with HTTPS via Certbot.

## Live Preview Environment (AI Studio)
The workspace also includes an interactive web preview server (`server.ts` + React + Chart.js) mirroring all MediStock routes, DynamoDB tables, SNS alert deduplication, RBAC, and mock data so you can explore the full application directly in the browser.
