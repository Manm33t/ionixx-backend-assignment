import { identityRoutes } from "./routes/identity.routes.js";
import type { IdentityService } from "./services/identity.service.js";
import helmet from "helmet";
import compression from "compression";
import { httpConfig, type HttpConfig } from "./config/http.js";
import { requestId } from "./middleware/request-id.js";
import { apiLimiter } from "./middleware/rate-limiter.js";
import { browserAccess } from "./middleware/cors.js";
import {
  holidayRoutes,
  holidayPath,
  type HolidayApi,
} from "./routes/holiday.routes.js";
import express from "express";
import swagger from "swagger-ui-express";
import { z } from "zod";
import { schedule } from "./domain/calendar.js";
import { databaseSpec } from "./docs/openapi.js";
import type { Logger } from "./config/logger.js";
import { requestLogger } from "./middleware/request-logger.js";
import { errorHandler, notFound } from "./middleware/error-handler.js";
import { requireUser, type Authenticate } from "./middleware/authentication.js";
import { orderRoutes, ordersPath } from "./routes/order.routes.js";
import { healthRoutes } from "./routes/health.routes.js";
import { OrderService } from "./services/order.service.js";
import type { Reader, Writer } from "./services/order.repository.js";
import { MemoryOrders } from "./repositories/memory.orders.js";
export function createApp({
  logger,
  http = httpConfig({}),
  clock = () => new Date(),
  closed = new Set<string>(),
  precision = 3,
  store = new MemoryOrders(),
  execute = (now: Date) => schedule(now, closed),
  authenticate,
  swaggerEnabled = false,
  identity,
  holidayApi,
  ready = async () => {},
}: {
  logger: Logger;
  http?: HttpConfig;
  clock?: () => Date;
  closed?: ReadonlySet<string>;
  precision?: number;
  store?: Reader & Writer;
  execute?: (now: Date) => string | Promise<string>;
  holidayApi?: HolidayApi;
  identity?: IdentityService;
  authenticate: Authenticate;
  swaggerEnabled?: boolean;
  ready?: () => Promise<void>;
}) {
  if (typeof authenticate !== "function")
    throw Error("Authentication is required");
  z.number().int().min(0).max(12).parse(precision);

  const service = new OrderService({
    store,
    clock,
    execute,
    precision,
    priceFor: (p) => p.price ?? "100",
  });
  const app = express();
  app.disable("x-powered-by");
  app.use(requestId, requestLogger(logger));
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { "upgrade-insecure-requests": null },
      },
    }),
  );
  app.use(compression({ threshold: 1024 }));
  app.use("/api", browserAccess(http.CORS_ALLOWED_ORIGINS), apiLimiter(http));
  app.use("/health", healthRoutes(ready));
  app.get(
    "/openapi.json",
    requireUser(authenticate, "orders:read"),
    (_req, res) => {
      res.json(databaseSpec);
    },
  );
  if (swaggerEnabled)
    app.use(
      "/docs",
      swagger.serve,
      swagger.setup(databaseSpec, { swaggerOptions: { validatorUrl: null } }),
    );

  if (identity) app.use("/api/v1", identityRoutes(identity));
  if (holidayApi) app.use(holidayPath, holidayRoutes(holidayApi));
  app.use(ordersPath, orderRoutes(service, authenticate));
  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
