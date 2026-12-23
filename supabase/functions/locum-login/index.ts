import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GENERIC_AUTH_ERROR = "Invalid Locum ID or password.";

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
    const body = await req.json();
    const rawIdentifier = typeof body?.locum_id === "string" ? body.locum_id.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!rawIdentifier || !password || rawIdentifier.length > 120 || password.length > 256) {
      return jsonResponse({ error: GENERIC_AUTH_ERROR }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Resolve Locum ID or email server-side without ever exposing an enumerable lookup
    let staffQuery = admin
      .from("staff")
      .select("id, user_id, locum_id, email, full_name, account_status, must_change_password")
      .limit(1);

    if (rawIdentifier.includes("@")) {
      staffQuery = staffQuery.ilike("email", rawIdentifier);
    } else {
      staffQuery = staffQuery.ilike("locum_id", rawIdentifier.toUpperCase());
    }

    const { data: staffRows, error: staffErr } = await staffQuery;
    const staff = staffRows?.[0];

    if (staffErr || !staff || !staff.user_id || !staff.email) {
      return jsonResponse({ error: GENERIC_AUTH_ERROR }, 401);
    }

    if (staff.account_status !== "active") {
      return jsonResponse({ error: GENERIC_AUTH_ERROR }, 401);
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
      email: staff.email,
      password,
    });

    if (signInErr || !signInData.session || !signInData.user) {
      return jsonResponse({ error: GENERIC_AUTH_ERROR }, 401);
    }

    const { data: rolesData } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", staff.user_id)
      .eq("is_active", true);

    return jsonResponse(
      {
        session: signInData.session,
        user: signInData.user,
        profile: {
          staff_id: staff.id,
          locum_id: staff.locum_id,
          full_name: staff.full_name,
          must_change_password: staff.must_change_password,
          roles: (rolesData ?? []).map((r: { role: string }) => r.role),
        },
      },
      200,
    );
  } catch (_err) {
    return jsonResponse({ error: GENERIC_AUTH_ERROR }, 401);
  }
});
