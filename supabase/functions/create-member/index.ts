
// deno-lint-ignore-file

import { withSupabase } from "@supabase/server";

type RegistrationMode =
  | "new_login"
  | "add_to_existing_login"
  | "link_existing_profile";

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function response(
  body: Record<string, unknown>,
  status = 200
): Response {
  return Response.json(body, { status });
}

function validateMemberDetails(
  fullName: string,
  memberNumber: string,
  joinedAt: string
): string | null {
  if (fullName.length < 2 || fullName.length > 120) {
    return "Please enter a valid full name.";
  }

  if (memberNumber.length < 1 || memberNumber.length > 30) {
    return "Please enter a valid member number.";
  }

  if (!isValidDate(joinedAt)) {
    return "Please provide a valid joining date.";
  }

  return null;
}

async function verifyActiveMemberLogin(
  adminClient: any,
  authUserId: string
) {
  const [
    { data: authResult, error: authError },
    { data: profile, error: profileError },
    { data: primaryLink, error: linkError },
  ] = await Promise.all([
    adminClient.auth.admin.getUserById(authUserId),

    adminClient
      .from("profiles")
      .select("id, full_name, email, role, account_status")
      .eq("id", authUserId)
      .maybeSingle(),

    adminClient
      .from("member_account_links")
      .select("auth_user_id, profile_id, is_primary")
      .eq("auth_user_id", authUserId)
      .eq("profile_id", authUserId)
      .eq("is_primary", true)
      .maybeSingle(),
  ]);

  if (authError || !authResult?.user) {
    return {
      error: "The selected login could not be found.",
      user: null,
      profile: null,
    };
  }

  if (profileError || !profile) {
    return {
      error: "The selected login does not have a member profile.",
      user: null,
      profile: null,
    };
  }

  if (
    profile.role !== "member" ||
    profile.account_status !== "active"
  ) {
    return {
      error: "The selected login is not an active member account.",
      user: null,
      profile: null,
    };
  }

  if (linkError || !primaryLink) {
    return {
      error: "The selected login does not have a valid primary profile.",
      user: null,
      profile: null,
    };
  }

  return {
    error: null,
    user: authResult.user,
    profile,
  };
}

export default {
  fetch: withSupabase(
    { auth: "user" },
    async (req: Request, ctx: any) => {
      if (req.method !== "POST") {
        return response({ error: "Method not allowed." }, 405);
      }

      try {
        // -------------------------------------------------
        // 1. VERIFY ADMINISTRATOR IDENTITY
        // -------------------------------------------------

        const adminId = ctx.userClaims?.id;

        if (!adminId) {
          return response(
            { error: "Authentication required." },
            401
          );
        }

        const { data: adminProfile, error: adminError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id, role, account_status")
            .eq("id", adminId)
            .maybeSingle();

        if (
          adminError ||
          !adminProfile ||
          adminProfile.role !== "admin" ||
          adminProfile.account_status !== "active"
        ) {
          return response(
            { error: "Only active administrators can manage members." },
            403
          );
        }

        // -------------------------------------------------
        // 2. READ AND VALIDATE THE REQUEST
        // -------------------------------------------------

        const body = await req.json();

        const mode: RegistrationMode =
          body.mode || "new_login";

        const allowedModes = [
          "new_login",
          "add_to_existing_login",
          "link_existing_profile",
        ];

        if (!allowedModes.includes(mode)) {
          return response(
            { error: "Invalid member registration option." },
            400
          );
        }

        const authUserId = body.authUserId;
        const profileId = body.profileId;

        const fullName =
          typeof body.fullName === "string"
            ? body.fullName.trim()
            : "";

        const memberNumber =
          typeof body.memberNumber === "string"
            ? body.memberNumber.trim()
            : "";

        const joinedAt =
          typeof body.joinedAt === "string"
            ? body.joinedAt.trim()
            : "";

        // -------------------------------------------------
        // 3. LINK AN EXISTING MEMBER PROFILE
        // -------------------------------------------------

        if (mode === "link_existing_profile") {
          if (!isUuid(authUserId) || !isUuid(profileId)) {
            return response(
              {
                error:
                  "A valid destination login and existing profile are required.",
              },
              400
            );
          }

          const target = await verifyActiveMemberLogin(
            ctx.supabaseAdmin,
            authUserId
          );

          if (target.error || !target.user) {
            return response(
              { error: target.error || "Invalid destination login." },
              400
            );
          }

          if (profileId === authUserId) {
            return response(
              {
                error:
                  "This profile is already the primary profile of that login.",
              },
              409
            );
          }

          const { data: selectedProfile, error: selectedError } =
            await ctx.supabaseAdmin
              .from("profiles")
              .select("id, full_name, member_number, role, account_status")
              .eq("id", profileId)
              .maybeSingle();

          if (selectedError || !selectedProfile) {
            return response(
              { error: "The selected member profile was not found." },
              404
            );
          }

          if (
            selectedProfile.role !== "member" ||
            selectedProfile.account_status !== "active"
          ) {
            return response(
              { error: "Only active member profiles can be linked." },
              400
            );
          }

          const { data: existingLink, error: existingLinkError } =
            await ctx.supabaseAdmin
              .from("member_account_links")
              .select("auth_user_id, profile_id, is_primary")
              .eq("profile_id", profileId)
              .maybeSingle();

          if (existingLinkError || !existingLink) {
            return response(
              {
                error:
                  "The selected profile does not have a valid account link.",
              },
              409
            );
          }

          if (existingLink.auth_user_id === authUserId) {
            return response(
              {
                success: true,
                alreadyLinked: true,
                message: "This profile is already linked to the selected login.",
                profile: selectedProfile,
              }
            );
          }

          // Identify whether this is the original login's
          // primary profile.
          const sourceAuthUserId = existingLink.auth_user_id;

          const isPrimaryTransfer =
            existingLink.is_primary === true &&
            sourceAuthUserId === profileId;

          // A primary login can only be retired if it owns
          // exactly one profile: its own primary profile.
          if (isPrimaryTransfer) {
            const { data: sourceAuth, error: sourceAuthError } =
              await ctx.supabaseAdmin.auth.admin.getUserById(
                sourceAuthUserId
              );

            if (sourceAuthError || !sourceAuth?.user) {
              return response(
                {
                  error:
                    "The original member login could not be verified.",
                },
                409
              );
            }

            const { count: sourceLinkCount, error: sourceLinksError } =
              await ctx.supabaseAdmin
                .from("member_account_links")
                .select("profile_id", {
                  count: "exact",
                  head: true,
                })
                .eq("auth_user_id", sourceAuthUserId);

            if (sourceLinksError || sourceLinkCount !== 1) {
              return response(
                {
                  error:
                    "The original login has additional or unverifiable profile links. Transfer cancelled.",
                },
                409
              );
            }
          }

          // Transfer the existing ownership relationship.
          // Database triggers enforce the four-profile limit
          // and validate primary-account rules.
          const { data: updatedLink, error: linkUpdateError } =
            await ctx.supabaseAdmin
              .from("member_account_links")
              .update({
                auth_user_id: authUserId,
                is_primary: false,
                linked_by: adminId,
                linked_at: new Date().toISOString(),
              })
              .eq("profile_id", profileId)
              .eq("auth_user_id", sourceAuthUserId)
              .select("auth_user_id, profile_id, is_primary")
              .single();

          if (linkUpdateError || !updatedLink) {
            console.error("Profile linking failed:", linkUpdateError);

            return response(
              {
                error:
                  linkUpdateError?.message ||
                  "Unable to link the selected profile. No successful change was confirmed.",
              },
              409
            );
          }

          // Retire the old Auth login only when its primary
          // profile has been transferred successfully.
          if (isPrimaryTransfer) {
            const { error: deleteAuthError } =
              await ctx.supabaseAdmin.auth.admin.deleteUser(
                sourceAuthUserId
              );

            if (deleteAuthError) {
              console.error(
                "Original login retirement failed:",
                deleteAuthError
              );

              // Attempt to restore the original primary link.
              const { error: rollbackError } =
                await ctx.supabaseAdmin
                  .from("member_account_links")
                  .update({
                    auth_user_id: sourceAuthUserId,
                    is_primary: true,
                    linked_by: adminId,
                    linked_at: new Date().toISOString(),
                  })
                  .eq("profile_id", profileId)
                  .eq("auth_user_id", authUserId);

              if (rollbackError) {
                console.error(
                  "CRITICAL: Profile-link rollback failed:",
                  rollbackError
                );

                return response(
                  {
                    error:
                      "The old login could not be retired, and automatic restoration of the original profile link also failed. Stop further account changes and inspect member_account_links immediately.",
                    details: rollbackError.message,
                  },
                  500
                );
              }

              return response(
                {
                  error:
                    "The old login could not be retired. The original profile link was restored. No completed transfer was confirmed.",
                },
                500
              );
            }
          }

          return response({
            success: true,
            message: isPrimaryTransfer
              ? "Member profile transferred successfully and the old login was retired."
              : "Existing member profile linked successfully. Its original login remains active.",
            profile: selectedProfile,
            link: updatedLink,
            oldLoginRetired: isPrimaryTransfer,
          });
        }

        // -------------------------------------------------
        // 4. VALIDATE NEW PROFILE DETAILS
        // -------------------------------------------------

        const validationError = validateMemberDetails(
          fullName,
          memberNumber,
          joinedAt
        );

        if (validationError) {
          return response({ error: validationError }, 400);
        }

        // Check for an existing member number.
        const { data: duplicateMember, error: duplicateError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id")
            .eq("member_number", memberNumber)
            .maybeSingle();

        if (duplicateError) {
          console.error("Member number check failed:", duplicateError);

          return response(
            { error: "Unable to verify the member number." },
            500
          );
        }

        if (duplicateMember) {
          return response(
            { error: "This member number is already registered." },
            409
          );
        }

        // -------------------------------------------------
        // 5. ADD PROFILE TO AN EXISTING LOGIN
        // No invitation or new authentication user.
        // -------------------------------------------------

        if (mode === "add_to_existing_login") {
          if (!isUuid(authUserId)) {
            return response(
              { error: "A valid existing login must be selected." },
              400
            );
          }

          const target = await verifyActiveMemberLogin(
            ctx.supabaseAdmin,
            authUserId
          );

          if (target.error || !target.user) {
            return response(
              { error: target.error || "Invalid member login." },
              400
            );
          }

          const newProfileId = crypto.randomUUID();

          const { data: newProfile, error: profileError } =
            await ctx.supabaseAdmin
              .from("profiles")
              .insert({
                id: newProfileId,
                full_name: fullName,
                email: target.user.email,
                member_number: memberNumber,
                joined_at: joinedAt,
                membership_status: "active",
                account_status: "active",
                role: "member",
              })
              .select(
                "id, full_name, email, member_number, joined_at, membership_status, account_status, role"
              )
              .single();

          if (profileError || !newProfile) {
            console.error(
              "Additional profile creation failed:",
              profileError
            );

            return response(
              {
                error:
                  profileError?.message ||
                  "Unable to create the additional member profile.",
              },
              500
            );
          }

          const { data: newLink, error: linkError } =
            await ctx.supabaseAdmin
              .from("member_account_links")
              .insert({
                auth_user_id: authUserId,
                profile_id: newProfileId,
                is_primary: false,
                linked_by: adminId,
              })
              .select("auth_user_id, profile_id, is_primary")
              .single();

          if (linkError || !newLink) {
            console.error(
              "Additional profile linking failed:",
              linkError
            );

            // Clean up the unused profile if account linking
            // failed, including the four-profile limit check.
            const { error: cleanupError } =
              await ctx.supabaseAdmin
                .from("profiles")
                .delete()
                .eq("id", newProfileId);

            if (cleanupError) {
              console.error(
                "Additional profile cleanup failed:",
                cleanupError
              );
            }

            return response(
              {
                error:
                  linkError?.message ||
                  "The profile could not be linked. Check the four-account limit.",
              },
              409
            );
          }

          return response(
            {
              success: true,
              message:
                "Additional member profile created and linked successfully. No invitation was sent.",
              member: newProfile,
              link: newLink,
            },
            201
          );
        }

        // -------------------------------------------------
        // 6. CREATE A COMPLETELY NEW LOGIN
        // Existing behaviour is preserved.
        // -------------------------------------------------

        const email =
          typeof body.email === "string"
            ? body.email.trim().toLowerCase()
            : "";

        if (
          email.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
          return response(
            { error: "Please enter a valid email address." },
            400
          );
        }

        const redirectTo = Deno.env.get("INVITE_REDIRECT_URL");

        const { data: invitation, error: invitationError } =
          await ctx.supabaseAdmin.auth.admin.inviteUserByEmail(
            email,
            {
              data: { full_name: fullName },
              ...(redirectTo ? { redirectTo } : {}),
            }
          );

        if (invitationError || !invitation?.user) {
          console.error("Member invitation failed:", invitationError);

          return response(
            {
              error:
                invitationError?.message ||
                "Unable to create the member account.",
            },
            400
          );
        }

        const newUserId = invitation.user.id;

        // The Auth trigger creates the profile and primary
        // self-link. Update that profile with club details.
        const { data: newProfile, error: profileError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .update({
              full_name: fullName,
              email,
              member_number: memberNumber,
              joined_at: joinedAt,
              membership_status: "active",
              account_status: "active",
              role: "member",
            })
            .eq("id", newUserId)
            .select(
              "id, full_name, email, member_number, joined_at, membership_status, account_status, role"
            )
            .single();

        if (profileError || !newProfile) {
          console.error(
            "New member profile update failed:",
            profileError
          );

          await ctx.supabaseAdmin.auth.admin.deleteUser(newUserId);

          return response(
            { error: "The member profile could not be created." },
            500
          );
        }

        const { data: primaryLink, error: primaryLinkError } =
          await ctx.supabaseAdmin
            .from("member_account_links")
            .select("auth_user_id, profile_id, is_primary")
            .eq("auth_user_id", newUserId)
            .eq("profile_id", newUserId)
            .eq("is_primary", true)
            .maybeSingle();

        if (primaryLinkError || !primaryLink) {
          console.error(
            "New member primary link missing:",
            primaryLinkError
          );

          await ctx.supabaseAdmin.auth.admin.deleteUser(newUserId);

          return response(
            {
              error:
                "The new member's primary account link could not be verified. The invitation account was cleaned up.",
            },
            500
          );
        }

        return response(
          {
            success: true,
            message: "Member successfully registered. Invitation sent.",
            member: newProfile,
            link: primaryLink,
          },
          201
        );
      } catch (error) {
        console.error("Create member function error:", error);

        return response(
          {
            error:
              error instanceof Error
                ? error.message
                : "An unexpected error occurred.",
          },
          500
        );
      }
    }
  ),
};
