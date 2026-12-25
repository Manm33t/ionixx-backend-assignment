import { z } from "zod";
import { httpConfig } from "./http.js";
export const http = httpConfig(process.env);
export const precision = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().max(12))
  .parse(process.env.QUANTITY_PRECISION ?? "3");
export const port = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(65535))
  .parse(process.env.PORT ?? "3000");
export const production =
  z
    .enum(["development", "test", "production"])
    .parse(process.env.NODE_ENV ?? "development") === "production";
export const url = process.env.DATABASE_URL;
if (production && !url) throw Error("Production requires DATABASE_URL");
if (
  url !== undefined &&
  (!URL.canParse(url) ||
    !["postgres:", "postgresql:"].includes(new URL(url).protocol))
)
  throw Error("Invalid DATABASE_URL");
