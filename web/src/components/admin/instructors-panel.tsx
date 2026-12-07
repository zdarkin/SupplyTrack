"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
  UserCheck,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { UserFacingError, getSafeErrorMessage } from "@/lib/format";
import type { ClinicalInstructorSummary } from "@/lib/terms-procedures";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

interface InstructorsPanelProps {
  instructors: ClinicalInstructorSummary[];
  onRefresh: () => Promise<void>;
  createSignal: number;
}

export function InstructorsPanel({
  instructors,
  onRefresh,
  createSignal,
}: InstructorsPanelProps) {
  const verifiedCount = instructors.filter((i) => i.status === "Active").length;

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingCi, setEditingCi] =
    useState<ClinicalInstructorSummary | null>(null);
  const [idNumber, setIdNumber] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState(
    "College of Nursing and Health Sciences"
  );
  const [status, setStatus] = useState<"Active" | "Inactive" | "Clearance Freeze">(
    "Active"
  );
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<ClinicalInstructorSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  React.useEffect(() => {
    if (createSignal > 0) {
      openCreateSheet();
    }
  }, [createSignal]);

  function openCreateSheet() {
    setEditingCi(null);
    setIdNumber("");
    setFullName("");
    setEmail("");
    setDepartment("College of Nursing and Health Sciences");
    setStatus("Active");
    setPassword("");
    setShowPassword(false);
    setFormError(null);
    setSheetOpen(true);
  }

  function openEditSheet(ci: ClinicalInstructorSummary) {
    setEditingCi(ci);
    setIdNumber(ci.id_number);
    setFullName(ci.full_name);
    setEmail(ci.email);
    setDepartment(ci.department ?? "College of Nursing and Health Sciences");
    setStatus(ci.status);
    setPassword("");
    setShowPassword(false);
    setFormError(null);
    setSheetOpen(true);
  }

  async function handleQuickStatus(
    ci: ClinicalInstructorSummary,
    nextStatus: "Active" | "Inactive"
  ) {
    setTogglingId(ci.id);
    try {
      const response = await fetch(`/api/admin/instructors/${ci.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new UserFacingError(
          data.error ?? "Unable to update account status."
        );
      }
      toast.success(
        nextStatus === "Active"
          ? `Verified ${ci.full_name}.`
          : `Deactivated ${ci.full_name}.`
      );
      await onRefresh();
    } catch (error) {
      toast.error(
        getSafeErrorMessage(
          error,
          "Unable to update Clinical Instructor status."
        )
      );
    } finally {
      setTogglingId(null);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSaving(true);

    try {
      const payload = editingCi
        ? {
            id_number: idNumber.trim(),
            full_name: fullName.trim(),
            email: email.trim().toLowerCase(),
            department: department.trim(),
            status,
            ...(password.trim() ? { password } : {}),
          }
        : {
            id_number: idNumber.trim(),
            full_name: fullName.trim(),
            email: email.trim().toLowerCase(),
            department: department.trim(),
            status,
            password,
          };

      const url = editingCi
        ? `/api/admin/instructors/${editingCi.id}`
        : "/api/admin/instructors";
      const method = editingCi ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new UserFacingError(
          data.error ?? "Unable to save Clinical Instructor account."
        );
      }

      toast.success(
        editingCi
          ? `Updated ${payload.full_name}.`
          : `Created account for ${payload.full_name}.`
      );
      setSheetOpen(false);
      await onRefresh();
    } catch (error) {
      setFormError(
        getSafeErrorMessage(
          error,
          "Unable to save Clinical Instructor account."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(
        `/api/admin/instructors/${deleteTarget.id}`,
        { method: "DELETE" }
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new UserFacingError(
          data.error ?? "Unable to delete Clinical Instructor account."
        );
      }
      toast.success(`Deleted ${deleteTarget.full_name}.`);
      setDeleteTarget(null);
      await onRefresh();
    } catch (error) {
      toast.error(
        getSafeErrorMessage(
          error,
          "Unable to delete Clinical Instructor account."
        )
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Card className="border-[#CBD5E1] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#18181B]">
              Clinical Instructor Accounts
            </h2>
            <p className="mt-0.5 text-xs text-[#52525B]">
              CSR-verified faculty authorized to review and endorse student
              requests
            </p>
          </div>

          <Badge className="bg-[#E7F2F8] text-[#005C8A] tabular-nums hover:bg-[#E7F2F8]">
            {verifiedCount} Verified
          </Badge>
        </div>

        <div className="mt-4 divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0]">
          {instructors.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#52525B]">
              No Clinical Instructor accounts registered yet.
            </p>
          ) : (
            instructors.map((ci) => (
              <div
                key={ci.id}
                className="flex flex-col gap-2.5 bg-white p-3.5 hover:bg-[#F8FAFC]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug text-[#18181B]">
                      {ci.full_name}
                    </p>
                    <p className="mt-0.5 break-words text-xs text-[#52525B] tabular-nums">
                      {ci.email} &bull;{" "}
                      <span className="whitespace-nowrap">{ci.id_number}</span>
                    </p>
                  </div>
                  <Badge
                    className={
                      ci.status === "Active"
                        ? "shrink-0 bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                        : ci.status === "Inactive"
                          ? "shrink-0 bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                          : "shrink-0 bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                    }
                  >
                    {ci.status === "Active"
                      ? "Verified"
                      : ci.status === "Inactive"
                        ? "Pending Verification"
                        : "Clearance Freeze"}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {ci.status !== "Active" ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={togglingId === ci.id}
                      onClick={() => handleQuickStatus(ci, "Active")}
                      className="border-[#BBF7D0] bg-[#DCFCE7] text-[#166534] hover:bg-emerald-200"
                    >
                      <UserCheck className="h-3 w-3" />
                      <span>Verify</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={togglingId === ci.id}
                      onClick={() => handleQuickStatus(ci, "Inactive")}
                      className="border-[#CBD5E1] bg-white text-[#52525B]"
                    >
                      <UserX className="h-3 w-3" />
                      <span>Deactivate</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => openEditSheet(ci)}
                    aria-label={`Edit ${ci.full_name}`}
                    className="border-[#CBD5E1] bg-white text-[#18181B]"
                  >
                    <Edit3 className="h-3 w-3" />
                  </Button>

                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setDeleteTarget(ci)}
                    aria-label={`Delete ${ci.full_name}`}
                    className="border-[#CBD5E1] bg-white text-[#991B1B] hover:bg-[#FEE2E2]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* CI Account Sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto bg-white sm:max-w-md"
        >
          <SheetHeader className="border-b border-[#E2E8F0] pb-4">
            <SheetTitle className="flex items-center gap-2 font-serif text-xl font-bold text-[#18181B]">
              <CheckCircle2 className="h-5 w-5 text-[#006CA7]" />
              <span>
                {editingCi
                  ? "Edit Clinical Instructor"
                  : "Create Clinical Instructor Account"}
              </span>
            </SheetTitle>
            <SheetDescription className="text-xs text-[#52525B]">
              Create or verify a CNHS Clinical Instructor account for class
              reservations and student request endorsements.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSubmit} className="space-y-4 px-4 py-4">
            {formError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-[#FEE2E2] px-3 py-2.5 text-xs font-medium text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="ci-id-number"
                className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
              >
                Faculty ID Number
              </label>
              <Input
                id="ci-id-number"
                required
                minLength={3}
                maxLength={32}
                spellCheck={false}
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
                placeholder="e.g., CI-2026-003"
                className="h-9 border-[#CBD5E1] bg-white tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ci-full-name"
                className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
              >
                Full Name
              </label>
              <Input
                id="ci-full-name"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Prof. Elena D. Santos, MAN, RN"
                className="h-9 border-[#CBD5E1] bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ci-email"
                className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
              >
                HTU Email
              </label>
              <Input
                id="ci-email"
                type="email"
                required
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="instructor@htu.edu.ph"
                className="h-9 border-[#CBD5E1] bg-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="ci-department"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  Department
                </label>
                <Input
                  id="ci-department"
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="h-9 border-[#CBD5E1] bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ci-status"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  Verification Status
                </label>
                <select
                  id="ci-status"
                  value={status}
                  onChange={(e) =>
                    setStatus(
                      e.target.value as
                        | "Active"
                        | "Inactive"
                        | "Clearance Freeze"
                    )
                  }
                  className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B]"
                >
                  <option value="Active">Active (Verified)</option>
                  <option value="Inactive">
                    Inactive (Pending Verification)
                  </option>
                  <option value="Clearance Freeze">Clearance Freeze</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ci-password"
                className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
              >
                {editingCi ? "Reset Password (Optional)" : "Temporary Password"}
              </label>
              <p className="text-[11px] text-[#52525B]">
                {editingCi
                  ? "Leave blank to keep the existing password."
                  : "Minimum 8 characters."}
              </p>
              <div className="relative">
                <Input
                  id="ci-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required={!editingCi}
                  minLength={editingCi && !password ? undefined : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    editingCi ? "Leave blank to keep unchanged" : "Min 8 chars"
                  }
                  className="h-9 border-[#CBD5E1] bg-white pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-[#52525B] hover:text-[#18181B]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <SheetFooter className="border-t border-[#E2E8F0] px-0 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSheetOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-[#0070A8] text-white hover:bg-[#005C8A]"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : editingCi ? (
                  "Save Account"
                ) : (
                  "Create CI Account"
                )}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="bg-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-bold text-[#18181B]">
              Delete Clinical Instructor Account?
            </DialogTitle>
            <DialogDescription className="text-sm text-[#52525B]">
              Delete{" "}
              <strong className="text-[#18181B]">
                {deleteTarget?.full_name} ({deleteTarget?.id_number})
              </strong>
              ? Accounts linked to existing reservations or borrowings cannot be
              deleted. Deactivate the account instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="bg-[#991B1B] text-white hover:bg-red-800"
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                "Delete Account"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
