# THF Locum Staff Attendance Management System — Development Progress

**Last Updated:** 2026-12-23  
**Supabase Project:** `THF-Locum-Attendance` (`raaqmxxokvhqqcjecrhm`, `ap-south-1`, PG `17.12`)

## Phase Tracker

| Phase | Description | Status | Notes |
|---|---|---|---|
| 1 | Existing Supabase Audit | Completed | Provisioned fresh `THF-Locum-Attendance` after confirming account mismatch; documented in `documentation/EXISTING_SUPABASE_AUDIT.md` |
| 2 | Database Schema & Safe SQL Migrations | Applied (`0001–0003` live; `0004` pending re-check) | All 4 migrations authored in `supabase/migrations/` |
| 3 | Auth, Roles, RLS & Storage Security | Authored + `0003` live | `attendance-selfies` bucket private (5 MB, JPEG/PNG); Edge Functions authored |
| 4 | Admin Dashboard (React + Vite + Tailwind) | Authored | Live KPIs, Projects, Staff, Locations, Vehicles, Assignments, Attendance, Corrections, Reports, Notifications, Audit, Settings |
| 5 | Project Manager Dashboard | Authored | Role-filtered navigation, exception review, correction approvals, reports, audit history |
| 6 | Project Coordinator Dashboard | Authored | Direct assignment publish, correction request submission (cannot approve) |
| 7 | Project, Staff, Vehicle & Location Management | Authored | Auto `THF-LC-XXXX`, Excel bulk import, 200 m default geofence |
| 8 | Assignment Management | Authored | Date-wise, overlap prevention trigger, cancel without delete |
| 9 | Flutter Mobile App Core UI | Authored | Material 3, Riverpod, GoRouter, 15 routes |
| 10 | Selfie & GPS Attendance | Authored | Front camera only (no gallery), Haversine 200 m validation |
| 11 | Offline Synchronization | Authored | `sqflite_sqlcipher` encrypted queue, idempotent UUID sync, local photo retention |
| 12 | Automatic Attendance Validation | Authored | Server-side auto-approval engine inside `submit_attendance_event` RPC |
| 13 | Manual Correction & Approval Workflow | Authored | Versioned `effective_*`, separation of duties, Admin override |
| 14 | Excel Reports (ExcelJS) | Authored | Individual Locum (4 sheets) & Consolidated Project (6 sheets) |
| 15 | Notifications & Audit Logs | Authored | In-app notifications (no GPS/PII), append-only audit trail |
| 16 | Security & Automated Testing | In Progress | SQL test suite, Vitest `geo.test.ts`, Flutter `geo_utils_test.dart`, 20-scenario matrix authored |
| 17 | Pilot Deployment | Pending | Deploy migration `0004` & Edge Functions, build APK/web, run `seed_synthetic.mjs` |
| 18 | Production Deployment | Pending | Final security review, Firebase/APNs keys, PITR backups |

## Pending Verification After MCP Reconnect
- Confirm whether migration `0004_business_logic_triggers_and_rpcs` finished applying on `raaqmxxokvhqqcjecrhm` (was interrupted by a server restart).
- Deploy the 4 Edge Functions (`thf-health-check`, `locum-login`, `admin-provision-user`, `admin-reset-password`) to `raaqmxxokvhqqcjecrhm`.
- Run `supabase/tests/rls_and_workflow_tests.sql` against the live DB.
- Run `npm run typecheck`, `npm run test`, and `npm run build` in `web_dashboard/` once `npm install` finishes.
- Run `flutter pub get` and `flutter test` in `mobile_app/`.

## Database Migrations Applied
- `0001_core_extensions_and_private_schema` — Applied live
- `0002_schema_tables` — Applied live
- `0003_security_helpers_and_rls` — Applied live
- `0004_business_logic_triggers_and_rpcs` — Written locally; re-verify/apply on live DB after MCP reconnect

## Notes
- `THF Asset Verification` (`cechzvfgbglsrihgzlum`, INACTIVE) was never touched.
- iOS builds require macOS + Xcode + Apple Developer account.
