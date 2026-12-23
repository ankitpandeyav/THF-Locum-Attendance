-- Migration 0004: Core Business Logic, Guards, Auto-Approval, Correction Workflow & Audit Triggers

-- ============================================================
-- 1. Append-only Audit Log Guard
-- ============================================================
create or replace function private.prevent_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Table %.% is append-only; % is not permitted', tg_table_schema, tg_table_name, tg_op;
end;
$$;

drop trigger if exists trg_audit_logs_immutable on public.audit_logs;
create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function private.prevent_mutation();

drop trigger if exists trg_correction_reviews_immutable on public.correction_reviews;
create trigger trg_correction_reviews_immutable
  before update or delete on public.correction_reviews
  for each row execute function private.prevent_mutation();

drop trigger if exists trg_attendance_events_immutable on public.attendance_events;
create trigger trg_attendance_events_immutable
  before update or delete on public.attendance_events
  for each row execute function private.prevent_mutation();

-- Helper to write an audit row
create or replace function private.write_audit_log(
  p_action text,
  p_entity_table text,
  p_entity_id uuid,
  p_original jsonb default null,
  p_new jsonb default null,
  p_reason text default null,
  p_project_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (
    actor_user_id, actor_role, action, entity_table, entity_id,
    original_values, new_values, reason, project_id, metadata
  ) values (
    (select auth.uid()),
    private.primary_role(),
    p_action,
    p_entity_table,
    p_entity_id,
    p_original,
    p_new,
    p_reason,
    p_project_id,
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

revoke execute on function private.write_audit_log(text, text, uuid, jsonb, jsonb, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function private.write_audit_log(text, text, uuid, jsonb, jsonb, text, uuid, jsonb) to service_role;

-- ============================================================
-- 2. Auto-generate Locum ID on staff insert if omitted
-- ============================================================
create or replace function private.assign_locum_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.locum_id is null or btrim(new.locum_id) = '' then
    if new.is_locum then
      new.locum_id := private.next_locum_id();
    else
      new.locum_id := 'THF-STF-' || lpad(nextval('private.locum_id_seq')::text, 4, '0');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_staff_assign_locum_id on public.staff;
create trigger trg_staff_assign_locum_id
  before insert on public.staff
  for each row execute function private.assign_locum_id();

-- ============================================================
-- 3. Prevent Duplicate / Overlapping Duty Assignments
-- ============================================================
create or replace function private.check_assignment_overlap()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'cancelled' then
    if exists (
      select 1 from public.duty_assignments da
      where da.staff_id = new.staff_id
        and da.assignment_date = new.assignment_date
        and da.status <> 'cancelled'
        and da.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
        and (da.expected_in_time < new.expected_out_time and da.expected_out_time > new.expected_in_time)
    ) then
      raise exception 'Overlapping active assignment already exists for this locum on %', new.assignment_date;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_duty_assignments_overlap on public.duty_assignments;
create trigger trg_duty_assignments_overlap
  before insert or update on public.duty_assignments
  for each row execute function private.check_assignment_overlap();

-- Notify locum & audit on assignment create/update
create or replace function private.handle_assignment_audit_and_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff_user_id uuid;
begin
  select user_id into v_staff_user_id from public.staff where id = new.staff_id;

  if tg_op = 'INSERT' then
    perform private.write_audit_log(
      'assignment_created', 'duty_assignments', new.id, null, to_jsonb(new), new.remarks, new.project_id
    );
    if new.status = 'published' and v_staff_user_id is not null then
      insert into public.notifications (recipient_user_id, project_id, event_type, title, body, entity_type, entity_id)
      values (
        v_staff_user_id, new.project_id, 'assignment_published',
        'New Duty Assignment',
        format('You have a duty assignment scheduled for %s.', to_char(new.assignment_date, 'DD Mon YYYY')),
        'duty_assignments', new.id
      );
    end if;
  elsif tg_op = 'UPDATE' then
    perform private.write_audit_log(
      'assignment_updated', 'duty_assignments', new.id, to_jsonb(old), to_jsonb(new),
      coalesce(new.cancelled_reason, new.remarks), new.project_id
    );
    if v_staff_user_id is not null and (
      old.status is distinct from new.status
      or old.assignment_date is distinct from new.assignment_date
      or old.expected_in_time is distinct from new.expected_in_time
      or old.expected_out_time is distinct from new.expected_out_time
      or old.mmu_vehicle_id is distinct from new.mmu_vehicle_id
      or old.village_id is distinct from new.village_id
    ) then
      insert into public.notifications (recipient_user_id, project_id, event_type, title, body, entity_type, entity_id)
      values (
        v_staff_user_id, new.project_id,
        case when new.status = 'cancelled' then 'assignment_cancelled' else 'assignment_updated' end,
        case when new.status = 'cancelled' then 'Duty Assignment Cancelled' else 'Duty Assignment Updated' end,
        format('Your duty assignment for %s has been updated.', to_char(new.assignment_date, 'DD Mon YYYY')),
        'duty_assignments', new.id
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_duty_assignments_audit_notify on public.duty_assignments;
create trigger trg_duty_assignments_audit_notify
  after insert or update on public.duty_assignments
  for each row execute function private.handle_assignment_audit_and_notify();

-- ============================================================
-- 4. RPC: Register or Verify Active Device (One Device Per Locum)
-- ============================================================
create or replace function public.register_or_verify_device(
  p_device_identifier_hash text,
  p_platform text,
  p_device_model text default null,
  p_os_version text default null,
  p_app_version text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_staff public.staff%rowtype;
  v_active public.devices%rowtype;
  v_new_device_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_staff from public.staff where user_id = v_uid limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'staff_not_found');
  end if;

  if v_staff.account_status <> 'active' then
    return jsonb_build_object('ok', false, 'reason', 'account_inactive');
  end if;

  select * into v_active from public.devices where staff_id = v_staff.id and status = 'active' limit 1;

  if not found then
    insert into public.devices (
      staff_id, user_id, device_identifier_hash, platform, device_model, os_version, app_version, status
    ) values (
      v_staff.id, v_uid, p_device_identifier_hash, p_platform, p_device_model, p_os_version, p_app_version, 'active'
    ) returning id into v_new_device_id;

    insert into public.device_registrations (staff_id, device_id, action, authorized_by, reason)
    values (v_staff.id, v_new_device_id, 'registered', v_uid, 'Initial device registration on login');

    perform private.write_audit_log(
      'device_registered', 'devices', v_new_device_id, null,
      jsonb_build_object('staff_id', v_staff.id, 'platform', p_platform, 'model', p_device_model),
      'Initial registration', v_staff.project_id
    );

    return jsonb_build_object('ok', true, 'device_id', v_new_device_id, 'status', 'registered');
  end if;

  if v_active.device_identifier_hash = p_device_identifier_hash then
    update public.devices
      set last_seen_at = now(), app_version = coalesce(p_app_version, app_version), os_version = coalesce(p_os_version, os_version)
      where id = v_active.id;
    return jsonb_build_object('ok', true, 'device_id', v_active.id, 'status', 'verified');
  end if;

  -- Unauthorized second device attempt
  insert into public.device_registrations (staff_id, previous_device_id, action, authorized_by, reason, metadata)
  values (
    v_staff.id, v_active.id, 'blocked_attempt', v_uid,
    'Login/attendance attempt from unregistered device',
    jsonb_build_object('platform', p_platform, 'model', p_device_model)
  );

  perform private.write_audit_log(
    'device_blocked_attempt', 'devices', v_active.id, null,
    jsonb_build_object('staff_id', v_staff.id, 'platform', p_platform),
    'Unregistered device blocked', v_staff.project_id
  );

  return jsonb_build_object(
    'ok', false,
    'reason', 'device_mismatch',
    'message', 'Another device is already registered for this Locum ID. Contact Admin to replace your registered device.'
  );
end;
$$;

revoke execute on function public.register_or_verify_device(text, text, text, text, text) from public, anon;
grant execute on function public.register_or_verify_device(text, text, text, text, text) to authenticated;

-- ============================================================
-- 5. RPC: Admin Device Replacement (preserves history)
-- ============================================================
create or replace function public.replace_staff_device(
  p_staff_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_staff public.staff%rowtype;
  v_old public.devices%rowtype;
begin
  if not private.is_admin() then
    raise exception 'Only Admin or Super Admin can replace a registered device';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A reason is required for device replacement';
  end if;

  select * into v_staff from public.staff where id = p_staff_id;
  if not found then
    raise exception 'Staff record not found';
  end if;

  select * into v_old from public.devices where staff_id = p_staff_id and status = 'active' limit 1;
  if found then
    update public.devices
      set status = 'revoked', revoked_at = now(), revoked_by = v_uid, revoke_reason = p_reason
      where id = v_old.id;

    insert into public.device_registrations (staff_id, previous_device_id, action, authorized_by, reason)
    values (p_staff_id, v_old.id, 'revoked', v_uid, p_reason);

    perform private.write_audit_log(
      'device_revoked', 'devices', v_old.id, to_jsonb(v_old),
      jsonb_build_object('status', 'revoked', 'reason', p_reason),
      p_reason, v_staff.project_id
    );
  end if;

  if v_staff.user_id is not null then
    insert into public.notifications (recipient_user_id, project_id, event_type, title, body, entity_type, entity_id)
    values (
      v_staff.user_id, v_staff.project_id, 'device_replaced',
      'Registered Device Reset',
      'Your registered device has been reset by Admin. Your next login will bind your new device.',
      'staff', v_staff.id
    );
  end if;

  return jsonb_build_object('ok', true, 'revoked_device_id', v_old.id);
end;
$$;

revoke execute on function public.replace_staff_device(uuid, text) from public, anon;
grant execute on function public.replace_staff_device(uuid, text) to authenticated;

-- ============================================================
-- 6. RPC: Submit Attendance Event (Clock IN / Clock OUT + Idempotent Offline Sync + Auto-Approval)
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
  v_village public.locations%rowtype;
  v_device public.devices%rowtype;
  v_attendance public.attendance%rowtype;
  v_existing_event public.attendance_events%rowtype;
  v_default_radius integer := 200;
  v_max_accuracy numeric := 100;
  v_auto_approve_offline boolean := false;
  v_effective_radius integer;
  v_distance numeric;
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
      'gps_status', v_existing_event.gps_status,
      'distance_m', v_existing_event.distance_from_village_m
    );
  end if;

  -- Verify staff account
  select * into v_staff from public.staff where user_id = v_uid limit 1;
  if not found or v_staff.account_status <> 'active' then
    raise exception 'Active staff account required to mark attendance';
  end if;

  -- Verify registered device
  select * into v_device from public.devices where staff_id = v_staff.id and status = 'active' limit 1;
  if not found or v_device.device_identifier_hash <> p_device_identifier_hash then
    raise exception 'Unauthorized or unregistered device';
  end if;

  -- Verify published assignment belonging to this staff member
  select * into v_assignment from public.duty_assignments where id = p_assignment_id;
  if not found or v_assignment.staff_id <> v_staff.id then
    raise exception 'Assignment not found for this staff member';
  end if;
  if v_assignment.status not in ('published', 'completed') then
    raise exception 'Attendance can only be marked for published assignments';
  end if;

  -- Load configurable thresholds
  select coalesce((value)::text::integer, 200) into v_default_radius from public.app_settings where key = 'default_geofence_radius_m';
  select coalesce((value)::text::numeric, 100) into v_max_accuracy from public.app_settings where key = 'max_gps_accuracy_m';
  select coalesce((value)::text::boolean, false) into v_auto_approve_offline from public.app_settings where key = 'auto_approve_offline';

  -- Load village coordinates
  if v_assignment.village_id is not null then
    select * into v_village from public.locations where id = v_assignment.village_id;
  end if;
  v_effective_radius := coalesce(v_village.geofence_radius_m, v_default_radius, 200);

  -- GPS Validation via Haversine
  if p_latitude is null or p_longitude is null then
    v_gps_status := 'unavailable';
    v_reasons := array_append(v_reasons, p_event_type || '_gps_unavailable');
  elsif p_gps_accuracy_m is not null and p_gps_accuracy_m > v_max_accuracy then
    v_distance := private.haversine_meters(v_village.latitude, v_village.longitude, p_latitude, p_longitude);
    v_gps_status := 'poor_accuracy';
    v_reasons := array_append(v_reasons, p_event_type || '_poor_gps_accuracy');
  elsif v_village.latitude is not null and v_village.longitude is not null then
    v_distance := private.haversine_meters(v_village.latitude, v_village.longitude, p_latitude, p_longitude);
    if v_distance <= v_effective_radius then
      v_gps_status := 'valid';
    else
      v_gps_status := 'outside_geofence';
      v_reasons := array_append(v_reasons, p_event_type || '_outside_geofence');
    end if;
  else
    v_gps_status := 'unavailable';
    v_reasons := array_append(v_reasons, 'village_coordinates_missing');
  end if;

  if p_selfie_path is null or btrim(p_selfie_path) = '' then
    v_reasons := array_append(v_reasons, p_event_type || '_selfie_missing');
  end if;

  if p_is_offline then
    v_reasons := array_append(v_reasons, p_event_type || '_offline_submission');
  end if;

  -- Server time is authoritative for online events; capture time retained separately for offline
  v_event_time := case when p_is_offline then p_device_captured_at else now() end;

  select * into v_attendance from public.attendance where assignment_id = v_assignment.id for update;

  if p_event_type = 'clock_in' then
    if found and v_attendance.original_in_at is not null then
      raise exception 'Duplicate Clock IN is not allowed for this assignment';
    end if;

    if not found then
      insert into public.attendance (
        assignment_id, staff_id, project_id, attendance_date,
        assigned_latitude, assigned_longitude, geofence_radius_m,
        original_in_at, original_in_device_at, original_in_lat, original_in_lng,
        original_in_accuracy_m, original_in_distance_m, original_in_selfie_path,
        original_in_gps_status, original_in_is_offline,
        effective_in_at, attendance_status, exception_reasons, is_offline_submitted
      ) values (
        v_assignment.id, v_staff.id, v_assignment.project_id, v_assignment.assignment_date,
        v_village.latitude, v_village.longitude, v_effective_radius,
        v_event_time, p_device_captured_at, p_latitude, p_longitude,
        p_gps_accuracy_m, v_distance, p_selfie_path,
        v_gps_status, p_is_offline,
        v_event_time, 'in_progress', v_reasons, p_is_offline
      ) returning * into v_attendance;
    end if;

  else
    -- CLOCK OUT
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

    -- Auto-approval engine: approved ONLY when ALL checks pass
    if v_attendance.original_in_selfie_path is not null
       and p_selfie_path is not null and btrim(p_selfie_path) <> ''
       and v_attendance.original_in_gps_status = 'valid'
       and v_gps_status = 'valid'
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
      original_out_distance_m = v_distance,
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

  -- Record immutable event log
  insert into public.attendance_events (
    event_uuid, attendance_id, assignment_id, staff_id, project_id, event_type,
    device_id, selfie_path, latitude, longitude, gps_accuracy_m,
    distance_from_village_m, gps_status, device_captured_at, server_received_at,
    is_offline, sync_status, validation_notes, metadata
  ) values (
    p_event_uuid, v_attendance.id, v_assignment.id, v_staff.id, v_assignment.project_id, p_event_type,
    v_device.id, p_selfie_path, p_latitude, p_longitude, p_gps_accuracy_m,
    v_distance, v_gps_status, p_device_captured_at, now(),
    p_is_offline,
    case when array_length(v_reasons, 1) is null then 'synced' else 'flagged' end,
    v_reasons, coalesce(p_metadata, '{}'::jsonb)
  ) returning id into v_event_id;

  perform private.write_audit_log(
    p_event_type || '_recorded', 'attendance', v_attendance.id, null,
    jsonb_build_object(
      'event_uuid', p_event_uuid, 'gps_status', v_gps_status, 'distance_m', v_distance,
      'is_offline', p_is_offline, 'status', v_attendance.attendance_status, 'reasons', v_reasons
    ),
    null, v_assignment.project_id
  );

  -- Notification for staff & PM on exception (no exact GPS coords in notification text)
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
    'distance_m', v_distance,
    'working_hours', v_attendance.working_hours,
    'exception_reasons', v_attendance.exception_reasons
  );
end;
$$;

revoke execute on function public.submit_attendance_event(uuid, uuid, text, text, text, numeric, numeric, numeric, timestamptz, boolean, jsonb) from public, anon;
grant execute on function public.submit_attendance_event(uuid, uuid, text, text, text, numeric, numeric, numeric, timestamptz, boolean, jsonb) to authenticated;

-- ============================================================
-- 7. RPC: Review Attendance Correction (Strict Separation of Duties)
-- ============================================================
create or replace function public.review_attendance_correction(
  p_correction_id uuid,
  p_decision text,
  p_remarks text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text := private.primary_role();
  v_corr public.attendance_corrections%rowtype;
  v_att public.attendance%rowtype;
  v_prev_in timestamptz;
  v_prev_out timestamptz;
  v_new_in timestamptz;
  v_new_out timestamptz;
  v_work_min integer;
  v_work_hrs numeric(6, 2);
  v_new_corr_status text;
  v_staff_user_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_decision not in ('approved', 'rejected', 'admin_override') then
    raise exception 'Invalid decision: %', p_decision;
  end if;
  if p_remarks is null or btrim(p_remarks) = '' then
    raise exception 'Remarks are mandatory when reviewing a correction request';
  end if;

  select * into v_corr from public.attendance_corrections where id = p_correction_id for update;
  if not found then
    raise exception 'Correction request not found';
  end if;
  if v_corr.status <> 'pending' then
    raise exception 'Only pending correction requests can be reviewed (current status: %)', v_corr.status;
  end if;

  -- Enforce strict hierarchy & separation of duties server-side
  if v_role = 'project_coordinator' then
    raise exception 'Project Coordinators are not permitted to approve or reject correction requests';
  end if;
  if v_role = 'locum_staff' then
    raise exception 'Locum staff cannot review correction requests';
  end if;

  if p_decision = 'admin_override' then
    if not private.is_admin() then
      raise exception 'Only Admin or Super Admin can perform an emergency override';
    end if;
    v_new_corr_status := 'overridden';
  else
    -- Normal PM approval/rejection
    if v_corr.requested_by = v_uid then
      raise exception 'Self-approval violation: you cannot approve or reject your own correction request';
    end if;
    if v_role = 'project_manager' then
      if not private.is_project_pm(v_corr.project_id)
         or (v_corr.assigned_pm_user_id is not null and v_corr.assigned_pm_user_id <> v_uid) then
        raise exception 'Only the assigned Project Manager for this project can review this correction';
      end if;
    elsif not private.is_admin() then
      raise exception 'Unauthorized role for correction review';
    end if;
    v_new_corr_status := p_decision;
  end if;

  if v_corr.attendance_id is not null then
    select * into v_att from public.attendance where id = v_corr.attendance_id for update;
    v_prev_in := v_att.effective_in_at;
    v_prev_out := v_att.effective_out_at;
  end if;

  if p_decision in ('approved', 'admin_override') then
    v_new_in := coalesce(v_corr.proposed_in_at, v_prev_in);
    v_new_out := coalesce(v_corr.proposed_out_at, v_prev_out);

    if v_new_in is not null and v_new_out is not null then
      if v_new_out <= v_new_in then
        raise exception 'Effective Clock OUT must be after Clock IN';
      end if;
      v_work_min := greatest(0, floor(extract(epoch from (v_new_out - v_new_in)) / 60)::integer);
      v_work_hrs := round((v_work_min::numeric / 60.0), 2);
    end if;

    if v_corr.attendance_id is null then
      -- Create attendance row preserving original_* as null
      insert into public.attendance (
        assignment_id, staff_id, project_id, attendance_date,
        effective_in_at, effective_out_at, working_minutes, working_hours,
        attendance_status, approval_mode, has_pending_correction, correction_version,
        reviewed_by, reviewed_at, review_remarks
      ) values (
        v_corr.assignment_id, v_corr.staff_id, v_corr.project_id, v_corr.attendance_date,
        v_new_in, v_new_out, v_work_min, v_work_hrs,
        'approved',
        case when p_decision = 'admin_override' then 'admin_override' else 'manual_pm' end,
        false, 1, v_uid, now(), p_remarks
      ) returning * into v_att;

      update public.attendance_corrections set attendance_id = v_att.id where id = v_corr.id;
    else
      -- NEVER overwrite original_* evidence columns; update only effective_* columns
      update public.attendance set
        effective_in_at = v_new_in,
        effective_out_at = v_new_out,
        working_minutes = v_work_min,
        working_hours = v_work_hrs,
        attendance_status = 'approved',
        approval_mode = case when p_decision = 'admin_override' then 'admin_override' else 'manual_pm' end,
        has_pending_correction = false,
        correction_version = correction_version + 1,
        reviewed_by = v_uid,
        reviewed_at = now(),
        review_remarks = p_remarks
      where id = v_att.id
      returning * into v_att;
    end if;

    update public.duty_assignments set status = 'completed' where id = v_corr.assignment_id;
  else
    -- Rejected
    if v_corr.attendance_id is not null then
      update public.attendance set has_pending_correction = false where id = v_corr.attendance_id;
    end if;
  end if;

  update public.attendance_corrections set
    status = v_new_corr_status,
    reviewed_by = v_uid,
    reviewed_at = now(),
    review_remarks = p_remarks
  where id = v_corr.id;

  insert into public.correction_reviews (
    correction_id, reviewer_user_id, reviewer_role, decision, remarks,
    previous_status, new_status, previous_effective_in, previous_effective_out,
    new_effective_in, new_effective_out
  ) values (
    v_corr.id, v_uid, v_role, p_decision, p_remarks,
    v_corr.status, v_new_corr_status, v_prev_in, v_prev_out, v_new_in, v_new_out
  );

  perform private.write_audit_log(
    'correction_' || v_new_corr_status, 'attendance_corrections', v_corr.id,
    jsonb_build_object('status', v_corr.status, 'prev_in', v_prev_in, 'prev_out', v_prev_out),
    jsonb_build_object('status', v_new_corr_status, 'new_in', v_new_in, 'new_out', v_new_out),
    p_remarks, v_corr.project_id
  );

  -- Notify requester & staff
  insert into public.notifications (recipient_user_id, project_id, event_type, title, body, entity_type, entity_id)
  values (
    v_corr.requested_by, v_corr.project_id, 'correction_' || v_new_corr_status,
    'Correction Request ' || initcap(v_new_corr_status),
    format('Your correction request for %s has been %s.', to_char(v_corr.attendance_date, 'DD Mon YYYY'), v_new_corr_status),
    'attendance_corrections', v_corr.id
  );

  select user_id into v_staff_user_id from public.staff where id = v_corr.staff_id;
  if v_staff_user_id is not null and v_staff_user_id <> v_corr.requested_by then
    insert into public.notifications (recipient_user_id, project_id, event_type, title, body, entity_type, entity_id)
    values (
      v_staff_user_id, v_corr.project_id, 'correction_' || v_new_corr_status,
      'Attendance Correction ' || initcap(v_new_corr_status),
      format('An attendance correction for %s has been %s.', to_char(v_corr.attendance_date, 'DD Mon YYYY'), v_new_corr_status),
      'attendance_corrections', v_corr.id
    );
  end if;

  return jsonb_build_object('ok', true, 'status', v_new_corr_status, 'attendance_id', v_att.id);
end;
$$;

revoke execute on function public.review_attendance_correction(uuid, text, text) from public, anon;
grant execute on function public.review_attendance_correction(uuid, text, text) to authenticated;

-- Mark attendance.has_pending_correction & notify PM on correction insert
create or replace function private.handle_correction_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pm uuid;
begin
  if new.attendance_id is not null then
    update public.attendance set has_pending_correction = true where id = new.attendance_id;
  end if;

  v_pm := new.assigned_pm_user_id;
  if v_pm is null then
    select project_manager_user_id into v_pm from public.projects where id = new.project_id;
  end if;

  perform private.write_audit_log(
    'correction_requested', 'attendance_corrections', new.id, null, to_jsonb(new), new.reason, new.project_id
  );

  if v_pm is not null and v_pm <> new.requested_by then
    insert into public.notifications (recipient_user_id, project_id, event_type, title, body, entity_type, entity_id)
    values (
      v_pm, new.project_id, 'correction_requested',
      'Correction Approval Pending',
      format('A new attendance correction for %s is awaiting your approval.', to_char(new.attendance_date, 'DD Mon YYYY')),
      'attendance_corrections', new.id
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_corrections_after_insert on public.attendance_corrections;
create trigger trg_corrections_after_insert
  after insert on public.attendance_corrections
  for each row execute function private.handle_correction_insert();

-- ============================================================
-- 8. RPC: Admin Direct Review / Exception Decision
-- ============================================================
create or replace function public.review_attendance_exception(
  p_attendance_id uuid,
  p_decision text,
  p_remarks text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_att public.attendance%rowtype;
  v_staff_user_id uuid;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;
  if p_remarks is null or btrim(p_remarks) = '' then
    raise exception 'Remarks are required';
  end if;

  select * into v_att from public.attendance where id = p_attendance_id for update;
  if not found then
    raise exception 'Attendance record not found';
  end if;

  if not (private.is_admin() or private.is_project_pm(v_att.project_id)) then
    raise exception 'Only the assigned Project Manager or Admin can review attendance exceptions';
  end if;

  update public.attendance set
    attendance_status = p_decision,
    approval_mode = case when private.is_admin() then 'admin_override' else 'manual_pm' end,
    reviewed_by = v_uid,
    reviewed_at = now(),
    review_remarks = p_remarks
  where id = p_attendance_id;

  if p_decision = 'approved' then
    update public.duty_assignments set status = 'completed' where id = v_att.assignment_id;
  end if;

  perform private.write_audit_log(
    'exception_' || p_decision, 'attendance', p_attendance_id,
    jsonb_build_object('status', v_att.attendance_status),
    jsonb_build_object('status', p_decision),
    p_remarks, v_att.project_id
  );

  select user_id into v_staff_user_id from public.staff where id = v_att.staff_id;
  if v_staff_user_id is not null then
    insert into public.notifications (recipient_user_id, project_id, event_type, title, body, entity_type, entity_id)
    values (
      v_staff_user_id, v_att.project_id, 'attendance_' || p_decision,
      'Attendance Exception ' || initcap(p_decision),
      format('Your attendance exception for %s has been %s.', to_char(v_att.attendance_date, 'DD Mon YYYY'), p_decision),
      'attendance', p_attendance_id
    );
  end if;

  return jsonb_build_object('ok', true, 'status', p_decision);
end;
$$;

revoke execute on function public.review_attendance_exception(uuid, text, text) from public, anon;
grant execute on function public.review_attendance_exception(uuid, text, text) to authenticated;

-- ============================================================
-- 9. Convenience Read-Only RPC: Current User Profile Context
-- ============================================================
create or replace function public.get_my_context()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', (select auth.uid()),
    'primary_role', private.primary_role(),
    'roles', coalesce(
      (select jsonb_agg(ur.role order by ur.role) from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.is_active = true),
      '[]'::jsonb
    ),
    'staff', (
      select jsonb_build_object(
        'id', s.id, 'locum_id', s.locum_id, 'full_name', s.full_name,
        'email', s.email, 'mobile_number', s.mobile_number,
        'designation', s.designation, 'programme', s.programme,
        'project_id', s.project_id, 'district_id', s.district_id,
        'account_status', s.account_status, 'must_change_password', s.must_change_password,
        'is_locum', s.is_locum
      )
      from public.staff s
      where s.user_id = (select auth.uid())
      limit 1
    )
  );
$$;

revoke execute on function public.get_my_context() from public, anon;
grant execute on function public.get_my_context() to authenticated;

-- ============================================================
-- 10. Security-Invoker Reporting View
-- ============================================================
create or replace view public.v_attendance_report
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
  a.original_in_gps_status,
  a.original_out_gps_status,
  a.original_in_distance_m,
  a.original_out_distance_m,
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
