BEGIN;
CREATE TABLE roles (name text PRIMARY KEY);
CREATE TABLE permissions (name text PRIMARY KEY);
CREATE TABLE role_permissions (
 role text REFERENCES roles, permission text REFERENCES permissions, PRIMARY KEY(role,permission)
);
INSERT INTO roles VALUES ('admin'),('partner');
INSERT INTO permissions VALUES ('orders:read'),('orders:create'),('holidays:read'),('holidays:write'),('partners:manage');
INSERT INTO role_permissions SELECT 'partner',name FROM permissions WHERE name IN ('orders:read','orders:create','holidays:read');
INSERT INTO role_permissions SELECT 'admin',name FROM permissions WHERE name <> 'orders:create';
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL,
 password_hash text NOT NULL, active boolean NOT NULL DEFAULT true,
 role text REFERENCES roles NOT NULL DEFAULT 'admin' CHECK(role='admin')
);
CREATE TABLE partners (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
 active boolean NOT NULL DEFAULT true, role text REFERENCES roles NOT NULL DEFAULT 'partner' CHECK(role='partner')
);
CREATE TABLE partner_credentials (
 client_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), partner_id uuid NOT NULL REFERENCES partners,
 secret_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
CREATE UNIQUE INDEX one_active_client ON partner_credentials(partner_id) WHERE revoked_at IS NULL;
CREATE TABLE refresh_tokens (
 digest text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users,
 family uuid NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz, revoked_at timestamptz
);
CREATE INDEX refresh_family ON refresh_tokens(family);
CREATE TABLE audit_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, occurred_at timestamptz DEFAULT now() NOT NULL,
 actor uuid, action text NOT NULL, target uuid
);
-- Existing deployments with historical orders need an explicit ownership backfill before enforcing NOT NULL.
ALTER TABLE orders ADD COLUMN partner_id uuid NOT NULL REFERENCES partners;
ALTER TABLE orders DROP CONSTRAINT orders_user_id_idempotency_key_key;
ALTER TABLE orders ADD UNIQUE(partner_id,user_id,idempotency_key);
CREATE INDEX partner_history ON orders(partner_id,user_id,sequence_no DESC);
COMMIT;
