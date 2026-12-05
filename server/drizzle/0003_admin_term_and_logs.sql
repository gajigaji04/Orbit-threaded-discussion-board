CREATE TABLE `admin_action_logs` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`actor_type` enum('USER','CLI','SYSTEM') NOT NULL DEFAULT 'USER',
	`admin_user_id` int,
	`action` varchar(40) NOT NULL,
	`target_type` varchar(20) NOT NULL,
	`target_id` int NOT NULL,
	`reason` varchar(500) NOT NULL,
	`before_state` json,
	`after_state` json,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `admin_action_logs_id` PRIMARY KEY(`id`),
	CONSTRAINT `chk_logs_actor` CHECK(`admin_action_logs`.`actor_type` <> 'USER' OR `admin_action_logs`.`admin_user_id` IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE `admin_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`type` enum('NOMINATION','RENEWAL') NOT NULL,
	`target_user_id` int NOT NULL,
	`requested_by` int NOT NULL,
	`decided_by` int,
	`status` enum('PENDING','ACCEPTED','REJECTED','APPROVED','CANCELLED','EXPIRED') NOT NULL,
	`reason` varchar(500) NOT NULL,
	`expires_at` datetime NOT NULL,
	`pending_key` varchar(120) GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN CONCAT(type, ':', target_user_id) END) VIRTUAL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`decided_at` datetime,
	CONSTRAINT `admin_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_admin_requests_pending` UNIQUE(`pending_key`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `admin_expires_at` datetime;--> statement-breakpoint
ALTER TABLE `admin_requests` ADD CONSTRAINT `fk_admin_requests_target` FOREIGN KEY (`target_user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `admin_requests` ADD CONSTRAINT `fk_admin_requests_requested_by` FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `admin_requests` ADD CONSTRAINT `fk_admin_requests_decided_by` FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_logs_target` ON `admin_action_logs` (`target_type`,`target_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_logs_admin` ON `admin_action_logs` (`admin_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_logs_created` ON `admin_action_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_admin_requests_target_status` ON `admin_requests` (`target_user_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_admin_requests_status_expires` ON `admin_requests` (`status`,`expires_at`);
--> statement-breakpoint
UPDATE `users` SET `admin_expires_at` = DATE_ADD(NOW(), INTERVAL 6 MONTH) WHERE `role` = 'ADMIN' AND `admin_expires_at` IS NULL;
