ALTER TABLE `comments` ADD `deleted_at` datetime;--> statement-breakpoint
ALTER TABLE `posts` ADD `deleted_at` datetime;--> statement-breakpoint
CREATE INDEX `idx_posts_deleted_at_id` ON `posts` (`deleted_at`,`id`);