# Batchwise — Precision Multi-Tenant Pharmacy ERP & Agentic AI Platform

**Complete System Architecture, Operational Workflows, Tech Stack, Module Reference, Client Pitch Guide, and Docker Deployment Playbook**

---

## 1. Executive Summary (How to Explain Batchwise to a Client)

**Batchwise** is a modern, multi-tenant **Pharmacy SaaS ERP & Point-of-Sale (POS)** built to solve the biggest profit leaks in retail pharmacies: **expired medicine waste**, **manual supplier-bill data entry errors**, **restricted-drug compliance risks**, and **slow counter checkout**.

Unlike legacy accounting software (Tally, Marg ERP) that treats medicines like ordinary retail goods, Batchwise treats **each manufacturing Batch + Expiry Date** as the core unit of every purchase, shelf decision, and sale:

- **Zero Expired Dispensing (FEFO Engine):** Automatically prioritizes the earliest-expiring batch first (**First-Expiry-First-Out**) and hard-blocks expired batches at the PostgreSQL database layer.
- **Saves ₹1.5L – ₹3.0L+/year in Dead Stock:** Monitors batches within 90 days of expiry and gives Pharmacists 1-click **20% clearance discounts** and **Supplier Return Debit Notes** before distributor return windows close.
- **AI Invoice Ingestion & Cost-Hike Audit:** Reads messy distributor bills (text or scanned images), extracts batch numbers/expiries/rates, flags supplier price hikes (`>=10%`) or pricing errors (`Sale Rate > MRP`), and lets staff edit before a Pharmacist/Admin commits to inventory.
- **Direct-to-Store Payments:** Dynamic Merchant UPI QR (for INR stores) + Card + Cash settlement goes straight into **the pharmacy owner's own bank account** (0% UPI MDR), never routed through a third-party wallet.
- **Global Ready:** Each pharmacy workspace gets isolated data, configurable currency (`₹`, `$`, `£`, `€`, `AED`, `KSh`), regional tax labels (`GST`, `VAT`, `Sales Tax`), and role-based team permissions.

---

## 2. End-to-End Architecture

Batchwise uses a decoupled **3-container Docker architecture** behind a single Nginx reverse-proxy gateway:

```mermaid
flowchart LR
    U["Pharmacy Staff / Admin Browser"] -->|"HTTP/HTTPS :80"| N["Nginx Container (Frontend + Reverse Proxy)"]
    N -->|"Static React SPA (/)"| R["React 19 + Vite + Tailwind v4 UI"]
    N -->|"Proxy /api/* and /admin/*"| D["Django 6 + DRF + Gunicorn Backend :8000"]
    N -->|"Serve /media/*"| M["Shared Media Volume (Invoice Scans)"]
    D <-->|"ORM + Row Locks (select_for_update)"| P["PostgreSQL 18 Database Container :5432"]
    D <-->|"Hybrid AI Provider"| AI["Cloud Vision LLM / Local Ollama / Rule Fallback"]
```

### Why This Architecture Works Well in Production
- **Same-Origin Routing via Nginx (`frontend/nginx.conf`):** Both the React UI (`/`) and Django API (`/api/`) are served under one domain/IP. That eliminates cross-origin (CORS) friction when moving from `localhost` to a live cloud server.
- **Concurrency Safety:** Checkout locks rows in PostgreSQL (`Batch.objects.select_for_update()`) inside `@transaction.atomic`, preventing two cashiers from accidentally overselling the last strip of medicine simultaneously.
- **Multi-Tenant Isolation:** Every `User`, `Product`, `Supplier`, `PurchaseBill`, `Customer`, and `SalesOrder` is scoped strictly to its `PharmacyProfile` tenant. One pharmacy can never read, bill, or tamper with another pharmacy's stock.

---

## 3. Technology Stack

| Layer | Technology | Role in Batchwise |
| :--- | :--- | :--- |
| **Frontend UI** | React 19, Vite 8, Tailwind CSS v4, Lucide Icons | Fast, responsive light-mode SaaS interface (`LandingPage`, `BillingPOS`, Dashboards, Thermal Receipt Printer) |
| **HTTP & State** | Axios (`frontend/src/api.js`) | Dynamic DRF Token header injection (`Authorization: Token ...`) and `401` session cleanup |
| **Web Server / Proxy** | Nginx (`frontend/nginx.conf`) | Serves built static bundle (`dist/`), serves `/media/`, and proxies `/api/` and `/admin/` to Gunicorn |
| **Backend API** | Python, Django 6.1, Django REST Framework 3.18 | Tenant-scoped REST APIs, serializers, atomic transactions, role permissions |
| **Authentication** | DRF TokenAuth + Django SessionAuth | 12-character password policy, workspace-isolated signup, role-gated endpoints |
| **Database** | PostgreSQL 18 (`psycopg` 3.3) | ACID inventory ledger, `select_for_update` row locks, audit logs |
| **Static Assets (API)** | WhiteNoise (`whitenoise`) | Serves Django Admin static files directly inside the Gunicorn container |
| **AI Extraction** | Hybrid `BaseLLMProvider` (`OpenAICompatibleProvider` / `OllamaProvider` / `RuleBasedFallbackProvider`) | Extracts supplier invoice scans/text into structured drafts + price/margin anomaly warnings |
| **Containerization** | Docker + Docker Compose | Reproducible 3-service deployment (`db`, `backend`, `frontend`) |

---

## 4. How the System Works: Core Workflows

### Workflow A: Workspace Onboarding & Team Governance
```mermaid
flowchart TD
    A["Store Owner visits Batchwise"] --> B["Clicks Create Workspace on AuthScreen"]
    B --> C["Enters Store Name, Country/Currency, Email, 12+ Char Password"]
    C --> D["Backend creates isolated PharmacyProfile + ADMIN User + DRF Token"]
    D --> E["Owner opens Store, Currency & Team Modal"]
    E --> F["Sets Drug License, Tax Rate, Merchant UPI VPA"]
    E --> G["Adds Cashier / Pharmacist / Inventory Staff accounts"]
```

### Workflow B: AI Purchase Bill Ingestion (Stock In)
1. **Capture:** Inventory Staff or Pharmacist opens **AI Purchases**, uploads a distributor invoice image (`bill_image`) and/or pastes OCR text.
2. **Extract & Audit:** `PurchaseBillAgent` runs the configured AI provider (`LLM_API_KEY` Cloud Vision -> Local Ollama -> Rule Fallback), matches drugs against that pharmacy's catalog, and flags:
   - `Sale Rate > MRP` violations
   - Negative/zero margins (`Purchase Rate >= Sale Rate`)
   - Supplier cost spikes (`+10%` or higher vs. the previous batch)
3. **Human Verification:** Staff edit any extracted line item inline (`PATCH /api/purchases/bills/<id>/update-items/`) while the bill is in `DRAFT` state (stock does not change yet).
4. **Atomic Commit:** Only a **Pharmacist or Admin** clicks **Approve & Add to Stock** (`POST /api/purchases/bills/<id>/approve/`), creating/updating `Batch` records and writing immutable `PURCHASE` entries in `StockMovement`.

### Workflow C: Counter POS Billing & Payment (Stock Out)
```mermaid
sequenceDiagram
    participant C as Cashier (BillingPOS)
    participant API as Django Sales Checkout
    participant DB as PostgreSQL
    participant PG as Payment Modal & Receipt

    C->>API: Search Drug / Press Enter on Barcode
    API-->>C: Non-expired batches sorted earliest expiry first (FEFO)
    Note over C: If stock = 0, UI suggests same-salt substitute
    C->>PG: Clicks Proceed to Payment (checks Rx fields if Restricted drug)
    PG-->>C: Shows Store's Dynamic UPI QR / Card / Cash Calculator
    C->>API: POST /api/sales/orders/checkout/
    API->>DB: select_for_update() lock batches + verify tenant + verify not expired
    API->>DB: Decrement stock + log SALE StockMovement + extract tax_amount
    API-->>PG: Returns SalesOrder Invoice + Payment Reference
    PG-->>C: Renders animated thermal slip with Store License & Tax breakdown
```

### Workflow D: Near-Expiry Mitigation (Pharmacist Clinical Board)
1. **90-Day Watchlist:** `BatchViewSet.near_expiry` filters active batches expiring within 90 days (`expiry_date > today`).
2. **Option 1 — 20% Clearance Sale:** Clicking **Apply 20% Clearance** calls `/api/inventory/batches/<id>/apply-discount/`, lowers `Batch.sale_rate` from MRP in PostgreSQL, and logs an `ADJUSTMENT` audit entry. POS immediately sells at the discounted price.
3. **Option 2 — Supplier Return Debit Note:** Clicking **Supplier Return Note** calls `/api/inventory/batches/<id>/supplier-return/`, atomically deducts returned stock, writes a `PURCHASE_RETURN` `StockMovement`, and issues a Debit Note ID (`DN-YYYYMMDD-...`) with total supplier credit value.
4. **Option 3 — Expired Disposal:** Batches past expiry are locked from POS automatically and can be written off to 0 via `/dispose-expired/` (`EXPIRED_DISPOSAL`).

---

## 5. System Modules Reference

### Backend Modules (`backend/`)

| App / Module | Key Models & Classes | Responsibility |
| :--- | :--- | :--- |
| **`accounts`** | `PharmacyProfile`, `User`, `IsAdminRole`, `IsPharmacistOrAdmin`, `IsBillingStaff`, `IsInventoryStaff`, `StoreProfileView`, `StaffManagementView` | Multi-tenant workspaces, localization/tax settings, merchant UPI validation, workspace signup, Admin team provisioning, role permissions |
| **`inventory`** | `Product`, `Batch`, `StockMovement`, `ProductViewSet`, `BatchViewSet`, `DashboardSummaryView` | Drug master catalog, FEFO batch ordering, immutable ledger, persisted discounts/returns/disposals, live KPI & 7-day sales aggregation |
| **`purchases`** | `Supplier`, `PurchaseBill`, `PurchaseItem`, `PurchaseBillViewSet` | Distributor directory, `DRAFT -> APPROVED` purchase workflow, inline draft editing, atomic batch creation |
| **`sales`** | `Customer`, `SalesOrder`, `SalesItem`, `SalesOrderViewSet` | Patient lookup, restricted Schedule H/Rx enforcement, atomic row-locked checkout, payment provider/UTR audit fields, inclusive tax calculation |
| **`ai_agent`** | `PurchaseBillAgent`, `OpenAICompatibleProvider`, `OllamaProvider`, `RuleBasedFallbackProvider`, `DraftPurchaseBillView`, `ReorderSuggestionsView` | Multimodal bill extraction, supplier rate-hike & MRP margin audits, low-stock reorder alerts |
| **`config`** | `settings.py`, `urls.py` | Environment-driven `.env` config, WhiteNoise static assets, SSL/CSRF proxy headers, `/api/health/` probe |

### Frontend Modules (`frontend/src/`)

| Component / File | Primary Roles | Responsibility |
| :--- | :--- | :--- |
| `api.js` & `utils/currency.js` | Shared | Configures `VITE_API_URL`, injects DRF `Token`, clears expired `401` sessions, formats multi-currency amounts |
| `LandingPage.jsx` | Public | Botanical full-color product showcase, FEFO value proposition, Sign In CTA |
| `AuthScreen.jsx` | Public | Login & Create Pharmacy Workspace (country/currency setup, 12-char password policy, email validation, dev-only quick-fill) |
| `AdminDashboard.jsx` | `ADMIN` | Live KPIs (today vs. yesterday delta), 7-day sales bar chart, live stock composition donut, expiry risk feed, Store Settings launch |
| `StoreSettingsModal.jsx` | `ADMIN` | Store license, global currency & tax editor, Merchant UPI VPA with ₹1 test QR preview, Team & Staff provisioning table |
| `PharmacistDashboard.jsx` | `ADMIN`, `PHARMACIST` | Near-expiry (<90d) action board executing real 20% clearance discounts and Supplier Return Debit Notes |
| `BillingPOS.jsx` | `ADMIN`, `PHARMACIST`, `COUNTER_STAFF` | Fast drug/salt/barcode search, FEFO batch selection, out-of-stock generic salt substitutes, mandatory Rx inputs for restricted drugs |
| `PaymentGatewayModal.jsx` | Billing Staff | Currency-aware payment modal: dynamic Store UPI QR + UTR field (`INR`), Card/EDC RRN, Cash change calculator |
| `ReceiptPrinter.jsx` | Billing Staff | Thermal tear-off & printable tax invoice dynamically showing store license, tax breakdown, doctor/Rx, and payment ref |
| `BatchInventory.jsx` | Non-Counter Staff | Searchable batch ledger (`All`, `Near Expiry`, `Expired`), summary depth cards, expired stock disposal |
| `AIPurchases.jsx` | `ADMIN`, `PHARMACIST`, `INVENTORY_STAFF` | Invoice image upload + text extraction, AI anomaly warnings, inline editable draft table, Pharmacist/Admin commit gate |

### Role-Based Access Matrix

| Capability | `ADMIN` | `PHARMACIST` | `COUNTER_STAFF` | `INVENTORY_STAFF` |
| :--- | :---: | :---: | :---: | :---: |
| Admin Overview & Live Analytics | ✅ | ❌ | ❌ | ❌ |
| Edit Store License, Tax & Bank UPI VPA | ✅ | ❌ | ❌ | ❌ |
| Create / Suspend Team Staff | ✅ | ❌ | ❌ | ❌ |
| Clinical Returns, Clearance Discounts & Dispose Expired | ✅ | ✅ | ❌ | ❌ |
| Counter POS Billing & Payment Terminal | ✅ | ✅ | ✅ | ❌ |
| Batch Ledger View | ✅ | ✅ | ❌ | ✅ |
| AI Invoice Draft Upload & Line Editing | ✅ | ✅ | ❌ | ✅ |
| Final Approve & Commit AI Draft to Stock | ✅ | ✅ | ❌ | ❌ |

---

## 6. How We Built Batchwise (Step-by-Step Development Journey)

1. **Core Pharmacy Engine:** Modeled `Product`, `Batch` (ordered by `expiry_date`), immutable `StockMovement`, and atomic PostgreSQL checkout (`select_for_update`) blocking expired batches.
2. **Light Full-Color SaaS UI:** Rebuilt the interface in an ivory/near-black/emerald aesthetic (`LandingPage`, `AdminDashboard`, `BillingPOS`, `BatchInventory`, `ReceiptPrinter`, `AIPurchases`).
3. **Authentication & Strict Validation:** Guarded all dashboards behind authentication, removed pre-login dashboard exposure, and added client + server validation requiring valid emails and 12+ character passwords.
4. **Dynamic Merchant UPI & Payment Audit Trail:** Fixed payment sub-provider mapping (`GPay`/`PhonePe`/`Paytm` -> `UPI`), eliminated hardcoded Batchwise VPA so funds settle directly to each store's `merchant_upi_vpa`, and persisted `payment_provider`, `payment_reference`, and cash change on `SalesOrder`.
5. **Production SaaS Hardening & Global Readiness:**
   - Added full `PharmacyProfile` multi-tenancy across all models and API ViewSets.
   - Replaced dev Basic Auth with per-user DRF `TokenAuthentication` and strict server-side role classes.
   - Wired `PharmacistDashboard` actions, `AdminDashboard` live SQL aggregations, Schedule H Rx enforcement, salt-substitute discovery, global currency/tax presets, cloud Vision/Ollama hybrid AI, and `audit_warnings`.
   - Packaged the app with multi-stage Dockerfiles, Nginx `/api/` + `/media/` reverse proxy, `.dockerignore`, and automated tests.

---

## 7. Complete Docker Deployment Guide (For Beginners Coming from Vercel)

### Vercel vs. Docker — Quick Mental Model
- On **Vercel**, you push a frontend (React) and Vercel builds `dist/` and serves it automatically. Backend & PostgreSQL usually live somewhere else separately.
- With **Docker Compose**, you run **all 3 parts of Batchwise together** cleanly on any laptop or Cloud Linux server (DigitalOcean, AWS EC2, Hetzner, Hostinger VPS, Railway, Render):
  1. `db`: PostgreSQL 18 database container (with persistent `postgres_data` disk volume)
  2. `backend`: Python + Django + Gunicorn + WhiteNoise container (auto-runs `migrate` on startup)
  3. `frontend`: Built React bundle served by Nginx + reverse-proxying `/api/` and `/media/`

---

### Option A: Test Docker Locally on Windows First
*(Note: Docker CLI was not installed on this machine yet during verification.)*

1. Install **Docker Desktop for Windows** and start it.
2. Open PowerShell in `c:\My Projects\Batchwise`:
   ```powershell
   Copy-Item .env.docker.example .env
   ```
3. Keep the defaults in `.env` for local HTTP testing (`DJANGO_SECURE_SSL=False`, `APP_PORT=80`).
4. Build and launch all 3 containers:
   ```powershell
   docker compose up -d --build
   ```
5. Check container status & logs:
   ```powershell
   docker compose ps
   docker compose logs -f backend
   ```
6. Open **http://localhost** in your browser, click **Create Workspace**, register your store, and start using Batchwise!
7. *(Optional)* Create a Django Admin superuser inside Docker:
   ```powershell
   docker compose exec backend python manage.py createsuperuser
   ```

---

### Option B: Deploy Live to a Cloud VPS (Real Public Website with HTTPS)

1. Rent an Ubuntu 24.04 VPS (e.g., DigitalOcean Droplet / Hetzner / AWS EC2, 2 GB RAM minimum) and point your domain `A` record (e.g., `batchwise.yourdomain.com`) to the server's public IP.
2. Install Docker on the Ubuntu server:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
3. Clone/upload the project folder onto the server, then configure production `.env`:
   ```bash
   cp .env.docker.example .env
   nano .env
   ```
   Update these production values in `.env`:
   - `DB_PASSWORD`: a strong random password
   - `DJANGO_SECRET_KEY`: a 50+ character random string
   - `DJANGO_DEBUG=False`
   - `DJANGO_ALLOWED_HOSTS=batchwise.yourdomain.com,www.batchwise.yourdomain.com`
   - `DJANGO_CORS_ALLOWED_ORIGINS=https://batchwise.yourdomain.com`
   - `DJANGO_CSRF_TRUSTED_ORIGINS=https://batchwise.yourdomain.com`
   - `DJANGO_SECURE_SSL=True` (once HTTPS is active on Caddy/Cloudflare)
   - `LLM_API_KEY`: your OpenAI/Gemini-compatible API key (recommended in cloud so invoice photo OCR works without a local GPU)
4. If using **Caddy** on the host for automatic free HTTPS (Let's Encrypt):
   - Set `APP_PORT=8080` in `.env` so Docker Nginx listens on `127.0.0.1:8080` while Caddy handles port `80`/`443` SSL:
     ```caddyfile
     batchwise.yourdomain.com {
         reverse_proxy localhost:8080
     }
     ```
5. Launch Batchwise:
   ```bash
   docker compose up -d --build
   ```
6. Verify health endpoint:
   ```bash
   curl https://batchwise.yourdomain.com/api/health/
   # Expected: {"status": "ok", "service": "batchwise-api"}
   ```

### Essential Day-to-Day Docker Commands
```bash
docker compose up -d --build   # Rebuild & restart after code updates
docker compose ps              # Check if db, backend, frontend are healthy
docker compose logs -f backend # Watch live Django logs
docker compose down            # Stop containers (database volume stays safe!)
```


---

## 8. Daily Database Backups & Restore Verification Guide

`docker-compose.yml` includes an automated `db_backup` container that runs daily `pg_dump` snapshots into `./backups/batchwise_YYYYMMDD_HHMMSS.sql.gz` and retains the last 14 days.

### How to Test a Database Restore Safely
Never assume a backup works until you restore it once:

```bash
# 1. Trigger a manual immediate backup on the server
docker compose exec -T db pg_dump -U batchwise_user -d batchwise_db | gzip > ./backups/manual_test.sql.gz

# 2. Restore into a separate scratch database to verify integrity without touching live data
docker compose exec -T db psql -U batchwise_user -d postgres -c "CREATE DATABASE restore_verify_db;"
gunzip -c ./backups/manual_test.sql.gz | docker compose exec -T db psql -U batchwise_user -d restore_verify_db

# 3. Verify row counts match production
docker compose exec -T db psql -U batchwise_user -d restore_verify_db -c "SELECT count(*) FROM inventory_batch; SELECT count(*) FROM sales_salesorder;"

# 4. Clean up the test database
docker compose exec -T db psql -U batchwise_user -d postgres -c "DROP DATABASE restore_verify_db;"
```
