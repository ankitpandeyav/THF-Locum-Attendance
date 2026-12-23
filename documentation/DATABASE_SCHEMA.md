# Database Schema Reference

**Engine:** PostgreSQL 17.12 (`raaqmxxokvhqqcjecrhm`, `ap-south-1`)  
**Migrations:** `supabase/migrations/0001..0004`

## Core & Extended Tables (18 Total)

| # | Table | Purpose | RLS | Delete Policy |
|---|---|---|---|---|
| 1 | `projects` | Project master, PM ownership, district link | Yes | Restricted |
| 2 | `locations` | State → District → Block → Village + GPS + geofence radius (default 200 m) | Yes | Restricted |
| 3 | `mmu_vehicles` | Mobile Medical Unit vehicle master | Yes | Restricted |
| 4 | `staff` | Locum & staff profiles, auto `THF-LC-XXXX` ID, reporting lines | Yes | No delete |
| 5 | `user_roles` | Active RBAC role assignments (`super_admin`..`locum_staff`) | Yes | Admin/Super |
| 6 | `role_locations` | Location-scoped role bindings | Yes | Admin |
| 7 | `project_members` | Historical project membership & reporting lines | Yes | Restricted |
| 8 | `devices` | One active device per locum (partial unique index) | Yes | Revoke only |
| 9 | `device_registrations` | Append-only device registration/revocation/blocked-attempt log | Yes | Append-only |
| 10 | `duty_assignments` | Date-wise assignments with overlap prevention trigger | Yes | Cancel only |
| 11 | `attendance` | Immutable `original_*` evidence + versioned `effective_*` columns | Yes | No delete |
| 12 | `attendance_events` | Idempotent raw event log (`event_uuid` unique) | Yes | Append-only |
| 13 | `attendance_corrections` | Missing/incorrect IN/OUT requests | Yes | Cancel only |
| 14 | `correction_reviews` | Append-only PM approval/rejection/override trail | Yes | Append-only |
| 15 | `notifications` | In-app alerts (no GPS coords or PII in push text) | Yes | Own read update |
| 16 | `report_exports` | Audit trail of Excel downloads | Yes | Append-only |
| 17 | `audit_logs` | Append-only system audit log (mutation trigger blocks UPDATE/DELETE) | Yes | Append-only |
| 18 | `app_settings` | Configurable thresholds (`default_geofence_radius_m=200`, `max_gps_accuracy_m=100`, etc.) | Yes | Super/Admin update |

## Private Schema Helpers (`private.*`)
- `private.haversine_meters(lat1, lon1, lat2, lon2)`
- `private.next_locum_id()` → `THF-LC-0001`, `THF-LC-0002`, ...
- `private.has_role`, `is_admin`, `is_super_admin`, `primary_role`, `current_staff_id`, `is_project_pm`, `is_project_pc`, `is_project_supervisor`, `has_project_access`
- `private.prevent_mutation()` (enforces append-only tables)
- `private.write_audit_log(...)`

## Storage Bucket
- **`attendance-selfies`**: private (`public = false`), max 5 MB (`5242880`), MIME `image/jpeg`, `image/png`.
- Path pattern: `<staff_id>/<assignment_id>/<event_type>_<event_uuid>.jpg`.
