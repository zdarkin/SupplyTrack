import { z } from "zod";
import { DECLINE_REASONS } from "@/lib/reservations-shared";
import {
  BORROWING_STATUSES,
  CONDITION_STATUSES,
  NOTIFICATION_CHANNELS,
  RESERVATION_REQUEST_TYPES,
  RESERVATION_STATUSES,
  RETURN_CONDITIONS,
  ROLE_NAMES,
  SYNC_STATUSES,
  USER_STATUSES,
  WALK_IN_BORROWER_TYPES,
  WALK_IN_STATUSES,
} from "@/db/schema";

// Shared Enum Schemas
export const roleNameSchema = z.enum(ROLE_NAMES);
export const userStatusSchema = z.enum(USER_STATUSES);
export const conditionStatusSchema = z.enum(CONDITION_STATUSES);
export const reservationRequestTypeSchema = z.enum(RESERVATION_REQUEST_TYPES);
export const reservationStatusSchema = z.enum(RESERVATION_STATUSES);
export const borrowingStatusSchema = z.enum(BORROWING_STATUSES);
export const returnConditionSchema = z.enum(RETURN_CONDITIONS);
export const syncStatusSchema = z.enum(SYNC_STATUSES);
export const walkInBorrowerTypeSchema = z.enum(WALK_IN_BORROWER_TYPES);
export const walkInStatusSchema = z.enum(WALK_IN_STATUSES);
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);

const positiveIntId = z.coerce.number().int().positive();
const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid date.");
const timeStringSchema = z
  .string()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/, "Select a valid time.");

export function getFirstValidationMessage(
  error: z.ZodError,
  fallback = "Please check the entered details and try again."
): string {
  const msg = error.issues[0]?.message?.trim();
  if (!msg) return fallback;
  if (
    /^(Expected|Invalid input|Required|Invalid enum|Invalid type|Invalid date|Invalid string|String must contain|Number must be)/i.test(
      msg
    ) ||
    /\b[a-z]+_[a-z_]+\b/.test(msg)
  ) {
    return fallback;
  }
  return msg;
}

// 1. Roles
export const roleSchema = z.object({
  role_name: roleNameSchema,
});

// 2. Auth & Users
export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Enter your institutional ID number or HTU email."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

export const createUserSchema = z
  .object({
    role_name: roleNameSchema,
    id_number: z.string().trim().min(3).max(32),
    full_name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(160),
    year_level: z.coerce.number().int().min(1).max(4).nullable().optional(),
    department: z.string().trim().max(100).nullable().optional(),
    password: z.string().min(8).max(128),
    status: userStatusSchema.default("Active"),
  })
  .superRefine((data, ctx) => {
    if (data.role_name === "Nursing Student" && !data.year_level) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Nursing Student accounts require a Year Level (1 to 4).",
        path: ["year_level"],
      });
    }
  });

export const updateUserStatusSchema = z.object({
  status: userStatusSchema,
  year_level: z.coerce.number().int().min(1).max(4).nullable().optional(),
});

export const studentSignupSchema = z.object({
  id_number: z
    .string()
    .trim()
    .min(3, "Enter your institutional Student ID (at least 3 characters).")
    .max(32, "Student ID must be 32 characters or fewer."),
  full_name: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Full name must be 120 characters or fewer."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid HTU email address.")
    .max(160),
  year_level: z.coerce
    .number()
    .int()
    .min(1, "Select a year level from 1 to 4.")
    .max(4, "Select a year level from 1 to 4."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  privacy_consent: z.boolean().refine((val) => val === true, {
    message: "You must agree to the RA 10173 Data Privacy notice.",
  }),
});

export const createInstructorSchema = z.object({
  id_number: z
    .string()
    .trim()
    .min(3, "Enter a Faculty ID (at least 3 characters).")
    .max(32),
  full_name: z.string().trim().min(2, "Enter the instructor's full name.").max(120),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid institutional email address.")
    .max(160),
  department: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .default("College of Nursing and Health Sciences"),
  password: z
    .string()
    .min(8, "Temporary password must be at least 8 characters.")
    .max(128),
  status: userStatusSchema.default("Active"),
});

export const updateInstructorSchema = z.object({
  id_number: z.string().trim().min(3).max(32).optional(),
  full_name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().toLowerCase().email().max(160).optional(),
  department: z.string().trim().min(2).max(100).nullable().optional(),
  password: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128)
    .optional()
    .or(z.literal("")),
  status: userStatusSchema.optional(),
});

// 3. Academic Terms
export const academicTermSchema = z
  .object({
    school_year: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{4}$/, "Use YYYY-YYYY format (e.g., 2026-2027)."),
    trimester: z.coerce.number().int().min(1).max(3),
    start_date: dateStringSchema,
    end_date: dateStringSchema,
    is_active: z.boolean().default(false),
    reservation_intake_open: z.boolean().default(true),
    operating_hours_start: timeStringSchema,
    operating_hours_end: timeStringSchema,
  })
  .superRefine((data, ctx) => {
    if (data.end_date <= data.start_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "End date must be after the start date.",
        path: ["end_date"],
      });
    }
    if (data.operating_hours_end <= data.operating_hours_start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "CSR closing time must be after opening time.",
        path: ["operating_hours_end"],
      });
    }
  });

export const updateAcademicTermSchema = z
  .object({
    school_year: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{4}$/, "Use YYYY-YYYY format (e.g., 2026-2027).")
      .optional(),
    trimester: z.coerce.number().int().min(1).max(3).optional(),
    start_date: dateStringSchema.optional(),
    end_date: dateStringSchema.optional(),
    is_active: z.boolean().optional(),
    reservation_intake_open: z.boolean().optional(),
    operating_hours_start: timeStringSchema.optional(),
    operating_hours_end: timeStringSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.start_date && data.end_date && data.end_date <= data.start_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "End date must be after the start date.",
        path: ["end_date"],
      });
    }
    if (
      data.operating_hours_start &&
      data.operating_hours_end &&
      data.operating_hours_end <= data.operating_hours_start
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "CSR closing time must be after opening time.",
        path: ["operating_hours_end"],
      });
    }
  });

// 4 & 5. Clinical Procedures & Procedure Equipment
export const procedureEquipmentInputSchema = z.object({
  item_id: positiveIntId,
  standard_quantity: z.coerce.number().int().min(1),
});

export const clinicalProcedureSchema = z.object({
  procedure_name: z.string().trim().min(3).max(150),
  description: z.string().trim().min(10),
  target_year_level: z.coerce.number().int().min(1).max(4),
  target_trimester: z.coerce.number().int().min(1).max(3),
  equipment: z
    .array(procedureEquipmentInputSchema)
    .min(1, "Attach at least one equipment item to the clinical procedure."),
});

// 6. Inventory Items
export const inventoryItemSchema = z
  .object({
    sku_code: z.string().trim().min(2).max(40),
    item_name: z.string().trim().min(2).max(150),
    category: z.string().trim().min(2).max(80),
    is_disposable: z.boolean().default(false),
    total_quantity: z.coerce.number().int().min(0),
    available_quantity: z.coerce.number().int().min(0),
    min_stock_threshold: z.coerce.number().int().min(0).default(5),
    condition_status: conditionStatusSchema.default("Available"),
    calibration_due_at: dateStringSchema.nullable().optional(),
    image_url: z.string().trim().max(255).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.available_quantity > data.total_quantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Available quantity cannot exceed total quantity.",
        path: ["available_quantity"],
      });
    }
  });

export const updateInventoryItemSchema = inventoryItemSchema;

// 7 & 8. Reservations & Reservation Items
export const reservationItemInputSchema = z.object({
  item_id: positiveIntId,
  quantity: z.coerce.number().int().min(1),
});

export const createReservationSchema = z
  .object({
    request_type: reservationRequestTypeSchema,
    requester_id: positiveIntId,
    instructor_id: positiveIntId.nullable().optional(),
    term_id: positiveIntId,
    procedure_id: positiveIntId.nullable().optional(),
    class_section: z.string().trim().max(64).nullable().optional(),
    reserved_date: dateStringSchema,
    time_slot: z.string().trim().min(3).max(40),
    items: z
      .array(reservationItemInputSchema)
      .min(1, "Select at least one apparatus or supply item."),
  })
  .superRefine((data, ctx) => {
    if (data.request_type === "Student" && !data.instructor_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Student reservations require selecting a Clinical Instructor.",
        path: ["instructor_id"],
      });
    }
    if (data.request_type === "Clinical Instructor") {
      if (data.instructor_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Clinical Instructor class requests go directly to the CSR Custodian and do not require an endorsing instructor.",
          path: ["instructor_id"],
        });
      }
      if (!data.class_section) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a block for Clinical Instructor reservations.",
          path: ["class_section"],
        });
      }
    }
  });

export const declineReasonSchema = z.enum(DECLINE_REASONS);

export const reviewReservationSchema = z
  .object({
    decision: z.enum(["approve", "decline"]),
    remarks: z.string().trim().max(1000).nullable().optional(),
    decline_reason: declineReasonSchema.nullable().optional(),
    decline_context: z.string().trim().max(1000).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === "decline") {
      if (!data.decline_reason) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select a decline reason before declining.",
          path: ["decline_reason"],
        });
      } else if (
        data.decline_reason === "Others" &&
        !data.decline_context?.trim()
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a reason when selecting Others.",
          path: ["decline_context"],
        });
      }
    }
  });

export const appealReservationSchema = z.object({
  appeal_message: z
    .string()
    .trim()
    .min(5, "Explain your reason for appealing (at least 5 characters).")
    .max(1000),
  reserved_date: dateStringSchema,
  return_date: dateStringSchema.nullable().optional(),
  return_time: timeStringSchema.nullable().optional(),
  time_slot: z.string().trim().min(3, "Select a pickup time slot.").max(40),
  items: z
    .array(reservationItemInputSchema)
    .min(1, "Keep at least one item in your request."),
});

export const submitReservationRequestSchema = z.object({
  instructor_id: positiveIntId.nullable().optional(),
  procedure_id: positiveIntId.nullable().optional(),
  class_section: z
    .string()
    .trim()
    .min(2, "Enter a block (e.g., BSN III - Block B).")
    .max(64)
    .nullable()
    .optional(),
  request_notes: z.string().trim().max(1000).nullable().optional(),
  reserved_date: dateStringSchema,
  return_date: dateStringSchema.nullable().optional(),
  return_time: timeStringSchema.nullable().optional(),
  time_slot: z.string().trim().min(3, "Select a pickup time slot.").max(40),
  items: z
    .array(reservationItemInputSchema)
    .min(1, "Select at least one apparatus or supply item."),
});

export const markNotificationsReadSchema = z
  .object({
    notification_id: positiveIntId.optional(),
    mark_all: z.boolean().optional(),
  })
  .refine((d) => Boolean(d.notification_id) || Boolean(d.mark_all), {
    message: "Select a notification to mark as read.",
  });

// 9. Walk-In Borrowers
export const walkInBorrowerSchema = z.object({
  id_number: z.string().trim().min(3).max(32),
  full_name: z.string().trim().min(2).max(120),
  borrower_type: walkInBorrowerTypeSchema,
  department: z.string().trim().min(2).max(100),
  contact_number: z.string().trim().min(7).max(32),
  status: walkInStatusSchema.default("Active"),
});

// 10 & 11. Borrowing Transactions & Borrowing Items
export const borrowingItemInputSchema = z.object({
  item_id: positiveIntId,
  quantity: z.coerce.number().int().min(1),
});

export const createBorrowingTransactionSchema = z
  .object({
    reservation_id: positiveIntId.nullable().optional(),
    borrower_id: positiveIntId.nullable().optional(),
    walk_in_borrower_id: positiveIntId.nullable().optional(),
    processed_by_id: positiveIntId,
    procedure_id: positiveIntId.nullable().optional(),
    borrowed_at: z.coerce.date().optional(),
    due_at: z.coerce.date(),
    items: z
      .array(borrowingItemInputSchema)
      .min(1, "Include at least one borrowed item."),
  })
  .superRefine((data, ctx) => {
    const hasRegistered = Boolean(data.borrower_id);
    const hasWalkIn = Boolean(data.walk_in_borrower_id);
    if (hasRegistered === hasWalkIn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Select either a registered borrower or a Walk-in Borrower.",
        path: ["borrower_id"],
      });
    }
    const borrowedAt = data.borrowed_at ?? new Date();
    if (data.due_at <= borrowedAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Return due time must be later than the checkout time.",
        path: ["due_at"],
      });
    }
  });

export const returnBorrowingItemSchema = z
  .object({
    borrowing_item_id: positiveIntId,
    quantity: z.coerce.number().int().min(1),
    return_condition: returnConditionSchema,
    damaged_quantity: z.coerce.number().int().min(0).default(0),
    condition_notes: z.string().trim().max(1000).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.damaged_quantity > data.quantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Damaged quantity cannot exceed the borrowed quantity.",
        path: ["damaged_quantity"],
      });
    }
  });

export const counterCheckoutSchema = z
  .object({
    reservation_id: positiveIntId.nullable().optional(),
    borrower_id: positiveIntId.nullable().optional(),
    walk_in_borrower_id: positiveIntId.nullable().optional(),
    procedure_id: positiveIntId.nullable().optional(),
    due_at: z.coerce.date(),
    items: z
      .array(borrowingItemInputSchema)
      .min(1, "Include at least one apparatus or supply item."),
  })
  .superRefine((data, ctx) => {
    const hasRegistered = Boolean(data.borrower_id);
    const hasWalkIn = Boolean(data.walk_in_borrower_id);
    if (hasRegistered === hasWalkIn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Select either a registered Nursing Student / Clinical Instructor or a Walk-In borrower.",
        path: ["borrower_id"],
      });
    }
    if (data.walk_in_borrower_id && data.reservation_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Walk-in releases cannot link to an online reservation.",
        path: ["reservation_id"],
      });
    }
    if (Number.isNaN(data.due_at.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Select a valid due date and time.",
        path: ["due_at"],
      });
    } else if (data.due_at.getTime() <= Date.now() - 60_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Due date and time must be later than the current time.",
        path: ["due_at"],
      });
    }
  });

export const INSPECT_RETURN_GRADES = [
  "Good",
  "Minor Wear",
  "Damaged",
  "Lost",
  "Consumed",
  "Available",
  "Under Calibration",
] as const;

export const inspectReturnItemSchema = z
  .object({
    borrowing_item_id: positiveIntId,
    return_condition: z.enum(INSPECT_RETURN_GRADES),
    damaged_quantity: z.coerce.number().int().min(0).default(0),
    condition_notes: z.string().trim().max(1000).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.return_condition === "Damaged" ||
        data.return_condition === "Lost") &&
      data.damaged_quantity < 1
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Enter at least 1 affected unit when marking an item as ${data.return_condition}.`,
        path: ["damaged_quantity"],
      });
    }
  });

export const inspectReturnSchema = z.object({
  items: z
    .array(inspectReturnItemSchema)
    .min(1, "Inspect at least one borrowed item."),
  flag_overdue_freeze: z.boolean().default(true),
});

export const updateClearanceSchema = z.object({
  target_type: z.enum(["user", "walk_in"]),
  target_id: positiveIntId,
  status: z.enum(["Active", "Clearance Freeze"]),
  settle_holds: z.boolean().default(true),
  remarks: z.string().trim().max(500).nullable().optional(),
});

// 12. Sync Audit Logs (strictly 6-column canonical shape)
export const syncAuditLogSchema = z.object({
  admin_id: positiveIntId,
  client_mutation_id: z.string().uuid(),
  action_type: z.string().trim().min(2).max(50),
  processed_at: z.coerce.date().optional(),
  sync_status: syncStatusSchema.default("Synced"),
});

// 13. Notifications
export const notificationSchema = z.object({
  user_id: positiveIntId,
  reservation_id: positiveIntId.nullable().optional(),
  notification_type: z.string().trim().min(2).max(50),
  channel: notificationChannelSchema.default("Both"),
  message: z.string().trim().min(1),
  is_read: z.boolean().default(false),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type AcademicTermInput = z.infer<typeof academicTermSchema>;
export type ClinicalProcedureInput = z.infer<typeof clinicalProcedureSchema>;
export type InventoryItemInput = z.infer<typeof inventoryItemSchema>;
export type CreateReservationInput = z.infer<typeof createReservationSchema>;
export type ReviewReservationInput = z.infer<typeof reviewReservationSchema>;
export type SubmitReservationRequestInput = z.infer<
  typeof submitReservationRequestSchema
>;
export type MarkNotificationsReadInput = z.infer<
  typeof markNotificationsReadSchema
>;
export type WalkInBorrowerInput = z.infer<typeof walkInBorrowerSchema>;
export type CreateBorrowingTransactionInput = z.infer<
  typeof createBorrowingTransactionSchema
>;
export type ReturnBorrowingItemInput = z.infer<
  typeof returnBorrowingItemSchema
>;
export type SyncAuditLogInput = z.infer<typeof syncAuditLogSchema>;
export type NotificationInput = z.infer<typeof notificationSchema>;
