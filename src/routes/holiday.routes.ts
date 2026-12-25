import { holidaySpec } from "../docs/holidays.js";
import express, { Router } from "express";
import { HolidayController } from "../controllers/holiday.controller.js";
import {
  requireUser,
  type Authenticate,
} from "../middleware/authentication.js";
import { requireJson } from "../middleware/require-json.js";
import type { HolidayService } from "../services/holiday.service.js";
export const holidayPath = "/api/v1/holidays";
export type HolidayApi = {
  service: HolidayService;
  authenticate: Authenticate;
};
export function holidayRoutes({ service, authenticate }: HolidayApi) {
  const router = Router();
  const controller = new HolidayController(service);
  router.use(requireUser(authenticate, "holidays:read", "holidays:write"));
  const json = express.json({ limit: "4kb" });
  router.get("/", controller.list.bind(controller));
  router.post("/", requireJson, json, controller.create.bind(controller));
  router.get("/openapi.json", (_req, res) => {
    res.json(holidaySpec);
  });
  router.get("/:date", controller.get.bind(controller));
  router.patch("/:date", requireJson, json, controller.update.bind(controller));
  router.delete("/:date", controller.remove.bind(controller));
  for (const [path, methods] of [
    ["/", "GET, HEAD, POST, OPTIONS"],
    ["/:date", "GET, HEAD, PATCH, DELETE, OPTIONS"],
  ]) {
    router.all(path, (req, res) => {
      res.set("Allow", methods);
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
      res.status(405).json({
        code: "METHOD_NOT_ALLOWED",
        message: "Unsupported method for holidays",
      });
    });
  }
  return router;
}
