# TERAVIX — Setup, Deployment & Free-Tier Limitations Guide

## 1. Supabase Setup (PostgreSQL + PostGIS + Auth)

1. Create a new Supabase project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** and run:
   - `database/schema.sql` (enables `postgis`, creates all 15 tables, SRID 4326 geometry columns, and GiST spatial indexes)
   - `database/rls_policies.sql` (enables Row Level Security and tenant isolation policies)
   - `database/seed.sql` (seeds Coconut & Coffee commodities and NDVI/NDMI index metadata)
3. Copy your PostgreSQL connection string (`DATABASE_URL=postgresql+psycopg://postgres:<password>@db.<ref>.supabase.co:5432/postgres?sslmode=require`) and JWT secret into `backend/.env`.
4. Optionally run Alembic migrations from `backend/`:
   ```bash
   alembic upgrade head
   ```

## 2. Sentinel Hub Setup

1. Create an OAuth client in your Sentinel Hub Dashboard (`Dashboard -> User Settings -> OAuth clients`).
2. Add credentials to `backend/.env`:
   ```env
   SENTINEL_HUB_CLIENT_ID=your-client-id
   SENTINEL_HUB_CLIENT_SECRET=your-client-secret
   ALLOW_DEMO_MODE=false
   ```
3. Reference official docs: https://docs.sentinel-hub.com/api/latest/

## 3. Deploying Frontend to Vercel

1. Import the GitHub repository into Vercel.
2. Set **Root Directory** to `frontend`.
3. Add Environment Variable:
   - `NEXT_PUBLIC_API_URL=https://<your-render-backend>.onrender.com/api/v1`
4. Deploy (`npm run build`).

## 4. Deploying Backend to Render

1. Create a **Web Service** on Render pointing to the GitHub repository.
2. Set **Root Directory** to `backend`.
3. **Build Command**: `pip install -r requirements.txt`
4. **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
5. Configure environment variables (`DATABASE_URL`, `JWT_SECRET_KEY`, `SENTINEL_HUB_CLIENT_ID`, `SENTINEL_HUB_CLIENT_SECRET`, `CORS_ORIGINS`).

## 5. Free-Tier Limitations & Upgrade Requirements

The MVP architecture uses free/open-source tooling wherever practical, **but production enterprise operation cannot run indefinitely at zero cost**:

| Component | Free-Tier Limits | Production Upgrade Path |
|---|---|---|
| **Vercel Hobby** | 100 GB bandwidth/mo, non-commercial terms | Vercel Pro (\$20+/mo) for commercial SaaS teams |
| **Render Free** | 512 MB RAM, spins down after 15 min idle, ephemeral disk | Render Starter/Standard (2+ GB RAM for Rasterio/GDAL) + external S3/Supabase Storage |
| **Supabase Free** | 500 MB DB, 1 GB storage, pauses after 7 days inactivity | Supabase Pro (\$25+/mo) for persistent PostGIS, automated backups, and higher storage |
| **Sentinel Hub** | Free trial / limited Processing Units (PU) & rate limits | Commercial Sentinel Hub subscription scaled by processed hectares & scene frequency |
