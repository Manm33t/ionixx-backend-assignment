import { it, expect, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { IdentityService } from "../../src/services/identity.service.js";
import type { IdentityStore } from "../../src/services/identity.repository.js";
it("rejects expired, wrong-audience and wrongly signed tokens before database access", async () => {
  const key = randomBytes(32);
  const active = vi.fn();
  const service = new IdentityService(
    { active } as unknown as IdentityStore,
    key.toString("hex"),
  );
  for (const kind of ["expired", "audience", "signature"]) {
    const token = await new SignJWT({
      sid: randomUUID(),
      role: "admin",
      scope: "partners:manage",
    })
      .setProtectedHeader({ alg: "HS256", typ: "at+jwt" })
      .setIssuedAt()
      .setExpirationTime(kind === "expired" ? 1 : "10m")
      .setIssuer("portfolio-identity")
      .setAudience(kind === "audience" ? "other" : "portfolio-api")
      .setSubject(randomUUID())
      .setJti(randomUUID())
      .sign(kind === "signature" ? randomBytes(32) : key);
    expect(await service.authenticate("Bearer " + token)).toBeUndefined();
  }
  expect(active).not.toHaveBeenCalled();
});
