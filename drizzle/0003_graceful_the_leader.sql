CREATE TABLE `meta_api_settings` (
	`id` int NOT NULL,
	`encryptedAccessToken` text,
	`tokenLast4` varchar(8),
	`updatedByOpenId` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `meta_api_settings_id` PRIMARY KEY(`id`)
);
