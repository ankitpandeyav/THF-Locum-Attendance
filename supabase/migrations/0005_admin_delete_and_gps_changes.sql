-- Migration 0005:
--   1. Grant Super Admin & Admin DELETE rights on projects, locations, mmu_vehicles, and staff
--   2. Remove mandatory 200 m geofence enforcement (auto-capture GPS lat/lng on attendance only)
--   3. Expose IN/OUT lat/lng and selfie paths in v_attendance_report view

-- ============================================================
-- 1. Admin / Super Admin DELETE permissions + RLS policies
-- ============================================================
grant delete on public.projects to authenticated;
grant delete on public.locations to authenticated;
grant delete on public.mmu_vehicles to authenticated;
grant delete on public.staff to authenticated;

drop policy if exists projects_delete_admin on public.projects;
create policy projects_delete_admin on public.projects
  for delete to authenticated
  using ((select private.is_admin()));

drop policy if exists locations_delete_admin on public.locations;
create policy locations_delete_admin on public.locations
  for delete to authenticated
  using ((select private.is_admin()));

drop policy if exists vehicles_delete_admin on public.mmu_vehicles;
create policy vehicles_delete_admin on public.mmu_vehicles
  for delete to authenticated
  using ((select private.is_admin()));

drop policy if exists staff_delete_admin on public.staff;
create policy staff_delete_admin on public.staff
  for delete to authenticated
  using ((select private.is_admin()));

-- ============================================================
-- 2. Make location geofence radius optional (no longer required in UI)
-- ============================================================
alter table public.locations alter column geofence_radius_m drop not null;
alter table public.locations alter column geofence_radius_m set default null;

-- Allow 'captured' status alongside historical values
alter table public.attendance drop constraint if exists attendance_original_in_gps_status_check;
alter table public.attendance add constraint attendance_original_in_gps_status_check
  check (original_in_gps_status is null or original_in_gps_status in ('captured', 'valid', 'outside_geofence', 'poor_accuracy', 'unavailable', 'manual'));

alter table public.attendance drop constraint if exists attendance_original_out_gps_status_check;
alter table public.attendance add constraint attendance_original_out_gps_status_check
  check (original_out_gps_status is null or original_out_gps_status in ('captured', 'valid', 'outside_geofence', 'poor_accuracy', 'unavailable', 'manual'));

alter table public.attendance_events drop constraint if exists attendance_events_gps_status_check;
alter table public.attendance_events add constraint attendance_events_gps_status_check
  check (gps_status in ('captured', 'valid', 'outside_geofence', 'poor_accuracy', 'unavailable', 'manual'));

-- Update settings metadata
update public.app_settings
  set description = 'Legacy field (200 m geofence enforcement disabled; GPS lat/lng auto-captured on attendance only)'
  where key = 'default_geofence_radius_m';

-- ============================================================
-- 3. Replace submit_attendance_event: auto-capture GPS ONLY (no 200 m geofence check)
-- ============================================================
create or replace function public.submit_attendance_event(
  p_event_uuid uuid,
  p_assignment_id uuid,
  p_event_type text,
  p_device_identifier_hash text,
  p_selfie_path text,
  p_latitude numeric,
  p_longitude numeric,
  p_gps_accuracy_m numeric,
  p_device_captured_at timestamptz,
  p_is_offline boolean default false,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_staff public.staff%rowtype;
  v_assignment public.duty_assignments%rowtype;
  v_device public.devices%rowtype;
  v_attendance public.attendance%rowtype;
  v_existing_event public.attendance_events%rowtype;
  v_auto_approve_offline boolean := false;
  v_gps_status text;
  v_event_time timestamptz;
  v_reasons text[] := array[]::text[];
  v_working_min integer;
  v_working_hrs numeric(6, 2);
  v_new_status text;
  v_approval_mode text := null;
  v_event_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_event_type not in ('clock_in', 'clock_out') then
    raise exception 'Invalid event_type: %', p_event_type;
  end if;

  -- Idempotency check (prevents duplicate offline sync)
  select * into v_existing_event from public.attendance_events where event_uuid = p_event_uuid;
  if found then
    select * into v_attendance from public.attendance where id = v_existing_event.attendance_id;
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'event_id', v_existing_event.id,
      'attendance_id', v_existing_event.attendance_id,
      'attendance_status', v_attendance.attendance_status,
      'gps_status', v_existing_event.gps_status
    );
  end if;

  select * into v_staff from public.staff where user_id = v_uid limit 1;
  if not found or v_staff.account_status <> 'active' then
    raise exception 'Active staff account required to mark attendance';
  end if;

  select * into v_device from public.devices where staff_id = v_staff.id and status = 'active' limit 1;
  if not found or v_device.device_identifier_hash <> p_device_identifier_hash then
    raise exception 'Unauthorized or unregistered device';
  end if;

  select * into v_assignment from public.duty_assignments where id = p_assignment_id;
  if not found or v_assignment.staff_id <> v_staff.id then
    raise exception 'Assignment not found for this staff member';
  end if;
  if v_assignment.status not in ('published', 'completed') then
    raise exception 'Attendance can only be marked for published assignments';
  end if;

  select coalesce((value)::text::boolean, false) into v_auto_approve_offline
  from public.app_settings where key = 'auto_approve_offline';

  -- Auto-capture GPS lat/lng only (NO 200 m geofence distance check)
  if p_latitude is null or p_longitude is null then
    v_gps_status := 'unavailable';
    v_reasons := array_append(v_reasons, p_event_type || '_gps_unavailable');
  else
    v_gps_status := 'captured';
  end if;

  if p_selfie_path is null or btrim(p_selfie_path) = '' then
    v_reasons := array_append(v_reasons, p_event_type || '_selfie_missing');
  end if;

  if p_is_offline then
    v_reasons := array_append(v_reasons, p_event_type || '_offline_submission');
  end if;

  v_event_time := case when p_is_offline then p_device_captured_at else now() end;

  select * into v_attendance from public.attendance where assignment_id = v_assignment.id for update;

  if p_event_type = 'clock_in' then
    if found and v_attendance.original_in_at is not null then
      raise exception 'Duplicate Clock IN is not allowed for this assignment';
    end if;

    if not found then
      insert into public.attendance (
        assignment_id, staff_id, project_id, attendance_date,
        geofence_radius_m,
        original_in_at, original_in_device_at, original_in_lat, original_in_lng,
        original_in_accuracy_m, original_in_distance_m, original_in_selfie_path,
        original_in_gps_status, original_in_is_offline,
        effective_in_at, attendance_status, exception_reasons, is_offline_submitted
      ) values (
        v_assignment.id, v_staff.id, v_assignment.project_id, v_assignment.assignment_date,
        0,
        v_event_time, p_device_captured_at, p_latitude, p_longitude,
        p_gps_accuracy_m, null, p_selfie_path,
        v_gps_status, p_is_offline,
        v_event_time, 'in_progress', v_reasons, p_is_offline
      ) returning * into v_attendance;
    end if;
  else
    if not found or v_attendance.original_in_at is null then
      raise exception 'Cannot Clock OUT without an active Clock IN';
    end if;
    if v_attendance.original_out_at is not null then
      raise exception 'Duplicate Clock OUT is not allowed for this assignment';
    end if;
    if v_event_time <= v_attendance.effective_in_at then
      raise exception 'Clock OUT time cannot be earlier than Clock IN time';
    end if;

    v_working_min := greatest(0, floor(extract(epoch from (v_event_time - v_attendance.effective_in_at)) / 60)::integer);
    v_working_hrs := round((v_working_min::numeric / 60.0), 2);
    v_reasons := array(
      select distinct unnest(coalesce(v_attendance.exception_reasons, '{}'::text[]) || v_reasons)
    );

    -- Auto-approve when both selfies present, GPS captured, online (or allowed), and no exceptions
    if v_attendance.original_in_selfie_path is not null
       and p_selfie_path is not null and btrim(p_selfie_path) <> ''
       and v_attendance.original_in_gps_status in ('captured', 'valid')
       and v_gps_status in ('captured', 'valid')
       and (v_auto_approve_offline or (not v_attendance.is_offline_submitted and not p_is_offline))
       and array_length(v_reasons, 1) is null
    then
      v_new_status := 'approved';
      v_approval_mode := 'auto';
    else
      v_new_status := 'exception';
      v_approval_mode := null;
    end if;

    update public.attendance set
      original_out_at = v_event_time,
      original_out_device_at = p_device_captured_at,
      original_out_lat = p_latitude,
      original_out_lng = p_longitude,
      original_out_accuracy_m = p_gps_accuracy_m,
      original_out_distance_m = null,
      original_out_selfie_path = p_selfie_path,
      original_out_gps_status = v_gps_status,
      original_out_is_offline = p_is_offline,
      effective_out_at = v_event_time,
      working_minutes = v_working_min,
      working_hours = v_working_hrs,
      attendance_status = v_new_status,
      approval_mode = v_approval_mode,
      exception_reasons = v_reasons,
      is_offline_submitted = (v_attendance.is_offline_submitted or p_is_offline)
    where id = v_attendance.id
    returning * into v_attendance;

    if v_new_status = 'approved' then
      update public.duty_assignments set status = 'completed' where id = v_assignment.id;
    end if;
  end if;

  insert into public.attendance_events (
    event_uuid, attendance_id, assignment_id, staff_id, project_id, event_type,
    device_id, selfie_path, latitude, longitude, gps_accuracy_m,
    distance_from_village_m, gps_status, device_captured_at, server_received_at,
    is_offline, sync_status, validation_notes, metadata
  ) values (
    p_event_uuid, v_attendance.id, v_assignment.id, v_staff.id, v_assignment.project_id, p_event_type,
    v_device.id, p_selfie_path, p_latitude, p_longitude, p_gps_accuracy_m,
    null, v_gps_status, p_device_captured_at, now(),
    p_is_offline,
    case when array_length(v_reasons, 1) is null then 'synced' else 'flagged' end,
    v_reasons, coalesce(p_metadata, '{}'::jsonb)
  ) returning id into v_event_id;

  perform private.write_audit_log(
    p_event_type || '_recorded', 'attendance', v_attendance.id, null,
    jsonb_build_object(
      'event_uuid', p_event_uuid, 'gps_status', v_gps_status,
      'is_offline', p_is_offline, 'status', v_attendance.attendance_status, 'reasons', v_reasons
    ),
    null, v_assignment.project_id
  );

  insert into public.notifications (recipient_user_id, project_id, event_type, title, body, entity_type, entity_id)
  values (
    v_uid, v_assignment.project_id, p_event_type || '_recorded',
    case when p_event_type = 'clock_in' then 'Clock IN Recorded' else 'Clock OUT Recorded' end,
    format('Your %s for %s was recorded (%s).',
      case when p_event_type = 'clock_in' then 'Clock IN' else 'Clock OUT' end,
      to_char(v_assignment.assignment_date, 'DD Mon YYYY'),
      v_attendance.attendance_status
    ),
    'attendance', v_attendance.id
  );

  if v_attendance.attendance_status = 'exception' and v_assignment.assigned_pm_user_id is not null then
    insert into public.notifications (recipient_user_id, project_id, event_type, title, body, entity_type, entity_id)
    values (
      v_assignment.assigned_pm_user_id, v_assignment.project_id, 'attendance_exception',
      'Attendance Exception Flagged',
      format('An attendance record for %s (%s) requires your review.', v_staff.locum_id, to_char(v_assignment.assignment_date, 'DD Mon YYYY')),
      'attendance', v_attendance.id
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'event_id', v_event_id,
    'attendance_id', v_attendance.id,
    'attendance_status', v_attendance.attendance_status,
    'gps_status', v_gps_status,
    'working_hours', v_attendance.working_hours,
    'exception_reasons', v_attendance.exception_reasons
  );
end;
$$;

revoke execute on function public.submit_attendance_event(uuid, uuid, text, text, text, numeric, numeric, numeric, timestamptz, boolean, jsonb) from public, anon;
grant execute on function public.submit_attendance_event(uuid, uuid, text, text, text, numeric, numeric, numeric, timestamptz, boolean, jsonb) to authenticated;

-- ============================================================
-- 4. Recreate v_attendance_report including Lat/Long & Selfie paths
-- ============================================================
drop view if exists public.v_attendance_report;

create view public.v_attendance_report
with (security_invoker = true) as
select
  a.id as attendance_id,
  a.assignment_id,
  a.attendance_date,
  s.id as staff_id,
  s.locum_id,
  s.full_name as staff_name,
  p.id as project_id,
  p.project_code,
  p.project_name,
  dist.location_name as district_name,
  blk.location_name as block_name,
  vil.location_name as village_name,
  v.registration_number as mmu_vehicle_number,
  da.expected_in_time,
  da.expected_out_time,
  a.original_in_at,
  a.original_out_at,
  a.effective_in_at,
  a.effective_out_at,
  a.working_minutes,
  a.working_hours,
  a.original_in_lat,
  a.original_in_lng,
  a.original_in_selfie_path,
  a.original_in_gps_status,
  a.original_out_lat,
  a.original_out_lng,
  a.original_out_selfie_path,
  a.original_out_gps_status,
  a.attendance_status,
  a.approval_mode,
  a.is_offline_submitted,
  a.exception_reasons,
  a.has_pending_correction,
  a.correction_version,
  a.review_remarks
from public.attendance a
join public.staff s on s.id = a.staff_id
join public.projects p on p.id = a.project_id
join public.duty_assignments da on da.id = a.assignment_id
left join public.locations dist on dist.id = da.district_id
left join public.locations blk on blk.id = da.block_id
left join public.locations vil on vil.id = da.village_id
left join public.mmu_vehicles v on v.id = da.mmu_vehicle_id;

grant select on public.v_attendance_report to authenticated;
