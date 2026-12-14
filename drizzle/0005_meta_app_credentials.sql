ALTER TABLE `meta_api_settings`
  ADD COLUMN `appId` varchar(64) NULL,
  ADD COLUMN `encryptedAppSecret` text NULL;
