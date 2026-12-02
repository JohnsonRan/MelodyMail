ALTER TABLE `messages` ADD `fts_rowid` integer;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `messages_address_folder_received` ON `messages` (`address_id`,`trashed`,`archived`,`spam`,"received_at" DESC,"id" DESC);--> statement-breakpoint
-- Written by hand from here: drizzle-kit describes no data backfill.
-- Backfill fts_rowid from messages_fts in one pass so permanent deletes look up FTS rows by rowid.
UPDATE `messages`
   SET `fts_rowid` = `messages_fts`.`rowid`
  FROM `messages_fts`
 WHERE `messages_fts`.`message_id` = `messages`.`id` AND `messages`.`fts_rowid` IS NULL;
