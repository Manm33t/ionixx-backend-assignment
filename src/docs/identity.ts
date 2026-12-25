import { z } from "zod";
import {
  login,
  refresh,
  partnerBody,
  grant,
} from "../validation/identity.schema.js";
import {
  response,
  requestBody,
  errors,
  schema,
  noContent,
} from "./contracts.js";
const tokens = z.object({
  access_token: z.string(),
  token_type: z.literal("Bearer"),
  expires_in: z.number(),
  scope: z.string(),
});
const session = tokens.extend({ refresh_token: z.string() });
const credentials = z.object({
  partner_id: z.uuid(),
  client_id: z.uuid(),
  client_secret: z.string(),
});
const partner = z.object({
  id: z.uuid(),
  name: z.string(),
  active: z.boolean(),
});
const publicPost = { security: [], tags: ["Authentication"] };
const denied = errors(400, 401, 403, 503);
const admin = { tags: ["Partners"], description: "Requires partners:manage." };
const parameters = [
  { in: "path", name: "id", required: true, schema: schema(z.uuid()) },
];
const refreshBody = requestBody(refresh, {
  refresh_token: "replace-with-current-refresh-token",
});
export const identityPaths = {
  "/api/v1/oauth/token": {
    post: {
      ...publicPost,
      security: [{ clientCredentials: [] }],
      summary: "Exchange client ID and secret using HTTP Basic",
      requestBody: {
        required: true,
        content: {
          "application/x-www-form-urlencoded": {
            schema: schema(
              grant.extend({ grant_type: z.literal("client_credentials") }),
            ),
            example: {
              grant_type: "client_credentials",
              scope: "orders:read orders:create holidays:read",
            },
          },
        },
      },
      responses: {
        200: response("Ten-minute partner JWT", tokens),
        ...errors(400, 401, 413),
      },
    },
  },
  "/api/v1/auth/login": {
    post: {
      ...publicPost,
      summary: "Start an admin session",
      requestBody: requestBody(login, {
        email: "admin@example.test",
        password: "replace-locally",
      }),
      responses: {
        200: response("Admin tokens", session),
        ...errors(400, 401, 413, 415, 503),
      },
    },
  },
  "/api/v1/auth/refresh": {
    post: {
      ...publicPost,
      summary: "Rotate tokens once. Reuse revokes the session.",
      requestBody: refreshBody,
      responses: {
        200: response("New token pair", session),
        ...errors(400, 413, 415, 503),
      },
    },
  },
  "/api/v1/auth/logout": {
    post: {
      ...publicPost,
      summary: "Revoke admin session",
      requestBody: refreshBody,
      responses: { 204: noContent, ...errors(400, 413, 415, 503) },
    },
  },
  "/api/v1/partners": {
    get: {
      ...admin,
      summary: "List partners",
      responses: { 200: response("Partners", z.array(partner)), ...denied },
    },
    post: {
      ...admin,
      summary: "Create partner and return secret once",
      requestBody: requestBody(partnerBody, { name: "Example partner" }),
      responses: {
        201: response("Store the secret securely", credentials),
        ...denied,
        ...errors(413, 415),
      },
    },
  },
  "/api/v1/partners/{id}/rotate": {
    parameters,
    post: {
      ...admin,
      summary: "Replace partner credentials immediately",
      responses: {
        200: response("Replacement credentials", credentials),
        ...denied,
        ...errors(404),
      },
    },
  },
  "/api/v1/partners/{id}": {
    parameters,
    delete: {
      ...admin,
      summary: "Deactivate a partner",
      responses: { 204: noContent, ...denied, ...errors(404) },
    },
  },
};
