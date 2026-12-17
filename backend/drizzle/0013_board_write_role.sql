ALTER TABLE `boards` ADD `write_role` enum('ANY','MEMBER','ADMIN') DEFAULT 'ANY' NOT NULL;--> statement-breakpoint
INSERT INTO `boards` (`id`, `slug`, `name`, `description`, `sort_order`, `write_role`) VALUES (2, 'notice', '공지', '관리자만 글을 쓸 수 있습니다.', -1, 'ADMIN');
