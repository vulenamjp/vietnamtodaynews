CREATE TABLE `article_views` (
	`article_id` text NOT NULL,
	`visitor_key` text NOT NULL,
	`hour_bucket` integer NOT NULL,
	`viewed_at` integer NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `article_views_once_per_hour_idx` ON `article_views` (`article_id`,`visitor_key`,`hour_bucket`);--> statement-breakpoint
CREATE INDEX `article_views_viewed_at_idx` ON `article_views` (`viewed_at`);--> statement-breakpoint
CREATE TABLE `search_index_queue` (
	`article_id` text PRIMARY KEY NOT NULL,
	`queued_at` integer NOT NULL
);
