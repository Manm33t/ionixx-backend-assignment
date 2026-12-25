import {
  randomBytes,
  randomUUID,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { hash, verify, Algorithm } from "@node-rs/argon2";
import { SignJWT, jwtVerify, errors } from "jose";
import { z } from "zod";
import {
  AuthError,
  type Identity,
  type Principal,
} from "../domain/identity.js";
import type { IdentityStore } from "./identity.repository.js";

const secret = () => randomBytes(32).toString("base64url");
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const issuer = "portfolio-identity";
const audience = "portfolio-api";
const lifetime = 600;
export function passwordHash(password: string) {
  return hash(password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}
const claims = z.object({
  sub: z.uuid(),
  role: z.enum(["admin", "partner"]),
  sid: z.uuid(),
  scope: z.string(),
  jti: z.uuid(),
});
export class IdentityService {
  private readonly key: Buffer;
  private readonly dummy: Promise<string>;
  constructor(
    private readonly store: IdentityStore,
    signingKey: string,
  ) {
    if (!/^[a-f0-9]{64}$/i.test(signingKey))
      throw Error("JWT_SIGNING_KEY must contain 64 hex characters");
    this.key = Buffer.from(signingKey, "hex");
    this.dummy = passwordHash(secret());
  }
  private async issue(identity: Identity) {
    const scope = identity.permissions.join(" ");
    const access_token = await new SignJWT({
      role: identity.role,
      sid: identity.session,
      scope,
    })
      .setProtectedHeader({ alg: "HS256", typ: "at+jwt" })
      .setIssuedAt()
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(identity.id)
      .setJti(randomUUID())
      .setExpirationTime(Math.floor(Date.now() / 1000) + lifetime)
      .sign(this.key);
    return { access_token, token_type: "Bearer", expires_in: lifetime, scope };
  }
  async authenticate(header: string): Promise<Principal | undefined> {
    const match = /^Bearer ([\w.-]+)$/i.exec(header);
    if (!match) return;
    try {
      const { payload } = await jwtVerify(match[1], this.key, {
        issuer,
        audience,
        algorithms: ["HS256"],
        typ: "at+jwt",
        requiredClaims: ["exp", "iat"],
        maxTokenAge: lifetime,
      });
      const parsed = claims.safeParse(payload);
      if (!parsed.success) return;
      const { role, sub: id, sid, scope } = parsed.data;
      if (!(await this.store.active(role, id, sid))) return;
      const granted = new Set(scope.split(" "));
      const permissions = (await this.store.permissions(role)).filter((p) =>
        granted.has(p),
      );
      return { id, role, permissions };
    } catch (error) {
      if (error instanceof errors.JOSEError) return;
      throw error;
    }
  }
  async token(clientId: string, password: string, requested?: string) {
    const client = z.uuid().safeParse(clientId).success
      ? await this.store.client(clientId)
      : undefined;
    if (
      !client ||
      !timingSafeEqual(
        Buffer.from(client.secret_hash, "hex"),
        Buffer.from(digest(password), "hex"),
      )
    ) {
      await this.store.audit("partner.invalid_client");
      throw new AuthError("invalid_client");
    }
    const allowed = await this.store.permissions("partner");
    const permissions =
      requested === undefined ? allowed : [...new Set(requested.split(" "))];
    if (permissions.some((p) => !allowed.includes(p)))
      throw new AuthError("invalid_scope");
    await this.store.audit("partner.token", client.id);
    return this.issue({
      role: "partner",
      id: client.id,
      session: clientId,
      permissions,
    });
  }
  async login(email: string, password: string) {
    const admin = await this.store.admin(email);
    const valid = await verify(
      admin?.password_hash ?? (await this.dummy),
      password,
    );
    if (!admin || !valid) {
      await this.store.audit("admin.invalid_login");
      throw new AuthError("invalid_login");
    }
    const family = randomUUID(),
      token = secret();
    await this.store.login(admin.id, family, digest(token));
    return this.adminTokens(admin.id, family, token);
  }
  private async adminTokens(
    id: string,
    session: string,
    refresh_token: string,
  ) {
    return {
      ...(await this.issue({
        id,
        role: "admin",
        permissions: await this.store.permissions("admin"),
        session,
      })),
      refresh_token,
    };
  }
  async refresh(token: string) {
    const next = secret();
    const session = await this.store.refresh(digest(token), digest(next));
    if (!session) throw new AuthError("invalid_grant");
    return this.adminTokens(session.id, session.family, next);
  }
  async logout(token: string) {
    await this.store.refresh(digest(token));
  }
  partners() {
    return this.store.partners();
  }
  async provision(actor: string, partner: { name: string } | { id: string }) {
    const client_secret = secret();
    return {
      ...(await this.store.provision(actor, digest(client_secret), partner)),
      client_secret,
    };
  }
  deactivate(actor: string, id: string) {
    return this.store.deactivate(actor, id);
  }
}
