CREATE TABLE `exchange_rates` (
	`pair` text PRIMARY KEY NOT NULL,
	`rate` real NOT NULL,
	`previous_rate` real,
	`rate_date` text NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `job_state` (
	`name` text PRIMARY KEY NOT NULL,
	`last_attempt_at` integer NOT NULL,
	`last_error` text
);
