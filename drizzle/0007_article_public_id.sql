ALTER TABLE `articles` ADD `public_id` text;--> statement-breakpoint
ALTER TABLE `articles` ADD `slug_base` text;--> statement-breakpoint
CREATE UNIQUE INDEX `articles_public_id_unique` ON `articles` (`public_id`);