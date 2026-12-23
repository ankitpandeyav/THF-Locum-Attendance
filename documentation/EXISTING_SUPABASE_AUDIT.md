# Existing Supabase Audit — Phase 1

**Audit Date:** 2026-12-23  
**Project Name:** `THF-Locum-Attendance`  
**Project Reference (ID):** `raaqmxxokvhqqcjecrhm`  
**Organization:** `ankitpandeyav's Org` (`wuzcnwmcuzctcyvlawou`)  
**Region:** `ap-south-1` (Mumbai)  
**Database Engine:** PostgreSQL `17.12.0.012` (`ga`)  
**Project URL:** `https://raaqmxxokvhqqcjecrhm.supabase.co`  
**Status:** `ACTIVE_HEALTHY`

---

## 1. Executive Summary & Deviation from Previously Recorded Details

Before making any database modifications, the connected Supabase account was audited via Supabase MCP.

### Account Inspection Findings
- Only one pre-existing project was visible in the connected account: `THF Asset Verification` (`cechzvfgbglsrihgzlum`, region `ap-southeast-1`, Postgres `17.6.1.127`, status **`INACTIVE`**).
- No pre-existing project named `THF-Locum-Attendance` was found in the connected account.
- **Decision Confirmed by Project Owner (2026-12-23):** Provision a brand-new Supabase project named **`THF-Locum-Attendance`** in `ankitpandeyav's Org` (`ap-south-1`) without touching or restoring `THF Asset Verification`.

### Baseline State of `THF-Locum-Attendance` (`raaqmxxokvhqqcjecrhm`)
| Resource | Expected (from Master Prompt) | Actual Found (Fresh Project) | Action Required |
|---|---|---|---|
| `public.staff` | Exists | Not present | Create in migration `0002` |
| `public.locations` | Exists | Not present | Create in migration `0002` |
| `public.user_roles` | Exists | Not present | Create in migration `0002` |
| `public.role_locations` | Exists | Not present | Create in migration `0002` |
| `public.duty_assignments` | Exists | Not present | Create in migration `0002` |
| `public.attendance` | Exists | Not present | Create in migration `0002` |
| `public.attendance_corrections` | Exists | Not present | Create in migration `0002` |
| `public.devices` | Exists | Not present | Create in migration `0002` |
| `public.audit_logs` | Exists | Not present | Create in migration `0002` |
| Additional tables (`projects`, `project_members`, `mmu_vehicles`, `attendance_events`, `correction_reviews`, `notifications`, `report_exports`, `device_registrations`, `app_settings`) | Required extensions | Not present | Create in migration `0002` |
| RLS policies | Configured | None (`public` schema empty) | Create in migration `0003` |
| Storage bucket `attendance-selfies` | Private, 5 MB max, JPEG/PNG | Not present | Create in migration `0003` |
| Edge Function `thf-health-check` | Exists | None deployed | Deploy `thf-health-check` + auth/provisioning functions |
| Auth config | Locum ID + Password | Default Supabase Auth | Implement secure server-side `locum-login` & `admin-provision-user` Edge Functions |
| Existing data | Unknown | 0 rows (brand-new project) | Schema clean; reproducible synthetic seed script created separately |

---

## 2. API Keys Inventory (Public / Publishable Only)

- **Publishable Key (`default`):** `sb_publishable_...` (configured locally in `.env.local`, never hardcoded in source control)
- **Legacy `anon` Key:** Enabled (kept for SDK compatibility where needed; prefer publishable key for new clients)
- **Service Role / Secret Key:** Never stored in frontend or mobile source; used only inside Supabase Edge Functions via runtime environment variables.

---

## 3. Existing Database Objects

- **Tables in `public`:** `[]` (none)
- **Deployed Edge Functions:** `[]` (none)
- **Schema Migrations Applied:** `[]` (none)

---

## 4. Safety Guarantees Observed

- Did **not** touch, restore, or modify `THF Asset Verification` (`cechzvfgbglsrihgzlum`).
- Did **not** hardcode service-role keys, database passwords, or secrets in any repository file.
- All schema creation will be applied via versioned SQL migrations tracked in `supabase/migrations/`.
- Synthetic test data (5 PMs, 10 PCs, 200 locum staff) will live in a separate script (`supabase/tests/seed_synthetic.mjs` / SQL) rather than being baked into core schema migrations.
