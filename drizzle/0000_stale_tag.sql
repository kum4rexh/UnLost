CREATE TABLE `reports` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`place` text NOT NULL,
	`kind` text NOT NULL,
	`date` text NOT NULL,
	`details` text NOT NULL,
	`email` text NOT NULL,
	`photo` text NOT NULL,
	`created` integer NOT NULL
);
