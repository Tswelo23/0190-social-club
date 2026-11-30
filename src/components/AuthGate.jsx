import { useEffect, useState } from "react";
import {
  ShieldAlert,
  LogOut,
  LoaderCircle,
  LockKeyhole,
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react";

import { supabase } from "../lib/supabaseClient";
import Login from "./Login";
import MemberPortal from "./MemberPortal";
import "./AuthGate.css";

function PasswordUpdate() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleUpdatePassword = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (password.length < 8) {
      setError("Your password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(updateError.message);
        return;
      }

      setSuccess(
        "Your password has been updated successfully. Returning to sign in..."
      );

      const { error: signOutError } = await supabase.auth.signOut();

      if (signOutError) {
        setError(
          "Your password was updated, but automatic sign-out failed. Please sign out and log in using your new password."
        );
      }
    } catch {
      setError("Unable to update your password. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <div className="login-logo">0190</div>
          <h1>0190 Social Club</h1>
          <p>Financial Management Portal</p>
        </div>

        <div className="login-welcome">
          <div className="login-icon">
            <LockKeyhole size={27} />
          </div>

          <h2>Set a New Password</h2>
          <p>
            Create a new password for your 0190 Social Club account.
          </p>
        </div>

        <form onSubmit={handleUpdatePassword}>
          <div className="login-field">
            <label>New Password</label>

            <div className="login-input">
              <LockKeyhole size={18} />

              <input
                type={showPassword ? "text" : "password"}
                placeholder="Enter new password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <EyeOff size={18} />
                ) : (
                  <Eye size={18} />
                )}
              </button>
            </div>
          </div>

          <div className="login-field">
            <label>Confirm New Password</label>

            <div className="login-input">
              <LockKeyhole size={18} />

              <input
                type={showConfirmPassword ? "text" : "password"}
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(event) =>
                  setConfirmPassword(event.target.value)
                }
                autoComplete="new-password"
                minLength={8}
                required
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() =>
                  setShowConfirmPassword(!showConfirmPassword)
                }
                aria-label={
                  showConfirmPassword ? "Hide password" : "Show password"
                }
              >
                {showConfirmPassword ? (
                  <EyeOff size={18} />
                ) : (
                  <Eye size={18} />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          {success && (
            <div className="login-success" role="status">
              {success}
            </div>
          )}

          <button
            type="submit"
            className="login-button"
            disabled={loading || Boolean(success)}
          >
            {loading ? (
              <>
                <LoaderCircle size={18} className="login-spinner" />
                Updating Password...
              </>
            ) : (
              "Update Password"
            )}
          </button>
        </form>

        <div className="login-footer">
          <p>
            <ShieldCheck size={15} />
            Secure password recovery
          </p>
          <span>0190 Social Club © {new Date().getFullYear()}</span>
        </div>
      </div>
    </div>
  );
}

function AuthGate({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [selectedProfileId, setSelectedProfileId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(false);

  /* =========================================
     AUTHENTICATION SESSION
  ========================================= */

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "PASSWORD_RECOVERY") {
        setRecoveryMode(true);
      }

      if (event === "SIGNED_OUT") {
        setRecoveryMode(false);
      }

      setSession(nextSession);
      setProfile(null);
      setProfiles([]);
      setSelectedProfileId(null);
      setProfileError("");

      setProfileLoading(
        Boolean(nextSession) && event !== "PASSWORD_RECOVERY"
      );

      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  /* =========================================
     LOAD AUTHENTICATED USER'S PROFILES
  ========================================= */

  useEffect(() => {
    if (recoveryMode) {
      setProfile(null);
      setProfiles([]);
      setSelectedProfileId(null);
      setProfileLoading(false);
      return;
    }

    if (!session?.user?.id) {
      setProfile(null);
      setProfiles([]);
      setSelectedProfileId(null);
      setProfileLoading(false);
      return;
    }

    let isActive = true;

    const loadProfileAccess = async () => {
      setProfileLoading(true);
      setProfileError("");

      try {
        const profileColumns = `
          id,
          full_name,
          email,
          member_number,
          role,
          membership_status,
          account_status,
          joined_at
        `;

        // Load the authenticated user's own profile.
        const {
          data: loginProfile,
          error: loginProfileError,
        } = await supabase
          .from("profiles")
          .select(profileColumns)
          .eq("id", session.user.id)
          .maybeSingle();

        if (!isActive) return;

        if (loginProfileError) {
          throw new Error(loginProfileError.message);
        }

        if (!loginProfile) {
          throw new Error(
            "No club profile was found for this login."
          );
        }

        if (loginProfile.account_status !== "active") {
          throw new Error(
            "Your 0190 Social Club login has been disabled. Please contact an administrator."
          );
        }

        // Administrators retain their existing single admin profile.
        if (loginProfile.role === "admin") {
          const adminProfile = {
            ...loginProfile,
            email: session.user.email || loginProfile.email,
            is_primary: true,
          };

          if (!isActive) return;

          setProfile(adminProfile);
          setProfiles([adminProfile]);
          setSelectedProfileId(adminProfile.id);
          setProfileLoading(false);
          return;
        }

        if (loginProfile.role !== "member") {
          throw new Error(
            "Your account does not have an authorised portal role."
          );
        }

        // Load all profiles linked to this authenticated login.
        const {
          data: linkRows,
          error: linksError,
        } = await supabase
          .from("member_account_links")
          .select("auth_user_id, profile_id, is_primary")
          .eq("auth_user_id", session.user.id);

        if (!isActive) return;

        if (linksError) {
          throw new Error(
            `Unable to load your linked member profiles: ${linksError.message}`
          );
        }

        if (!linkRows || linkRows.length === 0) {
          throw new Error(
            "No member profiles are linked to this login. Please contact an administrator."
          );
        }

        if (linkRows.length > 4) {
          throw new Error(
            "This login has more than four linked profiles. Please contact an administrator."
          );
        }

        // Every login must have exactly one primary profile.
        const primaryLinks = linkRows.filter(
          (link) => link.is_primary === true
        );

        if (
          primaryLinks.length !== 1 ||
          primaryLinks[0].profile_id !== session.user.id
        ) {
          throw new Error(
            "Your login does not have one valid primary member profile. Please contact an administrator."
          );
        }

        const profileIds = linkRows.map(
          (link) => link.profile_id
        );

        // Load the actual member profile records.
        const {
          data: linkedProfileRows,
          error: linkedProfilesError,
        } = await supabase
          .from("profiles")
          .select(profileColumns)
          .in("id", profileIds);

        if (!isActive) return;

        if (linkedProfilesError) {
          throw new Error(
            `Unable to load your member profiles: ${linkedProfilesError.message}`
          );
        }

        const profileById = new Map(
          (linkedProfileRows || []).map((item) => [
            item.id,
            item,
          ])
        );

        const primaryProfile = profileById.get(session.user.id);

        if (
          !primaryProfile ||
          primaryProfile.role !== "member" ||
          primaryProfile.account_status !== "active"
        ) {
          throw new Error(
            "Your primary member profile is unavailable or disabled. Please contact an administrator."
          );
        }

        // Disabled secondary profiles are not offered for switching.
        // Their records and account links remain intact.
        const availableProfiles = linkRows
          .map((link) => {
            const linkedProfile = profileById.get(link.profile_id);

            if (
              !linkedProfile ||
              linkedProfile.role !== "member" ||
              linkedProfile.account_status !== "active"
            ) {
              return null;
            }

            return {
              ...linkedProfile,
              email: session.user.email || linkedProfile.email,
              is_primary: link.is_primary,
            };
          })
          .filter(Boolean)
          .sort(
            (a, b) =>
              Number(b.is_primary) - Number(a.is_primary)
          );

        if (
          !availableProfiles.some(
            (item) => item.id === primaryProfile.id
          )
        ) {
          throw new Error(
            "Your primary member profile could not be added to the account selector."
          );
        }

        if (!isActive) return;

        setProfiles(availableProfiles);

        setProfile({
          ...primaryProfile,
          email: session.user.email || primaryProfile.email,
          is_primary: true,
        });

        setSelectedProfileId(primaryProfile.id);

      } catch (error) {
        console.error("Member profile access error:", error);

        if (isActive) {
          setProfileError(
            error instanceof Error
              ? error.message
              : "Unable to load your club account."
          );

          setProfile(null);
          setProfiles([]);
          setSelectedProfileId(null);
        }
      } finally {
        if (isActive) {
          setProfileLoading(false);
        }
      }
    };

    loadProfileAccess();

    return () => {
      isActive = false;
    };
  }, [session, recoveryMode]);

  /* =========================================
     SWITCH ACTIVE MEMBER PROFILE
  ========================================= */

  const handleProfileChange = (profileId) => {
    const nextProfile = profiles.find(
      (item) => item.id === profileId
    );

    if (!nextProfile) {
      setProfileError(
        "That member profile is not available for this login."
      );
      return;
    }

    setProfileError("");
    setSelectedProfileId(nextProfile.id);
    setProfile(nextProfile);
  };

  /* =========================================
     SIGN OUT
  ========================================= */

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      setProfileError(error.message);
    }
  };

  /* =========================================
     AUTHENTICATION STATES
  ========================================= */

  if (recoveryMode) {
    return <PasswordUpdate />;
  }

  if (loading) {
    return (
      <div className="auth-loading">
        <LoaderCircle size={30} className="login-spinner" />
        <p>Checking your session...</p>
      </div>
    );
  }

  if (!session) {
    return <Login />;
  }

  if (profileLoading) {
    return (
      <div className="auth-loading">
        <LoaderCircle size={30} className="login-spinner" />
        <p>Loading your club account...</p>
      </div>
    );
  }

  if (profileError || !profile) {
    return (
      <div className="auth-message">
        <ShieldAlert size={38} />
        <h2>Account access unavailable</h2>

        <p>
          {profileError ||
            "Your club profile could not be loaded."}
        </p>

        <button onClick={handleSignOut}>
          <LogOut size={17} />
          Sign out
        </button>
      </div>
    );
  }

  /* =========================================
     MEMBER PORTAL
  ========================================= */

  if (profile.role === "member") {
    return (
      <MemberPortal
        key={selectedProfileId || profile.id}
        profile={profile}
        profiles={profiles}
        onProfileChange={handleProfileChange}
        onSignOut={handleSignOut}
      />
    );
  }

  /* =========================================
     ADMIN PORTAL
  ========================================= */

  return children({
    profile,
    onSignOut: handleSignOut,
  });
}

export default AuthGate;