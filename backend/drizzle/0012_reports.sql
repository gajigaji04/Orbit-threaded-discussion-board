CREATE TABLE `reports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`target_type` enum('POST','COMMENT') NOT NULL,
	`target_id` int NOT NULL,
	`reporter_id` int NOT NULL,
	`reason` enum('SPAM','ABUSE','ILLEGAL','OTHER') NOT NULL,
	`detail` varchar(300),
	`status` enum('OPEN','RESOLVED','DISMISSED') NOT NULL DEFAULT 'OPEN',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`resolved_at` datetime,
	`resolved_by` int,
	`resolution_reason` varchar(500),
	CONSTRAINT `reports_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_reports_target_reporter` UNIQUE(`target_type`,`target_id`,`reporter_id`),
	CONSTRAINT `chk_reports_resolution` CHECK((status = 'OPEN' AND resolved_at IS NULL AND resolved_by IS NULL) OR (status <> 'OPEN' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE `reports` ADD CONSTRAINT `fk_reports_reporter` FOREIGN KEY (`reporter_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reports` ADD CONSTRAINT `fk_reports_resolved_by` FOREIGN KEY (`resolved_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_reports_status_id` ON `reports` (`status`,`id`);