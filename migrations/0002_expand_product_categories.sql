-- Align the database category constraint with the categories already accepted
-- by api/admin/products.js and exposed by public/admin.html.
-- This is additive and leaves existing products and production deployments untouched
-- until this migration is explicitly applied.

ALTER TABLE products
  DROP CONSTRAINT IF EXISTS products_category_check;

ALTER TABLE products
  ADD CONSTRAINT products_category_check
  CHECK (
    category IN (
      'exclusive',
      'telegram_gifts',
      'telegram_stars',
      'telegram_premium',
      'telegram_services',
      'software',
      'gaming'
    )
  );
