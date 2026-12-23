-- Migration 0003: Private Security Helper Functions, RLS Policies, and Private Storage Bucket
-- Follows Supabase best practices:
--   - SECURITY DEFINER helpers live in non-exposed `private` schema with `set search_path = ''`
--   - Wrap auth.uid() in (select auth.uid()) for planner caching
--   - Never use auth.role(); always specify TO authenticated
--   - UPDATE policies always include both USING and WITH CHECK
--   - Storage bucket `attendance-selfies` is private, 5 MB max, JPEG/PNG only

-- ============================================================
-- 1. Private Authorization Helper Functions
-- ============================================================
create or replace function private.has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role = p_role
      and ur.is_active = true
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role in ('super_admin', 'admin')
      and ur.is_active = true
  );
$$;

create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role = 'super_admin'
      and ur.is_active = true
  );
$$;

create or replace function private.primary_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select ur.role
  from public.user_roles ur
  where ur.user_id = (select auth.uid())
    and ur.is_active = true
  order by case ur.role
    when 'super_admin' then 1
    when 'admin' then 2
    when 'project_manager' then 3
    when 'project_coordinator' then 4
    when 'locum_staff' then 5
    else 99
  end
  limit 1;
$$;

create or replace function private.current_staff_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from public.staff s
  where s.user_id = (select auth.uid())
  limit 1;
$$;

create or replace function private.is_project_pm(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id
      and p.project_manager_user_id = (select auth.uid())
  ) or exists (
    select 1 from public.project_members pm
    where pm.project_id = p_project_id
      and pm.user_id = (select auth.uid())
      and pm.member_role = 'project_manager'
      and pm.is_active = true
  );
$$;

create or replace function private.is_project_pc(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.project_members pm
    where pm.project_id = p_project_id
      and pm.user_id = (select auth.uid())
      and pm.member_role = 'project_coordinator'
      and pm.is_active = true
  );
$$;

create or replace function private.is_project_supervisor(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin()
      or private.is_project_pm(p_project_id)
      or private.is_project_pc(p_project_id);
$$;

create or replace function private.has_project_access(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin()
      or private.is_project_pm(p_project_id)
      or private.is_project_pc(p_project_id)
      or exists (
        select 1 from public.staff s
        where s.user_id = (select auth.uid())
          and s.project_id = p_project_id
      );
$$;

revoke execute on function private.has_role(text) from public, anon;
revoke execute on function private.is_admin() from public, anon;
revoke execute on function private.is_super_admin() from public, anon;
revoke execute on function private.primary_role() from public, anon;
revoke execute on function private.current_staff_id() from public, anon;
revoke execute on function private.is_project_pm(uuid) from public, anon;
revoke execute on function private.is_project_pc(uuid) from public, anon;
revoke execute on function private.is_project_supervisor(uuid) from public, anon;
revoke execute on function private.has_project_access(uuid) from public, anon;

grant execute on function private.has_role(text) to authenticated, service_role;
grant execute on function private.is_admin() to authenticated, service_role;
grant execute on function private.is_super_admin() to authenticated, service_role;
grant execute on function private.primary_role() to authenticated, service_role;
grant execute on function private.current_staff_id() to authenticated, service_role;
grant execute on function private.is_project_pm(uuid) to authenticated, service_role;
grant execute on function private.is_project_pc(uuid) to authenticated, service_role;
grant execute on function private.is_project_supervisor(uuid) to authenticated, service_role;
grant execute on function private.has_project_access(uuid) to authenticated, service_role;

-- ============================================================
-- 2. Enable RLS on ALL public tables
-- ============================================================
alter table public.projects enable row level security;
alter table public.locations enable row level security;
alter table public.mmu_vehicles enable row level security;
alter table public.staff enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_locations enable row level security;
alter table public.project_members enable row level security;
alter table public.devices enable row level security;
alter table public.device_registrations enable row level security;
alter table public.duty_assignments enable row level security;
alter table public.attendance enable row level security;
alter table public.attendance_events enable row level security;
alter table public.attendance_corrections enable row level security;
alter table public.correction_reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.report_exports enable row level security;
alter table public.audit_logs enable row level security;
alter table public.app_settings enable row level security;

-- ============================================================
-- 3. Explicit Grants for authenticated (anon gets NO table access)
-- ============================================================
revoke all on all tables in schema public from anon;
grant select, insert, update on all tables in schema public to authenticated;
-- Audit logs & correction_reviews are append-only; revoke update/delete
revoke update, delete on public.audit_logs from authenticated;
revoke update, delete on public.correction_reviews from authenticated;
revoke update, delete on public.attendance_events from authenticated;
revoke update, delete on public.device_registrations from authenticated;
revoke update, delete on public.report_exports from authenticated;
revoke delete on public.staff from authenticated;
revoke delete on public.duty_assignments from authenticated;
revoke delete on public.attendance from authenticated;
revoke delete on public.attendance_corrections from authenticated;

-- ============================================================
-- 4. Row Level Security Policies
-- ============================================================

-- PROJECTS
create policy projects_select on public.projects for select to authenticated
  using ((select private.has_project_access(id)));
create policy projects_insert_admin on public.projects for insert to authenticated
  with check ((select private.is_admin()));
create policy projects_update_admin on public.projects for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- LOCATIONS
create policy locations_select on public.locations for select to authenticated
  using (
    (select private.is_admin())
    or project_id is null
    or (select private.has_project_access(project_id))
  );
create policy locations_insert_admin on public.locations for insert to authenticated
  with check ((select private.is_admin()));
create policy locations_update_admin on public.locations for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- MMU VEHICLES
create policy vehicles_select on public.mmu_vehicles for select to authenticated
  using (
    (select private.is_admin())
    or project_id is null
    or (select private.has_project_access(project_id))
  );
create policy vehicles_insert_admin on public.mmu_vehicles for insert to authenticated
  with check ((select private.is_admin()));
create policy vehicles_update_admin on public.mmu_vehicles for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- STAFF (locum sees strictly own row; PM/PC see assigned project staff; Admin sees all)
create policy staff_select on public.staff for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
    or assigned_pm_user_id = (select auth.uid())
    or assigned_pc_user_id = (select auth.uid())
    or (project_id is not null and (select private.is_project_supervisor(project_id)))
  );
create policy staff_insert_admin on public.staff for insert to authenticated
  with check ((select private.is_admin()));
create policy staff_update_admin on public.staff for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- USER ROLES
create policy user_roles_select on public.user_roles for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
    or (select private.has_role('project_manager'))
  );
create policy user_roles_insert_admin on public.user_roles for insert to authenticated
  with check (
    (select private.is_super_admin())
    or ((select private.is_admin()) and role not in ('super_admin', 'admin'))
  );
create policy user_roles_update_admin on public.user_roles for update to authenticated
  using (
    (select private.is_super_admin())
    or ((select private.is_admin()) and role not in ('super_admin', 'admin'))
  )
  with check (
    (select private.is_super_admin())
    or ((select private.is_admin()) and role not in ('super_admin', 'admin'))
  );

-- ROLE LOCATIONS
create policy role_locations_select on public.role_locations for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy role_locations_manage_admin on public.role_locations for insert to authenticated
  with check ((select private.is_admin()));
create policy role_locations_update_admin on public.role_locations for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- PROJECT MEMBERS
create policy project_members_select on public.project_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_project_supervisor(project_id))
  );
create policy project_members_insert_admin on public.project_members for insert to authenticated
  with check ((select private.is_admin()));
create policy project_members_update_admin on public.project_members for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- DEVICES
create policy devices_select on public.devices for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
    or exists (
      select 1 from public.staff s
      where s.id = staff_id and s.project_id is not null and (select private.is_project_pm(s.project_id))
    )
  );
-- Direct inserts/updates restricted to admin or server RPCs
create policy devices_insert_admin on public.devices for insert to authenticated
  with check ((select private.is_admin()));
create policy devices_update_admin on public.devices for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- DEVICE REGISTRATIONS (append-only)
create policy device_regs_select on public.device_registrations for select to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.staff s
      where s.id = staff_id and s.user_id = (select auth.uid())
    )
  );
create policy device_regs_insert_admin on public.device_registrations for insert to authenticated
  with check ((select private.is_admin()));

-- DUTY ASSIGNMENTS (PM & PC can directly create & publish for assigned projects)
create policy assignments_select on public.duty_assignments for select to authenticated
  using (
    staff_id = (select private.current_staff_id())
    or (select private.is_project_supervisor(project_id))
  );
create policy assignments_insert on public.duty_assignments for insert to authenticated
  with check ((select private.is_project_supervisor(project_id)));
create policy assignments_update on public.duty_assignments for update to authenticated
  using ((select private.is_project_supervisor(project_id)))
  with check ((select private.is_project_supervisor(project_id)));

-- ATTENDANCE (Locum sees strictly own; PM/PC see assigned projects; mutations go via RPC)
create policy attendance_select on public.attendance for select to authenticated
  using (
    staff_id = (select private.current_staff_id())
    or (select private.is_project_supervisor(project_id))
  );
create policy attendance_insert_admin on public.attendance for insert to authenticated
  with check ((select private.is_admin()));
create policy attendance_update_admin on public.attendance for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- ATTENDANCE EVENTS (append-only; mutations go via RPC)
create policy attendance_events_select on public.attendance_events for select to authenticated
  using (
    staff_id = (select private.current_staff_id())
    or (select private.is_project_supervisor(project_id))
  );
create policy attendance_events_insert_admin on public.attendance_events for insert to authenticated
  with check ((select private.is_admin()));

-- ATTENDANCE CORRECTIONS (Locum/PC/PM submit; approval MUST go through review RPC)
create policy corrections_select on public.attendance_corrections for select to authenticated
  using (
    staff_id = (select private.current_staff_id())
    or requested_by = (select auth.uid())
    or (select private.is_project_supervisor(project_id))
  );
create policy corrections_insert on public.attendance_corrections for insert to authenticated
  with check (
    requested_by = (select auth.uid())
    and status = 'pending'
    and (
      staff_id = (select private.current_staff_id())
      or (select private.is_project_supervisor(project_id))
    )
  );
-- Allow requester to cancel their own pending request only; status approvals must use RPC
create policy corrections_cancel_own on public.attendance_corrections for update to authenticated
  using (requested_by = (select auth.uid()) and status = 'pending')
  with check (requested_by = (select auth.uid()) and status = 'cancelled');

-- CORRECTION REVIEWS (append-only)
create policy correction_reviews_select on public.correction_reviews for select to authenticated
  using (
    exists (
      select 1 from public.attendance_corrections ac
      where ac.id = correction_id
        and (
          ac.staff_id = (select private.current_staff_id())
          or ac.requested_by = (select auth.uid())
          or (select private.is_project_supervisor(ac.project_id))
        )
    )
  );

-- NOTIFICATIONS
create policy notifications_select_own on public.notifications for select to authenticated
  using (recipient_user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated
  using (recipient_user_id = (select auth.uid()))
  with check (recipient_user_id = (select auth.uid()));
create policy notifications_insert_supervisor on public.notifications for insert to authenticated
  with check ((select private.is_admin()) or (project_id is not null and (select private.is_project_supervisor(project_id))));

-- REPORT EXPORTS
create policy report_exports_select on public.report_exports for select to authenticated
  using (
    requested_by = (select auth.uid())
    or (select private.is_admin())
    or (project_id is not null and (select private.is_project_pm(project_id)))
  );
create policy report_exports_insert on public.report_exports for insert to authenticated
  with check (
    requested_by = (select auth.uid())
    and (
      (select private.is_admin())
      or (project_id is not null and (select private.is_project_supervisor(project_id)))
      or staff_id = (select private.current_staff_id())
    )
  );

-- AUDIT LOGS (append-only; Admin sees all, PM sees own projects)
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (
    (select private.is_admin())
    or (project_id is not null and (select private.is_project_pm(project_id)))
  );
create policy audit_logs_insert_auth on public.audit_logs for insert to authenticated
  with check (actor_user_id = (select auth.uid()));

-- APP SETTINGS
create policy app_settings_select on public.app_settings for select to authenticated
  using (true);
create policy app_settings_manage_super on public.app_settings for update to authenticated
  using ((select private.is_super_admin()) or (select private.is_admin()))
  with check ((select private.is_super_admin()) or (select private.is_admin()));
create policy app_settings_insert_super on public.app_settings for insert to authenticated
  with check ((select private.is_super_admin()));

-- ============================================================
-- 5. Private Storage Bucket: attendance-selfies (5 MB, JPEG/PNG)
-- Path convention: <staff_id>/<assignment_id>/<event_type>_<event_uuid>.jpg
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'attendance-selfies',
  'attendance-selfies',
  false,
  5242880,
  array['image/jpeg', 'image/png']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png'];

create policy selfies_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'attendance-selfies'
    and (storage.foldername(name))[1] = (select private.current_staff_id()::text)
  );

create policy selfies_select_authorized on storage.objects for select to authenticated
  using (
    bucket_id = 'attendance-selfies'
    and (
      (storage.foldername(name))[1] = (select private.current_staff_id()::text)
      or (select private.is_admin())
      or exists (
        select 1 from public.staff s
        where s.id::text = (storage.foldername(name))[1]
          and s.project_id is not null
          and (select private.is_project_supervisor(s.project_id))
      )
    )
  );
