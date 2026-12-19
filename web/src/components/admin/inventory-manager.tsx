"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Edit3,
  ImagePlus,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { InventoryItem } from "@/db/schema";
import {
  UserFacingError,
  formatShortDate,
  getSafeErrorMessage,
} from "@/lib/format";
import {
  getStatusTabTriggerClass,
  getStatusTextClass,
  type SemanticTone,
} from "@/lib/status-colors";
import type { InventorySummary } from "@/lib/inventory";
import {
  compressInventoryImage,
  type CompressedImageResult,
} from "@/lib/image-compress";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface InventoryManagerProps {
  initialItems: InventoryItem[];
  initialSummary: InventorySummary;
  initialCategories: string[];
}

type FilterTab = "all" | "low_stock" | "calibration_due" | "condition_holds";
type ItemTypeFilter = "all" | "reusable" | "disposable";

interface FormState {
  sku_code: string;
  item_name: string;
  category: string;
  is_disposable: boolean;
  total_quantity: string;
  available_quantity: string;
  min_stock_threshold: string;
  condition_status: "Available" | "In Use" | "Under Calibration" | "Damaged";
  calibration_due_at: string;
  image_url: string | null;
}

const DEFAULT_FORM_STATE: FormState = {
  sku_code: "",
  item_name: "",
  category: "Diagnostic & Vital Signs",
  is_disposable: false,
  total_quantity: "10",
  available_quantity: "10",
  min_stock_threshold: "5",
  condition_status: "Available",
  calibration_due_at: "",
  image_url: null,
};

const PRESET_CATEGORIES = [
  "Diagnostic & Vital Signs",
  "IV Therapy & Fluids",
  "Wound Care & Dressing",
  "Catheterization & Sterile Sets",
  "Medication Administration",
  "Patient Hygiene & Care",
  "Personal Protective Equipment",
  "Disposable Supplies & Antiseptics",
  "General Nursing Apparatus",
];

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getPlusDaysIso(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function InventoryManager({
  initialItems,
  initialSummary,
  initialCategories,
}: InventoryManagerProps) {
  const router = useRouter();
  const [items, setItems] = useState<InventoryItem[]>(initialItems);
  const [summary, setSummary] = useState<InventorySummary>(initialSummary);
  const [categories, setCategories] = useState<string[]>(initialCategories);

  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedItemType, setSelectedItemType] =
    useState<ItemTypeFilter>("all");
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Sheet form state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState<FormState>(DEFAULT_FORM_STATE);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Canvas compression preview state
  const [compressing, setCompressing] = useState(false);
  const [compressedResult, setCompressedResult] =
    useState<CompressedImageResult | null>(null);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    return () => {
      if (compressedResult?.previewUrl) {
        URL.revokeObjectURL(compressedResult.previewUrl);
      }
    };
  }, [compressedResult]);

  async function refreshInventory() {
    setLoadingList(true);
    setListError(null);
    try {
      const response = await fetch("/api/admin/inventory", {
        cache: "no-store",
      });
      const data = (await response.json()) as {
        items?: InventoryItem[];
        summary?: InventorySummary;
        categories?: string[];
        error?: string;
      };
      if (!response.ok || !data.items || !data.summary) {
        throw new UserFacingError(
          data.error ?? "Unable to load inventory list."
        );
      }
      setItems(data.items);
      setSummary(data.summary);
      setCategories(data.categories ?? []);
      router.refresh();
    } catch (error) {
      setListError(
        getSafeErrorMessage(error, "Unable to refresh inventory list.")
      );
    } finally {
      setLoadingList(false);
    }
  }

  const todayIso = getTodayIso();
  const cutoffIso = getPlusDaysIso(30);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (q) {
        const hit =
          item.sku_code.toLowerCase().includes(q) ||
          item.item_name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (selectedCategory !== "all" && item.category !== selectedCategory) {
        return false;
      }

      if (selectedItemType === "disposable" && !item.is_disposable) {
        return false;
      }
      if (selectedItemType === "reusable" && item.is_disposable) {
        return false;
      }

      if (activeTab === "low_stock") {
        return item.available_quantity <= item.min_stock_threshold;
      }
      if (activeTab === "calibration_due") {
        return Boolean(
          item.calibration_due_at && item.calibration_due_at <= cutoffIso
        );
      }
      if (activeTab === "condition_holds") {
        return (
          item.condition_status === "Under Calibration" ||
          item.condition_status === "Damaged"
        );
      }
      return true;
    });
  }, [
    items,
    searchQuery,
    selectedCategory,
    selectedItemType,
    activeTab,
    cutoffIso,
  ]);

  function openCreateSheet() {
    setEditingItem(null);
    setForm(DEFAULT_FORM_STATE);
    setFormError(null);
    if (compressedResult?.previewUrl) {
      URL.revokeObjectURL(compressedResult.previewUrl);
    }
    setCompressedResult(null);
    setSheetOpen(true);
  }

  function openEditSheet(item: InventoryItem) {
    setEditingItem(item);
    setForm({
      sku_code: item.sku_code,
      item_name: item.item_name,
      category: item.category,
      is_disposable: item.is_disposable,
      total_quantity: String(item.total_quantity),
      available_quantity: String(item.available_quantity),
      min_stock_threshold: String(item.min_stock_threshold),
      condition_status: item.condition_status,
      calibration_due_at: item.calibration_due_at ?? "",
      image_url: item.image_url,
    });
    setFormError(null);
    if (compressedResult?.previewUrl) {
      URL.revokeObjectURL(compressedResult.previewUrl);
    }
    setCompressedResult(null);
    setSheetOpen(true);
  }

  async function handleImageSelected(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    if (!file) return;

    setFormError(null);
    setCompressing(true);
    try {
      const result = await compressInventoryImage(file, {
        maxBytes: 100 * 1024,
        maxDimension: 1024,
      });
      if (compressedResult?.previewUrl) {
        URL.revokeObjectURL(compressedResult.previewUrl);
      }
      setCompressedResult(result);
      toast.success("Apparatus photo is ready to upload.");
    } catch (error) {
      toast.error(
        getSafeErrorMessage(
          error,
          "Unable to prepare the selected photo. Please try a different image."
        )
      );
    } finally {
      setCompressing(false);
      event.target.value = "";
    }
  }

  function clearSelectedImage() {
    if (compressedResult?.previewUrl) {
      URL.revokeObjectURL(compressedResult.previewUrl);
    }
    setCompressedResult(null);
    setForm((prev) => ({ ...prev, image_url: null }));
  }

  async function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const totalQty = Number(form.total_quantity);
    const availableQty = Number(form.available_quantity);
    const minThreshold = Number(form.min_stock_threshold);

    if (availableQty > totalQty) {
      setFormError("Available quantity cannot exceed total quantity.");
      return;
    }

    setSaving(true);
    try {
      let resolvedImageUrl = form.image_url;

      if (compressedResult) {
        const uploadData = new FormData();
        uploadData.append("file", compressedResult.file);
        const uploadResponse = await fetch("/api/admin/uploads/inventory", {
          method: "POST",
          body: uploadData,
        });
        const uploadJson = (await uploadResponse.json()) as {
          image_url?: string;
          error?: string;
        };
        if (!uploadResponse.ok || !uploadJson.image_url) {
          throw new UserFacingError(
            uploadJson.error ??
              "Unable to upload the apparatus photo. Please try again."
          );
        }
        resolvedImageUrl = uploadJson.image_url;
      }

      const payload = {
        sku_code: form.sku_code.trim().toUpperCase(),
        item_name: form.item_name.trim(),
        category: form.category.trim(),
        is_disposable: form.is_disposable,
        total_quantity: totalQty,
        available_quantity: availableQty,
        min_stock_threshold: minThreshold,
        condition_status: form.condition_status,
        calibration_due_at: form.calibration_due_at.trim() || null,
        image_url: resolvedImageUrl,
      };

      const endpoint = editingItem
        ? `/api/admin/inventory/${editingItem.id}`
        : "/api/admin/inventory";
      const method = editingItem ? "PATCH" : "POST";

      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as {
        item?: InventoryItem;
        error?: string;
      };

      if (!response.ok) {
        throw new UserFacingError(
          data.error ?? "Unable to save apparatus details."
        );
      }

      toast.success(
        editingItem
          ? `Updated ${payload.sku_code} (${payload.item_name}).`
          : `Added ${payload.sku_code} (${payload.item_name}).`
      );
      setSheetOpen(false);
      await refreshInventory();
    } catch (error) {
      setFormError(
        getSafeErrorMessage(error, "Unable to save apparatus details.")
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/admin/inventory/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new UserFacingError(data.error ?? "Unable to delete apparatus.");
      }
      toast.success(`Deleted ${deleteTarget.sku_code}.`);
      setDeleteTarget(null);
      await refreshInventory();
    } catch (error) {
      toast.error(getSafeErrorMessage(error, "Unable to delete apparatus."));
    } finally {
      setDeleting(false);
    }
  }

  const activePreviewUrl = compressedResult?.previewUrl ?? form.image_url;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-[#18181B]">Inventory</h1>
          <Badge className="border border-[#CBD5E1] bg-white text-[#3F4756] tabular-nums hover:bg-white">
            {summary.totalSkus} items
          </Badge>
        </div>

        <Button
          type="button"
          onClick={openCreateSheet}
          className="h-9 bg-[#0070A8] text-white hover:bg-[#005C8A]"
        >
          <Plus className="h-4 w-4" />
          <span>Add</span>
        </Button>
      </div>

      {/* Inline Hairline-Divided Metric Strip */}
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {(() => {
            const lowTone: SemanticTone =
              summary.lowStockCount > 0 ? "danger" : "approved";
            const calTone: SemanticTone =
              summary.calibrationDueCount > 0 ? "pending" : "approved";
            const holdTone: SemanticTone =
              summary.conditionHoldCount > 0 ? "danger" : "approved";
            return (
              <>
                <div className="p-4">
                  <p className={`text-xs font-semibold ${getStatusTextClass("active")}`}>
                    Total
                  </p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass("active")}`}>
                    {summary.totalSkus}
                  </p>
                </div>
                <div className="p-4">
                  <p className={`text-xs font-semibold ${getStatusTextClass(lowTone)}`}>
                    Low
                  </p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(lowTone)}`}>
                    {summary.lowStockCount}
                  </p>
                </div>
                <div className="p-4">
                  <p className={`text-xs font-semibold ${getStatusTextClass(calTone)}`}>
                    Calibration
                  </p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(calTone)}`}>
                    {summary.calibrationDueCount}
                  </p>
                </div>
                <div className="p-4">
                  <p className={`text-xs font-semibold ${getStatusTextClass(holdTone)}`}>
                    Holds
                  </p>
                  <p className={`mt-1 text-2xl font-bold tabular-nums ${getStatusTextClass(holdTone)}`}>
                    {summary.conditionHoldCount}
                  </p>
                </div>
              </>
            );
          })()}
        </div>
      </Card>

      {/* Main Ledger Card */}
      <Card className="border-[#CBD5E1] bg-white p-4 shadow-sm sm:p-5">
        {/* Tabs & Search Controls */}
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as FilterTab)}
          >
            <TabsList className="h-auto flex-wrap gap-1 bg-[#F4F4F5] p-1">
              <TabsTrigger
                value="all"
                className={`px-2.5 py-1 text-xs tabular-nums ${getStatusTabTriggerClass("active")}`}
              >
                All ({summary.totalSkus})
              </TabsTrigger>
              <TabsTrigger
                value="low_stock"
                className={`px-2.5 py-1 text-xs tabular-nums ${getStatusTabTriggerClass("danger")}`}
              >
                Low ({summary.lowStockCount})
              </TabsTrigger>
              <TabsTrigger
                value="calibration_due"
                className={`px-2.5 py-1 text-xs tabular-nums ${getStatusTabTriggerClass("pending")}`}
              >
                Calibration ({summary.calibrationDueCount})
              </TabsTrigger>
              <TabsTrigger
                value="condition_holds"
                className={`px-2.5 py-1 text-xs tabular-nums ${getStatusTabTriggerClass("danger")}`}
              >
                Holds ({summary.conditionHoldCount})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#52525B]" />
              <Input
                id="inventory-search"
                name="inventory_search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search SKU or apparatus..."
                aria-label="Search inventory"
                className="h-9 border-[#CBD5E1] bg-white pl-9 text-xs"
              />
            </div>

            <select
              id="inventory-type-filter"
              name="inventory_type"
              aria-label="Filter by supply type"
              value={selectedItemType}
              onChange={(e) =>
                setSelectedItemType(e.target.value as ItemTypeFilter)
              }
              className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#18181B] focus-visible:border-[#006CA7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]/30"
            >
              <option value="all">All Item Types</option>
              <option value="reusable">Reusable</option>
              <option value="disposable">Disposable</option>
            </select>

            <select
              id="inventory-category-filter"
              name="inventory_category"
              aria-label="Filter by category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#18181B] focus-visible:border-[#006CA7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]/30"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {listError ? (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-[#FEE2E2] px-4 py-3 text-sm text-[#991B1B]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{listError}</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={refreshInventory}
            >
              Retry
            </Button>
          </div>
        ) : null}

        {/* Accessible Scrollable Table Container */}
        <div
          role="region"
          aria-label="Master Inventory Table"
          tabIndex={0}
          className="mt-4 overflow-x-auto rounded-lg border border-[#E2E8F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#006CA7]"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold text-[#3F4756]">
              <tr>
                <th scope="col" className="px-2 py-2.5">
                  SKU
                </th>
                <th scope="col" className="px-2 py-2.5">
                  Item
                </th>
                <th scope="col" className="px-2 py-2.5">
                  Category
                </th>
                <th scope="col" className="px-2 py-2.5">
                  Type
                </th>
                <th scope="col" className="px-2 py-2.5 text-right">
                  Stock
                </th>
                <th scope="col" className="px-2 py-2.5 text-right">
                  Min
                </th>
                <th scope="col" className="px-2 py-2.5">
                  Calibration
                </th>
                <th scope="col" className="px-2 py-2.5">
                  Condition
                </th>
                <th scope="col" className="px-2 py-2.5 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loadingList ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={9} className="px-4 py-3.5">
                      <div className="h-5 w-full animate-pulse rounded bg-[#F4F4F5]" />
                    </td>
                  </tr>
                ))
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-6 py-10 text-center text-sm text-[#52525B]"
                  >
                    No apparatus match the current filter.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isLowStock =
                    item.available_quantity <= item.min_stock_threshold;
                  const isCalOverdue = Boolean(
                    item.calibration_due_at && item.calibration_due_at < todayIso
                  );
                  const isCalSoon = Boolean(
                    item.calibration_due_at &&
                      item.calibration_due_at >= todayIso &&
                      item.calibration_due_at <= cutoffIso
                  );

                  return (
                    <tr
                      key={item.id}
                      className={
                        isLowStock
                          ? "bg-[#FEE2E2]/40 transition-colors hover:bg-[#FEE2E2]/60"
                          : "bg-white transition-colors hover:bg-[#F8FAFC]"
                      }
                    >
                      <td className="px-2 py-2.5 font-medium text-[#3F4756] tabular-nums whitespace-nowrap">
                        {item.sku_code}
                      </td>
                      <td className="max-w-[185px] px-2 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#E2E8F0] bg-[#F8FAFC]">
                            {item.image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.image_url}
                                alt={item.item_name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Package className="h-4 w-4 text-[#52525B]" />
                            )}
                          </div>
                          <span className="font-semibold leading-snug text-[#18181B]">
                            {item.item_name}
                          </span>
                        </div>
                      </td>
                      <td className="max-w-[115px] px-2 py-2.5 leading-snug text-[#3F4756]">
                        {item.category}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <Badge
                          className={
                            item.is_disposable
                              ? "border border-[#FDE68A] bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                              : "border border-[#CBD5E1] bg-[#F8FAFC] text-[#3F4756] hover:bg-[#F8FAFC]"
                          }
                        >
                          {item.is_disposable ? "Disposable" : "Reusable"}
                        </Badge>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">
                        <span
                          className={
                            isLowStock
                              ? "font-bold text-[#991B1B]"
                              : "font-semibold text-[#18181B]"
                          }
                        >
                          {item.available_quantity} / {item.total_quantity}
                        </span>
                        {isLowStock ? (
                          <span className="ml-1 text-[11px] font-semibold text-[#991B1B]">
                            (Low)
                          </span>
                        ) : null}
                      </td>
                      <td className="px-2 py-2.5 text-right text-[#3F4756] tabular-nums whitespace-nowrap">
                        {item.min_stock_threshold}
                      </td>
                      <td className="px-2 py-2.5 tabular-nums whitespace-nowrap">
                        {item.calibration_due_at ? (
                          <span
                            className={
                              isCalOverdue
                                ? "font-semibold text-[#991B1B]"
                                : isCalSoon
                                  ? "font-semibold text-[#92400E]"
                                  : "text-[#3F4756]"
                            }
                          >
                            {formatShortDate(item.calibration_due_at)}
                            {isCalOverdue
                              ? " (Overdue)"
                              : isCalSoon
                                ? " (Soon)"
                                : ""}
                          </span>
                        ) : (
                          <span className="text-[#52525B]">Not set</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <Badge
                          className={
                            item.condition_status === "Available"
                              ? "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7]"
                              : item.condition_status === "In Use"
                                ? "bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]"
                                : item.condition_status === "Under Calibration"
                                  ? "bg-[#FEF3C7] text-[#92400E] hover:bg-[#FEF3C7]"
                                  : "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FEE2E2]"
                          }
                        >
                          {item.condition_status}
                        </Badge>
                      </td>
                      <td className="px-2 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            onClick={() => openEditSheet(item)}
                            title="Edit apparatus"
                            aria-label={`Edit ${item.item_name}`}
                            className="h-7 w-7 border-[#CBD5E1] bg-white text-[#18181B] hover:bg-[#F4F4F5]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            onClick={() => setDeleteTarget(item)}
                            title="Delete apparatus"
                            aria-label={`Delete ${item.item_name}`}
                            className="h-7 w-7 border-[#CBD5E1] bg-white text-[#991B1B] hover:bg-[#FEE2E2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Slide-Over Sheet for Create / Edit Apparatus */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto bg-white sm:max-w-lg"
        >
          <SheetHeader className="border-b border-[#E2E8F0] pb-4">
            <SheetTitle className="text-xl font-bold text-[#18181B]">
              {editingItem ? "Edit Apparatus" : "Add New Apparatus"}
            </SheetTitle>
            <SheetDescription className="text-xs text-[#52525B]">
              Manage stock counts, low-stock threshold, calibration due date,
              and apparatus photo.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleFormSubmit} className="space-y-4 px-4 py-4">
            {formError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-[#FEE2E2] px-3 py-2.5 text-xs font-medium text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="inv-sku"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  SKU Code
                </label>
                <Input
                  id="inv-sku"
                  required
                  minLength={2}
                  maxLength={40}
                  spellCheck={false}
                  value={form.sku_code}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, sku_code: e.target.value }))
                  }
                  placeholder="e.g., CNHS-VS-006"
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="inv-category"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Category
                </label>
                <Input
                  id="inv-category"
                  list="cnhs-categories"
                  required
                  minLength={2}
                  maxLength={80}
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                  className="h-9 border-[#CBD5E1] bg-white"
                />
                <datalist id="cnhs-categories">
                  {PRESET_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="inv-name"
                className="block text-xs font-semibold text-[#3F4756]"
              >
                Apparatus Name
              </label>
              <Input
                id="inv-name"
                required
                minLength={2}
                maxLength={150}
                value={form.item_name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, item_name: e.target.value }))
                }
                placeholder="e.g., Aneroid Sphygmomanometer (Adult Cuff)"
                className="h-9 border-[#CBD5E1] bg-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="inv-total"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Total Qty
                </label>
                <Input
                  id="inv-total"
                  type="number"
                  min={0}
                  required
                  value={form.total_quantity}
                  onChange={(e) => {
                    const nextTotalRaw = e.target.value;
                    const nextTotal = Math.max(0, Number(nextTotalRaw) || 0);
                    setForm((prev) => {
                      const prevAvail = Number(prev.available_quantity);
                      const clampedAvail =
                        prev.available_quantity !== "" &&
                        !Number.isNaN(prevAvail) &&
                        prevAvail > nextTotal
                          ? String(nextTotal)
                          : prev.available_quantity;
                      return {
                        ...prev,
                        total_quantity: nextTotalRaw,
                        available_quantity: clampedAvail,
                      };
                    });
                  }}
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="inv-available"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Available Qty
                </label>
                <Input
                  id="inv-available"
                  type="number"
                  min={0}
                  max={Math.max(0, Number(form.total_quantity) || 0)}
                  required
                  value={form.available_quantity}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === "") {
                      setForm((prev) => ({ ...prev, available_quantity: "" }));
                      return;
                    }
                    const maxTotal = Math.max(
                      0,
                      Number(form.total_quantity) || 0
                    );
                    const parsed = Number(raw);
                    const clamped = Number.isNaN(parsed)
                      ? 0
                      : Math.min(maxTotal, Math.max(0, Math.trunc(parsed)));
                    setForm((prev) => ({
                      ...prev,
                      available_quantity: String(clamped),
                    }));
                  }}
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="inv-threshold"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Min Threshold
                </label>
                <Input
                  id="inv-threshold"
                  type="number"
                  min={0}
                  required
                  value={form.min_stock_threshold}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      min_stock_threshold: e.target.value,
                    }))
                  }
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="inv-condition"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Condition Status
                </label>
                <select
                  id="inv-condition"
                  value={form.condition_status}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      condition_status: e.target
                        .value as FormState["condition_status"],
                    }))
                  }
                  className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#18181B]"
                >
                  <option value="Available">Available</option>
                  <option value="In Use">In Use</option>
                  <option value="Under Calibration">Under Calibration</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="inv-calibration"
                  className="block text-xs font-semibold text-[#3F4756]"
                >
                  Calibration Due Date
                </label>
                <Input
                  id="inv-calibration"
                  type="date"
                  value={form.calibration_due_at}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      calibration_due_at: e.target.value,
                    }))
                  }
                  className="h-9 border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>
            </div>

            <fieldset className="space-y-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <legend className="px-1 text-xs font-semibold text-[#3F4756]">
                Item Supply Type
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#18181B]">
                  <input
                    id="inv-reusable"
                    type="radio"
                    name="inv_supply_type"
                    checked={!form.is_disposable}
                    onChange={() =>
                      setForm((prev) => ({ ...prev, is_disposable: false }))
                    }
                    className="h-4 w-4 accent-[#0070A8]"
                  />
                  <span>Reusable</span>
                </label>
                <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#18181B]">
                  <input
                    id="inv-disposable"
                    type="radio"
                    name="inv_supply_type"
                    checked={form.is_disposable}
                    onChange={() =>
                      setForm((prev) => ({ ...prev, is_disposable: true }))
                    }
                    className="h-4 w-4 accent-[#0070A8]"
                  />
                  <span>Disposable</span>
                </label>
              </div>
            </fieldset>

            {/* Apparatus Image Uploader */}
            <div className="space-y-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="inv-photo"
                  className="text-xs font-semibold text-[#3F4756]"
                >
                  Apparatus Reference Photo
                </label>
                <span className="text-[11px] text-[#52525B]">
                  Automatically optimized for fast loading
                </span>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#CBD5E1] bg-white">
                  {activePreviewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={activePreviewUrl}
                      alt="Apparatus preview"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="h-5 w-5 text-[#52525B]" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <input
                    id="inv-photo"
                    type="file"
                    accept="image/*"
                    disabled={compressing || saving}
                    onChange={handleImageSelected}
                    className="block w-full text-xs text-[#3F4756] file:mr-3 file:rounded-md file:border file:border-[#CBD5E1] file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[#18181B] hover:file:bg-[#F4F4F5]"
                  />
                  {compressing ? (
                    <p className="flex items-center gap-1.5 text-xs text-[#005C8A]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Optimizing photo...</span>
                    </p>
                  ) : compressedResult ? (
                    <p className="text-xs font-medium text-[#166534] tabular-nums">
                      Photo ready to upload (
                      {formatKb(compressedResult.compressedBytes)})
                    </p>
                  ) : form.image_url ? (
                    <p className="truncate text-xs text-[#52525B]">
                      Saved image attached
                    </p>
                  ) : (
                    <p className="text-xs text-[#52525B]">
                      Optional PNG, JPEG, or WebP photo.
                    </p>
                  )}
                </div>

                {activePreviewUrl ? (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    onClick={clearSelectedImage}
                    aria-label="Remove photo"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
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
                disabled={saving || compressing}
                className="bg-[#0070A8] text-white hover:bg-[#005C8A]"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : editingItem ? (
                  "Save Changes"
                ) : (
                  "Add Apparatus"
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
              Delete Apparatus?
            </DialogTitle>
            <DialogDescription className="text-sm text-[#52525B]">
              Are you sure you want to delete{" "}
              <strong className="text-[#18181B]">
                {deleteTarget?.sku_code} &mdash; {deleteTarget?.item_name}
              </strong>
              ? Items linked to clinical procedure bundles or transactions
              cannot be deleted.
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
                "Delete Apparatus"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
