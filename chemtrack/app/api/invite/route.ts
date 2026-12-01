
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const token = authHeader.slice(7);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return NextResponse.json(
        { error: "Server configuration is incomplete." },
        { status: 500 }
      );
    }

    // Verify the person making the request.
    const userClient = createClient(supabaseUrl, anonKey, {
      global: {
        headers: { Authorization: `Bearer ${token}` },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Invalid or expired session." },
        { status: 401 }
      );
    }

    // Confirm that the requester is an administrator.
    const { data: profile, error: profileError } = await userClient
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (profileError || profile?.role !== "admin") {
      return NextResponse.json(
        { error: "Administrator access required." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const role = body.role;

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !["member", "viewer"].includes(role)
    ) {
      return NextResponse.json(
        { error: "Enter a valid email and an allowed role." },
        { status: 400 }
      );
    }

    // This key is used only on the server.
    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

    if (!siteUrl) {
      return NextResponse.json(
        { error: "Site URL is not configured." },
        { status: 500 }
      );
    }

    // Send the invitation.
    const { data, error: inviteError } =
      await adminClient.auth.admin.inviteUserByEmail(email, {
        redirectTo: `${siteUrl}/`,
      });

    if (inviteError || !data.user) {
      return NextResponse.json(
        { error: inviteError?.message || "Invitation could not be sent." },
        { status: 400 }
      );
    }

    // Set the invited user's assigned role.
    const { error: roleError } = await adminClient
      .from("profiles")
      .update({ role })
      .eq("id", data.user.id);

    if (roleError) {
      return NextResponse.json(
        {
          error:
            "The invitation was created, but the role could not be assigned. Contact an administrator.",
        },
        { status: 500 }
      );
    }

    // Record the invitation in the audit log.
    await adminClient.from("audit_log").insert({
      actor_id: user.id,
      action: "INVITE",
      table_name: "auth.users",
      record_id: data.user.id,
      details: { email, assigned_role: role },
    });

    return NextResponse.json({
      success: true,
      message: `Invitation sent to ${email}.`,
    });
  } catch (error) {
    console.error("Invitation error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}

