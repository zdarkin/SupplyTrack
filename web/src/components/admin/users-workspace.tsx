"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowUpCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  Search,
  UserCog,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getStatusBadgeClass } from "@/lib/status-colors";

export interface ManagedUserRow {
  id: number;
  role: "CSR Custodian" | "Clinical Instructor" | "Nursing Student";
  id_number: string;
  full_name: string;
  email: string;
  year_level: number | null;
  department: string | null;
  status: "Active" | "Clearance Freeze" | "Inactive";
  active_borrowings: number;
}

interface PromotionPreview {
  dryRun: boolean;
  promotedLevel1To2: number;
  promotedLevel2To3: number;
  promotedLevel3To4: number;
  graduatedLevel4: number;
  skippedInactive: number;
  skippedLevel4Kept: number;
  skippedLevel4WithHoldOrBorrowing: number;
  totalAffected: number;
}

const ROLE_TABS = [
  { key: "All", label: "All" },
  { key: "Nursing Student", label: "Students" },
  { key: "Clinical Instructor", label: "Instructors" },
  { key: "CSR Custodian", label: "Custodians" },
] as const;

export function UsersWorkspace({
  initialUsers,
  currentUserId,
}: {
  initialUsers: ManagedUserRow[];
  currentUserId: number;
}) {
  const [usersList, setUsersList] = useState<ManagedUserRow[]>(initialUsers);
  const [roleFilter, setRoleFilter] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);

  // Create Account Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newRole, setNewRole] = useState<
    "CSR Custodian" | "Clinical Instructor" | "Nursing Student"
  >("Nursing Student");
  const [newIdNumber, setNewIdNumber] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newYearLevel, setNewYearLevel] = useState("1");
  const [newDepartment, setNewDepartment] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Override Modal
  const [overrideUser, setOverrideUser] = useState<ManagedUserRow | null>(null);
  const [overrideEmail, setOverrideEmail] = useState("");
  const [overridePassword, setOverridePassword] = useState("");
  const [overrideStatus, setOverrideStatus] = useState<
    "Active" | "Clearance Freeze" | "Inactive"
  >("Active");
  const [savingOverride, setSavingOverride] = useState(false);
  const [overrideError, setOverrideError] = useState<string | null>(null);

  // Batch Promotion Modal
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [graduateLevel4, setGraduateLevel4] = useState(false);
  const [preview, setPreview] = useState<PromotionPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [promoting, setPromoting] = useState(false);

  const reloadUsers = useCallback(
    async (role = roleFilter, query = search) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (role !== "All") params.set("role", role);
        if (query.trim()) params.set("q", query.trim());
        const res = await fetch(`/api/admin/users?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { users?: ManagedUserRow[] };
        if (Array.isArray(data.users)) {
          setUsersList(data.users);
        }
      } finally {
        setLoading(false);
      }
    },
    [roleFilter, search]
  );

  const loadPromotionPreview = useCallback(async (gradL4: boolean) => {
    setLoadingPreview(true);
    try {
      const res = await fetch("/api/admin/users/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun: true, graduateLevel4: gradL4 }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as PromotionPreview;
      setPreview(data);
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    if (promoteOpen) {
      loadPromotionPreview(graduateLevel4);
    }
  }, [promoteOpen, graduateLevel4, loadPromotionPreview]);

  function openOverrideModal(row: ManagedUserRow) {
    setOverrideUser(row);
    setOverrideEmail(row.email);
    setOverridePassword("");
    setOverrideStatus(row.status);
    setOverrideError(null);
  }

  async function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: newRole,
          id_number: newIdNumber,
          full_name: newFullName,
          email: newEmail,
          year_level: newRole === "Nursing Student" ? Number(newYearLevel) : null,
          department:
            newRole === "Nursing Student"
              ? null
              : newDepartment.trim() || undefined,
          password: newPassword,
          status: "Active",
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: ManagedUserRow;
      };
      if (!res.ok) {
        setCreateError(data.error ?? "Unable to create account.");
        return;
      }
      setCreateOpen(false);
      setNewIdNumber("");
      setNewFullName("");
      setNewEmail("");
      setNewPassword("");
      setNewDepartment("");
      setBanner({
        type: "success",
        message: `Created ${newRole} account for ${data.user?.full_name ?? newFullName}.`,
      });
      await reloadUsers();
    } catch {
      setCreateError("Network error while creating account.");
    } finally {
      setCreating(false);
    }
  }

  async function handleOverrideSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!overrideUser) return;
    setOverrideError(null);
    setSavingOverride(true);
    try {
      const payload: Record<string, unknown> = {
        email: overrideEmail,
        status: overrideStatus,
      };
      if (overridePassword.trim()) {
        payload.new_password = overridePassword;
      }
      const res = await fetch(`/api/admin/users/${overrideUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setOverrideError(data.error ?? "Unable to save override.");
        return;
      }
      setOverrideUser(null);
      setBanner({
        type: "success",
        message: overridePassword.trim()
          ? `Updated account and reset password for ${overrideUser.full_name}.`
          : `Updated account details for ${overrideUser.full_name}.`,
      });
      await reloadUsers();
    } catch {
      setOverrideError("Network error while updating account.");
    } finally {
      setSavingOverride(false);
    }
  }

  async function handleRunPromotion() {
    setPromoting(true);
    try {
      const res = await fetch("/api/admin/users/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun: false, graduateLevel4 }),
      });
      const data = (await res.json()) as PromotionPreview & { error?: string };
      if (!res.ok) {
        setBanner({
          type: "error",
          message: data.error ?? "Unable to promote students.",
        });
        return;
      }
      setPromoteOpen(false);
      setBanner({
        type: "success",
        message: `Promoted ${data.promotedLevel1To2 + data.promotedLevel2To3 + data.promotedLevel3To4} student(s)${
          data.graduatedLevel4 > 0
            ? ` and marked ${data.graduatedLevel4} graduating Level 4 student(s) Inactive`
            : ""
        }.`,
      });
      await reloadUsers();
    } finally {
      setPromoting(false);
    }
  }

  const visibleUsers = usersList.filter((u) => {
    const roleMatch = roleFilter === "All" || u.role === roleFilter;
    const q = search.trim().toLowerCase();
    const qMatch =
      !q ||
      u.full_name.toLowerCase().includes(q) ||
      u.id_number.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q);
    return roleMatch && qMatch;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#18181B]">Users</h1>
          <p className="text-sm text-[#52525B]">
            Create accounts, promote year levels, and override email or password
            access.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setGraduateLevel4(false);
              setPromoteOpen(true);
            }}
            className="h-9 border-[#CBD5E1] bg-white text-xs font-semibold text-[#005C8A] hover:bg-[#E7F2F8]"
          >
            <ArrowUpCircle className="h-4 w-4" />
            <span>Promote</span>
          </Button>
          <Button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
            className="h-9 bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
          >
            <Plus className="h-4 w-4" />
            <span>Add User</span>
          </Button>
        </div>
      </div>

      {banner ? (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            banner.type === "error"
              ? "border-red-200 bg-[#FEE2E2] text-[#991B1B]"
              : "border-emerald-200 bg-[#DCFCE7] text-[#166534]"
          }`}
        >
          {banner.type === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{banner.message}</span>
        </div>
      ) : null}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CBD5E1] bg-white p-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F4F4F5] p-1">
          {ROLE_TABS.map((tab) => {
            const active = roleFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setRoleFilter(tab.key);
                  reloadUsers(tab.key, search);
                }}
                className={`rounded-md px-3 py-1.5 text-xs transition-all ${
                  active
                    ? "bg-white font-bold text-[#005C8A] shadow-sm"
                    : "font-medium text-[#3F4756] hover:bg-white/60"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52525B]" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, ID, or email"
            className="h-9 border-[#CBD5E1] bg-white pl-9 text-xs text-[#18181B]"
          />
        </div>
      </div>

      {/* Users Table */}
      <div className="overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#3F4756]">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Level / Dept</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading && visibleUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-sm text-[#52525B]"
                  >
                    Loading accounts...
                  </td>
                </tr>
              ) : visibleUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-sm text-[#52525B]"
                  >
                    No matching accounts found.
                  </td>
                </tr>
              ) : (
                visibleUsers.map((row) => {
                  const statusTone =
                    row.status === "Active"
                      ? "approved"
                      : row.status === "Clearance Freeze"
                        ? "danger"
                        : "neutral";
                  return (
                    <tr key={row.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#18181B]">
                          {row.full_name}
                        </p>
                        <p className="text-xs text-[#52525B]">{row.email}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#3F4756]">
                        {row.id_number}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#3F4756]">
                        {row.role}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#3F4756]">
                        {row.role === "Nursing Student"
                          ? row.year_level
                            ? `Level ${row.year_level}`
                            : "Unset"
                          : row.department || "CNHS"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeClass(statusTone)}`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openOverrideModal(row)}
                          className="h-8 border-[#CBD5E1] text-xs font-semibold text-[#005C8A] hover:bg-[#E7F2F8]"
                        >
                          <UserCog className="h-3.5 w-3.5" />
                          <span>Override</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add User Account</DialogTitle>
            <DialogDescription>
              Create a new Student, Clinical Instructor, or CSR Custodian
              account.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-3.5">
            {createError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-[#FEE2E2] px-3 py-2 text-xs text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{createError}</span>
              </div>
            ) : null}

            <div className="space-y-1">
              <label
                htmlFor="new-user-role"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Role
              </label>
              <select
                id="new-user-role"
                value={newRole}
                onChange={(e) =>
                  setNewRole(
                    e.target.value as
                      | "CSR Custodian"
                      | "Clinical Instructor"
                      | "Nursing Student"
                  )
                }
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B]"
              >
                <option value="Nursing Student">Nursing Student</option>
                <option value="Clinical Instructor">Clinical Instructor</option>
                <option value="CSR Custodian">CSR Custodian</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="new-user-id"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  ID Number
                </label>
                <Input
                  id="new-user-id"
                  required
                  minLength={3}
                  maxLength={32}
                  value={newIdNumber}
                  onChange={(e) => setNewIdNumber(e.target.value)}
                  placeholder={
                    newRole === "Nursing Student"
                      ? "BSN-26-0201"
                      : newRole === "CSR Custodian"
                        ? "CSR-2026-002"
                        : "CI-2026-010"
                  }
                  className="h-9 border-[#CBD5E1] text-sm"
                />
              </div>

              {newRole === "Nursing Student" ? (
                <div className="space-y-1">
                  <label
                    htmlFor="new-user-level"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Year Level
                  </label>
                  <select
                    id="new-user-level"
                    value={newYearLevel}
                    onChange={(e) => setNewYearLevel(e.target.value)}
                    className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B]"
                  >
                    <option value="1">Level 1</option>
                    <option value="2">Level 2</option>
                    <option value="3">Level 3</option>
                    <option value="4">Level 4</option>
                  </select>
                </div>
              ) : (
                <div className="space-y-1">
                  <label
                    htmlFor="new-user-dept"
                    className="block text-xs font-semibold text-[#3F4756]"
                  >
                    Department
                  </label>
                  <Input
                    id="new-user-dept"
                    maxLength={100}
                    value={newDepartment}
                    onChange={(e) => setNewDepartment(e.target.value)}
                    placeholder={
                      newRole === "CSR Custodian"
                        ? "Central Supply Room"
                        : "College of Nursing"
                    }
                    className="h-9 border-[#CBD5E1] text-sm"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label
                htmlFor="new-user-name"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Full Name
              </label>
              <Input
                id="new-user-name"
                required
                minLength={2}
                maxLength={120}
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="Enter full name"
                className="h-9 border-[#CBD5E1] text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="new-user-email"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Email
              </label>
              <Input
                id="new-user-email"
                type="email"
                required
                maxLength={160}
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="name@htu.edu.ph"
                className="h-9 border-[#CBD5E1] text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="new-user-password"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Temporary Password
              </label>
              <Input
                id="new-user-password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="h-9 border-[#CBD5E1] text-sm"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={creating}
                className="bg-[#0070A8] text-white hover:bg-[#005C8A]"
              >
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Create Account"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Custodian Override Modal */}
      <Dialog
        open={overrideUser !== null}
        onOpenChange={(open) => {
          if (!open) setOverrideUser(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Custodian Override</DialogTitle>
            <DialogDescription>
              Update email, reset password, or adjust account status for{" "}
              <span className="font-semibold text-[#18181B]">
                {overrideUser?.full_name}
              </span>
              .
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleOverrideSubmit} className="space-y-3.5">
            {overrideError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-[#FEE2E2] px-3 py-2 text-xs text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{overrideError}</span>
              </div>
            ) : null}

            <div className="space-y-1">
              <label
                htmlFor="override-email"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Registered Email
              </label>
              <Input
                id="override-email"
                type="email"
                required
                value={overrideEmail}
                onChange={(e) => setOverrideEmail(e.target.value)}
                className="h-9 border-[#CBD5E1] text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="override-password"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                New Password (optional)
              </label>
              <Input
                id="override-password"
                type="password"
                minLength={8}
                maxLength={128}
                value={overridePassword}
                onChange={(e) => setOverridePassword(e.target.value)}
                placeholder="Leave blank to keep current password"
                className="h-9 border-[#CBD5E1] text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="override-status"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Account Status
              </label>
              <select
                id="override-status"
                value={overrideStatus}
                disabled={overrideUser?.id === currentUserId}
                onChange={(e) =>
                  setOverrideStatus(
                    e.target.value as "Active" | "Clearance Freeze" | "Inactive"
                  )
                }
                className="h-9 w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B] disabled:opacity-60"
              >
                <option value="Active">Active</option>
                <option value="Clearance Freeze">Clearance Freeze</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOverrideUser(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingOverride}
                className="bg-[#0070A8] text-white hover:bg-[#005C8A]"
              >
                {savingOverride ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" />
                    <span>Save Override</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Batch Year-Level Promotion Modal */}
      <Dialog open={promoteOpen} onOpenChange={setPromoteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Promote Student Year Levels</DialogTitle>
            <DialogDescription>
              Advance active students to the next year level at the start of a
              new school year. Inactive accounts are always skipped.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            {loadingPreview || !preview ? (
              <p className="text-xs text-[#52525B]">Calculating preview...</p>
            ) : (
              <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs text-[#3F4756]">
                <p>
                  Level 1 to Level 2:{" "}
                  <strong className="text-[#18181B]">
                    {preview.promotedLevel1To2}
                  </strong>
                </p>
                <p>
                  Level 2 to Level 3:{" "}
                  <strong className="text-[#18181B]">
                    {preview.promotedLevel2To3}
                  </strong>
                </p>
                <p>
                  Level 3 to Level 4:{" "}
                  <strong className="text-[#18181B]">
                    {preview.promotedLevel3To4}
                  </strong>
                </p>
                <p>
                  Graduating Level 4 marked Inactive:{" "}
                  <strong className="text-[#18181B]">
                    {preview.graduatedLevel4}
                  </strong>
                </p>
                {preview.skippedLevel4WithHoldOrBorrowing > 0 ? (
                  <p className="text-[#C2410C]">
                    {preview.skippedLevel4WithHoldOrBorrowing} Level 4 student(s)
                    skipped due to active borrowings or Clearance Freeze.
                  </p>
                ) : null}
                <p className="text-[#52525B]">
                  Inactive students skipped: {preview.skippedInactive}
                </p>
              </div>
            )}

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-xs text-[#3F4756]">
              <input
                type="checkbox"
                checked={graduateLevel4}
                onChange={(e) => setGraduateLevel4(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#0070A8]"
              />
              <span>
                Mark graduating Level 4 students with no active borrowings or
                clearance holds as Inactive.
              </span>
            </label>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPromoteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={promoting || loadingPreview || !preview || preview.totalAffected === 0}
              onClick={handleRunPromotion}
              className="bg-[#0070A8] text-white hover:bg-[#005C8A]"
            >
              {promoting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Confirm Promotion"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
