ALTER TABLE `reservations` MODIFY COLUMN `status` enum('Pending CI Review','CI Declined','Pending CSR Review','CSR Declined','Appealed','Approved','Fulfilled','Cancelled') NOT NULL DEFAULT 'Pending CI Review';--> statement-breakpoint
ALTER TABLE `reservations` ADD `decline_reason` varchar(64);--> statement-breakpoint
ALTER TABLE `reservations` ADD `decline_context` text;--> statement-breakpoint
ALTER TABLE `reservations` ADD `declined_by_id` int unsigned;--> statement-breakpoint
ALTER TABLE `reservations` ADD `declined_by_role` enum('Clinical Instructor','CSR Custodian');--> statement-breakpoint
ALTER TABLE `reservations` ADD `appeal_message` text;--> statement-breakpoint
ALTER TABLE `reservations` ADD `appealed_at` datetime;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_declined_by_id_users_id_fk` FOREIGN KEY (`declined_by_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;