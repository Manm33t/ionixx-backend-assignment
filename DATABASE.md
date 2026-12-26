# PostgreSQL deployment and local inspection

## Tables

| Table | Role |
|---|---|
| users, refresh_tokens | Administrator accounts and rotating sessions |
| partners, partner_credentials | Partner identities and credential history |
| roles, permissions, role_permissions | Access control |
| audit_logs | Identity events |
| holidays | One closure per UTC holiday_date with a required name |
| orders | One order per UUID, with timestamps, amount, precision, balance, optional retry key and request fingerprint |
| order_lines | One row per symbol per order, with weight, price, target, quantity and value |

[Schema and indexes](db/001_orders.sql) · [Application permissions](db/002_permissions.sql)

Use `npm run db:tables` to list Docker tables or `npm run db:console` to open the Docker database console. Inspect records with these queries.

```sql
SELECT * FROM holidays ORDER BY holiday_date;
SELECT id, user_id, side, amount, execute_at FROM orders ORDER BY sequence_no DESC LIMIT 20;
SELECT * FROM order_lines ORDER BY order_id, position LIMIT 20;
```

Manage closures through the [authenticated holiday API](README.md#holiday-administration) so the CSV stays synchronized. Direct SQL changes bypass file updates. Restart the API after such maintenance to regenerate the snapshot. Existing orders and retries retain their original execution times.

## Local setup

Use `npm run setup` from a fresh checkout. The database imports [config/holidays.csv](config/holidays.csv) once via [006_calendar.sql](db/006_calendar.sql) on first volume initialization. The supplied calendar has only the header by design. Weekends are closed automatically. Add known closures as ISO date and name rows before the first run or use the administrator API afterward. The API regenerates the CSV from the table on startup. Editing the file after initialization cannot override database rows.

The host ports default to `DB_HOST_PORT=5433` and `API_HOST_PORT=3000` on loopback. The API connects to `db:5432` internally. In memory mode the order queries above show only previously persisted rows. Use the authenticated history endpoint to inspect current orders.

## Manual deployment

For a local container stack, create an ignored .env file with independent random URL-safe credentials, for example using the following commands in a fresh checkout.

```sh
umask 077
printf 'POSTGRES_PASSWORD=%s\nAPP_PASSWORD=%s\nJWT_SIGNING_KEY=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env
docker compose up --build --wait
docker compose exec db psql -U postgres -d portfolio -c '\dt'
```

Compose initializes all six SQL files on an empty volume only. Apply future migrations separately to existing databases. Only PERSIST_ORDERS=true writes orders and order lines to these tables. The default is false. To use managed PostgreSQL, provision an empty database, run SQL files 001 through 005 in order with psql and ON_ERROR_STOP enabled, and supply APP_PASSWORD to the second script. Import the calendar separately with psql using a local CSV path. Use a migration role permitted to create the application role or provision equivalent grants separately.

The container requires NODE_ENV=production (set by the image), DATABASE_URL and JWT_SIGNING_KEY. See [administrator provisioning](AUTHENTICATION.md#provision-a-fresh-installation). Swagger UI is disabled unless ENABLE_SWAGGER=true. Probe /health/live and /health/ready. Run PostgreSQL tests by setting TEST_DATABASE_URL to a disposable database with schema creation privileges before npm test. Tests create and remove their own schema.

Before external exposure, configure TLS at ingress and for remote database connections, rate limits, managed secret rotation, centralized monitoring, backup and restore tests, and review the account authorization model. The service calculates instructions only.


For existing installations, apply [the holiday grants](db/003_holiday_admin.sql) once as the database owner. Apply 004_identity.sql and 005_identity_permissions.sql in order. Migration 004 requires an empty orders table. If orders exist, plan an explicit partner ownership backfill before enforcing the new constraint. Mount a writable directory at /app/config for the container user. Compose mounts ./config. For manual Linux installs, set API_USER in .env to the non-root directory owner UID and GID, for example `1001:1001`. Run only one database deployment against a given CSV path.

## Transaction contention and recovery

[TransactionManager](src/database/transaction-manager.ts) runs order writes, identity transactions and holiday changes. PostgreSQL errors 40P01 (deadlock), 40001 (serialization failure) and 55P03 (lock unavailable) trigger a rollback and a bounded retry of the entire database operation. Connections are released before the backoff. The random delay ranges from zero to the base delay multiplied by two for each successive retry, capped at five seconds.

| Configuration | Default | Meaning |
|---|---:|---|
| DB_MAX_RETRIES | 3 | Three retries after the initial attempt. Set to zero to disable retries. |
| DB_RETRY_BASE_DELAY_MS | 100 | Initial upper bound for jitter |
| DB_LOCK_TIMEOUT_MS | 2000 | Per-lock wait limit. Must be below the statement timeout. |
| DB_STATEMENT_TIMEOUT_MS | 8000 | Per-statement execution limit |
| DB_IDLE_TRANSACTION_TIMEOUT_MS | 10000 | Maximum time idle inside a transaction |

Configure the values in .env for Compose or the process environment for Node. The timeouts apply per lock, statement or idle period. They do not bound the total HTTP request duration. Logs include operation, SQLSTATE, attempt and the next delay when applicable. Exhausted retries return HTTP 503 with DATABASE_BUSY and Retry-After: 1. Retry orders with the original Idempotency-Key and body. Statement cancellations, integrity violations, connection errors and ambiguous commit outcomes are never retried automatically.

Preserve the lock order when extending these flows. Order headers precede order lines. Partner rotation and deactivation lock the partner before credentials. Refresh and logout lock the session family before token changes. Holiday changes take the session advisory lock before mutation, stage a temporary CSV per attempt and publish only after commit while holding the lock. The dedicated session is closed on release. A publication failure requires resynchronization without repeating the committed database write.

The [integration tests](tests/integration/transactions.test.ts) use temporary schemas and independent connections. With TEST_DATABASE_URL set to a disposable PostgreSQL database, run `npm test -- tests/integration/transactions.test.ts`. The first test deliberately takes two locks in opposite order. The second blocks line inserts until retries run out, then verifies rollback and replay.
