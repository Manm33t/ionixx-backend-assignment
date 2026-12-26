import { dependencies } from "./dependencies.js";
import { httpServer } from "./config/http-server.js";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { logger } from "./config/logger.js";
import { pool, ready, transactions } from "./config/database.js";
import {
  http,
  port,
  precision,
  persistOrders,
  production,
  swaggerEnabled,
} from "./config/environment.js";
const file = fileURLToPath(new URL("../config/holidays.csv", import.meta.url));
let server: ReturnType<typeof httpServer> | undefined;
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 15000).unref();
  const closePool = () => {
    pool.end().catch(() => {
      process.exitCode = 1;
    });
  };
  if (server) server.close(closePool);
  else closePool();
}
function fatal(error: unknown) {
  logger.error("Fatal process error", {
    errorType: error instanceof Error ? error.name : "Unknown",
  });
  process.exitCode = 1;
  shutdown();
}
process.on("uncaughtException", fatal);
process.on("unhandledRejection", fatal);
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
try {
  await ready();
  const options = await dependencies(
    pool,
    file,
    logger,
    transactions,
    process.env.JWT_SIGNING_KEY ?? "",
    persistOrders,
  );
  const application = createApp({
    logger,
    http,
    precision,
    ready,
    swaggerEnabled,
    ...options,
  });
  server = httpServer(application, http.REQUEST_TIMEOUT_MS);
  if (!stopping)
    server.listen(port, production ? "0.0.0.0" : "127.0.0.1", () =>
      logger.info("Listening", {
        port,
        storage: persistOrders ? "postgres" : "memory",
      }),
    );
} catch (error) {
  logger.error("Startup failed", {
    reason: error instanceof Error ? error.message : "Unknown",
  });
  process.exitCode = 1;
  shutdown();
}
