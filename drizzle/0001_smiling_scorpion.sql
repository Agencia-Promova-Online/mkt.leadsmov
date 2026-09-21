CREATE TABLE `share_links` (
	`id` int AUTO_INCREMENT NOT NULL,
	`token` varchar(96) NOT NULL,
	`name` varchar(160) NOT NULL,
	`accountIds` text NOT NULL,
	`period` enum('last_7d','last_30d','last_90d','this_month') NOT NULL DEFAULT 'last_30d',
	`settings` text NOT NULL,
	`createdByOpenId` varchar(64) NOT NULL,
	`expiresAt` timestamp,
	`revokedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`lastViewedAt` timestamp,
	CONSTRAINT `share_links_id` PRIMARY KEY(`id`),
	CONSTRAINT `share_links_token_unique` UNIQUE(`token`)
);
