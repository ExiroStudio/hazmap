ALTER TABLE `attachments` ADD `kind` text DEFAULT 'foto' NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `duration_sec` integer;--> statement-breakpoint
ALTER TABLE `reports` ADD `public_code` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `reporter_role` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `reporter_contact` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `reporter_identity_confirmed` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `reports` ADD `qr_origin` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `reports` ADD `transcript` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `ai_status` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `needs_manual_review` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `reports` ADD `credibility_score` integer;--> statement-breakpoint
ALTER TABLE `reports` ADD `credibility_factors` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `verification_status` text DEFAULT 'belum_diverifikasi' NOT NULL;--> statement-breakpoint
ALTER TABLE `reports` ADD `verification_note` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `verified_by_user_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `reports` ADD `verified_at` integer;--> statement-breakpoint
ALTER TABLE `reports` ADD `duplicate_group_id` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `audio_sha256` text;--> statement-breakpoint
CREATE UNIQUE INDEX `reports_public_code_unique` ON `reports` (`public_code`);