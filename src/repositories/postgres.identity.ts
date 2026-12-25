import { TransactionManager } from "../database/transaction-manager.js";
import type { Pool, PoolClient } from "pg";
import { AuthError, type Role } from "../domain/identity.js";

import type { IdentityStore } from "../services/identity.repository.js";
export class IdentityRepository implements IdentityStore {
  constructor(
    private readonly pool: Pool,
    private readonly transactions = new TransactionManager(pool),
  ) {}
  async permissions(role: Role) {
    return (
      await this.pool.query<{ permission: string }>(
        "SELECT permission FROM role_permissions WHERE role=$1 ORDER BY permission",
        [role],
      )
    ).rows.map((row) => row.permission);
  }
  async active(role: Role, id: string, session: string) {
    const sql =
      role === "partner"
        ? "SELECT 1 FROM partners p JOIN partner_credentials c ON c.partner_id=p.id WHERE p.id=$1 AND p.active AND c.client_id=$2 AND c.revoked_at IS NULL"
        : "SELECT 1 FROM users u JOIN refresh_tokens t ON t.user_id=u.id WHERE u.id=$1 AND u.active AND t.family=$2 AND t.revoked_at IS NULL AND t.used_at IS NULL AND t.expires_at>now()";
    return (await this.pool.query(sql, [id, session])).rowCount === 1;
  }
  async client(id: string) {
    return (
      await this.pool.query<{ id: string; secret_hash: string }>(
        "SELECT p.id,c.secret_hash FROM partners p JOIN partner_credentials c ON p.id=c.partner_id WHERE p.active AND c.client_id=$1 AND c.revoked_at IS NULL",
        [id],
      )
    ).rows[0];
  }
  async admin(email: string) {
    return (
      await this.pool.query<{ id: string; password_hash: string }>(
        "SELECT id,password_hash FROM users WHERE email=$1 AND active",
        [email],
      )
    ).rows[0];
  }
  async audit(
    action: string,
    actor?: string,
    target?: string,
    db: Pool | PoolClient = this.pool,
  ) {
    await db.query(
      "INSERT INTO audit_logs(action,actor,target) VALUES($1,$2,$3)",
      [action, actor, target],
    );
  }
  async login(user: string, family: string, digest: string) {
    await this.transactions.run("identity.login", async (db) => {
      await db.query(
        "INSERT INTO refresh_tokens(user_id,family,digest,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",
        [user, family, digest],
      );
      await this.audit("admin.login", user, undefined, db);
    });
  }
  async refresh(digest: string, next?: string) {
    const result = await this.transactions.run(
      "identity.refresh",
      async (db) => {
        const lookup = await db.query<{ family: string }>(
          "SELECT family FROM refresh_tokens WHERE digest=$1",
          [digest],
        );
        if (!lookup.rowCount) return;
        const { family } = lookup.rows[0];
        // Serialize the entire session so a replay can revoke the newest descendant.
        await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          family,
        ]);
        const row = (
          await db.query<{ user_id: string; used_at: Date | null }>(
            `SELECT t.user_id,t.used_at FROM refresh_tokens t JOIN users u ON u.id=t.user_id
 WHERE t.digest=$1 AND u.active AND t.revoked_at IS NULL AND t.expires_at>now()`,
            [digest],
          )
        ).rows[0];
        if (!row) return;
        const id = row.user_id;
        if (row.used_at || !next) {
          await db.query(
            "UPDATE refresh_tokens SET revoked_at=now() WHERE family=$1",
            [family],
          );
          await this.audit(
            row.used_at ? "admin.refresh_replay" : "admin.logout",
            id,
            undefined,
            db,
          );
          return;
        }
        await db.query(
          "UPDATE refresh_tokens SET used_at=now() WHERE digest=$1",
          [digest],
        );
        await db.query(
          "INSERT INTO refresh_tokens(user_id,family,digest,expires_at) SELECT user_id,family,$2,expires_at FROM refresh_tokens WHERE digest=$1",
          [digest, next],
        );
        await this.audit("admin.refresh", id, undefined, db);
        return { id, family };
      },
    );
    if (next && !result) throw new AuthError("invalid_grant");
    return result;
  }
  async partners() {
    return (
      await this.pool.query(
        "SELECT id,name,active FROM partners ORDER BY name,id",
      )
    ).rows;
  }
  async provision(
    actor: string,
    secretHash: string,
    partner: { name: string } | { id: string },
  ) {
    return this.transactions.run("identity.provision", async (db) => {
      // Rotation and deactivation both lock the partner before its credential rows.
      let id: string;
      if ("name" in partner) {
        id = (
          await db.query("INSERT INTO partners(name) VALUES($1) RETURNING id", [
            partner.name,
          ])
        ).rows[0].id;
      } else {
        id = partner.id;
        if (
          !(
            await db.query(
              "SELECT id FROM partners WHERE id=$1 AND active FOR UPDATE",
              [id],
            )
          ).rowCount
        )
          throw new AuthError("partner_not_found");
        await db.query(
          "UPDATE partner_credentials SET revoked_at=now() WHERE partner_id=$1 AND revoked_at IS NULL",
          [id],
        );
      }
      const result = await db.query(
        "INSERT INTO partner_credentials(partner_id,secret_hash) VALUES($1,$2) RETURNING client_id",
        [id, secretHash],
      );
      await this.audit(
        "name" in partner ? "partner.create" : "partner.rotate",
        actor,
        id,
        db,
      );
      return { partner_id: id, client_id: result.rows[0].client_id as string };
    });
  }
  async deactivate(actor: string, id: string) {
    await this.transactions.run("identity.deactivate", async (db) => {
      if (
        !(await db.query("UPDATE partners SET active=false WHERE id=$1", [id]))
          .rowCount
      )
        throw new AuthError("partner_not_found");
      await db.query(
        "UPDATE partner_credentials SET revoked_at=now() WHERE partner_id=$1 AND revoked_at IS NULL",
        [id],
      );
      await this.audit("partner.deactivate", actor, id, db);
    });
  }
}
