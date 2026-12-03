-- SW4G migration 0002: operational integrity and auditability.
-- Additive only: does not rename or remove existing tables or columns.
-- Apply only after a verified D1 backup and staging validation.

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_ref TEXT NOT NULL REFERENCES orders(order_ref) ON DELETE RESTRICT,
  event_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'invoice_created',
      'pre_checkout_approved',
      'payment_confirmed',
      'delivery_sent',
      'delivery_manual_review',
      'payment_refunded',
      'order_cancelled'
    )
  ),
  amount_stars INTEGER CHECK (amount_stars IS NULL OR amount_stars >= 0),
  currency TEXT NOT NULL DEFAULT 'XTR' CHECK (currency = 'XTR'),
  payload_json TEXT CHECK (payload_json IS NULL OR json_valid(payload_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_order_events_order_created
  ON order_events(order_ref, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_order_events_type_created
  ON order_events(event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL CHECK (length(action) BETWEEN 1 AND 100),
  entity_type TEXT NOT NULL CHECK (length(entity_type) BETWEEN 1 AND 60),
  entity_id TEXT,
  metadata_json TEXT CHECK (metadata_json IS NULL OR json_valid(metadata_json)),
  request_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_actor_created
  ON admin_audit_logs(actor_email, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_entity_created
  ON admin_audit_logs(entity_type, entity_id, created_at DESC);

CREATE TABLE IF NOT EXISTS product_price_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  old_price_stars INTEGER NOT NULL CHECK (old_price_stars > 0),
  new_price_stars INTEGER NOT NULL CHECK (new_price_stars > 0),
  changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_product_price_history_product_changed
  ON product_price_history(product_id, changed_at DESC);

CREATE TRIGGER IF NOT EXISTS trg_products_price_history
AFTER UPDATE OF price_stars ON products
WHEN OLD.price_stars <> NEW.price_stars
BEGIN
  INSERT INTO product_price_history(product_id, old_price_stars, new_price_stars)
  VALUES (OLD.id, OLD.price_stars, NEW.price_stars);
END;
