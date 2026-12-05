CREATE TABLE `identifier_blocks` (
	`kind` enum('EMAIL','USERNAME') NOT NULL,
	`value_hmac` char(64) NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `pk_identifier_blocks` PRIMARY KEY(`kind`,`value_hmac`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `username` varchar(50);--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `email` varchar(100);--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `password_hash` varchar(255);--> statement-breakpoint
ALTER TABLE `users` ADD `withdrawn_at` datetime;--> statement-breakpoint
CREATE INDEX `idx_identifier_blocks_expires` ON `identifier_blocks` (`expires_at`);--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `chk_users_state` CHECK ((status = 'WITHDRAWN' AND withdrawn_at IS NOT NULL AND username IS NULL AND email IS NULL AND password_hash IS NULL)
        OR (status <> 'WITHDRAWN' AND withdrawn_at IS NULL AND username IS NOT NULL AND email IS NOT NULL AND password_hash IS NOT NULL));