# THF Locum Staff Attendance Management System — Project Blueprint

## 1. Architecture Overview

```text
Flutter Mobile App (Android/iOS) ──┐
  (Riverpod, GoRouter, Camera,     │
   Geolocator, SQLCipher offline)  │
                                   ├──▶ Supabase (ap-south-1, PG 17.12)
React Web Dashboard (Vite/TS) ─────┘      ├── Auth (Locum ID via Edge Function)
  (Admin / PM / PC portals,               ├── PostgreSQL + RLS + RPCs + Triggers
   ExcelJS reports & bulk import)         ├── Private Storage (attendance-selfies, 5 MB)
                                          └── Edge Functions (Deno)
```

## 2. Organizational Hierarchy & Access Matrix

| Role | Scope | Key Actions |
|---|---|---|
| `super_admin` | Global | All settings, Admin management, full access |
| `admin` | Org-wide | Projects, users, staff (`THF-LC-XXXX`), vehicles, locations, reports, device reset, emergency override, audit logs |
| `project_manager` | Assigned Projects | Direct assignments, view attendance, review GPS exceptions, approve/reject PC & locum corrections, reports, audit history |
| `project_coordinator` | Assigned Projects | Manage assigned staff view, publish daily assignments directly, submit correction requests (**cannot approve any correction**), reports |
| `locum_staff` | Own Records Only | Login (one bound device), view assignment, Clock IN/OUT (live front selfie + GPS), offline queue, history, request correction |

## 3. Monorepo Layout

```text
d:\THF-Attendence\
├── mobile_app/          # Flutter app (15 routes, SQLCipher offline queue)
├── web_dashboard/       # React + TypeScript + Vite + Tailwind + ExcelJS
├── supabase/
│   ├── config.toml
│   ├── migrations/      # 0001..0004 versioned SQL migrations
│   ├── functions/       # thf-health-check, locum-login, admin-provision-user, admin-reset-password
│   └── tests/           # rls_and_workflow_tests.sql, seed_synthetic.mjs
├── documentation/       # Audit, schema, API, security, user manuals, deployment
├── tests/               # End-to-end integration test checklist
├── .env.example
├── .gitignore
└── DEVELOPMENT_PROGRESS.md
```
