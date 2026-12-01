-- US-48 full-text index (development: SQLite FTS5).
-- The trigram tokenizer indexes every 3-character sequence, so Japanese
-- text is searchable by any substring without word boundaries (AC-48.06).
-- Holds published articles only: rows are added after publish and deleted
-- in the same transaction as unpublish / delete. Only plain text extracted
-- from sanitized HTML is stored. Never exposed except through searchContent().
CREATE VIRTUAL TABLE IF NOT EXISTS `articles_fts` USING fts5(
  `article_id` UNINDEXED,
  `title`,
  `body`,
  tokenize = 'trigram'
);
