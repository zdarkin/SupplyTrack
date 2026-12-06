"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Loader2,
  Power,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { AcademicTerm } from "@/db/schema";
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

interface TermsPanelProps {
  terms: AcademicTerm[];
  onRefresh: () => Promise<void>;
  createSignal: number;
}

interface TermFormState {
  school_year: string;
  trimester: string;
  start_date: string;
  end_date: string;
  operating_hours_start: string;
  operating_hours_end: string;
  is_active: boolean;
  reservation_intake_open: boolean;
}

function formatTime12Hour(sqlTime: string): string {
  const [hhStr, mmStr] = sqlTime.split(":");
  const hh = Number(hhStr);
  if (Number.isNaN(hh)) return sqlTime;
  const suffix = hh >= 12 ? "PM" : "AM";
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${String(hour12).padStart(2, "0")}:${mmStr ?? "00"} ${suffix}`;
}

function toInputTime(sqlTime: string): string {
  return sqlTime.slice(0, 5);
}

export function TermsPanel({
  terms,
  onRefresh,
  createSignal,
}: TermsPanelProps) {
  const activeTerm = terms.find((t) => t.is_active) ?? null;

  const [showAllTerms, setShowAllTerms] = useState(false);
  const [togglingIntake, setTogglingIntake] = useState(false);
  const [activatingId, setActivatingId] = useState<number | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTerm, setEditingTerm] = useState<AcademicTerm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<TermFormState>({
    school_year: "2026-2027",
    trimester: "2",
    start_date: "2026-12-01",
    end_date: "2027-03-20",
    operating_hours_start: "07:30",
    operating_hours_end: "17:00",
    is_active: false,
    reservation_intake_open: true,
  });

  const [deleteTarget, setDeleteTarget] = useState<AcademicTerm | null>(null);
  const [deleting, setDeleting] = useState(false);

  React.useEffect(() => {
    if (createSignal > 0) {
      openCreateSheet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createSignal]);

  function openCreateSheet() {
    setEditingTerm(null);
    setFormError(null);
    setForm({
      school_year: activeTerm?.school_year ?? "2026-2027",
      trimester: activeTerm
        ? String(activeTerm.trimester < 3 ? activeTerm.trimester + 1 : 1)
        : "1",
      start_date: "2027-01-11",
      end_date: "2027-04-30",
      operating_hours_start: activeTerm
        ? toInputTime(activeTerm.operating_hours_start)
        : "07:30",
      operating_hours_end: activeTerm
        ? toInputTime(activeTerm.operating_hours_end)
        : "17:00",
      is_active: false,
      reservation_intake_open: true,
    });
    setSheetOpen(true);
  }

  function openEditSheet(term: AcademicTerm) {
    setEditingTerm(term);
    setFormError(null);
    setForm({
      school_year: term.school_year,
      trimester: String(term.trimester),
      start_date: term.start_date,
      end_date: term.end_date,
      operating_hours_start: toInputTime(term.operating_hours_start),
      operating_hours_end: toInputTime(term.operating_hours_end),
      is_active: term.is_active,
      reservation_intake_open: term.reservation_intake_open,
    });
    setSheetOpen(true);
  }

  async function handleToggleIntake(term: AcademicTerm) {
    setTogglingIntake(true);
    try {
      const nextState = !term.reservation_intake_open;
      const response = await fetch(`/api/admin/terms/${term.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reservation_intake_open: nextState }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to update intake toggle.");
      }
      toast.success(
        nextState
          ? `Reservation intake opened for AY ${term.school_year} Tri ${term.trimester}.`
          : `Reservation intake closed for AY ${term.school_year} Tri ${term.trimester}.`
      );
      await onRefresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to toggle reservation intake."
      );
    } finally {
      setTogglingIntake(false);
    }
  }

  async function handleActivateTerm(term: AcademicTerm) {
    setActivatingId(term.id);
    try {
      const response = await fetch(`/api/admin/terms/${term.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: true }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to activate term.");
      }
      toast.success(
        `AY ${term.school_year} Trimester ${term.trimester} is now the active academic term.`
      );
      await onRefresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to activate term."
      );
    } finally {
      setActivatingId(null);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSaving(true);

    try {
      const payload = {
        school_year: form.school_year.trim(),
        trimester: Number(form.trimester),
        start_date: form.start_date,
        end_date: form.end_date,
        operating_hours_start: form.operating_hours_start,
        operating_hours_end: form.operating_hours_end,
        is_active: form.is_active,
        reservation_intake_open: form.reservation_intake_open,
      };

      const url = editingTerm
        ? `/api/admin/terms/${editingTerm.id}`
        : "/api/admin/terms";
      const method = editingTerm ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to save academic term.");
      }

      toast.success(
        editingTerm
          ? `Updated AY ${payload.school_year} Trimester ${payload.trimester}.`
          : `Created AY ${payload.school_year} Trimester ${payload.trimester}.`
      );
      setSheetOpen(false);
      await onRefresh();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save academic term."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/admin/terms/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to delete academic term.");
      }
      toast.success(
        `Deleted AY ${deleteTarget.school_year} Trimester ${deleteTarget.trimester}.`
      );
      setDeleteTarget(null);
      await onRefresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to delete academic term."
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
              Active Academic Term (academic_terms)
            </h2>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Controls default student procedure visibility across Levels I to
              IV and CSR reservation intake hours.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTerm ? (
              <Badge
                className={
                  activeTerm.reservation_intake_open
                    ? "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                    : "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                }
              >
                {activeTerm.reservation_intake_open
                  ? "Active Term • Intake Open"
                  : "Active Term • Intake Closed"}
              </Badge>
            ) : (
              <Badge className="bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]">
                No Active Term
              </Badge>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowAllTerms((prev) => !prev)}
              className="h-8 border-[#CBD5E1] bg-white text-xs"
            >
              {showAllTerms
                ? "Hide All Terms"
                : `Manage Terms (${terms.length})`}
            </Button>
          </div>
        </div>

        {activeTerm ? (
          <div className="mt-4 flex flex-col gap-4 border-t border-[#E2E8F0] pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-8">
              <div>
                <p className="text-xs font-medium text-[#52525B]">
                  School Year
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#18181B] tabular-nums">
                  AY {activeTerm.school_year}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#52525B]">Trimester</p>
                <p className="mt-0.5 text-sm font-bold text-[#18181B]">
                  Trimester {activeTerm.trimester}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#52525B]">Date Range</p>
                <p className="mt-0.5 text-sm font-semibold text-[#18181B] tabular-nums">
                  {activeTerm.start_date} &ndash; {activeTerm.end_date}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#52525B]">
                  CSR Operating Hours
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#18181B] tabular-nums">
                  {formatTime12Hour(activeTerm.operating_hours_start)} &ndash;{" "}
                  {formatTime12Hour(activeTerm.operating_hours_end)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={togglingIntake}
                onClick={() => handleToggleIntake(activeTerm)}
                className={
                  activeTerm.reservation_intake_open
                    ? "h-8 border-[#FDE68A] bg-[#FEF3C7] text-xs font-semibold text-[#92400E] hover:bg-amber-200"
                    : "h-8 border-[#BBF7D0] bg-[#DCFCE7] text-xs font-semibold text-[#166534] hover:bg-emerald-200"
                }
              >
                {togglingIntake ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Power className="h-3.5 w-3.5" />
                )}
                <span>
                  {activeTerm.reservation_intake_open
                    ? "Close Intake"
                    : "Open Intake"}
                </span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openEditSheet(activeTerm)}
                className="h-8 border-[#CBD5E1] bg-white text-xs text-[#18181B]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Edit Term Window</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-sm text-[#52525B]">
            No active academic term is set. Create a term or activate one from
            the term list.
          </div>
        )}

        {showAllTerms ? (
          <div
            role="region"
            aria-label="Academic Terms Directory"
            tabIndex={0}
            className="mt-4 overflow-x-auto rounded-lg border border-[#E2E8F0]"
          >
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold uppercase tracking-wider text-[#3F4756]">
                <tr>
                  <th className="px-3 py-2.5">Term</th>
                  <th className="px-3 py-2.5">Dates</th>
                  <th className="px-3 py-2.5">Operating Hours</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {terms.map((term) => (
                  <tr key={term.id} className="bg-white hover:bg-[#F8FAFC]">
                    <td className="px-3 py-2.5 font-semibold text-[#18181B] tabular-nums">
                      AY {term.school_year} &bull; Trimester {term.trimester}
                    </td>
                    <td className="px-3 py-2.5 text-[#3F4756] tabular-nums">
                      {term.start_date} to {term.end_date}
                    </td>
                    <td className="px-3 py-2.5 text-[#3F4756] tabular-nums">
                      {formatTime12Hour(term.operating_hours_start)} &ndash;{" "}
                      {formatTime12Hour(term.operating_hours_end)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {term.is_active ? (
                          <Badge className="bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]">
                            Active
                          </Badge>
                        ) : (
                          <Badge className="border border-[#CBD5E1] bg-[#F8FAFC] text-[#52525B] hover:bg-[#F8FAFC]">
                            Inactive
                          </Badge>
                        )}
                        <Badge
                          className={
                            term.reservation_intake_open
                              ? "bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]"
                              : "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                          }
                        >
                          {term.reservation_intake_open
                            ? "Intake Open"
                            : "Intake Closed"}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {!term.is_active ? (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={activatingId === term.id}
                            onClick={() => handleActivateTerm(term)}
                            className="border-[#006CA7]/40 bg-white text-[#005C8A] hover:bg-[#E7F2F8]"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Set Active</span>
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => openEditSheet(term)}
                          className="border-[#CBD5E1] bg-white text-[#18181B]"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Edit</span>
                        </Button>
                        {!term.is_active ? (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => setDeleteTarget(term)}
                            aria-label={`Delete AY ${term.school_year} Trimester ${term.trimester}`}
                            className="border-[#CBD5E1] bg-white text-[#991B1B] hover:bg-[#FEE2E2]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>

      {/* Term Sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto bg-white sm:max-w-md"
        >
          <SheetHeader className="border-b border-[#E2E8F0] pb-4">
            <SheetTitle className="flex items-center gap-2 font-serif text-xl font-bold text-[#18181B]">
              <CalendarClock className="h-5 w-5 text-[#006CA7]" />
              <span>
                {editingTerm ? "Edit Academic Term" : "New Academic Term"}
              </span>
            </SheetTitle>
            <SheetDescription className="text-xs text-[#52525B]">
              Define the trimester window, CSR operating hours, and reservation
              intake status.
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

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="term-sy"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  School Year
                </label>
                <Input
                  id="term-sy"
                  required
                  pattern="\d{4}-\d{4}"
                  placeholder="2026-2027"
                  value={form.school_year}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      school_year: e.target.value,
                    }))
                  }
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="term-tri"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  Trimester
                </label>
                <select
                  id="term-tri"
                  value={form.trimester}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, trimester: e.target.value }))
                  }
                  className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B]"
                >
                  <option value="1">Trimester 1</option>
                  <option value="2">Trimester 2</option>
                  <option value="3">Trimester 3</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="term-start"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  Start Date
                </label>
                <Input
                  id="term-start"
                  type="date"
                  required
                  value={form.start_date}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, start_date: e.target.value }))
                  }
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="term-end"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  End Date
                </label>
                <Input
                  id="term-end"
                  type="date"
                  required
                  value={form.end_date}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, end_date: e.target.value }))
                  }
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="term-open"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  CSR Opens
                </label>
                <Input
                  id="term-open"
                  type="time"
                  required
                  value={form.operating_hours_start}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      operating_hours_start: e.target.value,
                    }))
                  }
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="term-close"
                  className="block text-xs font-semibold uppercase tracking-wide text-[#3F4756]"
                >
                  CSR Closes
                </label>
                <Input
                  id="term-close"
                  type="time"
                  required
                  value={form.operating_hours_end}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      operating_hours_end: e.target.value,
                    }))
                  }
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <label
                htmlFor="term-intake"
                className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#18181B]"
              >
                <input
                  id="term-intake"
                  type="checkbox"
                  checked={form.reservation_intake_open}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      reservation_intake_open: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-[#CBD5E1] accent-[#0070A8]"
                />
                <span>Reservation Intake Open</span>
              </label>

              <label
                htmlFor="term-active"
                className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#18181B]"
              >
                <input
                  id="term-active"
                  type="checkbox"
                  disabled={Boolean(editingTerm?.is_active)}
                  checked={form.is_active}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      is_active: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-[#CBD5E1] accent-[#0070A8]"
                />
                <span>
                  Set as Active Academic Term
                  {editingTerm?.is_active ? " (Currently Active)" : ""}
                </span>
              </label>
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
                ) : editingTerm ? (
                  "Save Term"
                ) : (
                  "Create Term"
                )}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      {/* Delete Term Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="bg-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-lg font-bold text-[#18181B]">
              Delete Academic Term?
            </DialogTitle>
            <DialogDescription className="text-sm text-[#52525B]">
              Delete{" "}
              <strong className="text-[#18181B]">
                AY {deleteTarget?.school_year} Trimester{" "}
                {deleteTarget?.trimester}
              </strong>
              ? Terms linked to existing reservations cannot be removed.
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
                "Delete Term"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
