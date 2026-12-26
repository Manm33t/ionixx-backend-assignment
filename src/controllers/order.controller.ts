import type { Request, Response } from "express";
import {
  body,
  headers,
  query,
  adminQuery,
} from "../validation/order.schema.js";
import type { Principal } from "../domain/identity.js";
import type { OrderService } from "../services/order.service.js";
export class OrderController {
  constructor(
    private readonly service: Pick<OrderService, "create" | "list">,
  ) {}

  async create(req: Request, res: Response): Promise<void> {
    const key = headers.parse({
      "Idempotency-Key": req.get("Idempotency-Key"),
    })["Idempotency-Key"];
    const input = body.parse(req.body);

    const { order, replayed } = await this.service.create(
      input,
      key,
      res.locals.principal.id,
    );
    res.set("Idempotency-Replayed", String(replayed)).status(201).json(order);
  }

  async list(req: Request, res: Response): Promise<void> {
    const principal: Principal = res.locals.principal;
    if (principal.role === "admin") {
      const data = adminQuery.parse(req.query);
      res.json(
        await this.service.list(
          data.userId ?? "",
          Number(data.limit),
          Number(data.offset),
          { role: "admin", partnerId: data.partnerId },
        ),
      );
      return;
    }
    const { userId, limit, offset } = query.parse(req.query);
    res.json(
      await this.service.list(userId, Number(limit), Number(offset), {
        role: "partner",
        partnerId: principal.id,
      }),
    );
  }
}
