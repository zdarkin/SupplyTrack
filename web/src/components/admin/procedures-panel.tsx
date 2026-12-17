"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, Edit3, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { UserFacingError, getSafeErrorMessage } from "@/lib/format";
import type {
  InventoryPickerOption,
  ProcedureBundleWithEquipment,
} from "@/lib/terms-procedures";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchableCombobox } from "@/components/ui/searchable-combobox";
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

interface ProceduresPanelProps {
  procedures: ProcedureBundleWithEquipment[];
  inventoryOptions: InventoryPickerOption[];
  onRefresh: () => Promise<void>;
}

interface EquipmentDraftRow {
  item_id: string;
  standard_quantity: string;
}

const ROMAN_LEVELS = ["", "I", "II", "III", "IV"];

export function ProceduresPanel({
  procedures,
  inventoryOptions,
  onRefresh,
}: ProceduresPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [yearFilter, setYearFilter] = useState("all");
  const [trimesterFilter, setTrimesterFilter] = useState("all");

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingProc, setEditingProc] =
    useState<ProcedureBundleWithEquipment | null>(null);
  const [procedureName, setProcedureName] = useState("");
  const [description, setDescription] = useState("");
  const [targetYear, setTargetYear] = useState("1");
  const [targetTrimester, setTargetTrimester] = useState("1");
  const [equipmentRows, setEquipmentRows] = useState<EquipmentDraftRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] =
    useState<ProcedureBundleWithEquipment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sortedInventoryOptions = useMemo(
    () =>
      [...inventoryOptions].sort((a, b) =>
        a.item_name.localeCompare(b.item_name, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      ),
    [inventoryOptions]
  );

  const filteredProcedures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return procedures.filter((proc) => {
      if (
        yearFilter !== "all" &&
        proc.target_year_level !== Number(yearFilter)
      ) {
        return false;
      }
      if (
        trimesterFilter !== "all" &&
        proc.target_trimester !== Number(trimesterFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = `${proc.procedure_name} ${proc.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [procedures, searchQuery, yearFilter, trimesterFilter]);

  function openCreateSheet() {
    setEditingProc(null);
    setProcedureName("");
    setDescription("");
    setTargetYear("1");
    setTargetTrimester("1");
    setEquipmentRows([
      {
        item_id: sortedInventoryOptions[0]
          ? String(sortedInventoryOptions[0].id)
          : "",
        standard_quantity: "1",
      },
    ]);
    setFormError(null);
    setSheetOpen(true);
  }

  function openEditSheet(proc: ProcedureBundleWithEquipment) {
    setEditingProc(proc);
    setProcedureName(proc.procedure_name);
    setDescription(proc.description);
    setTargetYear(String(proc.target_year_level));
    setTargetTrimester(String(proc.target_trimester));
    setEquipmentRows(
      proc.equipment.length > 0
        ? proc.equipment.map((eqRow) => ({
            item_id: String(eqRow.item_id),
            standard_quantity: String(eqRow.standard_quantity),
          }))
        : [
            {
              item_id: inventoryOptions[0] ? String(inventoryOptions[0].id) : "",
              standard_quantity: "1",
            },
          ]
    );
    setFormError(null);
    setSheetOpen(true);
  }

  function addEquipmentRow() {
    const usedIds = new Set(equipmentRows.map((r) => r.item_id));
    const nextOption =
      sortedInventoryOptions.find((opt) => !usedIds.has(String(opt.id))) ??
      sortedInventoryOptions[0];
    setEquipmentRows((prev) => [
      ...prev,
      {
        item_id: nextOption ? String(nextOption.id) : "",
        standard_quantity: "1",
      },
    ]);
  }

  function removeEquipmentRow(index: number) {
    setEquipmentRows((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (equipmentRows.length === 0) {
      setFormError("Attach at least one equipment item to the bundle.");
      return;
    }

    const parsedEquipment = equipmentRows.map((r) => ({
      item_id: Number(r.item_id),
      standard_quantity: Number(r.standard_quantity),
    }));

    const seen = new Set<number>();
    for (const row of parsedEquipment) {
      if (!row.item_id || Number.isNaN(row.item_id)) {
        setFormError("Select a valid apparatus for every checklist item.");
        return;
      }
      if (seen.has(row.item_id)) {
        setFormError("Each apparatus can only appear once in a bundle.");
        return;
      }
      seen.add(row.item_id);
    }

    setSaving(true);
    try {
      const payload = {
        procedure_name: procedureName.trim(),
        description: description.trim(),
        target_year_level: Number(targetYear),
        target_trimester: Number(targetTrimester),
        equipment: parsedEquipment,
      };

      const url = editingProc
        ? `/api/admin/procedures/${editingProc.id}`
        : "/api/admin/procedures";
      const method = editingProc ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new UserFacingError(
          data.error ?? "Unable to save procedure bundle."
        );
      }

      toast.success(
        editingProc
          ? `Updated "${payload.procedure_name}".`
          : `Created "${payload.procedure_name}".`
      );
      setSheetOpen(false);
      await onRefresh();
    } catch (error) {
      setFormError(
        getSafeErrorMessage(error, "Unable to save procedure bundle.")
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/admin/procedures/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new UserFacingError(
          data.error ?? "Unable to delete procedure bundle."
        );
      }
      toast.success(`Deleted "${deleteTarget.procedure_name}".`);
      setDeleteTarget(null);
      await onRefresh();
    } catch (error) {
      toast.error(
        getSafeErrorMessage(error, "Unable to delete procedure bundle.")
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
              Curriculum Procedure Bundles
            </h2>
            <p className="mt-0.5 text-xs text-[#52525B]">
              Sorted by year level and trimester
            </p>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={openCreateSheet}
            className="h-8 border-[#CBD5E1] bg-white text-xs font-semibold text-[#18181B]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Bundle</span>
          </Button>
        </div>

        {/* Filters */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input
            id="proc-search"
            name="proc_search"
            type="search"
            aria-label="Search clinical procedure bundles"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search procedures..."
            className="h-8 w-44 border-[#CBD5E1] bg-white text-xs"
          />

          <select
            id="proc-year-filter"
            name="proc_year_filter"
            aria-label="Filter procedures by year level"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="h-8 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#18181B]"
          >
            <option value="all">All Year Levels</option>
            <option value="1">Level I</option>
            <option value="2">Level II</option>
            <option value="3">Level III</option>
            <option value="4">Level IV</option>
          </select>

          <select
            id="proc-trimester-filter"
            name="proc_trimester_filter"
            aria-label="Filter procedures by trimester"
            value={trimesterFilter}
            onChange={(e) => setTrimesterFilter(e.target.value)}
            className="h-8 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#18181B]"
          >
            <option value="all">All Trimesters</option>
            <option value="1">Trimester 1</option>
            <option value="2">Trimester 2</option>
            <option value="3">Trimester 3</option>
          </select>

          <span className="ml-auto text-xs text-[#52525B] tabular-nums">
            {filteredProcedures.length} bundles
          </span>
        </div>

        {/* Table */}
        <div
          role="region"
          aria-label="Curriculum Procedure Bundles"
          tabIndex={0}
          className="mt-3 overflow-x-auto rounded-lg border border-[#E2E8F0]"
        >
          <table className="w-full min-w-[520px] border-collapse text-left text-sm">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold text-[#3F4756]">
              <tr>
                <th className="px-3 py-2.5">Procedure Name</th>
                <th className="px-3 py-2.5">Year</th>
                <th className="px-3 py-2.5">Tri</th>
                <th className="px-3 py-2.5 text-right">Items</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filteredProcedures.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-xs text-[#52525B]"
                  >
                    No clinical procedure bundles match this filter.
                  </td>
                </tr>
              ) : (
                filteredProcedures.map((proc) => (
                  <tr key={proc.id} className="bg-white hover:bg-[#F8FAFC]">
                    <td className="px-3 py-3">
                      <p className="font-semibold text-[#18181B]">
                        {proc.procedure_name}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-[#52525B]">
                        {proc.description}
                      </p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Badge className="border border-[#CBD5E1] bg-[#F8FAFC] text-[#3F4756] hover:bg-[#F8FAFC]">
                        Level {ROMAN_LEVELS[proc.target_year_level] ?? proc.target_year_level}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#3F4756] tabular-nums whitespace-nowrap">
                      Tri {proc.target_trimester}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-[#18181B] tabular-nums whitespace-nowrap">
                      {proc.equipment.length}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => openEditSheet(proc)}
                          aria-label={`Edit ${proc.procedure_name}`}
                          className="border-[#CBD5E1] bg-white text-[#18181B]"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Edit</span>
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => setDeleteTarget(proc)}
                          aria-label={`Delete ${proc.procedure_name}`}
                          className="border-[#CBD5E1] bg-white text-[#991B1B] hover:bg-[#FEE2E2]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Procedure Bundle Sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto bg-white sm:max-w-lg"
        >
          <SheetHeader className="border-b border-[#E2E8F0] pb-4">
            <SheetTitle className="text-xl font-bold text-[#18181B]">
              {editingProc
                ? "Edit Clinical Procedure Bundle"
                : "New Clinical Procedure Bundle"}
            </SheetTitle>
            <SheetDescription className="text-xs text-[#52525B]">
              Map CNHS curriculum procedures to standard apparatus quantities by
              year level and trimester.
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
                htmlFor="proc-name"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Procedure Name
              </label>
              <Input
                id="proc-name"
                required
                minLength={3}
                maxLength={150}
                value={procedureName}
                onChange={(e) => setProcedureName(e.target.value)}
                placeholder="e.g., Administration of Intravenous Fluid"
                className="h-9 border-[#CBD5E1] bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="proc-desc"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Clinical Description
              </label>
              <textarea
                id="proc-desc"
                required
                minLength={10}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the return demonstration purpose and kit scope..."
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#18181B] focus-visible:border-[#006CA7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]/25"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="proc-year"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Target Year Level
                </label>
                <select
                  id="proc-year"
                  value={targetYear}
                  onChange={(e) => setTargetYear(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B]"
                >
                  <option value="1">Level I (Year 1)</option>
                  <option value="2">Level II (Year 2)</option>
                  <option value="3">Level III (Year 3)</option>
                  <option value="4">Level IV (Year 4)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="proc-tri"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Target Trimester
                </label>
                <select
                  id="proc-tri"
                  value={targetTrimester}
                  onChange={(e) => setTargetTrimester(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B]"
                >
                  <option value="1">Trimester 1</option>
                  <option value="2">Trimester 2</option>
                  <option value="3">Trimester 3</option>
                </select>
              </div>
            </div>

            {/* Equipment Checklist Builder */}
            <div className="space-y-2.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#3F4756]">
                  Standard Equipment Checklist ({equipmentRows.length})
                </p>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={addEquipmentRow}
                  disabled={inventoryOptions.length === 0}
                  className="border-[#CBD5E1] bg-white text-[#005C8A]"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add Apparatus</span>
                </Button>
              </div>

              <div className="space-y-2">
                {equipmentRows.map((row, index) => (
                  <div
                    key={index}
                    className="flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-white p-2"
                  >
                    <SearchableCombobox
                      id={`proc-item-${index}`}
                      name={`proc_item_${index}`}
                      ariaLabel={`Checklist apparatus ${index + 1}`}
                      value={row.item_id}
                      onChange={(val) =>
                        setEquipmentRows((prev) =>
                          prev.map((item, idx) =>
                            idx === index ? { ...item, item_id: val } : item
                          )
                        )
                      }
                      placeholder="Select apparatus..."
                      searchPlaceholder="Search apparatus or SKU..."
                      emptyMessage="No matching apparatus."
                      triggerClassName="min-h-9 py-1.5 text-xs"
                      options={sortedInventoryOptions.map((opt) => ({
                        value: String(opt.id),
                        label: opt.item_name,
                        meta: opt.sku_code,
                        keywords: opt.sku_code,
                      }))}
                    />

                    <Input
                      id={`proc-qty-${index}`}
                      name={`proc_qty_${index}`}
                      type="number"
                      min={1}
                      required
                      aria-label={`Standard quantity ${index + 1}`}
                      value={row.standard_quantity}
                      onChange={(e) =>
                        setEquipmentRows((prev) =>
                          prev.map((item, idx) =>
                            idx === index
                              ? { ...item, standard_quantity: e.target.value }
                              : item
                          )
                        )
                      }
                      className="h-9 w-16 shrink-0 border-[#CBD5E1] bg-white text-center text-xs tabular-nums"
                    />

                    <Button
                      type="button"
                      size="icon-xs"
                      variant="outline"
                      disabled={equipmentRows.length <= 1}
                      onClick={() => removeEquipmentRow(index)}
                      aria-label={`Remove apparatus item ${index + 1}`}
                      className="border-[#CBD5E1] bg-white text-[#991B1B]"
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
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
                ) : editingProc ? (
                  "Save Bundle"
                ) : (
                  "Create Bundle"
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
            <DialogTitle className="text-lg font-bold text-[#18181B]">
              Delete Clinical Procedure Bundle?
            </DialogTitle>
            <DialogDescription className="text-sm text-[#52525B]">
              Delete{" "}
              <strong className="text-[#18181B]">
                {deleteTarget?.procedure_name}
              </strong>{" "}
              and its equipment checklist mapping?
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
                "Delete Bundle"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
