CREATE TABLE `orders` (
	`n` integer PRIMARY KEY,
	`id` text NOT NULL UNIQUE,
	`seat` integer NOT NULL,
	`hold_ends` integer NOT NULL,
	`version` integer,
	`claimed_by` integer,
	`claimed_until` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `cancellations` (`order_id` text PRIMARY KEY NOT NULL);
--> statement-breakpoint
CREATE TABLE `notices` (`order_id` text PRIMARY KEY NOT NULL);
--> statement-breakpoint
CREATE TABLE `tickets` (`order_id` text PRIMARY KEY NOT NULL);
--> statement-breakpoint
CREATE TABLE `told` (
	`n` integer PRIMARY KEY,
	`order_id` text NOT NULL,
	`outcome` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `steps` (
	`id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`body` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`n` integer PRIMARY KEY,
	`order_id` text NOT NULL,
	`pid` integer NOT NULL,
	`version` integer NOT NULL,
	`ended` text
);
