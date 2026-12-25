import type { Request, Response } from "express";
import { z } from "zod";
import { AuthError } from "../domain/identity.js";
import type { IdentityService } from "../services/identity.service.js";
import {
  login,
  refresh,
  grant,
  partnerBody,
} from "../validation/identity.schema.js";
export class IdentityController {
  constructor(private readonly identity: IdentityService) {}
  async token(req: Request, res: Response) {
    const form = grant.safeParse(req.body);
    if (
      !form.success ||
      req.body.client_id !== undefined ||
      req.body.client_secret !== undefined
    )
      throw new AuthError("invalid_request");
    if (form.data.grant_type !== "client_credentials")
      throw new AuthError("unsupported_grant_type");
    const header = /^Basic ([a-zA-Z0-9+/]+=*)$/i.exec(
      req.get("authorization") ?? "",
    );
    const credentials =
      header && Buffer.from(header[1], "base64").toString("utf8").split(":");
    if (!credentials || credentials.length !== 2)
      throw new AuthError("invalid_client");
    res.json(
      await this.identity.token(
        credentials[0],
        credentials[1],
        form.data.scope,
      ),
    );
  }
  async login(req: Request, res: Response) {
    const data = login.parse(req.body);
    res.json(await this.identity.login(data.email, data.password));
  }
  async refresh(req: Request, res: Response) {
    res.json(
      await this.identity.refresh(refresh.parse(req.body).refresh_token),
    );
  }
  async logout(req: Request, res: Response) {
    await this.identity.logout(refresh.parse(req.body).refresh_token);
    res.sendStatus(204);
  }
  async list(_req: Request, res: Response) {
    res.json(await this.identity.partners());
  }
  async create(req: Request, res: Response) {
    const data = partnerBody.parse(req.body);
    res
      .status(201)
      .json(await this.identity.provision(res.locals.principal.id, data));
  }
  async rotate(req: Request, res: Response) {
    res.json(
      await this.identity.provision(res.locals.principal.id, {
        id: z.uuid().parse(req.params.id),
      }),
    );
  }
  async deactivate(req: Request, res: Response) {
    await this.identity.deactivate(
      res.locals.principal.id,
      z.uuid().parse(req.params.id),
    );
    res.sendStatus(204);
  }
}
