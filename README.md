# AI Energy Forecasting & 3D Building Energy Twin

Interactive 3D Smart Building Energy Digital Twin with real-time telemetry ingestion, PostgreSQL (Supabase) persistence, and energy load forecasting.

**Live Deployment:** https://ai-energy-forecasting-twin.vercel.app

## Project Structure

- `frontend/` — Next.js 15 + React 19 + Three.js interactive 3D energy dashboard with serverless API routes (`/api/v1/telemetry`, `/api/v1/ui-state`, `/api/v1/forecast`, `/api/v1/health/*`).
- `new-energy-twin-backend/` — Local Node.js Express telemetry server (`server.js`), Python FastAPI ML forecast service (`main.py`, `forecast_service.py`), SQL schema (`init_db.sql`), and model trainer (`train_model.py`).
- `start-all.sh` — Starts the Node telemetry server (4001), Python FastAPI server (8000), and Next.js dev server (3000) together locally.

## Local Development

1. Configure environment variables:
   - `new-energy-twin-backend/.env` with `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL`, `DATABASE_URL`
   - `frontend/.env.local` with `TELEMETRY_BACKEND_URL=http://127.0.0.1:4001` and `FORECAST_BACKEND_URL=http://127.0.0.1:8000`
2. Install dependencies:
   ```bash
   cd frontend && npm install
   cd ../new-energy-twin-backend && npm install
   ```
3. Run all services:
   ```bash
   ./start-all.sh
   ```
4. Open http://localhost:3000.

## Deployment (Vercel)

Deploy `frontend/` to Vercel with `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, and `DB_SSL=true` configured in Vercel Project Environment Variables.
