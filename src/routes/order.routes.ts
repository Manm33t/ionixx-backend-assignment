import { requireJson } from "../middleware/require-json.js";
import express, { Router } from "express";
import { OrderController } from "../controllers/order.controller.js";
import type { OrderService } from "../services/order.service.js";
import {
  requireUser,
  type Authenticate,
} from "../middleware/authentication.js";
export const ordersPath = "/api/v1/orders";
export function orderRoutes(
  service: OrderService,
  authenticate?: Authenticate,
) {
  const router = Router();
  const controller = new OrderController(service);
  if (authenticate)
    router.use(requireUser(authenticate, "orders:read", "orders:create"));
  router.post(
    "/",
    requireJson,
    express.json({ limit: "128kb" }),
    controller.create.bind(controller),
  );
  router.get("/", controller.list.bind(controller));
  router.all("/", (req, res) => {
    res.set("Allow", "GET, HEAD, POST, OPTIONS");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    res.status(405).json({
      code: "METHOD_NOT_ALLOWED",
      message: "Unsupported method for orders",
    });
  });
  return router;
}
