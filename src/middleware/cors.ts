import cors from "cors";
import type { RequestHandler } from "express";
export function browserAccess(origins: string[]): RequestHandler {
  const allowed = new Set(origins);
  const middleware = cors({
    origin: true,
    methods: ["GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Authorization",
      "Content-Type",
      "Idempotency-Key",
      "X-Request-ID",
    ],
    exposedHeaders: [
      "Idempotency-Replayed",
      "X-Request-ID",
      "Location",
      "RateLimit",
      "Retry-After",
    ],
    maxAge: 600,
  });
  return (req, res, next) => {
    res.vary("Origin");
    const origin = req.get("Origin");
    if (!origin) return next();
    if (!allowed.has(origin)) {
      if (
        req.method === "OPTIONS" &&
        req.get("Access-Control-Request-Method")
      ) {
        res
          .status(403)
          .json({ code: "ORIGIN_DENIED", message: "Origin is not allowed" });
        return;
      }
      return next();
    }
    middleware(req, res, next);
  };
}
