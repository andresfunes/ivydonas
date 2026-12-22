CREATE TABLE IF NOT EXISTS challenges (
 id TEXT PRIMARY KEY, digest TEXT NOT NULL, issued INTEGER NOT NULL, attempts INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS devices (
 token TEXT PRIMARY KEY, expires INTEGER NOT NULL, subscription TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS fulfillment (
 id TEXT PRIMARY KEY, stage INTEGER NOT NULL DEFAULT 0 CHECK(stage BETWEEN 0 AND 3)
);
CREATE TABLE IF NOT EXISTS alerts (
 order_id TEXT, target TEXT, due INTEGER DEFAULT 0, attempts INTEGER DEFAULT 0,
 PRIMARY KEY(order_id,target)
);
CREATE INDEX IF NOT EXISTS due_alerts ON alerts(due);
CREATE TRIGGER IF NOT EXISTS paid_alerts AFTER UPDATE OF status ON orders
WHEN NEW.status='approved' AND OLD.status!='approved'
BEGIN
 INSERT OR IGNORE INTO fulfillment(id) VALUES(NEW.id);
 INSERT OR IGNORE INTO alerts(order_id,target) VALUES(NEW.id,'email');
 INSERT OR IGNORE INTO alerts(order_id,target)
 SELECT NEW.id,token FROM devices WHERE expires>unixepoch() AND subscription IS NOT NULL;
END;
