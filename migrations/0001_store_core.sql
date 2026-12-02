CREATE TABLE products (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title_fa TEXT NOT NULL,
  title_en TEXT NOT NULL,
  description_fa TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (category IN ('exclusive','telegram_gifts','software','gaming')),
  price_stars INTEGER NOT NULL CHECK (price_stars > 0),
  image_url TEXT,
  delivery_mode TEXT NOT NULL DEFAULT 'manual' CHECK (delivery_mode IN ('instant','manual')),
  delivery_text TEXT,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (delivery_mode <> 'instant' OR delivery_text IS NOT NULL)
);

CREATE INDEX idx_products_active_sort ON products(is_active, sort_order, created_at DESC);

CREATE TABLE orders (
  id BIGSERIAL PRIMARY KEY,
  order_ref TEXT NOT NULL UNIQUE,
  telegram_user_id TEXT NOT NULL,
  telegram_username TEXT,
  product_id BIGINT NOT NULL REFERENCES products(id),
  amount_stars INTEGER NOT NULL CHECK (amount_stars > 0),
  currency TEXT NOT NULL DEFAULT 'XTR' CHECK (currency = 'XTR'),
  invoice_payload TEXT NOT NULL UNIQUE,
  invoice_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','cancelled','refunded')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending','delivered','manual_review')),
  telegram_payment_charge_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ
);

CREATE INDEX idx_orders_user_created ON orders(telegram_user_id, created_at DESC);
CREATE INDEX idx_orders_status_created ON orders(status, created_at DESC);

CREATE TABLE support_tickets (
  id BIGSERIAL PRIMARY KEY,
  ticket_code TEXT NOT NULL UNIQUE DEFAULT ('SW4G-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))),
  telegram_user_id TEXT NOT NULL,
  telegram_username TEXT,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_support_tickets_user_created ON support_tickets(telegram_user_id, created_at DESC);
CREATE INDEX idx_support_tickets_status_created ON support_tickets(status, created_at DESC);

CREATE TABLE ticket_messages (
  id BIGSERIAL PRIMARY KEY,
  ticket_id BIGINT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer','support')),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ticket_messages_ticket_created ON ticket_messages(ticket_id, created_at);

CREATE TABLE daily_claims (
  id BIGSERIAL PRIMARY KEY,
  telegram_user_id TEXT NOT NULL,
  claim_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reward_code TEXT NOT NULL DEFAULT 'DAILY-CHECKIN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (telegram_user_id, claim_date)
);

CREATE TABLE telegram_updates (
  update_id BIGINT PRIMARY KEY,
  update_type TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);