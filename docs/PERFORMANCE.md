# Authenticated HTTP benchmark

Run `npm run benchmark` with Docker Compose and Node.js 24. The script copies the application and calendar into a temporary directory, generates credentials and starts a dedicated Compose project on dynamically allocated loopback ports. It tests the default in-memory order store, recreates the API with PostgreSQL persistence, then removes the benchmark resources. It never sends orders to the development API.

| Order store | Symbols | Requests | Median | p95 | Requests/s |
|---|---:|---:|---:|---:|---:|
| Memory | 2 | 200 | 2.00 ms | 3.40 ms | 1,773 |
| Memory | 50 | 200 | 2.48 ms | 9.29 ms | 1,066 |
| Memory | 500 | 200 | 4.77 ms | 8.60 ms | 779 |
| PostgreSQL | 2 | 200 | 2.23 ms | 3.74 ms | 1,584 |
| PostgreSQL | 50 | 200 | 2.63 ms | 3.39 ms | 1,468 |
| PostgreSQL | 500 | 200 | 7.85 ms | 13.06 ms | 472 |

One run on Apple M5, macOS arm64, Node.js 24.24.0 client, Node.js 24 and PostgreSQL 18 in Docker. Each case warms up with 20 requests, then four clients each send 50 sequential BUY orders. Equal weights divide USD 50,000 at the default stock price. Every request creates a new order. The benchmark raises its own API rate limit and requests uncompressed JSON.

Timing includes HTTP on loopback, bearer verification, PostgreSQL identity and holiday lookups, allocation, storage, and client JSON parsing. It excludes token acquisition, startup and TLS. Throughput uses elapsed wall time. Percentiles use nearest ranks. Winston also logs server-side durationMs per response. Short local runs vary with scheduling and caching. Repeat under representative load before estimating production capacity.
