CREATE TABLE `unlock_windows` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`follows_schedule` integer DEFAULT false NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_by` text,
	`updated_at` integer,
	`cancelled_at` integer,
	`cancelled_by` text,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `unlock_windows_one_active_idx` ON `unlock_windows` (`article_id`) WHERE cancelled_at IS NULL;--> statement-breakpoint
ALTER TABLE `article_revisions` ADD `scheduled_by` text;--> statement-breakpoint
ALTER TABLE `article_revisions` ADD `submitted_at` integer;--> statement-breakpoint
ALTER TABLE `article_revisions` ADD `approved_by` text;--> statement-breakpoint
ALTER TABLE `article_revisions` ADD `approved_at` integer;--> statement-breakpoint
ALTER TABLE `articles` ADD `scheduled_by` text;--> statement-breakpoint
ALTER TABLE `articles` ADD `submitted_at` integer;--> statement-breakpoint
ALTER TABLE `articles` ADD `approved_by` text;--> statement-breakpoint
ALTER TABLE `articles` ADD `approved_at` integer;--> statement-breakpoint
ALTER TABLE `articles` ADD `published_by` text;--> statement-breakpoint
ALTER TABLE `articles` ADD `last_unpublish_reason` text;