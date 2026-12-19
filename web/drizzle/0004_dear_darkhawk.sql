ALTER TABLE `reservations` MODIFY COLUMN `status` enum('Pending CI Review','CI Declined','Pending CSR Review','CSR Declined','Appealed','Approved','Fulfilled','Cancelled','Expired') NOT NULL DEFAULT 'Pending CI Review';--> statement-breakpoint
ALTER TABLE `reservations` ADD `return_time` varchar(16);--> statement-breakpoint
ALTER TABLE `reservations` ADD `request_notes` text;