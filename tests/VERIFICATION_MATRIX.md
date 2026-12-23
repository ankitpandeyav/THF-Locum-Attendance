# Verification Matrix — 20 Mandatory Test Scenarios

| # | Scenario | Enforced Layer | Automated Test / Verification Artifact |
|---|---|---|---|
| 1 | Authentication (Locum ID + Password) | Edge Function `locum-login` + Supabase Auth | Non-enumerable generic 401; `auth_service.dart` |
| 2 | Role Authorization | `public.user_roles` + `private.*` RLS helpers | `supabase/tests/rls_and_workflow_tests.sql` |
| 3 | Project Isolation | `private.is_project_supervisor` / `has_project_access` | `supabase/tests/rls_and_workflow_tests.sql` |
| 4 | Locum Assignment (with overlap guard) | `trg_duty_assignments_overlap` | Migration `0004` trigger |
| 5 | Duplicate Clock IN blocked | `submit_attendance_event` RPC | `FOR UPDATE` row lock check |
| 6 | Duplicate Clock OUT blocked | `submit_attendance_event` RPC | `original_out_at is not null` guard |
| 7 | Missing Clock OUT / OUT without IN | `submit_attendance_event` RPC | `original_in_at is null` guard |
| 8 | GPS Haversine validation (200 m default) | PG + TS + Dart Haversine | `geo.test.ts`, `geo_utils_test.dart`, SQL test |
| 9 | GPS exceptions (outside / poor accuracy / unavailable) | `submit_attendance_event` RPC | Sets `attendance_status = 'exception'` + notifies PM |
| 10 | Offline synchronization | `sqflite_sqlcipher` + `SyncService` | Encrypted local queue; retains photo until server ack |
| 11 | Duplicate offline sync prevention | `attendance_events.event_uuid` unique index | `submit_attendance_event` idempotent return |
| 12 | One device per locum | `devices_one_active_per_staff_uidx` + RPC | `register_or_verify_device` & `replace_staff_device` |
| 13 | Correction submission | `attendance_corrections` insert RLS + trigger | Routes to PM & marks `has_pending_correction = true` |
| 14 | PC self-approval prevention | `review_attendance_correction` RPC | Hard exception for `project_coordinator` |
| 15 | Wrong PM approval prevention | `review_attendance_correction` RPC | Checks `is_project_pm` + `assigned_pm_user_id` |
| 16 | Correct PM approval | `review_attendance_correction` RPC | Updates `effective_*` only, preserves `original_*`, inserts `correction_reviews` |
| 17 | Admin override | `review_attendance_correction` RPC | Mandatory remarks + `admin_override` audit log |
| 18 | Excel export (Individual + Consolidated) | `excelReports.ts` (ExcelJS) | Excludes pending/rejected corrections from approved totals |
| 19 | Unauthorized data access | RLS on all 18 tables; `anon` revoked | `supabase/tests/rls_and_workflow_tests.sql` |
| 20 | Storage privacy (`attendance-selfies`) | Private bucket + folder-scoped Storage RLS | `selfies_insert_own` & `selfies_select_authorized` |
