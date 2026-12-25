import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { IdentityController } from "../controllers/identity.controller.js";
import type { IdentityService } from "../services/identity.service.js";
import { requireUser } from "../middleware/authentication.js";
import { requireJson } from "../middleware/require-json.js";
export function identityRoutes(service: IdentityService) {
  const router = Router();
  const controller = new IdentityController(service);
  const json = express.json({ limit: "4kb" });
  const attempts = rateLimit({
    windowMs: 900000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      code: "RATE_LIMITED",
      message: "Too many authentication attempts",
      error: "too_many_attempts",
    },
  });
  router.use((_req, res, next) => {
    res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });
    next();
  });
  router.post(
    "/oauth/token",
    attempts,
    express.urlencoded({ extended: false, limit: "4kb", parameterLimit: 8 }),
    controller.token.bind(controller),
  );
  router.post(
    "/auth/login",
    attempts,
    requireJson,
    json,
    controller.login.bind(controller),
  );
  router.post(
    "/auth/refresh",
    attempts,
    requireJson,
    json,
    controller.refresh.bind(controller),
  );
  router.post(
    "/auth/logout",
    requireJson,
    json,
    controller.logout.bind(controller),
  );
  router.use(
    "/partners",
    requireUser(service.authenticate.bind(service), "partners:manage"),
  );
  router.get("/partners", controller.list.bind(controller));
  router.post(
    "/partners",
    requireJson,
    json,
    controller.create.bind(controller),
  );
  router.post("/partners/:id/rotate", controller.rotate.bind(controller));
  router.delete("/partners/:id", controller.deactivate.bind(controller));
  return router;
}
