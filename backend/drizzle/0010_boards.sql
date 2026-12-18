CREATE TABLE `boards` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(30) NOT NULL,
	`name` varchar(50) NOT NULL,
	`description` varchar(200),
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `boards_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_boards_slug` UNIQUE(`slug`)
);
--> statement-breakpoint
INSERT INTO `boards` (`id`, `slug`, `name`, `description`, `sort_order`) VALUES (1, 'free', '자유 게시판', '모든 주제의 글', 0);
--> statement-breakpoint
ALTER TABLE `posts` ADD `board_id` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `posts` ADD CONSTRAINT `fk_posts_board` FOREIGN KEY (`board_id`) REFERENCES `boards`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_posts_board_deleted_id` ON `posts` (`board_id`,`deleted_at`,`id`);