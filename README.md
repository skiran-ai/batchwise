# Batchwise — Precision Pharmacy ERP & FEFO POS

**Live App:** https://batchwise-three.vercel.app  
**API Service:** https://batchwise-n9dt.onrender.com/api/health/

Multi-tenant pharmacy operations platform enforcing **First-Expiry-First-Out (FEFO)** batch dispensing, PostgreSQL row-locked billing (`select_for_update`), pharmacist-reviewed AI supplier invoice extraction, and multi-provider authentication (`Email/Password`, `Phone OTP`, `Phone + Password`, `Google`, `Facebook`, `X`).

## Architecture
- **Frontend:** React 19, Vite, Tailwind CSS v4, Three.js (`3D clinical hero`), Lucide icons ([`frontend/`](./frontend))
- **Backend:** Django REST Framework, PostgreSQL, multi-tenant workspace isolation ([`backend/`](./backend))
- **Deploy Configs:** Vercel ([`frontend/vercel.json`](./frontend/vercel.json)) + Render ([`render.yaml`](./render.yaml)) + Docker Compose ([`docker-compose.yml`](./docker-compose.yml))

## Local Development

### Backend
```bash
cd backend
cp .env.example .env
# Edit .env with your PostgreSQL credentials and optional API keys
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 127.0.0.1:8000
```

### Frontend
```bash
cd frontend
cp .env.example .env
# Set VITE_API_URL=http://127.0.0.1:8000/api for local dev
npm install
npm run dev
```

## Deploying Frontend on Vercel + Backend on Render

1. **Backend (Render Blueprint via `render.yaml`):**
   - Connect this repository on Render and apply [`render.yaml`](./render.yaml).
   - Set environment variables in Render Dashboard (`FRONTEND_URL`, `BACKEND_PUBLIC_URL`, `DJANGO_CSRF_TRUSTED_ORIGINS`, `LLM_API_KEY`, `PLATFORM_UPI_VPA`, `PLATFORM_UPI_PHONE`, plus optional `EMAIL_HOST*`, `TWILIO_*`, and `GOOGLE_OAUTH_*` / `FACEBOOK_APP_*` / `TWITTER_OAUTH_*`).
2. **Frontend (Vercel):**
   - Import this repository on Vercel and set **Root Directory** to `frontend`.
   - Set **Environment Variables**: `VITE_API_URL=https://<your-render-service>.onrender.com/api` (plus optional `VITE_SENTRY_DSN`, `VITE_POSTHOG_KEY`).
   - Deploy (`frontend/vercel.json` handles SPA rewrites while serving `/assets/*` and `/images/*` directly).

## Security Notes
- Never commit `.env` files — all secrets belong strictly in environment variables (`.env` locally, Render/Vercel dashboard variables in production).
- In production (`DJANGO_DEBUG=False`), `DJANGO_SECRET_KEY` is mandatory and must not use placeholder values.
