# THF Locum Staff Attendance Management System

Production-ready monorepo for **The Hans Foundation (THF)** built with **Flutter**, **React + TypeScript + Vite + Tailwind + ExcelJS**, and **Supabase (PostgreSQL 17 + RLS + Edge Functions + Private Storage)**.

## Structure
- `supabase/` — Versioned SQL migrations (`0001..0004`), Edge Functions (`thf-health-check`, `locum-login`, `admin-provision-user`, `admin-reset-password`), SQL verification suite, and synthetic 200-staff seed script.
- `web_dashboard/` — Responsive Admin, Project Manager, and Project Coordinator dashboard with real Supabase connections and ExcelJS reporting.
- `mobile_app/` — Flutter Android/iOS app (15 routes, live front-camera selfie, GPS geofencing, SQLCipher encrypted offline queue, one-device binding).
- `documentation/` — Audit, blueprint, schema, API, security, user manuals, and deployment/backup guides.
- `tests/` — 20-scenario verification matrix.

## Quick Start
See [DEPLOYMENT_GUIDE.md](file:///d:/THF-Attendence/documentation/DEPLOYMENT_GUIDE.md) and [DEVELOPMENT_PROGRESS.md](file:///d:/THF-Attendence/DEVELOPMENT_PROGRESS.md).
