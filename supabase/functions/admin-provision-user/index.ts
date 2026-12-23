import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_ROLES = new Set([
  "super_admin",
  "admin",
  "project_manager",
  "project_coordinator",
  "locum_staff",
]);

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: callerData, error: callerErr } = await callerClient.auth.getUser();
    if (callerErr || !callerData.user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: callerRoles } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", callerData.user.id)
      .eq("is_active", true);

    const roleSet = new Set((callerRoles ?? []).map((r: { role: string }) => r.role));
    const isSuperAdmin = roleSet.has("super_admin");
    const isAdmin = isSuperAdmin || roleSet.has("admin");

    if (!isAdmin) {
      return jsonResponse({ error: "Forbidden: Admin privileges required" }, 403);
    }

    const body = await req.json();
    const role = String(body?.role ?? "locum_staff");
    const fullName = String(body?.full_name ?? "").trim();
    const email = String(body?.email ?? "").trim().toLowerCase();
    const tempPassword = String(body?.temporary_password ?? "");
    const mobileNumber = body?.mobile_number ? String(body.mobile_number).trim() : null;
    const designation = body?.designation ? String(body.designation).trim() : "Locum Staff";
    const programme = body?.programme ? String(body.programme).trim() : null;
    const projectId = body?.project_id || null;
    const districtId = body?.district_id || null;
    const assignedPmUserId = body?.assigned_pm_user_id || null;
    const assignedPcUserId = body?.assigned_pc_user_id || null;
    const joiningDate = body?.joining_date || null;

    if (!ALLOWED_ROLES.has(role)) {
      return jsonResponse({ error: "Invalid role" }, 400);
    }
    if ((role === "super_admin" || role === "admin") && !isSuperAdmin) {
      return jsonResponse({ error: "Only Super Admin can create Admin or Super Admin accounts" }, 403);
    }
    if (!fullName || !email || tempPassword.length < 8) {
      return jsonResponse(
        { error: "full_name, valid email, and temporary_password (min 8 chars) are required" },
        400,
      );
    }

    // Create Auth user with app_metadata (never user_metadata for roles!)
    const { data: createdAuth, error: createAuthErr } = await admin.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      app_metadata: { role, must_change_password: true },
      user_metadata: { full_name: fullName },
    });

    if (createAuthErr || !createdAuth.user) {
      return jsonResponse({ error: createAuthErr?.message ?? "Failed to create auth user" }, 400);
    }

    const newUserId = createdAuth.user.id;

    // Insert staff row (trigger auto-generates unique THF-LC-XXXX when locum_id is omitted)
    const { data: staffRow, error: staffErr } = await admin
      .from("staff")
      .insert({
        user_id: newUserId,
        locum_id: body?.locum_id ? String(body.locum_id).trim().toUpperCase() : null,
        full_name: fullName,
        email,
        mobile_number: mobileNumber,
        designation,
        programme,
        project_id: projectId,
        district_id: districtId,
        assigned_pm_user_id: assignedPmUserId,
        assigned_pc_user_id: assignedPcUserId,
        joining_date: joiningDate,
        account_status: "active",
        must_change_password: true,
        is_locum: role === "locum_staff",
        created_by: callerData.user.id,
      })
      .select()
      .single();

    if (staffErr) {
      await admin.auth.admin.deleteUser(newUserId);
      return jsonResponse({ error: staffErr.message }, 400);
    }

    const { error: roleErr } = await admin.from("user_roles").insert({
      user_id: newUserId,
      role,
      is_active: true,
      assigned_by: callerData.user.id,
    });

    if (roleErr) {
      return jsonResponse({ error: roleErr.message }, 400);
    }

    if (projectId && (role === "project_manager" || role === "project_coordinator" || role === "locum_staff")) {
      await admin.from("project_members").insert({
        project_id: projectId,
        user_id: newUserId,
        member_role: role,
        reports_to_user_id: role === "project_coordinator" ? assignedPmUserId : role === "locum_staff" ? assignedPcUserId : null,
        is_active: true,
      });
    }

    await admin.from("audit_logs").insert({
      actor_user_id: callerData.user.id,
      actor_role: isSuperAdmin ? "super_admin" : "admin",
      action: "user_provisioned",
      entity_table: "staff",
      entity_id: staffRow.id,
      new_values: {
        locum_id: staffRow.locum_id,
        full_name: fullName,
        role,
        project_id: projectId,
      },
      project_id: projectId,
    });

    return jsonResponse({ ok: true, staff: staffRow, user_id: newUserId, role }, 201);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Internal error" }, 500);
  }
});
