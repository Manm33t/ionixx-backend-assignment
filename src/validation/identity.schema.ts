import { z } from "zod";
export const login = z.strictObject({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(1).max(256),
});
export const refresh = z.strictObject({
  refresh_token: z.string().regex(/^[\w-]{43}$/),
});
export const partnerBody = z.strictObject({
  name: z.string().trim().min(1).max(128),
});
export const grant = z.object({
  grant_type: z.string(),
  scope: z.string().max(256).optional(),
});
