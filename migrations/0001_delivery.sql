-- Solo para bases existentes que todavía no tienen los datos de entrega.
ALTER TABLE orders ADD COLUMN destination TEXT;
ALTER TABLE orders ADD COLUMN address TEXT;
ALTER TABLE orders ADD COLUMN shipping_fee INTEGER;
ALTER TABLE orders ADD COLUMN delivery_point TEXT;
