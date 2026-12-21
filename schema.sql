CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  buyer TEXT NOT NULL,
  phone TEXT NOT NULL,
  notes TEXT NOT NULL,
  product TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  destination TEXT,
  address TEXT,
  shipping_fee INTEGER,
  delivery_point TEXT,
  status TEXT NOT NULL DEFAULT 'created',
  payment_id TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS orders_by_date ON orders(created_at);
