# Request flow and design decisions

The assessment API creates a snapshot of proposed instructions. A successful response records a split even if its execution date falls in the future. It cannot establish whether a broker filled a trade.

```mermaid
flowchart TD
    Client --> HTTP["Express · request ID, timing, security and limits"]
    HTTP --> Routes["Routes · authentication and permissions"]
    Routes --> Controller["Controller · Zod parsing"]
    Controller --> Service["OrderService · replay check, split and save"]
    Service --> Math["Allocation · integer arithmetic"]
    Service --> Calendar["UTC scheduler"]
    Calendar --> Table["PostgreSQL holidays"]
    Service --> Contract["Reader and Writer contracts"]
    Contract --> Memory["In-memory orders by default"]
    Contract --> PG["PostgreSQL transactions"]
    PG --> Snapshot["Orders and lines"]
    Routes --> Admin["Holiday controller and service"]
    Admin --> Table
    Admin --> Export["Publish CSV after commit"]
    Export --> CSV["Holiday snapshot"]
```

## Following a request

1. [The server](../src/server.ts) validates configuration and [assembles dependencies](../src/dependencies.ts). Each application starts with a fresh in-memory order repository unless PERSIST_ORDERS=true selects PostgreSQL. Identity and holidays always use PostgreSQL.
2. [Routes](../src/routes/order.routes.ts) bind controller methods. The [controller](../src/controllers/order.controller.ts) validates the request. PostgreSQL partner identity comes from the verified token. Partners supply their own customer identifiers.
3. [OrderService](../src/services/order.service.ts) checks the optional retry key before consulting the clock or pricing policy. It passes a single timestamp to the scheduler. Identical retries preserve the original prices, quantities and scheduled date. Two requests without a common key are independent investments.
4. [Allocation](../src/domain/allocation.ts) and [scheduling](../src/domain/calendar.ts) have no dependency on HTTP or SQL. The [repository interfaces](../src/services/order.repository.ts) isolate persistence. Tests exercise both implementations. ESLint restricts imports across these boundaries.
5. The [transaction manager](../src/database/transaction-manager.ts) retries only selected PostgreSQL failures. See [the contention guide](../DATABASE.md#transaction-contention-and-recovery). Database changes to holidays affect future splits only.

## Allocation and complexity

For each weight, multiply the total cents by the weight and divide by 100 using the same integer scale for the weight and divisor. Take the whole cents first. Rank the fractional remainders in descending order and award remaining cents to the first positions in that ranking. A stable sort resolves ties by original position. The response always retains input order.

For a target of 10 USD at 30 USD per share and three quantity digits, the integer quantity is floor(10 × 1000 / 30) = 333. That buys 0.333 shares worth 9.99 USD. The 0.01 USD balance stays unallocated. The same rule caps SELL proceeds. Each price and weight supports eight fractional digits. Value calculations retain the price and quantity scales through reconciliation.

Two invariants hold for every successful split. The targets sum to the submitted amount, and actual line values plus the balance sum to that same amount. Neither invariant depends on floating-point rounding.

| Operation | Time | Extra space |
|---|---|---|
| Split n stocks | O(n log n) for the remainder sort | O(n) |
| Scheduling after fetching h upcoming holidays with d consecutive closed days | O(h + d) in the service | O(h) |
| Partner history page containing k orders with m total lines in memory | O(k + m) | O(k + m) for cloned snapshots |

The bounds assume the enforced decimal digit limits. Administrator queries scan the in-memory history newest first and can inspect every order. The in-memory store has no eviction during a run. Its total storage grows with submitted orders. PostgreSQL history uses a partner, user and descending sequence index. Deep offsets can still be costly.

## PostgreSQL schema

```mermaid
erDiagram
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : maps
    roles ||--o{ users : classifies
    roles ||--o{ partners : classifies
    users ||--o{ refresh_tokens : owns
    partners ||--o{ partner_credentials : authenticates
    partners ||--o{ orders : submits
    orders ||--|{ order_lines : contains
    orders {
      uuid id PK
      uuid partner_id FK
      text user_id
      text idempotency_key
      numeric amount
      timestamptz execute_at
    }
    order_lines {
      uuid order_id PK,FK
      int position PK
      text symbol
      numeric quantity
      numeric price
    }
    holidays {
      date holiday_date PK
      text name
    }
    audit_logs {
      bigint id PK
      uuid actor
      text action
      uuid target
    }
```

The users table contains administrators. The order user_id is an external customer ID scoped to the partner. The optional key is unique per partner and customer. Calendar dates and audit events do not own orders. See [identity permissions](../AUTHENTICATION.md).
