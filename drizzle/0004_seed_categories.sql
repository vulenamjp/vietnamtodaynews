-- Reference data: the sections shown in the site navigation.
INSERT OR IGNORE INTO `categories` (`id`, `slug`, `name`) VALUES
  ('cat-economy', 'economy', '経済・金融'),
  ('cat-industry', 'industry', '産業・企業'),
  ('cat-technology', 'technology', 'テクノロジー'),
  ('cat-politics', 'politics', '政治・外交'),
  ('cat-markets', 'markets', 'マーケット'),
  ('cat-opinion', 'opinion', 'オピニオン');
