# API & RPC Documentation

## Supabase Edge Functions

### `GET /functions/v1/thf-health-check` (`verify_jwt = false`)
Returns `{ status: "healthy", service: "thf-locum-attendance", database: "connected", timestamp }`.

### `POST /functions/v1/locum-login` (`verify_jwt = false`)
Resolves a Locum ID (`THF-LC-0001`) or email server-side and returns a Supabase Auth session.
- **Request:** `{ "locum_id": "THF-LC-0001", "password": "..." }`
- **Failure:** Always returns `401` `{ "error": "Invalid Locum ID or password." }` (prevents user enumeration).

### `POST /functions/v1/admin-provision-user` (`verify_jwt = true`)
Requires `admin` or `super_admin` caller (`admin`/`super_admin` role creation requires `super_admin`).
Creates Auth user (`app_metadata.role`), `staff` row (auto `THF-LC-XXXX`), `user_roles`, `project_members`, and `audit_logs`.

### `POST /functions/v1/admin-reset-password` (`verify_jwt = true`)
Requires `admin` or `super_admin`. Sets temporary password, flags `must_change_password = true`, writes audit log.

## PostgreSQL RPC Functions (`public.*`, authenticated only)

| Function | Purpose |
|---|---|
| `get_my_context()` | Returns `{ user_id, primary_role, roles, staff }` |
| `register_or_verify_device(hash, platform, model, os, app)` | Enforces one active device per locum |
| `replace_staff_device(staff_id, reason)` | Admin-only device revocation preserving history |
| `submit_attendance_event(event_uuid, assignment_id, event_type, device_hash, selfie_path, lat, lng, accuracy_m, captured_at, is_offline, metadata)` | Idempotent Clock IN/OUT processor with Haversine GPS validation & auto-approval engine |
| `review_attendance_correction(correction_id, decision, remarks)` | Separation-of-duties approval (`approved` / `rejected` / `admin_override`) |
| `review_attendance_exception(attendance_id, decision, remarks)` | PM/Admin review of GPS/offline exception records |
