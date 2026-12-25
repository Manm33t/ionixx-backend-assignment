export type Role = "partner" | "admin";
export type Principal = { id: string; role: Role; permissions: string[] };
export type Identity = Principal & { session: string };
export class AuthError extends Error {
  constructor(
    public code:
      | "invalid_client"
      | "invalid_scope"
      | "invalid_grant"
      | "invalid_request"
      | "unsupported_grant_type"
      | "invalid_login"
      | "partner_not_found",
  ) {
    super(code);
  }
}
