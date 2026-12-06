ALTER TABLE `users` RENAME COLUMN `password` TO `password_hash`;--> statement-breakpoint
ALTER TABLE `users` ADD `role` enum('USER','ADMIN') NOT NULL DEFAULT 'USER';--> statement-breakpoint
ALTER TABLE `users` ADD `status` enum('ACTIVE','SUSPENDED','WITHDRAWN') NOT NULL DEFAULT 'ACTIVE';--> statement-breakpoint
ALTER TABLE `users` ADD `token_version` int NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE `users` ADD `suspended_at` datetime;--> statement-breakpoint
ALTER TABLE `users` ADD `suspended_until` datetime;--> statement-breakpoint
ALTER TABLE `users` ADD `suspend_reason` varchar(500);--> statement-breakpoint
ALTER TABLE `users` ADD `suspended_by` int;--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` char(64) NOT NULL,
	`user_id` int NOT NULL,
	`token_version` int NOT NULL,
	`csrf_token` char(64) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`expires_at` datetime NOT NULL,
	CONSTRAINT `sessions_token_hash` PRIMARY KEY(`token_hash`)
);
--> statement-breakpoint
ALTER TABLE `posts` ADD `user_id` int;--> statement-breakpoint
ALTER TABLE `comments` ADD `user_id` int;--> statement-breakpoint
CREATE INDEX `idx_posts_user_id` ON `posts` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_comments_user_id` ON `comments` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_sessions_user_id` ON `sessions` (`user_id`);--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `fk_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;
