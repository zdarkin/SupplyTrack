import type { InventoryItem } from "@/db";
import type { BorrowingTransactionRecord } from "@/lib/borrowings";
import type { ReservationRecord } from "@/lib/reservations";
import type { SyncAuditLogDto } from "@/lib/sync-logs";

export interface CachedProcedureRecord {
  id: number;
  procedure_name: string;
  description: string;
  target_year_level: number;
  target_trimester: number;
  equipment: Array<{
    item_id: number;
    standard_quantity: number;
  }>;
}

export interface CachedUserRecord {
  id: string; // "user:<id>" | "walk_in:<id>"
  kind: "user" | "walk_in";
  numeric_id: number;
  id_number: string;
  full_name: string;
  email: string | null;
  year_level: number | null;
  department: string | null;
  status: "Active" | "Clearance Freeze" | "Inactive";
  role_name: "Nursing Student" | "Clinical Instructor" | "Walk-In";
  borrower_type?: "Faculty" | "Non-Nursing Student" | "External Staff";
  contact_number?: string;
  qr_token?: string;
  qr_consumed_offline?: boolean;
}

export interface CachedActiveTermSummary {
  school_year: string;
  trimester: number;
  reservation_intake_open: boolean;
}

export interface OfflineSnapshotDto {
  inventory: InventoryItem[];
  procedures: CachedProcedureRecord[];
  users: CachedUserRecord[];
  reservations: ReservationRecord[];
  active_borrowings: BorrowingTransactionRecord[];
  synced_at_iso: string;
  active_term?: CachedActiveTermSummary | null;
  pending_csr_reservations_count?: number;
  recent_sync_logs?: SyncAuditLogDto[];
}

export interface OfflineCheckoutData {
  reservation_id: number | null;
  borrower_id: number | null;
  walk_in_borrower_id: number | null;
  procedure_id: number | null;
  due_at: string;
  items: Array<{ item_id: number; quantity: number }>;
}

export interface OfflineReturnInspectionData {
  borrowing_id: number;
  items: Array<{
    borrowing_item_id: number;
    return_condition:
      | "Good"
      | "Minor Wear"
      | "Damaged"
      | "Lost"
      | "Consumed"
      | "Available"
      | "Under Calibration";
    damaged_quantity: number;
    condition_notes: string | null;
  }>;
  flag_overdue_freeze: boolean;
}

export type OfflineMutationEntry =
  | {
      client_mutation_id: string;
      action_type: "CHECKOUT";
      created_at: string;
      summary: string;
      sync_status: "Queued" | "Conflict Flagged" | "Failed";
      error_note: string | null;
      attempts?: number;
      synced_at?: string | null;
      data: OfflineCheckoutData;
    }
  | {
      client_mutation_id: string;
      action_type: "RETURN_INSPECTION";
      created_at: string;
      summary: string;
      sync_status: "Queued" | "Conflict Flagged" | "Failed";
      error_note: string | null;
      attempts?: number;
      synced_at?: string | null;
      data: OfflineReturnInspectionData;
    };
