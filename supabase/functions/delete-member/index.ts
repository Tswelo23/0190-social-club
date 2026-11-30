
// deno-lint-ignore-file
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return respond(405, {
      error: "Method not allowed.",
    });
  }

  try {
    // -----------------------------------------------------
    // 1. VERIFY AUTHENTICATION
    // -----------------------------------------------------

    const authorization = req.headers.get("Authorization");

    if (!authorization) {
      return respond(401, {
        error: "Authentication required.",
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw new Error(
        "Required Supabase environment variables are missing."
      );
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: {
        headers: {
          Authorization: authorization,
        },
      },
    });

    const {
      data: { user: caller },
      error: authError,
    } = await callerClient.auth.getUser();

    if (authError || !caller) {
      return respond(401, {
        error: "Invalid login session.",
      });
    }

    // -----------------------------------------------------
    // 2. CREATE PRIVILEGED CLIENT AND VERIFY ADMIN
    // -----------------------------------------------------

    const adminClient = createClient(
      supabaseUrl,
      serviceRoleKey
    );

    const { data: adminProfile, error: adminError } =
      await adminClient
        .from("profiles")
        .select("id, role, account_status")
        .eq("id", caller.id)
        .maybeSingle();

    if (
      adminError ||
      !adminProfile ||
      adminProfile.role !== "admin" ||
      adminProfile.account_status !== "active"
    ) {
      return respond(403, {
        error: "Only active administrators can delete members.",
      });
    }

    // -----------------------------------------------------
    // 3. VALIDATE THE MEMBER PROFILE ID
    // -----------------------------------------------------

    const body = await req.json();
    const memberId = body?.memberId;

    if (!isUuid(memberId)) {
      return respond(400, {
        error: "A valid member ID is required.",
      });
    }

    if (memberId === caller.id) {
      return respond(400, {
        error: "You cannot delete your own administrator account.",
      });
    }

    // -----------------------------------------------------
    // 4. VERIFY THE TARGET PROFILE
    // -----------------------------------------------------

    const { data: member, error: memberError } =
      await adminClient
        .from("profiles")
        .select(
          "id, role, full_name, member_number, account_status"
        )
        .eq("id", memberId)
        .maybeSingle();

    if (memberError) {
      console.error("Member lookup failed:", memberError);

      return respond(500, {
        error: "Unable to verify the selected member.",
      });
    }

    if (!member || member.role !== "member") {
      return respond(404, {
        error: "Member profile not found.",
      });
    }

    // -----------------------------------------------------
    // 5. VERIFY THE PROFILE'S ACCOUNT LINK
    // -----------------------------------------------------

    const { data: memberLink, error: linkError } =
      await adminClient
        .from("member_account_links")
        .select("auth_user_id, profile_id, is_primary")
        .eq("profile_id", memberId)
        .maybeSingle();

    if (linkError || !memberLink) {
      console.error("Member link lookup failed:", linkError);

      return respond(409, {
        error:
          "This profile has no valid login association. Resolve its account link before attempting deletion.",
      });
    }

    const isPrimary =
      memberLink.auth_user_id === memberId &&
      memberLink.is_primary === true;

    const isSecondary =
      memberLink.auth_user_id !== memberId &&
      memberLink.is_primary === false;

    if (!isPrimary && !isSecondary) {
      return respond(409, {
        error:
          "The profile has an inconsistent primary or secondary account relationship. No deletion was performed.",
      });
    }

    // -----------------------------------------------------
    // 6. PREVENT DELETION OF A PRIMARY LOGIN WITH
    //    ADDITIONAL LINKED PROFILES
    // -----------------------------------------------------

    const { data: linkedProfiles, error: linkedProfilesError } =
      await adminClient
        .from("member_account_links")
        .select("profile_id")
        .eq("auth_user_id", memberLink.auth_user_id);

    if (linkedProfilesError || !linkedProfiles) {
      console.error(
        "Linked profile lookup failed:",
        linkedProfilesError
      );

      return respond(500, {
        error: "Unable to verify linked member profiles.",
      });
    }

    if (linkedProfiles.length > 4) {
      return respond(409, {
        error:
          "This login has an invalid number of linked profiles. Contact support before deleting any account.",
      });
    }

    if (isPrimary && linkedProfiles.length > 1) {
      return respond(409, {
        error:
          "This is the primary login for multiple member profiles. Remove the secondary profiles before deleting the primary login.",
      });
    }

    // -----------------------------------------------------
    // 7. CHECK FINANCIAL OWNERSHIP HISTORY
    // -----------------------------------------------------

    const financialOwnershipChecks = [
      {
        table: "contributions",
        description: "savings or interest contributions",
      },
      {
        table: "fines",
        description: "fines",
      },
      {
        table: "interest_records",
        description: "interest records",
      },
      {
        table: "loans",
        description: "loans",
      },
      {
        table: "other_payments",
        description: "other payments",
      },
    ];

    for (const item of financialOwnershipChecks) {
      const { data, error } = await adminClient
        .from(item.table)
        .select("id")
        .eq("member_id", memberId)
        .limit(1);

      if (error) {
        console.error(
          `Financial history check failed for ${item.table}:`,
          error
        );

        return respond(500, {
          error:
            `Unable to verify ${item.description}. No deletion was performed.`,
        });
      }

      if (data && data.length > 0) {
        return respond(409, {
          error:
            `Permanent deletion refused. This member has ${item.description}. ` +
            "Change the member's status instead to preserve their financial history.",
        });
      }
    }

    // -----------------------------------------------------
    // 8. PRESERVE FINANCIAL AUDIT ATTRIBUTION
    // -----------------------------------------------------

    const auditChecks = [
      "contributions",
      "fines",
      "fine_payments",
      "interest_records",
      "loans",
      "loan_repayments",
      "other_payments",
    ];

    for (const table of auditChecks) {
      const { data, error } = await adminClient
        .from(table)
        .select("id")
        .eq("recorded_by", memberId)
        .limit(1);

      if (error) {
        console.error(
          `Audit attribution check failed for ${table}:`,
          error
        );

        return respond(500, {
          error:
            "Unable to verify financial audit references. No deletion was performed.",
        });
      }

      if (data && data.length > 0) {
        return respond(409, {
          error:
            "Permanent deletion refused. This profile is referenced as the person who recorded financial transactions. Preserve the profile and change its membership status instead.",
        });
      }
    }

    // -----------------------------------------------------
    // 9. DELETE A SECONDARY PROFILE ONLY
    // The shared authentication login remains untouched.
    // -----------------------------------------------------

    if (isSecondary) {
      const { data: deletedProfile, error: deleteProfileError } =
        await adminClient
          .from("profiles")
          .delete()
          .eq("id", memberId)
          .eq("role", "member")
          .select("id")
          .maybeSingle();

      if (deleteProfileError || !deletedProfile) {
        console.error(
          "Secondary profile deletion failed:",
          deleteProfileError
        );

        return respond(409, {
          error:
            "The secondary profile could not be deleted.",
          databaseError: deleteProfileError?.message || null,
          databaseCode: deleteProfileError?.code || null,
          databaseDetails: deleteProfileError?.details || null,
          databaseHint: deleteProfileError?.hint || null,
        });
      }

      return respond(200, {
        success: true,
        action: "secondary_profile_deleted",
        message:
          `${member.full_name || "Member"}'s secondary profile was removed. ` +
          "The shared login and other linked profiles were preserved.",
      });
    }

    // -----------------------------------------------------
    // 10. DELETE A STANDALONE PRIMARY MEMBER LOGIN
    // The database trigger removes the matching profile.
    // -----------------------------------------------------

    const { error: deleteAuthError } =
      await adminClient.auth.admin.deleteUser(memberId);

    if (deleteAuthError) {
      console.error(
        "Member authentication deletion failed:",
        deleteAuthError
      );

      return respond(409, {
        error:
          deleteAuthError.message ||
          "The member login could not be deleted. No successful deletion was confirmed.",
      });
    }

    return respond(200, {
      success: true,
      action: "standalone_member_deleted",
      message:
        `${member.full_name || "Member"} was permanently deleted.`,
    });

  } catch (error: unknown) {
    console.error("Delete member function error:", error);

    return respond(500, {
      error:
        error instanceof Error
          ? error.message
          : "Unexpected server error.",
    });
  }
});
