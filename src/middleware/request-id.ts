import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get("X-Request-ID") ?? "";
  const id = /^[a-zA-Z0-9._-]{1,64}$/.test(incoming) ? incoming : randomUUID();
  res.locals.requestId = id;
  res.set("X-Request-ID", id);
  next();
};
