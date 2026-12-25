import { z } from "zod";
export const userId = z.string().regex(/^[A-Za-z0-9_.@-]{1,128}$/);
export const decimal = z.string().regex(/^(?:0|[1-9]\d{0,14})(\.\d{1,8})?$/);
export const body = z.strictObject({
  userId,
  side: z.enum(["BUY", "SELL"]),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,14})(\.\d{1,2})?$/),
  portfolio: z
    .array(
      z.strictObject({
        symbol: z
          .string()
          .regex(/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,19}$/)
          .toUpperCase(),
        weightPercent: decimal,
        price: decimal.optional(),
      }),
    )
    .min(1)
    .max(500),
});
export const keySchema = z.string().regex(/^[\x21-\x2b\x2d-\x7e]{1,128}$/);
export const headers = z.object({ "Idempotency-Key": keySchema.optional() });
export const query = z.strictObject({
  userId,
  limit: z
    .string()
    .regex(/^(?:[1-9]\d?|100)$/)
    .default("20"),
  offset: z
    .string()
    .regex(/^\d{1,9}$/)
    .default("0"),
});

export const adminQuery = query.extend({
  userId: userId.optional(),
  partnerId: z.uuid().optional(),
});
