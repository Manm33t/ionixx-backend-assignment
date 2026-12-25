import type { RequestHandler } from "express";
import type { Principal } from "../domain/identity.js";
export type Authenticate = (
  header: string,
) => Principal | undefined | Promise<Principal | undefined>;
export function requireUser(
  authenticate: Authenticate,
  read: string,
  write = read,
): RequestHandler {
  return async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const principal = await authenticate(req.get("Authorization") ?? "");
    if (!principal) {
      res
        .set("WWW-Authenticate", "Bearer")
        .status(401)
        .json({ code: "UNAUTHORIZED", message: "Valid access token required" });
      return;
    }
    const permission = ["GET", "HEAD", "OPTIONS"].includes(req.method)
      ? read
      : write;
    if (!principal.permissions.includes(permission)) {
      res
        .set(
          "WWW-Authenticate",
          'Bearer error="insufficient_scope", scope="' + permission + '"',
        )
        .status(403)
        .json({ code: "FORBIDDEN", message: "Insufficient permissions" });
      return;
    }
    res.locals.principal = principal;
    next();
  };
}
