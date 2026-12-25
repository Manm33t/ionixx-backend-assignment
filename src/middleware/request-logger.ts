import type { RequestHandler } from "express";
import type { Logger } from "../config/logger.js";
export function requestLogger(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const start = performance.now();
    res.once("finish", () =>
      logger.info("request", {
        requestId: res.locals.requestId,
        method: req.method,
        route: req.originalUrl.split("?")[0],
        status: res.statusCode,
        durationMs: performance.now() - start,
      }),
    );
    next();
  };
}
