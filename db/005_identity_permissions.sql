GRANT SELECT ON users,role_permissions,partners,partner_credentials,refresh_tokens TO orders_api;
GRANT INSERT ON partners,partner_credentials,refresh_tokens,audit_logs TO orders_api;
GRANT UPDATE(active) ON partners TO orders_api;
GRANT UPDATE(revoked_at) ON partner_credentials TO orders_api;
GRANT UPDATE(used_at,revoked_at) ON refresh_tokens TO orders_api;
