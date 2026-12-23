import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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
    if (!authHeader) return jsonResponse({ error: "Unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerData } = await callerClient.auth.getUser();
    if (!callerData.user) return jsonResponse({ error: "Unauthorized" }, 401);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: callerRoles } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", callerData.user.id)
      .eq("is_active", true);
    const roleSet = new Set((callerRoles ?? []).map((r: { role: string }) => r.role));
    if (!roleSet.has("super_admin") && !roleSet.has("admin")) {
      return jsonResponse({ error: "Forbidden: Admin privileges required" }, 403);
    }

    const body = await req.json();
    const staffId = String(body?.staff_id ?? "");
    const newPassword = String(body?.temporary_password ?? "");
    const reason = String(body?.reason ?? "Admin password reset").trim();

    if (!staffId || newPassword.length < 8) {
      return jsonResponse({ error: "staff_id and temporary_password (min 8 chars) required" }, 400);
    }

    const { data: staff, error: staffErr } = await admin
      .from("staff")
      .select("id, user_id, project_id, locum_id")
      .eq("id", staffId)
      .single();

    if (staffErr || !staff?.user_id) {
      return jsonResponse({ error: "Staff account not found" }, 404);
    }

    const { error: updateErr } = await admin.auth.admin.updateUserById(staff.user_id, {
      password: newPassword,
    });
    if (updateErr) return jsonResponse({ error: updateErr.message }, 400);

    await admin.from("staff").update({ must_change_password: true }).eq("id", staff.id);

    await admin.from("audit_logs").insert({
      actor_user_id: callerData.user.id,
      actor_role: roleSet.has("super_admin") ? "super_admin" : "admin",
      action: "password_reset_by_admin",
      entity_table: "staff",
      entity_id: staff.id,
      reason,
      project_id: staff.project_id,
      new_values: { locum_id: staff.locum_id, must_change_password: true },
    });

    return jsonResponse({ ok: true, staff_id: staff.id }, 200);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Internal error" }, 500);
  }
});
