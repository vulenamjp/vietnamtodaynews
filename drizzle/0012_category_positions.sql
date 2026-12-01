-- Keep the navigation order of the original mock screens (US-60).
UPDATE `categories` SET `position` = CASE `id`
  WHEN 'cat-economy' THEN 1
  WHEN 'cat-industry' THEN 2
  WHEN 'cat-technology' THEN 3
  WHEN 'cat-politics' THEN 4
  WHEN 'cat-markets' THEN 5
  WHEN 'cat-opinion' THEN 6
  ELSE 100
END;
