// Only spawned by the restart and benchmark harness. Excluded from the image.
import { createApp } from "../dist/app.js";
import { httpConfig } from "../dist/config/http.js";
import { readFile } from "node:fs/promises";
import { holidays } from "../dist/config/holidays.js";
import { schedule } from "../dist/domain/calendar.js";

const token = process.env.TEST_TOKEN;
if (!token) throw Error("Missing ephemeral test token");
const logger = {
  info: (message, meta) => console.log(JSON.stringify({ message, ...meta })),
  warn: console.warn,
  error: console.error,
};
const app = createApp({
  logger,
  http: httpConfig(process.env),
  precision: Number(process.env.QUANTITY_PRECISION),
  execute: async (now) =>
    schedule(now, holidays(await readFile("config/holidays.csv", "utf8"))),
  authenticate: (header) =>
    header === "Bearer " + token
      ? {
          id: "test",
          role: "partner",
          permissions: ["orders:read", "orders:create"],
        }
      : undefined,
});
const server = app.listen(Number(process.env.PORT), "127.0.0.1", () =>
  logger.info("Listening"),
);
process.once("SIGTERM", () => server.close());
