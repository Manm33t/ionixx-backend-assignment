import type { Role } from "../domain/identity.js";
export interface IdentityStore {
  permissions(role: Role): Promise<string[]>;
  active(role: Role, id: string, session: string): Promise<boolean>;
  client(id: string): Promise<{ id: string; secret_hash: string } | undefined>;
  admin(
    email: string,
  ): Promise<{ id: string; password_hash: string } | undefined>;
  audit(action: string, actor?: string, target?: string): Promise<void>;
  login(user: string, family: string, digest: string): Promise<void>;
  refresh(
    digest: string,
    next?: string,
  ): Promise<{ id: string; family: string } | undefined>;
  partners(): Promise<unknown[]>;
  provision(
    actor: string,
    secretHash: string,
    partner: { name: string } | { id: string },
  ): Promise<{ partner_id: string; client_id: string }>;
  deactivate(actor: string, id: string): Promise<void>;
}
