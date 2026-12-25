# Assessment answers

## How did I approach the problem?

I started with two checks that a partner can perform independently. The line targets should add up to the requested amount, and the value of the proposed trades plus the remaining balance should equal that amount. These checks drove the choice of scaled integers and the decision to return both target and trade value.

The [splitter](src/domain/allocation.ts) is a pure calculation. [OrderService](src/services/order.service.ts) takes pricing, time, scheduling and storage dependencies. This lets tests set a Saturday clock or change precision without starting a server. Express validates the HTTP input and maps errors. The [architecture guide](docs/ARCHITECTURE.md) shows the call path, database model and complexity.

I kept the assessment runnable with Node alone. Its order records and retry keys belong to one application instance. PostgreSQL, durable history and authenticated partner access are a separate deployment profile. The same domain code serves both.

## What assumptions did I make?

- The amount is a positive USD target for either BUY or SELL. SELL uses the supplied weights. The caller owns holdings checks and execution.
- Percentages must sum to exactly 100. Automatically rescaling an incomplete model could invest cash the partner meant to retain. Duplicate symbols are rejected after uppercasing.
- A missing price uses $100. Zero and invalid prices fail validation. The calculation uses the price supplied at request time, even for future execution.
- Each weekday is open all day UTC except manually listed closures. A Saturday order normally schedules for Monday at 00:00 UTC. A Monday holiday moves it to Tuesday if open.
- History records accepted instructions. Failed requests do not appear. Repeating a request without a key is a new investment. An optional idempotency key distinguishes retries.

## Which problems required the most care?

**Indivisible cents.** Splitting $0.19 equally yields 9.5 cents per position. Rounding both up overspends by one cent. I assign 9 cents to both and give the remaining cent to the first position, using a stable sort for ties. At $100 per share with three decimal places, only the first line buys a 0.001 share. The other line is flagged as skipped and $0.09 remains. If every line rounds to zero the API returns 422.

**Fractional shares.** The input price and weight can each carry eight fractional digits. Scaled BigInt multiplication and integer division avoid floating-point drift. I truncate quantities and preserve the resulting sub-cent trade values. The tests include a value whose cents exceed the safe integer range of JavaScript numbers.

**Retries and concurrency.** Checking the retry key before calculating is insufficient if two requests arrive together. The repository also checks at write time. In PostgreSQL a unique constraint on partner, customer and key resolves concurrent inserts, and the header and lines share a transaction. One integration test synchronizes eight requests after their initial lookups. Another deliberately creates a deadlock and checks that each logical update commits once. An uncertain commit outcome is never automatically retried.

## What would change in a full production system?

The standalone service binds to loopback. Its customer ID is a filter and its memory usage grows with history. The optional database profile demonstrates tenant isolation, role checks, credential rotation, transactional writes and recovery from contention. It is still a proposal service.

Before public launch I would require TLS, managed signing keys, administrator MFA, shared rate limits, centralized audit retention, recovery drills and alerts for latency, errors and lock waits. I would require an idempotency key for any endpoint that actually places trades. For a multi-host deployment I would publish calendar snapshots to shared storage such as S3 and use a durable retry job for publication failures. Execution would also require a verified trading calendar, quote freshness checks, holdings reservations, broker confirmations and reconciliation.

## How did I use AI?

I used Codex to extract the requirements, discuss ambiguous cases, implement the TypeScript service and write tests and documentation. I selected Express and Winston, approved the UTC and rounding policies and requested a holiday table. For example, Codex turned the tied-cent calculation into an executable test and built a two-process check that posts BUY and SELL orders, restarts with a different precision and verifies empty history. It also generated the PostgreSQL concurrency tests and ran the build, type checker, linter and HTTP benchmarks. The [benchmark report](docs/PERFORMANCE.md) records the measurement conditions and limits.
