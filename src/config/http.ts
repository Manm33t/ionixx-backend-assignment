import { z } from "zod";
const positive = (max: number) =>
  z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().max(max));
const origin = z
  .string()
  .trim()
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && url.origin === value;
  }, "Use an HTTP(S) origin without a path, credentials or wildcard");
const schema = z.object({
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default("")
    .transform((value) => (value.trim() ? value.split(",") : []))
    .pipe(z.array(origin)),
  RATE_LIMIT_WINDOW_MS: positive(2147483647).default(900000),
  RATE_LIMIT_MAX: positive(10000000).default(100),
  REQUEST_TIMEOUT_MS: positive(600000).default(30000),
  LOG_LEVEL: z
    .enum(["error", "warn", "info", "http", "verbose", "debug", "silly"])
    .default("info"),
});
export function httpConfig(env: NodeJS.ProcessEnv) {
  return schema.parse(env);
}
export type HttpConfig = ReturnType<typeof httpConfig>;
