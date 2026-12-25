# Local HTTP benchmark

Run `npm run benchmark` after `npm ci`. The script builds TypeScript, starts a fresh standalone API on an ephemeral loopback port for each case, checks every result and terminates each server. It uses no real customer records or database credentials.

| Symbols | Requests | Median | p95 | Requests/s |
|---:|---:|---:|---:|---:|
| 2 | 200 | 0.55 ms | 1.07 ms | 6,496 |
| 50 | 200 | 0.76 ms | 1.31 ms | 4,715 |
| 500 | 200 | 3.24 ms | 4.60 ms | 1,201 |

One local run on Apple M5, macOS arm64, Node.js 26.9.0. Each case uses 20 warm-up requests, then four concurrent clients each sending 50 sequential BUY requests. Equal weights divide 50,000 USD at the default stock price. Every request creates a new order. The script raises the in-process rate limit for this measurement and asks for uncompressed responses. Timing includes the loopback request, JSON response parsing and local scheduling overhead. Throughput uses elapsed wall time. Percentiles use nearest ranks.

These figures describe a short local run. They do not measure PostgreSQL, authentication, TLS, network latency or sustained production capacity. The server separately emits a Winston JSON event containing durationMs on response completion at the default log level. Compare repeated runs under the same conditions before drawing conclusions.
