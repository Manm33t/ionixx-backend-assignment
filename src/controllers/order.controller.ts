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

    res
      .status(201)
      .json(await this.service.create(input, key, res.locals.principal?.id));
  }

  async list(req: Request, res: Response): Promise<void> {
    const principal: Principal | undefined = res.locals.principal;
    if (principal?.role === "admin") {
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
      await this.service.list(
        userId,
        Number(limit),
        Number(offset),
        principal ? { role: "partner", partnerId: principal.id } : undefined,
      ),
    );
  }
}
