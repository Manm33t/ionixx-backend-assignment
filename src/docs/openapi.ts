import { z } from "zod";
import { body, keySchema, query } from "../validation/order.schema.js";
import { ordersPath } from "../routes/order.routes.js";
import {
  response,
  requestBody,
  errors,
  bearer,
  secured,
  schema,
} from "./contracts.js";
import { holidaySpec } from "./holidays.js";
import { identityPaths } from "./identity.js";
const portfolio = [
  { symbol: "AAPL", weightPercent: "60" },
  { symbol: "TSLA", weightPercent: "40" },
];
const input = { userId: "u1", side: "BUY", amount: "100.00", portfolio };
const line = z.object({
  symbol: z.string(),
  weightPercent: z.string(),
  price: z.string(),
  targetAmount: z.string(),
  quantity: z.string(),
  value: z.string(),
  skipped: z.boolean(),
});
const order = body.omit({ portfolio: true }).extend({
  id: z.uuid(),
  partnerId: z.uuid().optional(),
  createdAt: z.iso.datetime(),
  executeAt: z.iso.datetime(),
  quantityPrecision: z.number().int().min(0).max(12),
  unallocatedAmount: z.string(),
  lines: z.array(line),
});
const example = {
  id: "121a7cf9-5d75-48a2-8213-64d8dedd00a1",
  userId: input.userId,
  side: input.side,
  amount: input.amount,
  createdAt: "2027-01-02T12:00:00.000Z",
  executeAt: "2027-01-04T00:00:00.000Z",
  quantityPrecision: 3,
  unallocatedAmount: "0.00",
  lines: portfolio.map((p, i) => ({
    ...p,
    price: "100.00",
    quantity: i ? "0.400" : "0.600",
    targetAmount: p.weightPercent + ".00",
    value: p.weightPercent + ".00",
    skipped: false,
  })),
};
const health = (description: string) => ({
  description,
  content: {
    "text/plain": { schema: { type: "string" }, example: description },
  },
});
function contract(database: boolean) {
  const parameters: object[] = Object.entries(query.shape).map(
    ([name, type]) => ({
      name,
      in: "query",
      required: !database && name === "userId",
      schema: schema(type),
      example: name === "userId" ? "u1" : undefined,
    }),
  );
  if (database)
    parameters.push({
      name: "partnerId",
      in: "query",
      description: "Admin filter only",
      schema: schema(z.uuid()),
    });
  const protectedErrors = database ? errors(401, 403, 503) : {};
  return {
    openapi: "3.1.0",
    info: {
      title: database
        ? "Portfolio API — PostgreSQL"
        : "Portfolio API — standalone",
      version: "1.0.0",
      description: database
        ? "Partner client credentials and administrator sessions. Use bearer JWTs for protected operations."
        : "In-memory history and retry keys clear on restart. No credentials required.",
    },
    ...(database
      ? {
          components: {
            securitySchemes: {
              accessToken: bearer,
              clientCredentials: { type: "http", scheme: "basic" },
            },
          },
          security: secured,
        }
      : {}),
    paths: {
      [ordersPath]: {
        post: {
          summary: "Split a USD BUY or SELL order",
          description:
            "Supply positive decimal strings. Weights must sum to 100. Missing prices default to $100. Quantities round down. Reuse the same key and payload for retries.",
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              schema: schema(keySchema),
            },
          ],
          requestBody: requestBody(body, input),
          responses: {
            201: response(
              "Saved instructions or original replay",
              order,
              example,
            ),
            ...errors(400, 409, 413, 415, 422),
            ...protectedErrors,
          },
        },
        get: {
          summary: "List order history, newest first",
          description: database
            ? "Partners must supply userId. Administrators may filter by partnerId and userId."
            : "Supply userId. Offset starts at zero.",
          parameters,
          responses: {
            200: response("Order snapshots", z.array(order), [example]),
            ...errors(400),
            ...protectedErrors,
          },
        },
      },
      "/health/live": {
        get: {
          summary: "Process liveness",
          security: [],
          responses: { 200: health("OK") },
        },
      },
      "/health/ready": {
        get: {
          summary: "Dependency readiness",
          security: [],
          responses: { 200: health("OK"), 503: health("Service Unavailable") },
        },
      },
      ...(database ? { ...identityPaths, ...holidaySpec.paths } : {}),
    },
  };
}
export const spec = contract(false);
export const databaseSpec = contract(true);
