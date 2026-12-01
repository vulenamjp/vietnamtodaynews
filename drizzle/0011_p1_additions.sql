CREATE TABLE `plan_notifications` (
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`expires_on` text NOT NULL,
	`sent_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_notifications_once_idx` ON `plan_notifications` (`user_id`,`kind`,`expires_on`);--> statement-breakpoint
ALTER TABLE `categories` ADD `position` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `categories` ADD `hidden` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `categories` ADD `updated_at` integer;--> statement-breakpoint
ALTER TABLE `email_tokens` ADD `payload` text;