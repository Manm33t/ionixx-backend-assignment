# Authentication and permissions

The Docker API uses PostgreSQL and listens at http://127.0.0.1:3000/api/v1. Use HTTPS outside local development.

## Local credentials

For local development, `npm run setup` provisions both accounts. Run `npm run --silent token` to obtain a partner JWT. For manual deployment, [provision an administrator](#provision-a-fresh-installation) and register a partner. The examples read .env.admin and .env.partner. Both are ignored by Git. Use a secret manager for deployments. Keep client secrets on the partner's server. Never ship them to a browser or mobile app.

The examples require Node.js 22.14+ and a running Docker API. The following shell commands capture access tokens without printing them.

### Partner client credentials

```sh
BASE=http://127.0.0.1:3000/api/v1
PARTNER_TOKEN=$(node --env-file=.env.partner --input-type=module -e '
const basic = Buffer.from(process.env.CLIENT_ID + ":" + process.env.CLIENT_SECRET).toString("base64")
const r = await fetch("http://127.0.0.1:3000/api/v1/oauth/token", {
  method: "POST", headers: {Authorization: "Basic " + basic},
  body: new URLSearchParams({grant_type:"client_credentials"})
})
if (!r.ok) throw Error(String(r.status))
console.log((await r.json()).access_token)')
curl -H "Authorization: Bearer $PARTNER_TOKEN" "$BASE/orders?userId=u1"
```

Use HTTP Basic with client_id and client_secret. POST a form with grant_type=client_credentials. The optional scope parameter takes a space-separated subset of orders:create, orders:read and holidays:read. The default grants all allowed scopes. The response includes access_token, token_type, expires_in and scope. Request another token after 600 seconds. Partners receive no refresh token. Customer userId is scoped to the partner derived from the verified JWT. Retry keys are unique per partner and user.

### Administrator login

```sh
BASE=http://127.0.0.1:3000/api/v1
ADMIN_TOKEN=$(node --env-file=.env.admin --input-type=module -e '
const r = await fetch("http://127.0.0.1:3000/api/v1/auth/login", {
  method: "POST", headers: {"Content-Type":"application/json"},
  body: JSON.stringify({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD})
})
if (!r.ok) throw Error(String(r.status))
console.log((await r.json()).access_token)')
curl -H "Authorization: Bearer $ADMIN_TOKEN" "$BASE/partners"
```

This short example discards the refresh token. A client needing a longer session must retain the returned refresh_token securely and replace it on each refresh. The session expires seven days after login. Reusing a spent refresh token revokes the whole session. Serialize refresh operations. Logout revokes the session including its outstanding access tokens. Administrators authenticate through a separate JSON login endpoint. There is no OAuth password grant.

| Method and path relative to /api/v1 | Access and request |
|---|---|
| POST /auth/login | JSON email and password |
| POST /auth/refresh | JSON refresh_token, returns a new access and refresh token |
| POST /auth/logout | JSON refresh_token, returns 204 |
| GET /partners | Admin only, returns IDs, names and active status |
| POST /partners | Admin only, JSON name, returns partner_id, client_id and client_secret once |
| POST /partners/{id}/rotate | Admin only, replaces the client ID and secret and invalidates previous partner tokens |
| DELETE /partners/{id} | Admin only, deactivates the partner and retains order history |
| POST /orders | Partner with orders:create |
| GET /orders | Partner with orders:read and required userId. Admin may omit userId and optionally filter by partnerId |
| GET /holidays and /holidays/{date} | Admin or partner with holidays:read |
| POST, PATCH, DELETE holiday endpoints | Admin with holidays:write |

Invalid or expired access tokens return 401. Insufficient permissions return 403. The login, refresh and client token endpoints share a limit of 10 unsuccessful attempts per IP per 15 minutes. The general API limit also applies.

## Provision a fresh installation

Complete the database setup in [DATABASE.md](DATABASE.md) first. For a new Docker stack with no administrator, use an owner connection only for this one-off command. Avoid overwriting existing credentials.

```sh
umask 077
test -e .env.admin || printf 'ADMIN_EMAIL=admin@portfolio.test\nADMIN_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .env.admin
export PGPASSWORD="$(node --env-file=.env -p 'process.env.POSTGRES_PASSWORD')"
docker compose run --rm --no-deps -T -e PGHOST=db -e PGDATABASE=portfolio -e PGUSER=postgres -e PGPASSWORD --env-from-file .env.admin api node dist/cli/create-admin.js
unset PGPASSWORD
```

For a separate PostgreSQL installation, supply PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSWORD to the compiled CLI together with ADMIN_EMAIL and ADMIN_PASSWORD. The API database role cannot create administrators. Use an authorized database operator to deactivate an administrator by setting users.active to false and revoking that user's refresh_tokens. Provision partners through POST /partners after administrator login. Save client_id and client_secret as CLIENT_ID and CLIENT_SECRET in the local .env.partner file for the example above.

## Operations

The service uses jose for HS256 JWT signing and verification and @node-rs/argon2 for Argon2id password hashing. JWT_SIGNING_KEY is a separate random 32-byte secret encoded as 64 hex characters. Changing it invalidates access tokens. Keep it consistent across replicas of the same environment. The API checks the account, client or session and current permission grants in PostgreSQL on each request. Only digests of generated client secrets and refresh tokens are persisted. The audit_logs table records identity and partner lifecycle events. Define a retention policy for expired refresh tokens and audit rows before external rollout.
