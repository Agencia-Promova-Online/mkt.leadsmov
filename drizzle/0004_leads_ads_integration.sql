CREATE TABLE `meta_lead_oauth_states` (
  `id` int NOT NULL AUTO_INCREMENT,
  `stateHash` varchar(64) NOT NULL,
  `ownerOpenId` varchar(64) NOT NULL,
  `redirectUri` varchar(512) NOT NULL,
  `expiresAt` timestamp NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `meta_lead_oauth_states_id` PRIMARY KEY(`id`),
  CONSTRAINT `meta_lead_oauth_states_stateHash_unique` UNIQUE(`stateHash`)
);
--> statement-breakpoint
CREATE TABLE `meta_lead_accounts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ownerOpenId` varchar(64) NOT NULL,
  `accountId` varchar(64) NOT NULL,
  `name` varchar(255) NOT NULL,
  `accountStatus` int,
  `currency` varchar(8),
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `meta_lead_accounts_id` PRIMARY KEY(`id`),
  CONSTRAINT `meta_lead_accounts_owner_account_unique` UNIQUE(`ownerOpenId`,`accountId`)
);
--> statement-breakpoint
CREATE TABLE `meta_lead_pages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ownerOpenId` varchar(64) NOT NULL,
  `pageId` varchar(64) NOT NULL,
  `name` varchar(255) NOT NULL,
  `encryptedAccessToken` text NOT NULL,
  `tokenLast4` varchar(8) NOT NULL,
  `tasks` text,
  `webhookSubscribed` boolean NOT NULL DEFAULT false,
  `lastError` text,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `meta_lead_pages_id` PRIMARY KEY(`id`),
  CONSTRAINT `meta_lead_pages_owner_page_unique` UNIQUE(`ownerOpenId`,`pageId`)
);
--> statement-breakpoint
CREATE TABLE `meta_lead_forms` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ownerOpenId` varchar(64) NOT NULL,
  `pageId` varchar(64) NOT NULL,
  `formId` varchar(64) NOT NULL,
  `name` varchar(255) NOT NULL,
  `status` varchar(32),
  `fields` text,
  `lastSyncedAt` timestamp,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `meta_lead_forms_id` PRIMARY KEY(`id`),
  CONSTRAINT `meta_lead_forms_owner_form_unique` UNIQUE(`ownerOpenId`,`formId`)
);
--> statement-breakpoint
CREATE TABLE `meta_leads` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ownerOpenId` varchar(64) NOT NULL,
  `metaLeadId` varchar(128) NOT NULL,
  `pageId` varchar(64) NOT NULL,
  `formId` varchar(64) NOT NULL,
  `adId` varchar(64),
  `adgroupId` varchar(64),
  `encryptedFieldData` text NOT NULL,
  `metaCreatedAt` timestamp NOT NULL,
  `receivedAt` timestamp NOT NULL DEFAULT (now()),
  `status` enum('new','contacted','qualified','converted','lost') NOT NULL DEFAULT 'new',
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `meta_leads_id` PRIMARY KEY(`id`),
  CONSTRAINT `meta_leads_owner_meta_lead_unique` UNIQUE(`ownerOpenId`,`metaLeadId`)
);
--> statement-breakpoint
CREATE TABLE `meta_lead_events` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ownerOpenId` varchar(64) NOT NULL,
  `leadId` int NOT NULL,
  `eventType` enum('received','opened','status_changed','conversion') NOT NULL,
  `details` text,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `meta_lead_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `meta_lead_custom_fields` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ownerOpenId` varchar(64) NOT NULL,
  `label` varchar(120) NOT NULL,
  `fieldKey` varchar(120) NOT NULL,
  `fieldType` enum('text','email','phone','date','number') NOT NULL DEFAULT 'text',
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `meta_lead_custom_fields_id` PRIMARY KEY(`id`),
  CONSTRAINT `meta_lead_custom_fields_owner_key_unique` UNIQUE(`ownerOpenId`,`fieldKey`)
);
--> statement-breakpoint
CREATE TABLE `meta_lead_field_mappings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ownerOpenId` varchar(64) NOT NULL,
  `formId` varchar(64) NOT NULL,
  `metaFieldKey` varchar(120) NOT NULL,
  `customFieldId` int,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `meta_lead_field_mappings_id` PRIMARY KEY(`id`),
  CONSTRAINT `meta_lead_field_mapping_unique` UNIQUE(`ownerOpenId`,`formId`,`metaFieldKey`)
);
--> statement-breakpoint
CREATE TABLE `meta_lead_settings` (
  `id` int NOT NULL,
  `encryptedVerifyToken` text,
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `meta_lead_settings_id` PRIMARY KEY(`id`)
);
