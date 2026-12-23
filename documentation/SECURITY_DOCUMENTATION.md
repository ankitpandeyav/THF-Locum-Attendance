# Security Documentation

## Controls Implemented
1. **No service-role keys in clients:** Web & mobile apps use only `VITE_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_PUBLISHABLE_KEY`. Privileged actions run inside Edge Functions or `private`-schema `SECURITY DEFINER` RPCs.
2. **No `user_metadata` authorization:** Roles are stored in `public.user_roles` and `app_metadata`. Never read from editable `user_metadata`.
3. **Row Level Security on all 18 tables:** `anon` has zero table access (`REVOKE ALL`). All policies specify `TO authenticated` and wrap `(select auth.uid())`.
4. **Private Storage (`attendance-selfies`):** `public = false`, 5 MB max, JPEG/PNG only. Policies restrict uploads to the owner's `<staff_id>/` prefix and reads to the owner, project supervisors, or Admin. Signed URLs expire in 300 seconds.
5. **Non-enumerable login:** `locum-login` returns an identical generic `401` error for missing Locum IDs, inactive accounts, and wrong passwords.
6. **Separation of Duties (server-enforced):**
   - PCs cannot approve any correction.
   - PMs cannot approve their own correction or another project's correction.
   - Original evidence (`original_*`) is never overwritten; approved corrections update `effective_*` only and insert immutable `correction_reviews` rows.
7. **Append-only audit trail:** `audit_logs`, `correction_reviews`, and `attendance_events` block `UPDATE` and `DELETE` via `private.prevent_mutation()`.
8. **Offline data encryption:** Local offline queue uses `sqflite_sqlcipher` with a random 256-bit key stored in OS Keystore / Keychain (`flutter_secure_storage`). Local selfies are retained until server upload + DB confirmation succeeds.
9. **One-device binding:** Partial unique index `devices_one_active_per_staff_uidx` enforces one active device per locum. Replacement requires Admin authorization + reason + audit entry.
