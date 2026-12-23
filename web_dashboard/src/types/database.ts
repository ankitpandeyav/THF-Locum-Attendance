export type AppRole =
  | "super_admin"
  | "admin"
  | "project_manager"
  | "project_coordinator"
  | "locum_staff";

export interface StaffProfile {
  id: string;
  user_id: string | null;
  locum_id: string;
  full_name: string;
  mobile_number: string | null;
  email: string | null;
  designation: string;
  programme: string | null;
  project_id: string | null;
  district_id: string | null;
  assigned_pm_user_id: string | null;
  assigned_pc_user_id: string | null;
  joining_date: string | null;
  profile_photo_path: string | null;
  account_status: "active" | "inactive" | "suspended";
  must_change_password: boolean;
  is_locum: boolean;
  created_at: string;
}

export interface UserContext {
  user_id: string;
  primary_role: AppRole | null;
  roles: AppRole[];
  staff: {
    id: string;
    locum_id: string;
    full_name: string;
    email: string | null;
    mobile_number: string | null;
    designation: string;
    programme: string | null;
    project_id: string | null;
    district_id: string | null;
    account_status: string;
    must_change_password: boolean;
    is_locum: boolean;
  } | null;
}

export interface Project {
  id: string;
  project_code: string;
  project_name: string;
  description: string | null;
  district_id: string | null;
  project_manager_user_id: string | null;
  status: "active" | "inactive" | "completed";
  created_at: string;
}

export interface LocationNode {
  id: string;
  location_code: string;
  location_name: string;
  location_type: "state" | "district" | "block" | "village";
  parent_location_id: string | null;
  project_id: string | null;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  is_active: boolean;
  created_at: string;
}

export interface MmuVehicle {
  id: string;
  vehicle_code: string;
  registration_number: string;
  project_id: string | null;
  district_id: string | null;
  status: "active" | "maintenance" | "inactive";
  created_at: string;
}

export interface DutyAssignment {
  id: string;
  staff_id: string;
  project_id: string;
  assignment_date: string;
  mmu_vehicle_id: string | null;
  district_id: string | null;
  block_id: string | null;
  village_id: string | null;
  expected_in_time: string;
  expected_out_time: string;
  assigned_by: string | null;
  assigned_pm_user_id: string | null;
  assigned_pc_user_id: string | null;
  status: "draft" | "published" | "completed" | "cancelled";
  remarks: string | null;
  cancelled_reason: string | null;
  created_at: string;
}

export interface AttendanceReportRow {
  attendance_id: string;
  assignment_id: string;
  attendance_date: string;
  staff_id: string;
  locum_id: string;
  staff_name: string;
  project_id: string;
  project_code: string;
  project_name: string;
  district_name: string | null;
  block_name: string | null;
  village_name: string | null;
  mmu_vehicle_number: string | null;
  expected_in_time: string;
  expected_out_time: string;
  original_in_at: string | null;
  original_out_at: string | null;
  effective_in_at: string | null;
  effective_out_at: string | null;
  working_minutes: number | null;
  working_hours: number | null;
  original_in_lat: number | null;
  original_in_lng: number | null;
  original_in_selfie_path: string | null;
  original_in_gps_status: string | null;
  original_out_lat: number | null;
  original_out_lng: number | null;
  original_out_selfie_path: string | null;
  original_out_gps_status: string | null;
  original_in_distance_m?: number | null;
  original_out_distance_m?: number | null;
  attendance_status: "in_progress" | "approved" | "exception" | "rejected" | "corrected";
  approval_mode: string | null;
  is_offline_submitted: boolean;
  exception_reasons: string[];
  has_pending_correction: boolean;
  correction_version: number;
  review_remarks: string | null;
}

export interface AttendanceCorrection {
  id: string;
  attendance_id: string | null;
  assignment_id: string;
  staff_id: string;
  project_id: string;
  attendance_date: string;
  correction_type:
    | "missing_in"
    | "missing_out"
    | "incorrect_in"
    | "incorrect_out"
    | "missing_both"
    | "other";
  original_in_at: string | null;
  proposed_in_at: string | null;
  original_out_at: string | null;
  proposed_out_at: string | null;
  reason: string;
  evidence_path: string | null;
  requested_by: string;
  requested_by_role: string;
  assigned_pm_user_id: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled" | "overridden";
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_remarks: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_user_id: string | null;
  actor_role: string | null;
  action: string;
  entity_table: string;
  entity_id: string | null;
  original_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  reason: string | null;
  project_id: string | null;
  created_at: string;
}

export interface AppNotification {
  id: string;
  recipient_user_id: string;
  project_id: string | null;
  event_type: string;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  is_read: boolean;
  created_at: string;
}
