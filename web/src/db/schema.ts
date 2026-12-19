import { relations, sql } from "drizzle-orm";
import {
  boolean,
  char,
  date,
  datetime,
  foreignKey,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  time,
  tinyint,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

export const ROLE_NAMES = [
  "CSR Custodian",
  "Clinical Instructor",
  "Nursing Student",
] as const;

export const USER_STATUSES = [
  "Active",
  "Clearance Freeze",
  "Inactive",
] as const;

export const CONDITION_STATUSES = [
  "Available",
  "In Use",
  "Under Calibration",
  "Damaged",
] as const;

export const RESERVATION_REQUEST_TYPES = [
  "Student",
  "Clinical Instructor",
] as const;

export const RESERVATION_STATUSES = [
  "Pending CI Review",
  "CI Declined",
  "Pending CSR Review",
  "CSR Declined",
  "Appealed",
  "Approved",
  "Fulfilled",
  "Cancelled",
  "Expired",
] as const;

export const DECLINED_BY_ROLES = [
  "Clinical Instructor",
  "CSR Custodian",
] as const;

export const BORROWING_STATUSES = [
  "Borrowed",
  "Returned",
  "Overdue",
  "Damaged Hold",
] as const;

export const RETURN_CONDITIONS = [
  "Good",
  "Minor Wear",
  "Damaged",
  "Lost",
  "Consumed",
  "Available",
  "Under Calibration",
] as const;

export const SYNC_STATUSES = [
  "Synced",
  "Conflict Flagged",
  "Failed",
] as const;

export const WALK_IN_BORROWER_TYPES = [
  "Faculty",
  "Non-Nursing Student",
  "External Staff",
] as const;

export const WALK_IN_STATUSES = ["Active", "Clearance Freeze"] as const;

export const NOTIFICATION_CHANNELS = ["In-App", "Email", "Both"] as const;

export const THEME_PREFERENCES = ["classic", "dark", "modern"] as const;

// 1. roles
export const roles = mysqlTable("roles", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  role_name: mysqlEnum("role_name", ROLE_NAMES).notNull().unique(),
});

// 2. users
export const users = mysqlTable(
  "users",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    role_id: int("role_id", { unsigned: true })
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    id_number: varchar("id_number", { length: 32 }).notNull().unique(),
    full_name: varchar("full_name", { length: 120 }).notNull(),
    email: varchar("email", { length: 160 }).notNull().unique(),
    year_level: tinyint("year_level", { unsigned: true }),
    department: varchar("department", { length: 100 }),
    password_hash: varchar("password_hash", { length: 255 }).notNull(),
    status: mysqlEnum("status", USER_STATUSES).notNull().default("Active"),
    theme_preference: mysqlEnum("theme_preference", THEME_PREFERENCES)
      .notNull()
      .default("classic"),
    push_notifications_enabled: boolean("push_notifications_enabled")
      .notNull()
      .default(true),
    email_notifications_enabled: boolean("email_notifications_enabled")
      .notNull()
      .default(true),
  },
  (t) => [index("idx_users_role_status").on(t.role_id, t.status)]
);

// 3. academic_terms
export const academicTerms = mysqlTable(
  "academic_terms",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    school_year: varchar("school_year", { length: 16 }).notNull(),
    trimester: tinyint("trimester", { unsigned: true }).notNull(),
    start_date: date("start_date", { mode: "string" }).notNull(),
    end_date: date("end_date", { mode: "string" }).notNull(),
    is_active: boolean("is_active").notNull().default(false),
    reservation_intake_open: boolean("reservation_intake_open")
      .notNull()
      .default(true),
    operating_hours_start: time("operating_hours_start").notNull(),
    operating_hours_end: time("operating_hours_end").notNull(),
  },
  (t) => [uniqueIndex("uq_academic_terms_sy_tri").on(t.school_year, t.trimester)]
);

// 4. clinical_procedures
export const clinicalProcedures = mysqlTable(
  "clinical_procedures",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    procedure_name: varchar("procedure_name", { length: 150 })
      .notNull()
      .unique(),
    description: text("description").notNull(),
    target_year_level: tinyint("target_year_level", {
      unsigned: true,
    }).notNull(),
    target_trimester: tinyint("target_trimester", { unsigned: true }).notNull(),
  },
  (t) => [
    index("idx_procedures_year_trimester").on(
      t.target_year_level,
      t.target_trimester
    ),
  ]
);

// 5. inventory_items
export const inventoryItems = mysqlTable(
  "inventory_items",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    sku_code: varchar("sku_code", { length: 40 }).notNull().unique(),
    item_name: varchar("item_name", { length: 150 }).notNull(),
    category: varchar("category", { length: 80 }).notNull(),
    is_disposable: boolean("is_disposable").notNull().default(false),
    total_quantity: int("total_quantity", { unsigned: true })
      .notNull()
      .default(0),
    available_quantity: int("available_quantity", { unsigned: true })
      .notNull()
      .default(0),
    min_stock_threshold: int("min_stock_threshold", { unsigned: true })
      .notNull()
      .default(5),
    condition_status: mysqlEnum("condition_status", CONDITION_STATUSES)
      .notNull()
      .default("Available"),
    calibration_due_at: date("calibration_due_at", { mode: "string" }),
    image_url: varchar("image_url", { length: 255 }),
  },
  (t) => [index("idx_inventory_category_status").on(t.category, t.condition_status)]
);

// 6. procedure_equipment
export const procedureEquipment = mysqlTable(
  "procedure_equipment",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    procedure_id: int("procedure_id", { unsigned: true })
      .notNull()
      .references(() => clinicalProcedures.id, { onDelete: "cascade" }),
    item_id: int("item_id", { unsigned: true })
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    standard_quantity: int("standard_quantity", { unsigned: true })
      .notNull()
      .default(1),
  },
  (t) => [uniqueIndex("uq_procedure_equipment_pair").on(t.procedure_id, t.item_id)]
);

// 7. reservations
export const reservations = mysqlTable(
  "reservations",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    request_type: mysqlEnum("request_type", RESERVATION_REQUEST_TYPES).notNull(),
    requester_id: int("requester_id", { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    instructor_id: int("instructor_id", { unsigned: true }).references(
      () => users.id,
      { onDelete: "set null" }
    ),
    approved_by_id: int("approved_by_id", { unsigned: true }).references(
      () => users.id,
      { onDelete: "set null" }
    ),
    term_id: int("term_id", { unsigned: true })
      .notNull()
      .references(() => academicTerms.id, { onDelete: "restrict" }),
    procedure_id: int("procedure_id", { unsigned: true }).references(
      () => clinicalProcedures.id,
      { onDelete: "set null" }
    ),
    class_section: varchar("class_section", { length: 64 }),
    status: mysqlEnum("status", RESERVATION_STATUSES)
      .notNull()
      .default("Pending CI Review"),
    ci_remarks: text("ci_remarks"),
    ci_reviewed_at: datetime("ci_reviewed_at", { mode: "date" }),
    csr_remarks: text("csr_remarks"),
    csr_reviewed_at: datetime("csr_reviewed_at", { mode: "date" }),
    decline_reason: varchar("decline_reason", { length: 64 }),
    decline_context: text("decline_context"),
    declined_by_id: int("declined_by_id", { unsigned: true }).references(
      () => users.id,
      { onDelete: "set null" }
    ),
    declined_by_role: mysqlEnum("declined_by_role", DECLINED_BY_ROLES),
    appeal_message: text("appeal_message"),
    appealed_at: datetime("appealed_at", { mode: "date" }),
    reserved_date: date("reserved_date", { mode: "string" }).notNull(),
    return_date: date("return_date", { mode: "string" }),
    return_time: varchar("return_time", { length: 16 }),
    time_slot: varchar("time_slot", { length: 40 }).notNull(),
    request_notes: text("request_notes"),
    created_at: datetime("created_at", { mode: "date" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("idx_reservations_status_date").on(t.status, t.reserved_date),
    index("idx_reservations_instructor_status").on(t.instructor_id, t.status),
  ]
);

// 8. reservation_items
export const reservationItems = mysqlTable(
  "reservation_items",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    reservation_id: int("reservation_id", { unsigned: true })
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    item_id: int("item_id", { unsigned: true })
      .notNull()
      .references(() => inventoryItems.id, { onDelete: "restrict" }),
    quantity: int("quantity", { unsigned: true }).notNull().default(1),
  },
  (t) => [uniqueIndex("uq_reservation_items_pair").on(t.reservation_id, t.item_id)]
);

// 9. walk_in_borrowers
export const walkInBorrowers = mysqlTable("walk_in_borrowers", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  id_number: varchar("id_number", { length: 32 }).notNull().unique(),
  full_name: varchar("full_name", { length: 120 }).notNull(),
  borrower_type: mysqlEnum("borrower_type", WALK_IN_BORROWER_TYPES).notNull(),
  department: varchar("department", { length: 100 }).notNull(),
  contact_number: varchar("contact_number", { length: 32 }).notNull(),
  status: mysqlEnum("status", WALK_IN_STATUSES).notNull().default("Active"),
});

// 10. borrowing_transactions
export const borrowingTransactions = mysqlTable(
  "borrowing_transactions",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    reservation_id: int("reservation_id", { unsigned: true }).references(
      () => reservations.id,
      { onDelete: "set null" }
    ),
    borrower_id: int("borrower_id", { unsigned: true }).references(
      () => users.id,
      { onDelete: "restrict" }
    ),
    walk_in_borrower_id: int("walk_in_borrower_id", {
      unsigned: true,
    }),
    processed_by_id: int("processed_by_id", { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    procedure_id: int("procedure_id", { unsigned: true }),
    status: mysqlEnum("status", BORROWING_STATUSES)
      .notNull()
      .default("Borrowed"),
    borrowed_at: datetime("borrowed_at", { mode: "date" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    due_at: datetime("due_at", { mode: "date" }).notNull(),
    returned_at: datetime("returned_at", { mode: "date" }),
  },
  (t) => [
    index("idx_borrowing_status_due").on(t.status, t.due_at),
    foreignKey({
      name: "fk_bt_walk_in_borrower",
      columns: [t.walk_in_borrower_id],
      foreignColumns: [walkInBorrowers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_bt_procedure",
      columns: [t.procedure_id],
      foreignColumns: [clinicalProcedures.id],
    }).onDelete("set null"),
  ]
);

// 11. borrowing_items
export const borrowingItems = mysqlTable("borrowing_items", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  borrowing_id: int("borrowing_id", { unsigned: true })
    .notNull()
    .references(() => borrowingTransactions.id, { onDelete: "cascade" }),
  item_id: int("item_id", { unsigned: true })
    .notNull()
    .references(() => inventoryItems.id, { onDelete: "restrict" }),
  quantity: int("quantity", { unsigned: true }).notNull().default(1),
  return_condition: mysqlEnum("return_condition", RETURN_CONDITIONS),
  damaged_quantity: int("damaged_quantity", { unsigned: true })
    .notNull()
    .default(0),
  condition_notes: text("condition_notes"),
});

// 12. sync_audit_logs (canonical 6 columns per AGENTS.md and Figure 3.8 ERD)
export const syncAuditLogs = mysqlTable("sync_audit_logs", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  admin_id: int("admin_id", { unsigned: true })
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  client_mutation_id: char("client_mutation_id", { length: 36 })
    .notNull()
    .unique(),
  action_type: varchar("action_type", { length: 50 }).notNull(),
  processed_at: datetime("processed_at", { mode: "date" })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  sync_status: mysqlEnum("sync_status", SYNC_STATUSES)
    .notNull()
    .default("Synced"),
});

// 13. notifications
export const notifications = mysqlTable(
  "notifications",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    user_id: int("user_id", { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reservation_id: int("reservation_id", { unsigned: true }).references(
      () => reservations.id,
      { onDelete: "set null" }
    ),
    notification_type: varchar("notification_type", { length: 50 }).notNull(),
    channel: mysqlEnum("channel", NOTIFICATION_CHANNELS)
      .notNull()
      .default("Both"),
    message: text("message").notNull(),
    is_read: boolean("is_read").notNull().default(false),
    created_at: datetime("created_at", { mode: "date" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("idx_notifications_user_read").on(t.user_id, t.is_read)]
);

// 14. push_subscriptions
export const pushSubscriptions = mysqlTable(
  "push_subscriptions",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    user_id: int("user_id", { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: varchar("endpoint", { length: 512 }).notNull().unique(),
    p256dh: varchar("p256dh", { length: 255 }).notNull(),
    auth: varchar("auth", { length: 255 }).notNull(),
    user_agent: varchar("user_agent", { length: 255 }),
    created_at: datetime("created_at", { mode: "date" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updated_at: datetime("updated_at", { mode: "date" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("idx_push_subscriptions_user").on(t.user_id)]
);

// 15. password_reset_tokens
export const passwordResetTokens = mysqlTable(
  "password_reset_tokens",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    user_id: int("user_id", { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token_hash: char("token_hash", { length: 64 }).notNull().unique(),
    expires_at: datetime("expires_at", { mode: "date" }).notNull(),
    used_at: datetime("used_at", { mode: "date" }),
    created_at: datetime("created_at", { mode: "date" })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("idx_password_reset_user_expires").on(t.user_id, t.expires_at)]
);

// Drizzle ORM Relational Definitions
export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  role: one(roles, {
    fields: [users.role_id],
    references: [roles.id],
  }),
  requestedReservations: many(reservations, {
    relationName: "reservation_requester",
  }),
  instructorReservations: many(reservations, {
    relationName: "reservation_instructor",
  }),
  approvedReservations: many(reservations, {
    relationName: "reservation_approver",
  }),
  declinedReservations: many(reservations, {
    relationName: "reservation_decliner",
  }),
  borrowings: many(borrowingTransactions, {
    relationName: "borrowing_borrower",
  }),
  processedBorrowings: many(borrowingTransactions, {
    relationName: "borrowing_processor",
  }),
  syncAuditLogs: many(syncAuditLogs),
  notifications: many(notifications),
  pushSubscriptions: many(pushSubscriptions),
  passwordResetTokens: many(passwordResetTokens),
}));

export const academicTermsRelations = relations(academicTerms, ({ many }) => ({
  reservations: many(reservations),
}));

export const clinicalProceduresRelations = relations(
  clinicalProcedures,
  ({ many }) => ({
    procedureEquipment: many(procedureEquipment),
    reservations: many(reservations),
    borrowingTransactions: many(borrowingTransactions),
  })
);

export const inventoryItemsRelations = relations(
  inventoryItems,
  ({ many }) => ({
    procedureEquipment: many(procedureEquipment),
    reservationItems: many(reservationItems),
    borrowingItems: many(borrowingItems),
  })
);

export const procedureEquipmentRelations = relations(
  procedureEquipment,
  ({ one }) => ({
    procedure: one(clinicalProcedures, {
      fields: [procedureEquipment.procedure_id],
      references: [clinicalProcedures.id],
    }),
    item: one(inventoryItems, {
      fields: [procedureEquipment.item_id],
      references: [inventoryItems.id],
    }),
  })
);

export const reservationsRelations = relations(
  reservations,
  ({ one, many }) => ({
    requester: one(users, {
      fields: [reservations.requester_id],
      references: [users.id],
      relationName: "reservation_requester",
    }),
    instructor: one(users, {
      fields: [reservations.instructor_id],
      references: [users.id],
      relationName: "reservation_instructor",
    }),
    approvedBy: one(users, {
      fields: [reservations.approved_by_id],
      references: [users.id],
      relationName: "reservation_approver",
    }),
    declinedBy: one(users, {
      fields: [reservations.declined_by_id],
      references: [users.id],
      relationName: "reservation_decliner",
    }),
    term: one(academicTerms, {
      fields: [reservations.term_id],
      references: [academicTerms.id],
    }),
    procedure: one(clinicalProcedures, {
      fields: [reservations.procedure_id],
      references: [clinicalProcedures.id],
    }),
    items: many(reservationItems),
    borrowingTransactions: many(borrowingTransactions),
    notifications: many(notifications),
  })
);

export const reservationItemsRelations = relations(
  reservationItems,
  ({ one }) => ({
    reservation: one(reservations, {
      fields: [reservationItems.reservation_id],
      references: [reservations.id],
    }),
    item: one(inventoryItems, {
      fields: [reservationItems.item_id],
      references: [inventoryItems.id],
    }),
  })
);

export const walkInBorrowersRelations = relations(
  walkInBorrowers,
  ({ many }) => ({
    borrowingTransactions: many(borrowingTransactions),
  })
);

export const borrowingTransactionsRelations = relations(
  borrowingTransactions,
  ({ one, many }) => ({
    reservation: one(reservations, {
      fields: [borrowingTransactions.reservation_id],
      references: [reservations.id],
    }),
    borrower: one(users, {
      fields: [borrowingTransactions.borrower_id],
      references: [users.id],
      relationName: "borrowing_borrower",
    }),
    walkInBorrower: one(walkInBorrowers, {
      fields: [borrowingTransactions.walk_in_borrower_id],
      references: [walkInBorrowers.id],
    }),
    processedBy: one(users, {
      fields: [borrowingTransactions.processed_by_id],
      references: [users.id],
      relationName: "borrowing_processor",
    }),
    procedure: one(clinicalProcedures, {
      fields: [borrowingTransactions.procedure_id],
      references: [clinicalProcedures.id],
    }),
    items: many(borrowingItems),
  })
);

export const borrowingItemsRelations = relations(borrowingItems, ({ one }) => ({
  borrowing: one(borrowingTransactions, {
    fields: [borrowingItems.borrowing_id],
    references: [borrowingTransactions.id],
  }),
  item: one(inventoryItems, {
    fields: [borrowingItems.item_id],
    references: [inventoryItems.id],
  }),
}));

export const syncAuditLogsRelations = relations(syncAuditLogs, ({ one }) => ({
  admin: one(users, {
    fields: [syncAuditLogs.admin_id],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.user_id],
    references: [users.id],
  }),
  reservation: one(reservations, {
    fields: [notifications.reservation_id],
    references: [reservations.id],
  }),
}));

export const pushSubscriptionsRelations = relations(
  pushSubscriptions,
  ({ one }) => ({
    user: one(users, {
      fields: [pushSubscriptions.user_id],
      references: [users.id],
    }),
  })
);

export const passwordResetTokensRelations = relations(
  passwordResetTokens,
  ({ one }) => ({
    user: one(users, {
      fields: [passwordResetTokens.user_id],
      references: [users.id],
    }),
  })
);

// Inferred TypeScript Types
export type Role = typeof roles.$inferSelect;
export type NewRole = typeof roles.$inferInsert;

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type AcademicTerm = typeof academicTerms.$inferSelect;
export type NewAcademicTerm = typeof academicTerms.$inferInsert;

export type ClinicalProcedure = typeof clinicalProcedures.$inferSelect;
export type NewClinicalProcedure = typeof clinicalProcedures.$inferInsert;

export type InventoryItem = typeof inventoryItems.$inferSelect;
export type NewInventoryItem = typeof inventoryItems.$inferInsert;

export type ProcedureEquipment = typeof procedureEquipment.$inferSelect;
export type NewProcedureEquipment = typeof procedureEquipment.$inferInsert;

export type Reservation = typeof reservations.$inferSelect;
export type NewReservation = typeof reservations.$inferInsert;

export type ReservationItem = typeof reservationItems.$inferSelect;
export type NewReservationItem = typeof reservationItems.$inferInsert;

export type WalkInBorrower = typeof walkInBorrowers.$inferSelect;
export type NewWalkInBorrower = typeof walkInBorrowers.$inferInsert;

export type BorrowingTransaction = typeof borrowingTransactions.$inferSelect;
export type NewBorrowingTransaction = typeof borrowingTransactions.$inferInsert;

export type BorrowingItem = typeof borrowingItems.$inferSelect;
export type NewBorrowingItem = typeof borrowingItems.$inferInsert;

export type SyncAuditLog = typeof syncAuditLogs.$inferSelect;
export type NewSyncAuditLog = typeof syncAuditLogs.$inferInsert;

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;

export type PushSubscriptionRecord = typeof pushSubscriptions.$inferSelect;
export type NewPushSubscriptionRecord = typeof pushSubscriptions.$inferInsert;

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type NewPasswordResetToken = typeof passwordResetTokens.$inferInsert;
