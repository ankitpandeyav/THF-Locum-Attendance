-- Migration 0002: Complete THF Locum Staff Attendance schema (9 core + 9 extended tables)
-- Uses UUID primary keys, TIMESTAMPTZ, TEXT + CHECK constraints, and full FK indexing.

-- 1. Projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  project_code text not null unique,
  project_name text not null,
  description text,
  district_id uuid,
  project_manager_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'inactive', 'completed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Locations (State -> District -> Block -> Village)
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  location_code text not null unique,
  location_name text not null,
  location_type text not null check (location_type in ('state', 'district', 'block', 'village')),
  parent_location_id uuid references public.locations(id) on delete restrict,
  project_id uuid references public.projects(id) on delete set null,
  latitude numeric(10, 7) check (latitude is null or (latitude >= -90 and latitude <= 90)),
  longitude numeric(10, 7) check (longitude is null or (longitude >= -180 and longitude <= 180)),
  geofence_radius_m integer not null default 200 check (geofence_radius_m between 25 and 5000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.projects
  add constraint projects_district_id_fkey
  foreign key (district_id) references public.locations(id) on delete set null;

-- 3. MMU Vehicles
create table if not exists public.mmu_vehicles (
  id uuid primary key default gen_random_uuid(),
  vehicle_code text not null unique,
  registration_number text not null unique,
  project_id uuid references public.projects(id) on delete set null,
  district_id uuid references public.locations(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'maintenance', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Staff
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  locum_id text not null unique,
  full_name text not null,
  mobile_number text,
  email text unique,
  designation text not null default 'Locum Staff',
  programme text,
  project_id uuid references public.projects(id) on delete set null,
  district_id uuid references public.locations(id) on delete set null,
  assigned_pm_user_id uuid references auth.users(id) on delete set null,
  assigned_pc_user_id uuid references auth.users(id) on delete set null,
  joining_date date,
  profile_photo_path text,
  account_status text not null default 'active' check (account_status in ('active', 'inactive', 'suspended')),
  must_change_password boolean not null default true,
  is_locum boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. User Roles
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('super_admin', 'admin', 'project_manager', 'project_coordinator', 'locum_staff')),
  is_active boolean not null default true,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  unique (user_id, role)
);

-- 6. Role Locations
create table if not exists public.role_locations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  role text not null check (role in ('super_admin', 'admin', 'project_manager', 'project_coordinator', 'locum_staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, location_id, role)
);

-- 7. Project Members (preserves historical reporting relationships)
create table if not exists public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null check (member_role in ('project_manager', 'project_coordinator', 'locum_staff')),
  reports_to_user_id uuid references auth.users(id) on delete set null,
  is_active boolean not null default true,
  assigned_from timestamptz not null default now(),
  assigned_until timestamptz,
  created_at timestamptz not null default now()
);

-- 8. Devices (one active device per locum)
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_identifier_hash text not null,
  platform text not null check (platform in ('android', 'ios', 'web')),
  device_model text,
  os_version text,
  app_version text,
  status text not null default 'active' check (status in ('active', 'revoked', 'blocked')),
  registered_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id) on delete set null,
  revoke_reason text,
  last_seen_at timestamptz not null default now()
);

create unique index if not exists devices_one_active_per_staff_uidx
  on public.devices (staff_id) where status = 'active';

-- 9. Device Registrations History
create table if not exists public.device_registrations (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete restrict,
  device_id uuid references public.devices(id) on delete set null,
  previous_device_id uuid references public.devices(id) on delete set null,
  action text not null check (action in ('registered', 'replaced', 'revoked', 'blocked_attempt')),
  authorized_by uuid references auth.users(id) on delete set null,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 10. Duty Assignments
create table if not exists public.duty_assignments (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  assignment_date date not null,
  mmu_vehicle_id uuid references public.mmu_vehicles(id) on delete set null,
  district_id uuid references public.locations(id) on delete set null,
  block_id uuid references public.locations(id) on delete set null,
  village_id uuid references public.locations(id) on delete set null,
  expected_in_time time not null,
  expected_out_time time not null,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_pm_user_id uuid references auth.users(id) on delete set null,
  assigned_pc_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'published' check (status in ('draft', 'published', 'completed', 'cancelled')),
  remarks text,
  cancelled_reason text,
  cancelled_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint duty_assignments_time_order_chk check (expected_out_time > expected_in_time)
);

-- 11. Attendance (immutable original evidence + versioned effective timestamps)
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null unique references public.duty_assignments(id) on delete restrict,
  staff_id uuid not null references public.staff(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  attendance_date date not null,
  -- Snapshot of expected village coordinates
  assigned_latitude numeric(10, 7),
  assigned_longitude numeric(10, 7),
  geofence_radius_m integer not null default 200,
  -- Immutable original Clock IN evidence
  original_in_at timestamptz,
  original_in_device_at timestamptz,
  original_in_lat numeric(10, 7),
  original_in_lng numeric(10, 7),
  original_in_accuracy_m numeric(8, 2),
  original_in_distance_m numeric(10, 2),
  original_in_selfie_path text,
  original_in_gps_status text check (original_in_gps_status is null or original_in_gps_status in ('valid', 'outside_geofence', 'poor_accuracy', 'unavailable', 'manual')),
  original_in_is_offline boolean not null default false,
  -- Immutable original Clock OUT evidence
  original_out_at timestamptz,
  original_out_device_at timestamptz,
  original_out_lat numeric(10, 7),
  original_out_lng numeric(10, 7),
  original_out_accuracy_m numeric(8, 2),
  original_out_distance_m numeric(10, 2),
  original_out_selfie_path text,
  original_out_gps_status text check (original_out_gps_status is null or original_out_gps_status in ('valid', 'outside_geofence', 'poor_accuracy', 'unavailable', 'manual')),
  original_out_is_offline boolean not null default false,
  -- Effective values (updated only by approved correction or admin override)
  effective_in_at timestamptz,
  effective_out_at timestamptz,
  working_minutes integer,
  working_hours numeric(6, 2),
  -- Workflow & validation state
  attendance_status text not null default 'in_progress' check (attendance_status in ('in_progress', 'approved', 'exception', 'rejected', 'corrected')),
  approval_mode text check (approval_mode is null or approval_mode in ('auto', 'manual_pm', 'admin_override')),
  exception_reasons text[] not null default '{}',
  is_offline_submitted boolean not null default false,
  has_pending_correction boolean not null default false,
  correction_version integer not null default 0,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 12. Attendance Events (raw idempotent event log for online & offline sync)
create table if not exists public.attendance_events (
  id uuid primary key default gen_random_uuid(),
  event_uuid uuid not null unique,
  attendance_id uuid references public.attendance(id) on delete restrict,
  assignment_id uuid not null references public.duty_assignments(id) on delete restrict,
  staff_id uuid not null references public.staff(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  event_type text not null check (event_type in ('clock_in', 'clock_out')),
  device_id uuid references public.devices(id) on delete set null,
  selfie_path text,
  latitude numeric(10, 7),
  longitude numeric(10, 7),
  gps_accuracy_m numeric(8, 2),
  distance_from_village_m numeric(10, 2),
  gps_status text not null default 'unavailable' check (gps_status in ('valid', 'outside_geofence', 'poor_accuracy', 'unavailable', 'manual')),
  device_captured_at timestamptz not null,
  server_received_at timestamptz not null default now(),
  is_offline boolean not null default false,
  sync_status text not null default 'synced' check (sync_status in ('synced', 'flagged', 'rejected')),
  validation_notes text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 13. Attendance Corrections
create table if not exists public.attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid references public.attendance(id) on delete restrict,
  assignment_id uuid not null references public.duty_assignments(id) on delete restrict,
  staff_id uuid not null references public.staff(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  attendance_date date not null,
  correction_type text not null check (correction_type in ('missing_in', 'missing_out', 'incorrect_in', 'incorrect_out', 'missing_both', 'other')),
  original_in_at timestamptz,
  proposed_in_at timestamptz,
  original_out_at timestamptz,
  proposed_out_at timestamptz,
  reason text not null,
  evidence_path text,
  requested_by uuid not null references auth.users(id) on delete restrict,
  requested_by_role text not null,
  assigned_pm_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled', 'overridden')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 14. Correction Reviews (versioned approval/rejection trail)
create table if not exists public.correction_reviews (
  id uuid primary key default gen_random_uuid(),
  correction_id uuid not null references public.attendance_corrections(id) on delete restrict,
  reviewer_user_id uuid not null references auth.users(id) on delete restrict,
  reviewer_role text not null,
  decision text not null check (decision in ('approved', 'rejected', 'admin_override', 'returned')),
  remarks text not null,
  previous_status text,
  new_status text,
  previous_effective_in timestamptz,
  previous_effective_out timestamptz,
  new_effective_in timestamptz,
  new_effective_out timestamptz,
  created_at timestamptz not null default now()
);

-- 15. Notifications (no sensitive GPS coordinates or raw PII in push bodies)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  event_type text not null,
  title text not null,
  body text not null,
  entity_type text,
  entity_id uuid,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- 16. Report Exports Log
create table if not exists public.report_exports (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references auth.users(id) on delete restrict,
  report_type text not null check (report_type in ('individual_locum', 'consolidated_project', 'staff_export', 'audit_export')),
  project_id uuid references public.projects(id) on delete set null,
  staff_id uuid references public.staff(id) on delete set null,
  filters jsonb not null default '{}'::jsonb,
  file_name text not null,
  row_count integer not null default 0,
  created_at timestamptz not null default now()
);

-- 17. Audit Logs (append-only)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_role text,
  action text not null,
  entity_table text not null,
  entity_id uuid,
  original_values jsonb,
  new_values jsonb,
  reason text,
  project_id uuid references public.projects(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 18. App Settings
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (key, value, description) values
  ('default_geofence_radius_m', '200'::jsonb, 'Default GPS geofence radius in metres around assigned village coordinates'),
  ('max_gps_accuracy_m', '100'::jsonb, 'Maximum acceptable GPS accuracy radius in metres for auto-approval'),
  ('auto_approve_offline', 'false'::jsonb, 'Whether offline-captured events may auto-approve without PM review'),
  ('selfie_max_bytes', '5242880'::jsonb, 'Maximum selfie image upload size in bytes (5 MB)'),
  ('locum_id_prefix', '"THF-LC-"'::jsonb, 'Prefix used for automatically generated Locum Staff IDs'),
  ('organization_name', '"The Hans Foundation"'::jsonb, 'Display organization name for branding and reports')
on conflict (key) do nothing;

-- ============================================================
-- Foreign-Key & Lookup Indexes
-- ============================================================
create index if not exists idx_projects_district_id on public.projects (district_id);
create index if not exists idx_projects_pm_user_id on public.projects (project_manager_user_id);
create index if not exists idx_projects_status on public.projects (status);

create index if not exists idx_locations_parent_id on public.locations (parent_location_id);
create index if not exists idx_locations_project_id on public.locations (project_id);
create index if not exists idx_locations_type_active on public.locations (location_type, is_active);

create index if not exists idx_mmu_vehicles_project_id on public.mmu_vehicles (project_id);
create index if not exists idx_mmu_vehicles_district_id on public.mmu_vehicles (district_id);
create index if not exists idx_mmu_vehicles_status on public.mmu_vehicles (status);

create index if not exists idx_staff_user_id on public.staff (user_id);
create index if not exists idx_staff_project_id on public.staff (project_id);
create index if not exists idx_staff_district_id on public.staff (district_id);
create index if not exists idx_staff_pm_user_id on public.staff (assigned_pm_user_id);
create index if not exists idx_staff_pc_user_id on public.staff (assigned_pc_user_id);
create index if not exists idx_staff_status on public.staff (account_status);

create index if not exists idx_user_roles_user_id on public.user_roles (user_id) where is_active = true;
create index if not exists idx_user_roles_role on public.user_roles (role) where is_active = true;

create index if not exists idx_role_locations_user_id on public.role_locations (user_id);
create index if not exists idx_role_locations_location_id on public.role_locations (location_id);

create index if not exists idx_project_members_project_user on public.project_members (project_id, user_id) where is_active = true;
create index if not exists idx_project_members_user_id on public.project_members (user_id);
create index if not exists idx_project_members_reports_to on public.project_members (reports_to_user_id);

create index if not exists idx_devices_staff_id on public.devices (staff_id);
create index if not exists idx_devices_user_id on public.devices (user_id);
create index if not exists idx_device_regs_staff_id on public.device_registrations (staff_id);
create index if not exists idx_device_regs_device_id on public.device_registrations (device_id);

create index if not exists idx_assignments_staff_date on public.duty_assignments (staff_id, assignment_date);
create index if not exists idx_assignments_project_date on public.duty_assignments (project_id, assignment_date);
create index if not exists idx_assignments_vehicle_id on public.duty_assignments (mmu_vehicle_id);
create index if not exists idx_assignments_district_id on public.duty_assignments (district_id);
create index if not exists idx_assignments_block_id on public.duty_assignments (block_id);
create index if not exists idx_assignments_village_id on public.duty_assignments (village_id);
create index if not exists idx_assignments_pm_user_id on public.duty_assignments (assigned_pm_user_id);
create index if not exists idx_assignments_pc_user_id on public.duty_assignments (assigned_pc_user_id);
create index if not exists idx_assignments_status on public.duty_assignments (status);

create index if not exists idx_attendance_staff_date on public.attendance (staff_id, attendance_date);
create index if not exists idx_attendance_project_date on public.attendance (project_id, attendance_date);
create index if not exists idx_attendance_status on public.attendance (attendance_status);
create index if not exists idx_attendance_reviewed_by on public.attendance (reviewed_by);

create index if not exists idx_attendance_events_attendance_id on public.attendance_events (attendance_id);
create index if not exists idx_attendance_events_assignment_id on public.attendance_events (assignment_id);
create index if not exists idx_attendance_events_staff_id on public.attendance_events (staff_id);
create index if not exists idx_attendance_events_project_id on public.attendance_events (project_id);
create index if not exists idx_attendance_events_device_id on public.attendance_events (device_id);

create index if not exists idx_corrections_attendance_id on public.attendance_corrections (attendance_id);
create index if not exists idx_corrections_assignment_id on public.attendance_corrections (assignment_id);
create index if not exists idx_corrections_staff_id on public.attendance_corrections (staff_id);
create index if not exists idx_corrections_project_status on public.attendance_corrections (project_id, status);
create index if not exists idx_corrections_pm_status on public.attendance_corrections (assigned_pm_user_id, status);
create index if not exists idx_corrections_requested_by on public.attendance_corrections (requested_by);
create index if not exists idx_corrections_reviewed_by on public.attendance_corrections (reviewed_by);

create index if not exists idx_correction_reviews_correction_id on public.correction_reviews (correction_id);
create index if not exists idx_correction_reviews_reviewer on public.correction_reviews (reviewer_user_id);

create index if not exists idx_notifications_recipient_read on public.notifications (recipient_user_id, is_read, created_at desc);
create index if not exists idx_notifications_project_id on public.notifications (project_id);

create index if not exists idx_report_exports_requested_by on public.report_exports (requested_by);
create index if not exists idx_report_exports_project_id on public.report_exports (project_id);
create index if not exists idx_report_exports_staff_id on public.report_exports (staff_id);

create index if not exists idx_audit_logs_actor on public.audit_logs (actor_user_id);
create index if not exists idx_audit_logs_entity on public.audit_logs (entity_table, entity_id);
create index if not exists idx_audit_logs_project_created on public.audit_logs (project_id, created_at desc);
create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);

-- Updated_at triggers
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'projects', 'locations', 'mmu_vehicles', 'staff',
    'duty_assignments', 'attendance', 'attendance_corrections', 'app_settings'
  ] loop
    execute format(
      'drop trigger if exists trg_%I_updated_at on public.%I;
       create trigger trg_%I_updated_at before update on public.%I
       for each row execute function private.handle_updated_at();',
      tbl, tbl, tbl, tbl
    );
  end loop;
end;
$$;
