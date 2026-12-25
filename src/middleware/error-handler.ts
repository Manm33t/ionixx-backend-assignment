import { TransactionExhausted } from "../database/database-errors.js";
import { AuthError } from "../domain/identity.js";
import { HolidayError } from "../services/holiday.service.js";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { z } from "zod";
import { OrderError } from "../domain/order.js";
import type { Logger } from "../config/logger.js";
export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ code: "NOT_FOUND", message: "Unknown route" });
};
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error, _req, res, _next) => {
    if (res.headersSent) return _next(error);
    if (error instanceof TransactionExhausted) {
      logger.error("Database contention", {
        requestId: res.locals.requestId,
        sqlState: error.sqlState,
      });
      res.set("Retry-After", "1").status(503).json({
        code: "DATABASE_BUSY",
        message: "Database temporarily busy. Retry later.",
      });
    } else if (error instanceof AuthError) {
      if (error.code === "invalid_client")
        res.set("WWW-Authenticate", 'Basic realm="portfolio"');
      const status =
        error.code === "partner_not_found"
          ? 404
          : ["invalid_client", "invalid_login"].includes(error.code)
            ? 401
            : 400;
      const messages = {
        invalid_client: "Invalid client credentials",
        invalid_scope: "Scope is unavailable",
        invalid_request: "Invalid token request",
        unsupported_grant_type: "Use client_credentials",
        invalid_login: "Invalid administrator credentials",
        invalid_grant: "Invalid or expired refresh token",
        partner_not_found: "Partner not found",
      };
      res.status(status).json({
        code: error.code.toUpperCase(),
        message: messages[error.code],
        error: error.code,
      });
    } else if (error instanceof HolidayError) {
      const status = {
        HOLIDAY_EXISTS: 409,
        HOLIDAY_NOT_FOUND: 404,
        CSV_SYNC_FAILED: 500,
      }[error.code];
      if (status === 500)
        logger.error(error.message, {
          code: error.code,
          requestId: res.locals.requestId,
        });
      res.status(status).json({ code: error.code, message: error.message });
    } else if (error instanceof z.ZodError) {
      res.status(400).json({
        code: "INVALID_INPUT",
        message: "Invalid request",
        details: error.issues.map((i) => ({
          field: i.path.join(".") || "request",
          message: i.message,
        })),
      });
    } else if (error instanceof OrderError) {
      res.status(error.code === "KEY_CONFLICT" ? 409 : 422).json({
        code: error.code,
        message: error.message,
        details: [{ field: error.field }],
      });
    } else if ([400, 413, 415].includes(error.status)) {
      res.status(error.status).json({
        code: "INVALID_BODY",
        message: "Check JSON syntax, encoding and body size",
      });
    } else {
      logger.error("Request failed", {
        requestId: res.locals.requestId,
        errorType: error instanceof Error ? error.name : "Unknown",
      });
      res
        .status(500)
        .json({ code: "INTERNAL_ERROR", message: "Unable to process request" });
    }
  };
}
