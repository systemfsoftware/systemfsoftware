CREATE TABLE `behaviours` (
	`n` integer PRIMARY KEY,
	`order_id` text NOT NULL,
	`kind` text NOT NULL,
	`how` text NOT NULL,
	`wait` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `charges` (
	`n` integer PRIMARY KEY,
	`key` text NOT NULL UNIQUE,
	`order_id` text NOT NULL,
	`amount` integer NOT NULL,
	`taken` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `refunds` (
	`key` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`amount` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `requests` (
	`n` integer PRIMARY KEY,
	`order_id` text NOT NULL,
	`key` text NOT NULL,
	`kind` text NOT NULL,
	`how` text NOT NULL,
	`ended` integer DEFAULT false NOT NULL
);
