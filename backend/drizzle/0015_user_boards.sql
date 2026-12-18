ALTER TABLE `boards` ADD `creator_user_id` int;--> statement-breakpoint
ALTER TABLE `boards` ADD `guest_nickname` varchar(50);--> statement-breakpoint
ALTER TABLE `boards` ADD `guest_ip_hmac` char(64);--> statement-breakpoint
ALTER TABLE `boards` ADD `guest_ip_masked` varchar(45);