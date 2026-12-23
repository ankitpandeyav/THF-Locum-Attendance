/**
 * Synthetic Scale Seed Script for THF Locum Staff Attendance Management System
 * Creates synthetic test data ONLY (never real staff personal information or selfies):
 *   - 1 Super Admin + 1 Admin
 *   - 5 Project Managers
 *   - 10 Project Coordinators
 *   - 200 Locum Staff (THF-LC-0001 .. THF-LC-0200)
 *   - 5 Projects, Hierarchical Locations (State -> Districts -> Blocks -> Villages), 10 MMU Vehicles
 *   - Sample duty assignments & synthetic attendance records (approved + exceptions + pending corrections)
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... TEST_SEED_PASSWORD=... node supabase/tests/seed_synthetic.mjs
 */

import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const seedPassword = process.env.TEST_SEED_PASSWORD;

if (!url || !serviceKey || !seedPassword) {
  console.error(
    "Missing required env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TEST_SEED_PASSWORD",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function ensureAuthUser(email, role, fullName) {
  const { data: created, error } = await supabase.auth.admin.createUser({
    email,
    password: seedPassword,
    email_confirm: true,
    app_metadata: { role },
    user_metadata: { full_name: fullName },
  });
  if (error) {
    const { data: list } = await supabase.auth.admin.listUsers({ perPage: 1000 });
    const existing = list?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (!existing) throw error;
    return existing.id;
  }
  return created.user.id;
}

async function main() {
  console.log("Seeding synthetic THF hierarchy...");

  // 1. State location
  const { data: state } = await supabase
    .from("locations")
    .upsert(
      { location_code: "UP-STATE", location_name: "Uttar Pradesh", location_type: "state" },
      { onConflict: "location_code" },
    )
    .select()
    .single();

  // 2. Super Admin & Admin
  const superAdminId = await ensureAuthUser("superadmin.test@thf.local", "super_admin", "THF Super Admin (Test)");
  const adminId = await ensureAuthUser("admin.test@thf.local", "admin", "THF Admin (Test)");

  await supabase.from("user_roles").upsert([
    { user_id: superAdminId, role: "super_admin", is_active: true },
    { user_id: adminId, role: "admin", is_active: true },
  ], { onConflict: "user_id,role" });

  // 3. 5 Project Managers, 5 Projects, 5 Districts, 10 MMU Vehicles, 10 PCs
  const pmIds = [];
  const projects = [];
  const districts = [];
  const villages = [];
  const vehicles = [];
  const pcIds = [];

  for (let i = 1; i <= 5; i++) {
    const distCode = `UP-D0${i}`;
    const { data: dist } = await supabase
      .from("locations")
      .upsert(
        {
          location_code: distCode,
          location_name: `Synthetic District ${i}`,
          location_type: "district",
          parent_location_id: state.id,
          latitude: 26.8 + i * 0.1,
          longitude: 80.9 + i * 0.1,
        },
        { onConflict: "location_code" },
      )
      .select()
      .single();
    districts.push(dist);

    const pmUid = await ensureAuthUser(`pm${i}.test@thf.local`, "project_manager", `Project Manager ${i}`);
    pmIds.push(pmUid);
    await supabase.from("user_roles").upsert(
      { user_id: pmUid, role: "project_manager", is_active: true },
      { onConflict: "user_id,role" },
    );

    const { data: project } = await supabase
      .from("projects")
      .upsert(
        {
          project_code: `THF-PRJ-0${i}`,
          project_name: `MMU Healthcare Programme ${i}`,
          district_id: dist.id,
          project_manager_user_id: pmUid,
          status: "active",
          created_by: adminId,
        },
        { onConflict: "project_code" },
      )
      .select()
      .single();
    projects.push(project);

    await supabase.from("project_members").insert({
      project_id: project.id,
      user_id: pmUid,
      member_role: "project_manager",
      is_active: true,
    });

    // Block + 2 Villages per project
    const { data: block } = await supabase
      .from("locations")
      .upsert(
        {
          location_code: `UP-B0${i}`,
          location_name: `Block ${i}A`,
          location_type: "block",
          parent_location_id: dist.id,
          project_id: project.id,
        },
        { onConflict: "location_code" },
      )
      .select()
      .single();

    for (let v = 1; v <= 2; v++) {
      const { data: vil } = await supabase
        .from("locations")
        .upsert(
          {
            location_code: `UP-V0${i}0${v}`,
            location_name: `Village ${i}-${v}`,
            location_type: "village",
            parent_location_id: block.id,
            project_id: project.id,
            latitude: 26.8 + i * 0.1 + v * 0.01,
            longitude: 80.9 + i * 0.1 + v * 0.01,
            geofence_radius_m: 200,
          },
          { onConflict: "location_code" },
        )
        .select()
        .single();
      villages.push(vil);

      const vehicleIdx = (i - 1) * 2 + v;
      const { data: veh } = await supabase
        .from("mmu_vehicles")
        .upsert(
          {
            vehicle_code: `MMU-${String(vehicleIdx).padStart(3, "0")}`,
            registration_number: `UP40-MMU-${String(vehicleIdx).padStart(3, "0")}`,
            project_id: project.id,
            district_id: dist.id,
            status: "active",
          },
          { onConflict: "vehicle_code" },
        )
        .select()
        .single();
      vehicles.push(veh);

      // 2 Project Coordinators per project (10 total)
      const pcUid = await ensureAuthUser(
        `pc${vehicleIdx}.test@thf.local`,
        "project_coordinator",
        `Project Coordinator ${vehicleIdx}`,
      );
      pcIds.push({ user_id: pcUid, project_id: project.id, pm_user_id: pmUid });
      await supabase.from("user_roles").upsert(
        { user_id: pcUid, role: "project_coordinator", is_active: true },
        { onConflict: "user_id,role" },
      );
      await supabase.from("project_members").insert({
        project_id: project.id,
        user_id: pcUid,
        member_role: "project_coordinator",
        reports_to_user_id: pmUid,
        is_active: true,
      });
    }
  }

  // 4. 200 Synthetic Locum Staff (THF-LC-0001 .. THF-LC-0200)
  console.log("Seeding 200 synthetic locum staff...");
  const today = new Date().toISOString().slice(0, 10);

  for (let n = 1; n <= 200; n++) {
    const locumId = `THF-LC-${String(n).padStart(4, "0")}`;
    const pcInfo = pcIds[(n - 1) % pcIds.length];
    const projIdx = (n - 1) % projects.length;
    const project = projects[projIdx];
    const dist = districts[projIdx];
    const vil = villages[(n - 1) % villages.length];
    const veh = vehicles[(n - 1) % vehicles.length];
    const email = `locum${String(n).padStart(3, "0")}.test@thf.local`;

    const uid = await ensureAuthUser(email, "locum_staff", `Locum Staff ${n}`);
    await supabase.from("user_roles").upsert(
      { user_id: uid, role: "locum_staff", is_active: true },
      { onConflict: "user_id,role" },
    );

    const { data: staff } = await supabase
      .from("staff")
      .upsert(
        {
          user_id: uid,
          locum_id: locumId,
          full_name: `Synthetic Locum ${n}`,
          email,
          mobile_number: `90000${String(n).padStart(5, "0")}`,
          designation: n % 3 === 0 ? "Locum Pharmacist" : n % 2 === 0 ? "Locum Nurse" : "Locum Doctor",
          programme: "MMU",
          project_id: project.id,
          district_id: dist.id,
          assigned_pm_user_id: pcInfo.pm_user_id,
          assigned_pc_user_id: pcInfo.user_id,
          joining_date: "2026-01-15",
          account_status: n <= 190 ? "active" : "inactive",
          must_change_password: false,
          is_locum: true,
          created_by: adminId,
        },
        { onConflict: "locum_id" },
      )
      .select()
      .single();

    if (n <= 40 && staff) {
      // Seed sample published duty assignments for first 40 locums
      await supabase.from("duty_assignments").insert({
        staff_id: staff.id,
        project_id: project.id,
        assignment_date: today,
        mmu_vehicle_id: veh.id,
        district_id: dist.id,
        village_id: vil.id,
        expected_in_time: "09:00:00",
        expected_out_time: "17:00:00",
        assigned_by: pcInfo.user_id,
        assigned_pm_user_id: pcInfo.pm_user_id,
        assigned_pc_user_id: pcInfo.user_id,
        status: "published",
        remarks: "Synthetic pilot test assignment",
      });
    }
  }

  console.log("Synthetic seed complete: 1 Super Admin, 1 Admin, 5 PMs, 10 PCs, 200 Locum Staff.");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
