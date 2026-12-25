import { createServer, type RequestListener } from "node:http";
export function httpServer(app: RequestListener, timeoutMs: number) {
  const server = createServer(
    {
      requestTimeout: timeoutMs,
      headersTimeout: Math.min(10000, timeoutMs),
      connectionsCheckingInterval: Math.min(1000, timeoutMs),
      keepAliveTimeout: 5000,
    },
    app,
  );
  server.setTimeout(timeoutMs);
  return server;
}
