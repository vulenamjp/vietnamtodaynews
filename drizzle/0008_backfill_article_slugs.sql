-- Existing articles get a public id and the new slug format
-- `{category}-{slug_base}-{public_id}` (decision 2026-11-30). The old slug
-- becomes the words part. Development data only at the time of writing;
-- on a database with live URLs a redirect table would be needed first.
UPDATE `articles` SET `public_id` = lower(hex(randomblob(4))) WHERE `public_id` IS NULL;
--> statement-breakpoint
UPDATE `articles` SET `slug_base` = `slug` WHERE `slug_base` IS NULL;
--> statement-breakpoint
UPDATE `articles`
SET `slug` = coalesce((SELECT `c`.`slug` || '-' FROM `categories` `c` WHERE `c`.`id` = `articles`.`category_id`), '')
  || `slug_base` || '-' || `public_id`;
