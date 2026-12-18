# TERAVIX — Vegetation & Plantation Monitoring

> **Monitor Vegetation. Understand Plantation Changes.**

TERAVIX is an enterprise geospatial intelligence SaaS platform built for Indonesian plantation enterprises, agricultural operators, and institutional teams monitoring **Coconut** (*Cocos nucifera*) and **Coffee** (*Coffea arabica / canephora*) estates using **Sentinel-2 Level-2A** satellite imagery, **PostGIS**, **Rasterio**, and **MapLibre GL JS**.

---

## Repository Structure

```text
.
├── Assets/                 # Brand assets (TERAVIX Orbital Logo)
├── backend/                # Python 3.12+ / FastAPI geospatial backend
│   ├── alembic/            # Database migrations
│   ├── app/
│   │   ├── api/v1/         # Versioned REST endpoints (/api/v1)
│   │   ├── analysis/       # Vegetation & change detection services
│   │   ├── core/           # Settings, database engine
│   │   ├── geospatial/     # Polygon validation, geodesic area, Rasterio/NumPy engine
│   │   ├── integrations/   # Sentinel Hub OAuth2, Catalog, Processing API + isolated Demo provider
│   │   ├── models/         # 15 SQLAlchemy ORM models (Postgres/PostGIS + SQLite dev)
│   │   ├── reports/        # ReportLab PDF & CSV generators
│   │   ├── schemas/        # Pydantic v2 validation schemas
│   │   ├── security/       # JWT (Local + Supabase), bcrypt, RBAC
│   │   └── tests/          # Pytest unit & integration tests
│   └── .env.example
├── database/               # PostgreSQL + PostGIS DDL, Supabase RLS policies, seeds
├── docs/                   # Architecture, deployment, and free-tier documentation
└── frontend/               # Next.js App Router + TypeScript + Tailwind + MapLibre GL JS
    └── .env.example
```

---

## Local Development Setup

### 1. Backend (FastAPI)

```powershell
cd backend
copy .env.example .env
# Create/activate virtualenv with Python 3.12+
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

- Swagger API Docs: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`
- Demo Workspace Login (when `ALLOW_DEMO_MODE=true` and DB is freshly seeded):
  - Email: `demo@teravix.id`
  - Password: `TeravixDemo2026!`

### 2. Frontend (Next.js)

```powershell
cd frontend
copy .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

---

## Testing Instructions

### Backend Tests (`pytest`)
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```
Covers polygon validation, geodesic hectare calculation, NDVI/NDMI division-by-zero & cloud masking, multi-band GeoTIFF processing, change detection, PDF/CSV report generation, RBAC, multi-tenant isolation, and strict `503` behavior when demo mode is disabled without Sentinel Hub credentials.

### Frontend Tests & Build (`vitest` + `next build`)
```powershell
cd frontend
npx tsc --noEmit
npm test
npm run build
```

---

## Documentation Index

- [Architecture & Security Model](docs/ARCHITECTURE.md)
- [Supabase, Sentinel Hub, Vercel & Render Deployment Guide](docs/DEPLOYMENT_AND_FREE_TIER.md)
- [PostgreSQL + PostGIS Schema](database/schema.sql)
- [Supabase Row Level Security Policies](database/rls_policies.sql)
