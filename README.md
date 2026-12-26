# Portfolio order splitter

Turn a USD amount and a weighted stock portfolio into BUY or SELL instructions. Each result includes dollar targets, fractional shares, the remaining balance and a UTC execution time. The API records instructions without placing trades.

## Quick start

Install Git and Node.js 24 with npm, then start Docker with Compose v2 or later.

```bash
git clone https://github.com/Manm33t/ionixx-backend-assignment.git
cd ionixx-backend-assignment
npm run setup
```

Once setup finishes, generate a partner access token in a private terminal.

```bash
npm run --silent token
```

Open [Swagger UI](http://127.0.0.1:3000/docs/), choose **Authorize** and paste the token into **accessToken** without the `Bearer` prefix. The token expires after ten minutes.

By default, orders are stored in memory and cleared when the API restarts. PostgreSQL handles authentication and holiday management.

### Try an authenticated request

Submit the example under **POST /api/v1/orders**. Use the same `userId` in **GET /api/v1/orders** to retrieve the result. Anonymous order requests return 401.

For shell examples, capture the token without printing it.

```sh
PARTNER_TOKEN=$(npm run --silent token)
BASE=http://127.0.0.1:3000/api/v1
```

### Local setup details

The first run builds the API, starts PostgreSQL, initializes the holiday calendar, creates a local administrator and partner, and verifies authenticated order history. Docker installs the application dependencies. Setup stores generated secrets in Git-ignored `.env`, `.env.admin` and `.env.partner` files. Rerunning setup reuses these files. Keep them private.

The default host ports are 3000 for the API and 5433 for PostgreSQL. If either port is taken, set `API_HOST_PORT` or `DB_HOST_PORT` in `.env` and rerun setup. Adjust the example URLs accordingly. Use `docker compose down` to stop the stack and retain the database volume.

### Order persistence

By default, `PERSIST_ORDERS=false` keeps orders, allocations and idempotency keys in one API process. Restarting the API clears them. Set `PERSIST_ORDERS=true` in `.env` for shared PostgreSQL storage across restarts and replicas. Both modes use PostgreSQL so partner credentials, permissions and holiday edits survive API restarts. Memory mode keeps all orders until exit and each process has its own history. Use a single API instance for the assessment.

After changing the flag, recreate the API with `ENABLE_SWAGGER=true docker compose up -d --build api` for local testing. Switching modes does not migrate orders. Previously saved PostgreSQL orders remain in the database and become visible again when persistence is enabled.

### Split $100

```sh
curl -i -H "Authorization: Bearer $PARTNER_TOKEN" "$BASE/orders" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: example-buy' \
  -d '{"userId":"u1","side":"BUY","amount":"100.00","portfolio":[{"symbol":"AAPL","weightPercent":"60"},{"symbol":"TSLA","weightPercent":"40"}]}'
```

Expect **201 Created**. The default price is $100 per share.

| Symbol | Weight | Target | Quantity | Value |
|---|---:|---:|---:|---:|
| AAPL | 60% | $60.00 | 0.600 | $60.00 |
| TSLA | 40% | $40.00 | 0.400 | $40.00 |

The balance is $0.00. Each snapshot contains id, userId, side, amount, createdAt, executeAt, quantityPrecision, lines and unallocatedAmount. The server logs method, route, status, requestId and durationMs as JSON.

### Sell with a custom price and read history

```sh
curl -i -H "Authorization: Bearer $PARTNER_TOKEN" "$BASE/orders" -H 'Content-Type: application/json' \
  -d '{"userId":"u1","side":"SELL","amount":"10.00","portfolio":[{"symbol":"AAPL","weightPercent":"100","price":"30"}]}'
curl -i -H "Authorization: Bearer $PARTNER_TOKEN" "$BASE/orders?userId=u1&limit=20&offset=0"
```

At three decimal places the SELL quantity is 0.333, worth $9.99 with $0.01 unallocated. History returns a newest-first array.

## Contract and assumptions

- Send a nonempty userId, BUY or SELL, positive decimal strings and 1–500 unique symbols. Symbols are case insensitive. Amount allows two fractional digits, weights and prices eight. A supplied price overrides the default for that line. Weights must total exactly 100%.
- Allocate whole cents by largest remainder with input order breaking ties. Round share quantities down for both sides. Retain sub-cent values for reconciliation. Skip zero-quantity lines and reject a split if every line is skipped. SELL is a proceeds cap. Holdings are outside this API.
- Set `QUANTITY_PRECISION=7` in `.env` and rerun setup to change precision. The allowed range is 0–12 and the default is 3.
- Weekdays are open all day UTC except [configured holidays](config/holidays.csv). A closed day rolls forward to midnight on the next open weekday. PostgreSQL holds the active holiday calendar. Proposed dates do not confirm a fill.
- Retry a POST with the same optional Idempotency-Key, customer and parsed payload to retrieve the original 201 snapshot. Successful responses include `Idempotency-Replayed: false` for a new order and `Idempotency-Replayed: true` for a retry. Changing decimal formatting or position order changes the payload. Omit the key or use a new key for a separate order. History defaults to 20 rows with a maximum of 100 per page.
- Errors include code and message, with details for invalid fields. Malformed input returns 400, changed retries 409, oversized bodies 413, unsupported media 415, invalid allocations 422 and rate limits 429. For example, weights totaling 90 return INVALID_WEIGHTS.

## Verify

With Docker running, use `npm ci` followed by `npm run verify:docker` to build the production image and run the complete suite. This starts a disposable PostgreSQL container on a temporary loopback port and stops it after verification. The tests run on the host. No application credentials or running Compose stack are needed.

GitHub Actions also builds the final image in a separate job and checks the compiled entry point and runtime imports. A Docker build failure fails the workflow independently of test coverage.

| Command | What it checks |
|---|---|
| `npm run verify` | Types, lint, build, two real process starts, tests and coverage |
| `npm test` | Vitest unit and HTTP integration tests |
| `npm run coverage` | V8 reports in coverage/index.html and coverage/lcov.info |
| `npm run benchmark` | Local HTTP latency and throughput for 2, 50 and 500 symbols |

For the full suite, set TEST_DATABASE_URL to a disposable PostgreSQL database with schema creation privileges. Without it, six database tests are skipped. [CI](.github/workflows/ci.yml) supplies PostgreSQL 18. Allocation and scheduling require 100% coverage. CI runs the build, type checks and lint separately, then executes the tests once with coverage. The build fails if any overall metric (lines, statements, functions or branches) falls below 85%. This gate also applies locally when TEST_DATABASE_URL is set. The isolated in-memory restart check remains available through `npm run test:restart` and `npm run verify`.

Import the [Postman collection](postman/portfolio.postman_collection.json) and [environment](postman/portfolio.postman_environment.json). Copy CLIENT_ID and CLIENT_SECRET from .env.partner into the local clientId and clientSecret variables and run **Docker partner** before **Partner orders**. Never export populated credentials.

## Authenticated API

Follow [database setup](DATABASE.md) and [authentication](AUTHENTICATION.md). Docker runs a non-root API with OAuth client credentials for partners and administrator login. Orders and retry keys are scoped to the authenticated partner and customer. Read the full contract at `GET /openapi.json` with an orders:read JWT. Setup enables Swagger for a fresh local checkout. Set `ENABLE_SWAGGER=false` for deployments.

### Holiday administration

Use a bearer JWT for `GET /api/v1/holidays` and `GET /api/v1/holidays/{date}`. Administrators can POST a date and name, PATCH either field or DELETE the dated resource. The API updates PostgreSQL and publishes a local CSV snapshot. See [calendar synchronization](DATABASE.md) for persistence and recovery.

## Implementation

Express handles routing, Zod validates contracts, Winston logs timings and csv-parse reads the calendar in the isolated restart test. Helmet, cors, compression and express-rate-limit handle HTTP policy. swagger-ui-express serves interactive documentation. The pg driver, jose and Argon2 support database access and authentication. Development uses TypeScript, ESLint, Prettier, Vitest, Supertest, V8 coverage and Swagger Parser. [package.json](package.json) lists versions.

[Assessment answers](ANSWERS.md) · [Architecture, ER diagram and complexity](docs/ARCHITECTURE.md) · [Benchmark results](docs/PERFORMANCE.md) · [Configuration template](.env.example)
