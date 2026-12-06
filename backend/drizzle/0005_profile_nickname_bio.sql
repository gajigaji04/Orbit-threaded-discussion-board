ALTER TABLE `users` ADD `nickname` varchar(50);--> statement-breakpoint
ALTER TABLE `users` ADD `bio` varchar(300);--> statement-breakpoint
-- 기존 활성 회원의 닉네임은 아이디를 복사해 채운다 (가입 시 복사 규칙과 같음, docs/10 3-9절)
UPDATE `users` SET `nickname` = `username` WHERE `nickname` IS NULL AND `username` IS NOT NULL;
