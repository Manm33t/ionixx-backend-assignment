import type { Request, Response } from "express";
import type { HolidayService } from "../services/holiday.service.js";
import {
  holidayBody,
  holidayDate,
  holidayUpdate,
} from "../validation/holiday.schema.js";
export const storageNote =
  "The CSV is stored locally. A shared deployment can store it in Amazon S3 instead.";
export class HolidayController {
  constructor(
    private readonly service: Pick<
      HolidayService,
      "list" | "get" | "create" | "update" | "remove"
    >,
  ) {}

  async list(_req: Request, res: Response): Promise<void> {
    res.json({ holidays: await this.service.list(), note: storageNote });
  }

  async get(req: Request, res: Response): Promise<void> {
    res.json(await this.service.get(holidayDate.parse(req.params.date)));
  }

  async create(req: Request, res: Response): Promise<void> {
    const row = await this.service.create(holidayBody.parse(req.body));
    res
      .location(req.baseUrl + "/" + row.date)
      .status(201)
      .json(row);
  }

  async update(req: Request, res: Response): Promise<void> {
    res.json(
      await this.service.update(
        holidayDate.parse(req.params.date),
        holidayUpdate.parse(req.body),
      ),
    );
  }

  async remove(req: Request, res: Response): Promise<void> {
    await this.service.remove(holidayDate.parse(req.params.date));
    res.status(204).end();
  }
}
