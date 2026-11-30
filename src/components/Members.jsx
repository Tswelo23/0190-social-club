
import { useEffect, useState } from "react";
import {
  Users,
  Search,
  Plus,
  X,
  Mail,
  CalendarDays,
  Eye,
  Pencil,
  UserCheck,
  UserX,
  Trash2,
  AlertTriangle,
  RotateCcw,
  UserPlus,
  UsersRound,
  Link2,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import "./Members.css";

// Set to true only after the revised create-member and delete-member
// Edge Functions have been deployed and verified in Supabase.
const MULTI_ACCOUNT_EDGE_FUNCTIONS_DEPLOYED = true;

function Members() {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [editingMemberId, setEditingMemberId] = useState(null);

  // Supports suspend, reactivate and delete actions.
  const [pendingAction, setPendingAction] = useState(null);

  const emptyForm = () => ({
    fullName: "",
    email: "",
    memberNumber: "",
    joinedAt: new Date().toISOString().slice(0, 10),
  });

  const [formData, setFormData] = useState(emptyForm());
  const [registrationMode, setRegistrationMode] = useState("new_login");
  const [selectedLoginId, setSelectedLoginId] = useState("");
  const [selectedProfileId, setSelectedProfileId] = useState("");

  // Format Supabase profile data.
  const formatMember = (profile) => ({
    id: profile.id,
    fullName: profile.full_name || "",
    email: profile.email || "",
    memberNumber: profile.member_number || "Not assigned",
    joinedAt: profile.joined_at || "",
    membershipStatus: profile.membership_status || "active",
    accountStatus: profile.account_status || "active",
    role: profile.role || "member",
  });

  // Load member profiles and their login-to-profile relationships.
  const loadMembers = async () => {
    setLoading(true);
    setLoadError("");

    try {
      const [profilesResult, linksResult] = await Promise.all([
        supabase
          .from("profiles")
          .select(`
            id,
            full_name,
            email,
            member_number,
            joined_at,
            membership_status,
            account_status,
            role,
            created_at
          `)
          .eq("role", "member")
          .order("created_at", { ascending: false }),

        supabase
          .from("member_account_links")
          .select("auth_user_id, profile_id, is_primary, linked_at"),
      ]);

      if (profilesResult.error) throw profilesResult.error;
      if (linksResult.error) throw linksResult.error;

      const profiles = profilesResult.data || [];
      const links = linksResult.data || [];
      const linkByProfile = new Map(
        links.map((link) => [link.profile_id, link])
      );
      const countByLogin = new Map();

      links.forEach((link) => {
        countByLogin.set(
          link.auth_user_id,
          (countByLogin.get(link.auth_user_id) || 0) + 1
        );
      });

      const primaryProfileByLogin = new Map(
        profiles
          .filter((profile) => {
            const link = linkByProfile.get(profile.id);
            return link?.is_primary && link.auth_user_id === profile.id;
          })
          .map((profile) => [profile.id, profile])
      );

      setMembers(
        profiles.map((profile) => {
          const link = linkByProfile.get(profile.id);
          const primaryProfile = link
            ? primaryProfileByLogin.get(link.auth_user_id)
            : null;

          return {
            ...formatMember(profile),
            loginId: link?.auth_user_id || null,
            isPrimary: Boolean(link?.is_primary),
            linkedProfileCount: link
              ? countByLogin.get(link.auth_user_id) || 0
              : 0,
            loginEmail: primaryProfile?.email || profile.email || "",
            hasAccountLink: Boolean(link),
          };
        })
      );
    } catch (error) {
      console.error("Member retrieval error:", error);
      setLoadError(error.message || "Unable to load members.");
      setMembers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMembers();
  }, []);

  // Member status checks.
  const isSuspended = (member) =>
    member.accountStatus?.toLowerCase() === "disabled";

  const isActive = (member) =>
    member.membershipStatus?.toLowerCase() === "active" &&
    member.accountStatus?.toLowerCase() === "active";

  // Dashboard statistics.
  const activeMembers = members.filter(isActive).length;
  const suspendedMembers = members.filter(isSuspended).length;

  // Only active primary member profiles represent selectable logins.
  const loginOptions = members
    .filter(
      (member) =>
        member.isPrimary &&
        member.loginId === member.id &&
        isActive(member) &&
        member.linkedProfileCount < 4
    )
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  const selectedLogin = loginOptions.find(
    (member) => member.id === selectedLoginId
  );

  // A standalone primary profile or any secondary profile can be moved.
  // A primary profile with dependent profiles cannot be moved by itself.
  const linkableProfiles = members
    .filter(
      (member) =>
        isActive(member) &&
        member.id !== selectedLoginId &&
        member.loginId !== selectedLoginId &&
        (!member.isPrimary || member.linkedProfileCount === 1)
    )
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  // Search and filter members.
  const filteredMembers = members.filter((member) => {
    const searchMatches = [
      member.fullName,
      member.email,
      member.memberNumber,
    ].some((value) =>
      String(value || "")
        .toLowerCase()
        .includes(searchTerm.toLowerCase())
    );

    let statusMatches = true;

    if (statusFilter === "active") {
      statusMatches = isActive(member);
    } else if (statusFilter === "suspended") {
      statusMatches = isSuspended(member);
    }

    return searchMatches && statusMatches;
  });

  // Handle form inputs.
  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Close the add/edit form.
  const closeForm = () => {
    setShowForm(false);
    setEditingMemberId(null);
    setFormError("");
    setFormData(emptyForm());
    setRegistrationMode("new_login");
    setSelectedLoginId("");
    setSelectedProfileId("");
  };

  // Open edit form.
  const handleEditMember = (member) => {
    setEditingMemberId(member.id);
    setFormError("");

    setFormData({
      fullName: member.fullName,
      email: member.email,
      memberNumber:
        member.memberNumber === "Not assigned"
          ? ""
          : member.memberNumber,
      joinedAt: member.joinedAt,
    });

    setRegistrationMode("new_login");
    setSelectedLoginId("");
    setSelectedProfileId("");
    setSelectedMember(null);
    setShowForm(true);
  };

  // Add a new login, add another profile, link an existing profile,
  // or update an existing member profile.
  const handleAddMember = async (event) => {
    event.preventDefault();
    setFormError("");

    const fullName = formData.fullName.trim();
    const email = formData.email.trim().toLowerCase();
    const memberNumber = formData.memberNumber.trim();

    if (!editingMemberId && registrationMode !== "new_login" &&
        !MULTI_ACCOUNT_EDGE_FUNCTIONS_DEPLOYED) {
      setFormError(
        "The multiple-account operations are not enabled yet. The updated Supabase Edge Functions must be deployed before using these options."
      );
      return;
    }

    if (registrationMode === "link_existing_profile" && !editingMemberId) {
      if (!selectedLoginId || !selectedProfileId) {
        setFormError("Select the destination login and the existing member profile.");
        return;
      }
    } else {
      if (!fullName || !memberNumber || !formData.joinedAt) {
        setFormError("Please complete all required member details.");
        return;
      }

      if (!editingMemberId && registrationMode === "new_login" && !email) {
        setFormError("Please enter the member's email address.");
        return;
      }

      if (editingMemberId && !email) {
        setFormError("Please enter the member's email address.");
        return;
      }
    }

    setSaving(true);

    try {
      // Update an existing member profile.
      if (editingMemberId) {
        const duplicateNumber = members.some(
          (member) =>
            member.id !== editingMemberId &&
            member.memberNumber.toLowerCase() === memberNumber.toLowerCase()
        );

        if (duplicateNumber) {
          throw new Error("This member number already exists.");
        }

        const { data, error } = await supabase
          .from("profiles")
          .update({
            full_name: fullName,
            email,
            member_number: memberNumber,
            joined_at: formData.joinedAt,
          })
          .eq("id", editingMemberId)
          .select(`
            id,
            full_name,
            email,
            member_number,
            joined_at,
            membership_status,
            account_status,
            role
          `)
          .single();

        if (error) throw error;

        const updatedMember = formatMember(data);
        setMembers((previous) =>
          previous.map((member) =>
            member.id === editingMemberId
              ? { ...member, ...updatedMember }
              : member
          )
        );

        closeForm();
        alert("Member updated successfully.");
        return;
      }

      // Check duplicate member numbers for newly created profiles.
      if (registrationMode !== "link_existing_profile") {
        const duplicateNumber = members.some(
          (member) =>
            member.memberNumber.toLowerCase() === memberNumber.toLowerCase()
        );

        if (duplicateNumber) {
          throw new Error("This member number already exists.");
        }
      }

      // Check the selected login's current linked-profile count.
      if (registrationMode === "add_to_existing_login") {
        if (!selectedLoginId) {
          throw new Error("Select an existing login first.");
        }

        const selected = members.find((member) => member.id === selectedLoginId);
        if (!selected || selected.linkedProfileCount >= 4) {
          throw new Error("This login has reached the maximum of four profiles.");
        }
      }

      if (registrationMode === "link_existing_profile" && !selectedProfileId) {
        throw new Error("Select an existing profile to link.");
      }

      const requestBody =
        registrationMode === "link_existing_profile"
          ? {
              mode: "link_existing_profile",
              authUserId: selectedLoginId,
              profileId: selectedProfileId,
            }
          : registrationMode === "add_to_existing_login"
            ? {
                mode: "add_to_existing_login",
                authUserId: selectedLoginId,
                fullName,
                memberNumber,
                joinedAt: formData.joinedAt,
              }
            : {
                mode: "new_login",
                fullName,
                email,
                memberNumber,
                joinedAt: formData.joinedAt,
              };

      const { data, error } = await supabase.functions.invoke(
        "create-member",
        { body: requestBody }
      );

      if (error) {
        let message = error.message;

        if (error.context instanceof Response) {
          try {
            const details = await error.context.json();
            message = details.error || message;
          } catch {
            // Keep the original function error.
          }
        }

        throw new Error(message);
      }

      if (!data?.success && !data?.member) {
        throw new Error(data?.error || "The server did not confirm the operation.");
      }

      await loadMembers();
      closeForm();

      alert(
        data.message ||
          (registrationMode === "link_existing_profile"
            ? "Existing member profile linked successfully."
            : registrationMode === "add_to_existing_login"
              ? "Additional member profile created successfully."
              : "Member successfully registered.")
      );
    } catch (error) {
      console.error("Member save failed:", error);
      setFormError(error.message || "Unable to save member.");
    } finally {
      setSaving(false);
    }
  };

  // Open action confirmation.
  const openActionConfirmation = (member, action) => {
    setActionError("");
    setPendingAction({ member, action });
  };

  // Close action confirmation.
  const closeActionConfirmation = () => {
    if (actionLoading) return;

    setPendingAction(null);
    setActionError("");
  };

  // Execute member actions.
  const executeMemberAction = async () => {
    if (!pendingAction) return;

    const { member, action } = pendingAction;

    setActionLoading(true);
    setActionError("");

    try {
      // Suspend member.
      if (action === "suspend") {
        const { error } = await supabase
          .from("profiles")
          .update({ account_status: "disabled" })
          .eq("id", member.id)
          .eq("role", "member");

        if (error) throw error;

        setMembers((previous) =>
          previous.map((item) =>
            item.id === member.id
              ? { ...item, accountStatus: "disabled" }
              : item
          )
        );

        if (selectedMember?.id === member.id) {
          setSelectedMember((previous) => ({
            ...previous,
            accountStatus: "disabled",
          }));
        }

        alert(`${member.fullName} has been suspended.`);
      }

      // Reactivate member.
      if (action === "reactivate") {
        const { error } = await supabase
          .from("profiles")
          .update({ account_status: "active" })
          .eq("id", member.id)
          .eq("role", "member");

        if (error) throw error;

        setMembers((previous) =>
          previous.map((item) =>
            item.id === member.id
              ? { ...item, accountStatus: "active" }
              : item
          )
        );

        if (selectedMember?.id === member.id) {
          setSelectedMember((previous) => ({
            ...previous,
            accountStatus: "active",
          }));
        }

        alert(`${member.fullName} has been reactivated.`);
      }

      // Permanently delete member through protected Edge Function.
      if (action === "delete") {
        const { data, error } = await supabase.functions.invoke(
          "delete-member",
          {
            body: { memberId: member.id },
          }
        );

        if (error) {
          let message = error.message;

          if (error.context instanceof Response) {
            try {
              const details = await error.context.json();
              message = details.error || message;
            } catch {
              // Keep the original error.
            }
          }

          throw new Error(message);
        }

        if (!data?.success) {
          throw new Error(
            data?.error || "The member could not be deleted."
          );
        }

        await loadMembers();

        if (selectedMember?.id === member.id) {
          setSelectedMember(null);
        }

        alert(data.message || "Member profile permanently deleted.");
      }

      setPendingAction(null);
    } catch (error) {
      console.error("Member action failed:", error);
      setActionError(error.message || "Unable to complete this action.");
    } finally {
      setActionLoading(false);
    }
  };

  // Confirmation modal content.
  const getActionContent = () => {
    if (!pendingAction) return null;

    const { member, action } = pendingAction;

    const content = {
      suspend: {
        title: "Suspend Member?",
        message: `This will disable ${member.fullName}'s login access. Their membership and financial history will remain unchanged.`,
        button: "Suspend Member",
      },
      reactivate: {
        title: "Reactivate Member?",
        message: `This will restore ${member.fullName}'s login access.`,
        button: "Reactivate Member",
      },
      delete: {
        title: "Permanently Delete Member?",
        message: `You are requesting permanent deletion of ${member.fullName}. This is only allowed if the member has no financial transactions or outstanding balances. This cannot be undone.`,
        button: "Permanently Delete",
      },
    };

    return content[action];
  };

  const actionContent = getActionContent();

  return (
    <div className="members-page">
      {/* Page heading */}
      <section className="members-heading">
        <div>
          <span className="eyebrow">MEMBER MANAGEMENT</span>
          <h1>Club Members</h1>
          <p>
            Register members and manage their account access.
          </p>
        </div>

        <button
          className="add-member-button"
          onClick={() => {
            setEditingMemberId(null);
            setFormError("");
            setFormData(emptyForm());
            setRegistrationMode("new_login");
            setSelectedLoginId("");
            setSelectedProfileId("");
            setShowForm(true);
          }}
        >
          <Plus size={18} />
          Add New Member
        </button>
      </section>

      {/* Member statistics */}
      <section className="member-statistics">
        <div className="member-stat-card">
          <div className="member-stat-icon blue">
            <Users size={21} />
          </div>

          <div>
            <span>Total Members</span>
            <h2>{members.length}</h2>
          </div>
        </div>

        <div className="member-stat-card">
          <div className="member-stat-icon green">
            <UserCheck size={21} />
          </div>

          <div>
            <span>Active Members</span>
            <h2>{activeMembers}</h2>
          </div>
        </div>

        <div className="member-stat-card">
          <div className="member-stat-icon orange">
            <UserX size={21} />
          </div>

          <div>
            <span>Suspended Members</span>
            <h2>{suspendedMembers}</h2>
          </div>
        </div>
      </section>

      {/* Member directory */}
      <section className="members-panel">
        <div className="members-panel-header">
          <div>
            <h3>Member Directory</h3>
            <p>Manage active and suspended club members.</p>
          </div>

          <div className="member-search">
            <Search size={18} />

            <input
              type="text"
              placeholder="Search members..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </div>
        </div>

        {/* Filters */}
        <div className="member-filter-tabs">
          {[
            { value: "all", label: "All Members" },
            { value: "active", label: "Active" },
            { value: "suspended", label: "Suspended" },
          ].map((filter) => (
            <button
              key={filter.value}
              type="button"
              className={
                statusFilter === filter.value ? "active" : ""
              }
              onClick={() => setStatusFilter(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {/* Members table */}
        <div className="members-table-wrapper">
          <table className="members-table">
            <thead>
              <tr>
                <th>MEMBER</th>
                <th>MEMBER NUMBER</th>
                <th>JOINING DATE</th>
                <th>MEMBERSHIP</th>
                <th>ACCOUNT</th>
                <th>LOGIN PROFILES</th>
                <th>ACTIONS</th>
              </tr>
            </thead>

            <tbody>
              {loading && (
                <tr>
                  <td colSpan="7" className="empty-members">
                    Loading members from Supabase...
                  </td>
                </tr>
              )}

              {loadError && (
                <tr>
                  <td colSpan="7" className="empty-members">
                    Unable to load members: {loadError}
                  </td>
                </tr>
              )}

              {!loading &&
                !loadError &&
                filteredMembers.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <div className="directory-member">
                        <div className="directory-avatar">
                          {member.fullName
                            .split(" ")
                            .map((word) => word[0])
                            .join("")
                            .slice(0, 2)}
                        </div>

                        <div>
                          <strong>{member.fullName}</strong>
                          <span>{member.email}</span>
                        </div>
                      </div>
                    </td>

                    <td className="member-number-cell">
                      {member.memberNumber}
                    </td>

                    <td>{member.joinedAt || "—"}</td>

                    <td>
                      <span
                        className={`member-status ${member.membershipStatus.toLowerCase()}`}
                      >
                        {member.membershipStatus}
                      </span>
                    </td>

                    <td>
                      <span
                        className={`member-status ${member.accountStatus.toLowerCase()}`}
                      >
                        {member.accountStatus}
                      </span>
                    </td>

                    <td>
                      <div className="member-login-summary">
                        <span className={`member-link-badge ${member.isPrimary ? "primary" : "secondary"}`}>
                          {member.isPrimary ? "Primary login" : "Linked profile"}
                        </span>
                        <small>
                          {member.hasAccountLink
                            ? `${member.linkedProfileCount}/4 profiles`
                            : "Not linked"}
                        </small>
                      </div>
                    </td>

                    <td>
                      <div className="member-actions">
                        {/* View member */}
                        <button
                          title="View member"
                          aria-label="View member"
                          onClick={() => setSelectedMember(member)}
                        >
                          <Eye size={17} />
                        </button>

                        {/* Edit member */}
                        <button
                          title="Edit member"
                          aria-label="Edit member"
                          onClick={() => handleEditMember(member)}
                        >
                          <Pencil size={17} />
                        </button>

                        {/* Suspend active member */}
                        {isActive(member) && (
                          <button
                            title="Suspend member"
                            aria-label={`Suspend ${member.fullName}`}
                            onClick={() =>
                              openActionConfirmation(member, "suspend")
                            }
                          >
                            <UserX size={17} />
                          </button>
                        )}

                        {/* Reactivate suspended member */}
                        {isSuspended(member) && (
                          <button
                            title="Reactivate member"
                            aria-label={`Reactivate ${member.fullName}`}
                            onClick={() =>
                              openActionConfirmation(member, "reactivate")
                            }
                          >
                            <RotateCcw size={17} />
                          </button>
                        )}

                        {/* Permanently delete member */}
                        <button
                          className="delete-member-action"
                          title="Permanently delete member"
                          aria-label={`Delete ${member.fullName}`}
                          onClick={() =>
                            openActionConfirmation(member, "delete")
                          }
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

              {!loading &&
                !loadError &&
                filteredMembers.length === 0 && (
                  <tr>
                    <td colSpan="7" className="empty-members">
                      No members found.
                    </td>
                  </tr>
                )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit Member Modal */}
      {showForm && (
        <div className="member-modal-overlay" onClick={closeForm}>
          <div
            className="member-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="member-modal-header">
              <div>
                <h2>
                  {editingMemberId ? "Edit Member" : "Add New Member"}
                </h2>
                <p>Enter the member's registration information.</p>
              </div>

              <button
                className="modal-close"
                onClick={closeForm}
                aria-label="Close form"
              >
                <X size={21} />
              </button>
            </div>

            <form onSubmit={handleAddMember}>
              {!editingMemberId && (
                <div className="member-registration-section">
                  <div className="member-registration-heading">
                    <strong>Registration type</strong>
                    <span>Choose how this member will access the portal.</span>
                  </div>

                  <div className="member-registration-modes">
                    <button
                      type="button"
                      className={`member-mode-card ${registrationMode === "new_login" ? "active" : ""}`}
                      onClick={() => {
                        setRegistrationMode("new_login");
                        setSelectedLoginId("");
                        setSelectedProfileId("");
                        setFormError("");
                      }}
                      aria-pressed={registrationMode === "new_login"}
                    >
                      <UserPlus size={20} />
                      <strong>New login</strong>
                      <span>Invite the member to create a password.</span>
                    </button>

                    <button
                      type="button"
                      className={`member-mode-card ${registrationMode === "add_to_existing_login" ? "active" : ""}`}
                      onClick={() => {
                        setRegistrationMode("add_to_existing_login");
                        setSelectedProfileId("");
                        setFormError("");
                      }}
                      aria-pressed={registrationMode === "add_to_existing_login"}
                    >
                      <UsersRound size={20} />
                      <strong>Add profile</strong>
                      <span>Create another membership under an existing login.</span>
                    </button>

                    <button
                      type="button"
                      className={`member-mode-card ${registrationMode === "link_existing_profile" ? "active" : ""}`}
                      onClick={() => {
                        setRegistrationMode("link_existing_profile");
                        setFormError("");
                      }}
                      aria-pressed={registrationMode === "link_existing_profile"}
                    >
                      <Link2 size={20} />
                      <strong>Link existing</strong>
                      <span>Move an existing profile to another login.</span>
                    </button>
                  </div>
                </div>
              )}

              {registrationMode !== "new_login" && !editingMemberId && (
                <div className="member-form-group">
                  <label>Destination login</label>
                  <select
                    value={selectedLoginId}
                    onChange={(event) => {
                      setSelectedLoginId(event.target.value);
                      setSelectedProfileId("");
                      setFormError("");
                    }}
                    required
                  >
                    <option value="">Select an existing member login</option>
                    {loginOptions.map((login) => (
                      <option key={login.id} value={login.id}>
                        {login.fullName} · #{login.memberNumber} · {login.loginEmail || login.email} · {login.linkedProfileCount}/4 profiles
                      </option>
                    ))}
                  </select>
                  {loginOptions.length === 0 && (
                    <small>No active member login currently has capacity for another profile.</small>
                  )}
                  {selectedLogin && (
                    <div className="member-account-capacity">
                      <span>Linked profiles</span>
                      <strong>{selectedLogin.linkedProfileCount} of 4</strong>
                      <div className="member-account-capacity-track">
                        <span style={{ width: `${Math.min(selectedLogin.linkedProfileCount / 4, 1) * 100}%` }} />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {registrationMode === "link_existing_profile" && !editingMemberId ? (
                <>
                  <div className="member-form-group">
                    <label>Existing member profile to link</label>
                    <select
                      value={selectedProfileId}
                      onChange={(event) => setSelectedProfileId(event.target.value)}
                      required
                    >
                      <option value="">Select an existing member profile</option>
                      {linkableProfiles.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.fullName} · #{member.memberNumber} · {member.isPrimary ? "Standalone login" : "Secondary profile"}
                        </option>
                      ))}
                    </select>
                    <small>
                      The selected profile will move to the destination login. Its financial history and member number remain unchanged. Its previous login will no longer access this profile.
                    </small>
                  </div>
                  <div className="member-default-info">
                    <strong><ShieldCheck size={16} /> Account-linking safeguards</strong>
                    <span>Maximum of four profiles per login.</span>
                    <span>Each member profile keeps its own financial records.</span>
                    <small>Primary logins with other linked profiles cannot be moved until their other profiles are transferred or unlinked.</small>
                  </div>
                </>
              ) : registrationMode !== "link_existing_profile" || editingMemberId ? (
                <>
                  <div className="member-form-group">
                    <label>Full Name</label>
                    <input
                      type="text"
                      name="fullName"
                      placeholder="Enter full name"
                      value={formData.fullName}
                      onChange={handleInputChange}
                      required
                    />
                  </div>

                  {(registrationMode === "new_login" || editingMemberId) && (
                    <div className="member-form-group">
                      <label>Email Address</label>
                      <div className="member-input-icon">
                        <Mail size={18} />
                        <input
                          type="email"
                          name="email"
                          placeholder="Enter email address"
                          value={formData.email}
                          onChange={handleInputChange}
                          required
                        />
                      </div>
                    </div>
                  )}

                  {registrationMode === "add_to_existing_login" && !editingMemberId && selectedLogin && (
                    <div className="member-default-info">
                      <strong>Existing login will be used</strong>
                      <span>Email: {selectedLogin.loginEmail || selectedLogin.email}</span>
                      <small>No invitation will be sent and no new password will be created.</small>
                    </div>
                  )}

                  <div className="member-form-group">
                    <label>Member Number</label>
                    <input
                      type="text"
                      name="memberNumber"
                      placeholder="e.g. 0190-001"
                      value={formData.memberNumber}
                      onChange={handleInputChange}
                      required
                    />
                  </div>

                  <div className="member-form-group">
                    <label>Joining Date</label>
                    <div className="member-input-icon">
                      <CalendarDays size={18} />
                      <input
                        type="date"
                        name="joinedAt"
                        value={formData.joinedAt}
                        onChange={handleInputChange}
                        required
                      />
                    </div>
                  </div>

                  {registrationMode === "new_login" && !editingMemberId && (
                    <div className="member-default-info">
                      <strong>New login settings</strong>
                      <span>Role: Member</span>
                      <span>Membership: Active</span>
                      <span>Account: Active</span>
                      <small>The member receives an email invitation to create their password.</small>
                    </div>
                  )}
                </>
              ) : null}

              {!editingMemberId && registrationMode !== "new_login" && (
                <div className="member-feature-notice">
                  Multiple-account creation and linking will be enabled after the updated Supabase Edge Functions are deployed.
                </div>
              )}

              {formError && (
                <div className="member-form-error" role="alert">
                  {formError}
                </div>
              )}

              <div className="member-form-actions">
                <button
                  type="button"
                  className="cancel-member-button"
                  onClick={closeForm}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="save-member-button"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : editingMemberId
                      ? "Update Member"
                      : "Save Member"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Member Modal */}
      {selectedMember && (
        <div
          className="member-modal-overlay"
          onClick={() => setSelectedMember(null)}
        >
          <div
            className="member-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="member-modal-header">
              <div>
                <h2>Member Details</h2>
                <p>Membership information and account status.</p>
              </div>

              <button
                className="modal-close"
                onClick={() => setSelectedMember(null)}
                aria-label="Close details"
              >
                <X size={21} />
              </button>
            </div>

            <div className="member-default-info">
              <strong>Personal Information</strong>
              <span>Full name: {selectedMember.fullName}</span>
              <span>Email: {selectedMember.email}</span>
              <span>Member number: {selectedMember.memberNumber}</span>
              <span>Joining date: {selectedMember.joinedAt || "—"}</span>
            </div>

            <div className="member-default-info">
              <strong>Account Information</strong>
              <span>
                Membership: {selectedMember.membershipStatus}
              </span>
              <span>Account: {selectedMember.accountStatus}</span>
              <span>Role: {selectedMember.role}</span>
              <span>Login type: {selectedMember.isPrimary ? "Primary login" : "Linked member profile"}</span>
              <span>Profiles under login: {selectedMember.linkedProfileCount || 0} of 4</span>
              <span>Login email: {selectedMember.loginEmail || selectedMember.email}</span>
            </div>

            <div className="member-form-actions">
              <button
                type="button"
                className="cancel-member-button"
                onClick={() => setSelectedMember(null)}
              >
                Close
              </button>

              <button
                type="button"
                className="save-member-button"
                onClick={() => handleEditMember(selectedMember)}
              >
                <Pencil size={15} />
                Edit Member
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action Confirmation Modal */}
      {pendingAction && actionContent && (
        <div
          className="member-modal-overlay"
          onClick={closeActionConfirmation}
        >
          <div
            className="member-delete-modal"
            role="alertdialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="delete-warning-icon">
              <AlertTriangle size={27} />
            </div>

            <h2>{actionContent.title}</h2>

            <p>{actionContent.message}</p>

            <div className="delete-member-details">
              <span>Member</span>
              <strong>{pendingAction.member.fullName}</strong>

              <span>Member number</span>
              <strong>{pendingAction.member.memberNumber}</strong>

              <span>Email address</span>
              <strong>{pendingAction.member.email}</strong>
            </div>

            {pendingAction.action === "delete" && (
              <p className="delete-warning-text">
                Members with financial history or outstanding balances
                cannot be permanently deleted. Suspend their account if
                they should no longer have login access.
              </p>
            )}

            {actionError && (
              <div className="member-form-error" role="alert">
                {actionError}
              </div>
            )}

            <div className="member-form-actions">
              <button
                type="button"
                className="cancel-member-button"
                onClick={closeActionConfirmation}
                disabled={actionLoading}
              >
                Cancel
              </button>

              <button
                type="button"
                className={
                  pendingAction.action === "delete"
                    ? "confirm-delete-button"
                    : "save-member-button"
                }
                onClick={executeMemberAction}
                disabled={actionLoading}
              >
                {pendingAction.action === "delete" ? (
                  <Trash2 size={15} />
                ) : pendingAction.action === "reactivate" ? (
                  <UserCheck size={15} />
                ) : (
                  <UserX size={15} />
                )}

                {actionLoading ? "Please wait..." : actionContent.button}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Members;
