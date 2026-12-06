ALTER TABLE `comments` ADD `guest_nickname` varchar(50);--> statement-breakpoint
ALTER TABLE `comments` ADD `guest_password_hash` varchar(255);--> statement-breakpoint
ALTER TABLE `comments` ADD `guest_ip_hmac` char(64);--> statement-breakpoint
ALTER TABLE `comments` ADD `guest_ip_masked` varchar(45);--> statement-breakpoint
ALTER TABLE `comments` ADD CONSTRAINT `chk_comments_author` CHECK ((user_id IS NULL OR guest_password_hash IS NULL));