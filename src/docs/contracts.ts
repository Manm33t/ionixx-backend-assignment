import { z } from "zod";
export const json = (schema: unknown, example?: unknown) => ({
  "application/json": { schema, example },
});
export const schema = (type: z.ZodType) =>
  z.toJSONSchema(type, { io: "input", target: "openapi-3.0" });
export const requestBody = (type: z.ZodType, example: unknown) => ({
  required: true,
  content: json(schema(type), example),
});
export const response = (
  description: string,
  type: z.ZodType,
  example?: unknown,
) => ({ description, content: json(schema(type), example) });
const failures: Record<number, [string, string]> = {
  400: ["INVALID_INPUT", "Invalid request"],
  401: ["UNAUTHORIZED", "Valid credentials required"],
  403: ["FORBIDDEN", "Insufficient permissions"],
  404: ["NOT_FOUND", "Resource not found"],
  409: ["KEY_CONFLICT", "Idempotency key already used for another order"],
  413: ["INVALID_BODY", "Request body too large"],
  415: ["UNSUPPORTED_MEDIA_TYPE", "Send application/json"],
  422: ["INVALID_WEIGHTS", "Weights must total 100%"],
  429: ["RATE_LIMITED", "Too many requests. Retry later."],
  500: ["INTERNAL_ERROR", "Unable to process request"],
  503: ["DATABASE_BUSY", "Database temporarily busy. Retry later."],
};
const error = z.object({
  code: z.string(),
  message: z.string(),
  error: z.string().optional(),
  details: z
    .array(z.object({ field: z.string(), message: z.string().optional() }))
    .optional(),
});
export function errors(...codes: number[]) {
  return Object.fromEntries(
    [...codes, 429, 500].map((status) => {
      const [code, message] = failures[status];
      return [status, response(message, error, { code, message })];
    }),
  );
}
export const bearer = { type: "http", scheme: "bearer", bearerFormat: "JWT" };
export const secured = [{ accessToken: [] }];
export const noContent = { description: "Success, empty response" };
