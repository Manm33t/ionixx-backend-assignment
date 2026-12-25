BEGIN;
CREATE TABLE holidays (
  holiday_date date PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) > 0)
);

CREATE TABLE orders (
  id uuid PRIMARY KEY,
  sequence_no bigint GENERATED ALWAYS AS IDENTITY,
  user_id text NOT NULL,
  side text NOT NULL CHECK (side IN ('BUY','SELL')),
  amount numeric NOT NULL CHECK (amount > 0 AND scale(amount) <= 2),
  created_at timestamptz NOT NULL,
  execute_at timestamptz NOT NULL CHECK (execute_at >= created_at),
  quantity_precision smallint NOT NULL CHECK (quantity_precision BETWEEN 0 AND 12),
  unallocated_amount numeric NOT NULL CHECK (unallocated_amount BETWEEN 0 AND amount),
  idempotency_key text,
  fingerprint text,
  CHECK ((idempotency_key IS NULL) = (fingerprint IS NULL)),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX orders_history ON orders(user_id,sequence_no DESC);

CREATE TABLE order_lines (
  order_id uuid NOT NULL REFERENCES orders(id),
  position int NOT NULL CHECK (position >= 0),
  symbol text NOT NULL,
  weight_percent numeric NOT NULL CHECK (weight_percent > 0 AND weight_percent <= 100),
  price numeric NOT NULL CHECK (price > 0),
  target_amount numeric NOT NULL CHECK (target_amount >= 0),
  quantity numeric NOT NULL CHECK (quantity >= 0),
  value numeric NOT NULL CHECK (value = quantity * price AND value <= target_amount),
  PRIMARY KEY(order_id,position),
  UNIQUE(order_id,symbol)
);
COMMIT;
