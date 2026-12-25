import { z } from "zod";
export const holidayDate = z.iso
  .date()
  .refine((d) => !d.startsWith("0000"), "Year must be positive");
export const holidayName = z
  .string()
  .trim()
  .min(1)
  .max(150)
  .regex(/^[^=+@\-\x00-\x1f][^\x00-\x1f]*$/, "Invalid holiday name");
export const holidayBody = z.strictObject({
  date: holidayDate,
  name: holidayName,
});
export const holidayUpdate = holidayBody
  .partial()
  .refine(
    (v) => v.date !== undefined || v.name !== undefined,
    "Supply date or name",
  );
