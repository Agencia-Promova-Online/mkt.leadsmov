CREATE TYPE "public"."lead_event_type" AS ENUM('received', 'opened', 'status_changed', 'conversion');--> statement-breakpoint
CREATE TYPE "public"."lead_field_type" AS ENUM('text', 'email', 'phone', 'date', 'number');--> statement-breakpoint
CREATE TYPE "public"."lead_status" AS ENUM('new', 'contacted', 'qualified', 'converted', 'lost');--> statement-breakpoint
CREATE TYPE "public"."share_link_period" AS ENUM('last_7d', 'last_30d', 'last_90d', 'this_month', 'custom');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TABLE "meta_api_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"encryptedAccessToken" text,
	"appId" varchar(64),
	"encryptedAppSecret" text,
	"tokenLast4" varchar(8),
	"updatedByOpenId" varchar(64),
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_lead_accounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"ownerOpenId" varchar(64) NOT NULL,
	"accountId" varchar(64) NOT NULL,
	"name" varchar(255) NOT NULL,
	"accountStatus" integer,
	"currency" varchar(8),
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_lead_custom_fields" (
	"id" serial PRIMARY KEY NOT NULL,
	"ownerOpenId" varchar(64) NOT NULL,
	"label" varchar(120) NOT NULL,
	"fieldKey" varchar(120) NOT NULL,
	"fieldType" "lead_field_type" DEFAULT 'text' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_lead_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"ownerOpenId" varchar(64) NOT NULL,
	"leadId" integer NOT NULL,
	"eventType" "lead_event_type" NOT NULL,
	"details" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_lead_field_mappings" (
	"id" serial PRIMARY KEY NOT NULL,
	"ownerOpenId" varchar(64) NOT NULL,
	"formId" varchar(64) NOT NULL,
	"metaFieldKey" varchar(120) NOT NULL,
	"customFieldId" integer,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_lead_forms" (
	"id" serial PRIMARY KEY NOT NULL,
	"ownerOpenId" varchar(64) NOT NULL,
	"pageId" varchar(64) NOT NULL,
	"formId" varchar(64) NOT NULL,
	"name" varchar(255) NOT NULL,
	"status" varchar(32),
	"fields" text,
	"lastSyncedAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_lead_pages" (
	"id" serial PRIMARY KEY NOT NULL,
	"ownerOpenId" varchar(64) NOT NULL,
	"pageId" varchar(64) NOT NULL,
	"name" varchar(255) NOT NULL,
	"encryptedAccessToken" text NOT NULL,
	"tokenLast4" varchar(8) NOT NULL,
	"tasks" text,
	"webhookSubscribed" boolean DEFAULT false NOT NULL,
	"lastError" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_lead_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"encryptedVerifyToken" text,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_lead_oauth_states" (
	"id" serial PRIMARY KEY NOT NULL,
	"stateHash" varchar(64) NOT NULL,
	"ownerOpenId" varchar(64) NOT NULL,
	"redirectUri" varchar(512) NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meta_lead_oauth_states_stateHash_unique" UNIQUE("stateHash")
);
--> statement-breakpoint
CREATE TABLE "meta_leads" (
	"id" serial PRIMARY KEY NOT NULL,
	"ownerOpenId" varchar(64) NOT NULL,
	"metaLeadId" varchar(128) NOT NULL,
	"pageId" varchar(64) NOT NULL,
	"formId" varchar(64) NOT NULL,
	"adId" varchar(64),
	"adgroupId" varchar(64),
	"encryptedFieldData" text NOT NULL,
	"metaCreatedAt" timestamp with time zone NOT NULL,
	"receivedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "lead_status" DEFAULT 'new' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "share_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"token" varchar(96) NOT NULL,
	"name" varchar(160) NOT NULL,
	"accountIds" text NOT NULL,
	"period" "share_link_period" DEFAULT 'last_30d' NOT NULL,
	"customSince" varchar(10),
	"customUntil" varchar(10),
	"settings" text NOT NULL,
	"createdByOpenId" varchar(64) NOT NULL,
	"expiresAt" timestamp with time zone,
	"revokedAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"lastViewedAt" timestamp with time zone,
	CONSTRAINT "share_links_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"openId" varchar(64) NOT NULL,
	"authUserId" uuid,
	"name" text,
	"email" varchar(320),
	"loginMethod" varchar(64),
	"role" "user_role" DEFAULT 'user' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"lastSignedIn" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_openId_unique" UNIQUE("openId"),
	CONSTRAINT "users_authUserId_unique" UNIQUE("authUserId")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "meta_lead_accounts_owner_account_unique" ON "meta_lead_accounts" USING btree ("ownerOpenId","accountId");--> statement-breakpoint
CREATE UNIQUE INDEX "meta_lead_custom_fields_owner_key_unique" ON "meta_lead_custom_fields" USING btree ("ownerOpenId","fieldKey");--> statement-breakpoint
CREATE UNIQUE INDEX "meta_lead_field_mapping_unique" ON "meta_lead_field_mappings" USING btree ("ownerOpenId","formId","metaFieldKey");--> statement-breakpoint
CREATE UNIQUE INDEX "meta_lead_forms_owner_form_unique" ON "meta_lead_forms" USING btree ("ownerOpenId","formId");--> statement-breakpoint
CREATE UNIQUE INDEX "meta_lead_pages_owner_page_unique" ON "meta_lead_pages" USING btree ("ownerOpenId","pageId");--> statement-breakpoint
CREATE UNIQUE INDEX "meta_leads_owner_meta_lead_unique" ON "meta_leads" USING btree ("ownerOpenId","metaLeadId");