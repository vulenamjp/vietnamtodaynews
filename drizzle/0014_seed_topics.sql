-- US-61: turn the free-text topics already used by articles and open
-- revisions into the managed list of their category, so nothing is lost
-- when free text stops being accepted (ASM-07).
INSERT INTO `topics` (`id`, `category_id`, `name`, `position`, `hidden`)
SELECT 'top-' || lower(hex(randomblob(4))), `category_id`, `topic`,
       row_number() OVER (PARTITION BY `category_id` ORDER BY `topic`), 0
FROM (
  SELECT DISTINCT `category_id`, trim(`topic`) AS `topic` FROM `articles`
  WHERE `category_id` IS NOT NULL AND `topic` IS NOT NULL AND trim(`topic`) <> ''
  UNION
  SELECT DISTINCT `category_id`, trim(`topic`) FROM `article_revisions`
  WHERE `category_id` IS NOT NULL AND `topic` IS NOT NULL AND trim(`topic`) <> ''
);
