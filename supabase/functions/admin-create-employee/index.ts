import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { corsHeaders, mergeCors } from "../_shared/cors.ts";

const EMPLOYEE_ROLES = new Set(["sales", "senior_rep", "support"]);

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required env ${name}`);
  return value;
}

function getSupabaseAdmin() {
  return createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

function createJwtValidationClient(): ReturnType<typeof createClient> {
  const url = requireEnv("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const key = (anonKey && anonKey.trim()) || requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function normalizeEmail(value: string) {
  return String(value || "").trim().toLowerCase();
}

function normalizeRole(value: string) {
  const role = String(value || "").trim().toLowerCase().replace(/-/g, "_");
  return role === "senior" ? "senior_rep" : role;
}

function splitName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || "",
    lastName: parts.slice(1).join(" "),
  };
}

async function assertActiveCrmAdmin(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  userId: string,
) {
  const { data: staffRow, error: staffError } = await supabaseAdmin
    .from("bcs_site_staff")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!staffError && staffRow?.user_id) return;

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("role, active")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message || "Unable to verify CRM admin access.");
  }

  const role = String(data?.role || "").trim().toLowerCase();
  if (!["admin", "staff", "owner", "super_admin", "superadmin"].includes(role) || data?.active !== true) {
    throw new Error("Forbidden: active CRM admin only.");
  }
}

async function findAuthUserByEmail(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  email: string,
) {
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 200,
    });

    if (error) {
      throw new Error(error.message || "Unable to check existing Auth users.");
    }

    const users = data?.users ?? [];
    const match = users.find((user) => normalizeEmail(user.email || "") === email);
    if (match) return match;
    if (users.length < 200) return null;
  }

  return null;
}

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: mergeCors({ "Content-Type": "application/json" }),
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    if (!token) {
      return jsonResponse({ error: "Missing Authorization header." }, 401);
    }

    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body?.email || "");
    const password = String(body?.password || "");
    const fullName = String(body?.fullName || body?.name || "").trim();
    const role = normalizeRole(body?.role || "sales");
    const active = body?.active !== false;

    if (!email) {
      return jsonResponse({ error: "Email is required." }, 400);
    }
    if (!fullName) {
      return jsonResponse({ error: "Name is required." }, 400);
    }
    if (!password || password.length < 6) {
      return jsonResponse({ error: "Temporary password must be at least 6 characters." }, 400);
    }
    if (!EMPLOYEE_ROLES.has(role)) {
      return jsonResponse({ error: "Role must be sales, senior_rep, or support." }, 400);
    }

    const supabaseAdmin = getSupabaseAdmin();
    const jwtClient = createJwtValidationClient();
    const { data: userData, error: userErr } = await jwtClient.auth.getUser(token);
    if (userErr || !userData?.user?.id) {
      return jsonResponse({ error: userErr?.message || "Invalid session." }, 401);
    }

    await assertActiveCrmAdmin(supabaseAdmin, userData.user.id);

    const existingUser = await findAuthUserByEmail(supabaseAdmin, email);
    const { firstName, lastName } = splitName(fullName);
    let authUser = existingUser;
    let createdAuthUser = false;

    if (!authUser) {
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          first_name: firstName,
          last_name: lastName,
          setup_completed: true,
          source: "crm_employee",
        },
      });

      if (createErr || !created?.user?.id) {
        return jsonResponse({
          error: createErr?.message || "Unable to create Supabase Auth user.",
        }, 400);
      }

      authUser = created.user;
      createdAuthUser = true;
    }

    const { data: profile, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .upsert({
        id: authUser.id,
        email,
        full_name: fullName,
        role,
        active,
      }, { onConflict: "id" })
      .select("id, email, full_name, role, active, call_preference")
      .single();

    if (profileErr) {
      if (createdAuthUser) {
        const { error: deleteErr } = await supabaseAdmin.auth.admin.deleteUser(authUser.id);
        if (deleteErr) {
          console.warn("admin-create-employee rollback auth delete:", deleteErr.message);
        }
      }

      return jsonResponse({
        error: profileErr.message || "Auth user was created, but the CRM profile failed.",
      }, 500);
    }

    return jsonResponse({
      ok: true,
      createdAuthUser,
      profile,
      message: createdAuthUser
        ? "Employee created in Supabase Auth and CRM."
        : "Existing Auth user linked to a CRM employee profile.",
    }, 200);
  } catch (error) {
    console.error("admin-create-employee error", error);
    const message = error instanceof Error ? error.message : String(error || "Server error");
    return jsonResponse({ error: message }, 400);
  }
});
