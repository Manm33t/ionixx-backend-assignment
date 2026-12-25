import { rateLimit } from "express-rate-limit";
import type { HttpConfig } from "../config/http.js";
export function apiLimiter(config: HttpConfig) {
  return rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    limit: config.RATE_LIMIT_MAX,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      code: "RATE_LIMITED",
      message: "Too many requests. Retry later.",
    },
  });
}
