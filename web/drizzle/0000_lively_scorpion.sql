CREATE TABLE `academic_terms` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`school_year` varchar(16) NOT NULL,
	`trimester` tinyint unsigned NOT NULL,
	`start_date` date NOT NULL,
	`end_date` date NOT NULL,
	`is_active` boolean NOT NULL DEFAULT false,
	`reservation_intake_open` boolean NOT NULL DEFAULT true,
	`operating_hours_start` time NOT NULL,
	`operating_hours_end` time NOT NULL,
	CONSTRAINT `academic_terms_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_academic_terms_sy_tri` UNIQUE(`school_year`,`trimester`)
);
--> statement-breakpoint
CREATE TABLE `borrowing_items` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`borrowing_id` int unsigned NOT NULL,
	`item_id` int unsigned NOT NULL,
	`quantity` int unsigned NOT NULL DEFAULT 1,
	`return_condition` enum('Available','Under Calibration','Damaged','Consumed'),
	`damaged_quantity` int unsigned NOT NULL DEFAULT 0,
	`condition_notes` text,
	CONSTRAINT `borrowing_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `borrowing_transactions` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`reservation_id` int unsigned,
	`borrower_id` int unsigned,
	`walk_in_borrower_id` int unsigned,
	`processed_by_id` int unsigned NOT NULL,
	`procedure_id` int unsigned,
	`status` enum('Borrowed','Returned','Overdue','Damaged Hold') NOT NULL DEFAULT 'Borrowed',
	`borrowed_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`due_at` datetime NOT NULL,
	`returned_at` datetime,
	CONSTRAINT `borrowing_transactions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clinical_procedures` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`procedure_name` varchar(150) NOT NULL,
	`description` text NOT NULL,
	`target_year_level` tinyint unsigned NOT NULL,
	`target_trimester` tinyint unsigned NOT NULL,
	CONSTRAINT `clinical_procedures_id` PRIMARY KEY(`id`),
	CONSTRAINT `clinical_procedures_procedure_name_unique` UNIQUE(`procedure_name`)
);
--> statement-breakpoint
CREATE TABLE `inventory_items` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`sku_code` varchar(40) NOT NULL,
	`item_name` varchar(150) NOT NULL,
	`category` varchar(80) NOT NULL,
	`is_disposable` boolean NOT NULL DEFAULT false,
	`total_quantity` int unsigned NOT NULL DEFAULT 0,
	`available_quantity` int unsigned NOT NULL DEFAULT 0,
	`min_stock_threshold` int unsigned NOT NULL DEFAULT 5,
	`condition_status` enum('Available','In Use','Under Calibration','Damaged') NOT NULL DEFAULT 'Available',
	`calibration_due_at` date,
	`image_url` varchar(255),
	CONSTRAINT `inventory_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `inventory_items_sku_code_unique` UNIQUE(`sku_code`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`user_id` int unsigned NOT NULL,
	`reservation_id` int unsigned,
	`notification_type` varchar(50) NOT NULL,
	`channel` enum('In-App','Email','Both') NOT NULL DEFAULT 'Both',
	`message` text NOT NULL,
	`is_read` boolean NOT NULL DEFAULT false,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `procedure_equipment` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`procedure_id` int unsigned NOT NULL,
	`item_id` int unsigned NOT NULL,
	`standard_quantity` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `procedure_equipment_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_procedure_equipment_pair` UNIQUE(`procedure_id`,`item_id`)
);
--> statement-breakpoint
CREATE TABLE `reservation_items` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`reservation_id` int unsigned NOT NULL,
	`item_id` int unsigned NOT NULL,
	`quantity` int unsigned NOT NULL DEFAULT 1,
	CONSTRAINT `reservation_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_reservation_items_pair` UNIQUE(`reservation_id`,`item_id`)
);
--> statement-breakpoint
CREATE TABLE `reservations` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`request_type` enum('Student','Clinical Instructor') NOT NULL,
	`requester_id` int unsigned NOT NULL,
	`instructor_id` int unsigned,
	`approved_by_id` int unsigned,
	`term_id` int unsigned NOT NULL,
	`procedure_id` int unsigned,
	`class_section` varchar(64),
	`status` enum('Pending CI Review','CI Declined','Pending CSR Review','CSR Declined','Approved','Fulfilled','Cancelled') NOT NULL DEFAULT 'Pending CI Review',
	`ci_remarks` text,
	`ci_reviewed_at` datetime,
	`csr_remarks` text,
	`csr_reviewed_at` datetime,
	`reserved_date` date NOT NULL,
	`time_slot` varchar(40) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `reservations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`role_name` enum('CSR Custodian','Clinical Instructor','Nursing Student') NOT NULL,
	CONSTRAINT `roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `roles_role_name_unique` UNIQUE(`role_name`)
);
--> statement-breakpoint
CREATE TABLE `sync_audit_logs` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`admin_id` int unsigned NOT NULL,
	`client_mutation_id` char(36) NOT NULL,
	`action_type` varchar(50) NOT NULL,
	`processed_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`sync_status` enum('Synced','Conflict Flagged','Failed') NOT NULL DEFAULT 'Synced',
	CONSTRAINT `sync_audit_logs_id` PRIMARY KEY(`id`),
	CONSTRAINT `sync_audit_logs_client_mutation_id_unique` UNIQUE(`client_mutation_id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`role_id` int unsigned NOT NULL,
	`id_number` varchar(32) NOT NULL,
	`full_name` varchar(120) NOT NULL,
	`email` varchar(160) NOT NULL,
	`year_level` tinyint unsigned,
	`department` varchar(100),
	`password_hash` varchar(255) NOT NULL,
	`status` enum('Active','Clearance Freeze','Inactive') NOT NULL DEFAULT 'Active',
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_id_number_unique` UNIQUE(`id_number`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `walk_in_borrowers` (
	`id` int unsigned AUTO_INCREMENT NOT NULL,
	`id_number` varchar(32) NOT NULL,
	`full_name` varchar(120) NOT NULL,
	`borrower_type` enum('Faculty','Non-Nursing Student','External Staff') NOT NULL,
	`department` varchar(100) NOT NULL,
	`contact_number` varchar(32) NOT NULL,
	`status` enum('Active','Clearance Freeze') NOT NULL DEFAULT 'Active',
	CONSTRAINT `walk_in_borrowers_id` PRIMARY KEY(`id`),
	CONSTRAINT `walk_in_borrowers_id_number_unique` UNIQUE(`id_number`)
);
--> statement-breakpoint
ALTER TABLE `borrowing_items` ADD CONSTRAINT `borrowing_items_borrowing_id_borrowing_transactions_id_fk` FOREIGN KEY (`borrowing_id`) REFERENCES `borrowing_transactions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `borrowing_items` ADD CONSTRAINT `borrowing_items_item_id_inventory_items_id_fk` FOREIGN KEY (`item_id`) REFERENCES `inventory_items`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `borrowing_transactions` ADD CONSTRAINT `borrowing_transactions_reservation_id_reservations_id_fk` FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `borrowing_transactions` ADD CONSTRAINT `borrowing_transactions_borrower_id_users_id_fk` FOREIGN KEY (`borrower_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `borrowing_transactions` ADD CONSTRAINT `borrowing_transactions_processed_by_id_users_id_fk` FOREIGN KEY (`processed_by_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `borrowing_transactions` ADD CONSTRAINT `fk_bt_walk_in_borrower` FOREIGN KEY (`walk_in_borrower_id`) REFERENCES `walk_in_borrowers`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `borrowing_transactions` ADD CONSTRAINT `fk_bt_procedure` FOREIGN KEY (`procedure_id`) REFERENCES `clinical_procedures`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_reservation_id_reservations_id_fk` FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `procedure_equipment` ADD CONSTRAINT `procedure_equipment_procedure_id_clinical_procedures_id_fk` FOREIGN KEY (`procedure_id`) REFERENCES `clinical_procedures`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `procedure_equipment` ADD CONSTRAINT `procedure_equipment_item_id_inventory_items_id_fk` FOREIGN KEY (`item_id`) REFERENCES `inventory_items`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservation_items` ADD CONSTRAINT `reservation_items_reservation_id_reservations_id_fk` FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservation_items` ADD CONSTRAINT `reservation_items_item_id_inventory_items_id_fk` FOREIGN KEY (`item_id`) REFERENCES `inventory_items`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_requester_id_users_id_fk` FOREIGN KEY (`requester_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_instructor_id_users_id_fk` FOREIGN KEY (`instructor_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_approved_by_id_users_id_fk` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_term_id_academic_terms_id_fk` FOREIGN KEY (`term_id`) REFERENCES `academic_terms`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_procedure_id_clinical_procedures_id_fk` FOREIGN KEY (`procedure_id`) REFERENCES `clinical_procedures`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sync_audit_logs` ADD CONSTRAINT `sync_audit_logs_admin_id_users_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_role_id_roles_id_fk` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_borrowing_status_due` ON `borrowing_transactions` (`status`,`due_at`);--> statement-breakpoint
CREATE INDEX `idx_procedures_year_trimester` ON `clinical_procedures` (`target_year_level`,`target_trimester`);--> statement-breakpoint
CREATE INDEX `idx_inventory_category_status` ON `inventory_items` (`category`,`condition_status`);--> statement-breakpoint
CREATE INDEX `idx_notifications_user_read` ON `notifications` (`user_id`,`is_read`);--> statement-breakpoint
CREATE INDEX `idx_reservations_status_date` ON `reservations` (`status`,`reserved_date`);--> statement-breakpoint
CREATE INDEX `idx_reservations_instructor_status` ON `reservations` (`instructor_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_users_role_status` ON `users` (`role_id`,`status`);