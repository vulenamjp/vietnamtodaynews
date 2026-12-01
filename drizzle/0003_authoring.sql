CREATE TABLE `article_images` (
	`owner_type` text NOT NULL,
	`owner_id` text NOT NULL,
	`article_id` text NOT NULL,
	`image_key` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `article_images_unique_idx` ON `article_images` (`owner_type`,`owner_id`,`image_key`);--> statement-breakpoint
CREATE INDEX `article_images_key_idx` ON `article_images` (`image_key`);--> statement-breakpoint
CREATE TABLE `article_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`status` text DEFAULT 'rev_draft' NOT NULL,
	`title` text NOT NULL,
	`category_id` text,
	`topic` text,
	`sapo` text,
	`cover_image_url` text,
	`cover_image_alt` text,
	`cover_image_caption` text,
	`keywords` text DEFAULT '[]' NOT NULL,
	`reading_time_minutes` integer,
	`content_key` text,
	`scheduled_at` integer,
	`last_rejection_reason` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	`last_editor_id` text,
	`closed_at` integer,
	`close_reason` text,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`last_editor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `article_revisions_one_open_idx` ON `article_revisions` (`article_id`) WHERE closed_at IS NULL;--> statement-breakpoint
CREATE TABLE `content_versions` (
	`key` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`revision_id` text,
	`created_at` integer NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE INDEX `content_versions_article_idx` ON `content_versions` (`article_id`);--> statement-breakpoint
CREATE TABLE `media_assets` (
	`key` text PRIMARY KEY NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`uploaded_by` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `articles` ADD `scheduled_at` integer;--> statement-breakpoint
ALTER TABLE `articles` ADD `last_rejection_reason` text;