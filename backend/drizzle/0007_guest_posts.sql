ALTER TABLE `posts` ADD `guest_nickname` varchar(50);--> statement-breakpoint
ALTER TABLE `posts` ADD `guest_password_hash` varchar(255);--> statement-breakpoint
ALTER TABLE `posts` ADD `guest_ip_hmac` char(64);--> statement-breakpoint
ALTER TABLE `posts` ADD CONSTRAINT `chk_posts_author` CHECK ((user_id IS NULL OR guest_password_hash IS NULL));