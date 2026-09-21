ALTER TABLE `share_links` MODIFY COLUMN `period` enum('last_7d','last_30d','last_90d','this_month','custom') NOT NULL DEFAULT 'last_30d';--> statement-breakpoint
ALTER TABLE `share_links` ADD `customSince` varchar(10);--> statement-breakpoint
ALTER TABLE `share_links` ADD `customUntil` varchar(10);