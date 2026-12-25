import { transactionConfig } from "./transactions.js";
import { Pool } from "pg";
import { url } from "./environment.js";
import { logger } from "./logger.js";
export const transactions = transactionConfig(process.env);
export const pool = url
  ? new Pool({
      connectionString: url,
      connectionTimeoutMillis: 5000,
      ...transactions.timeouts,
    })
  : undefined;
pool?.on("error", (error) =>
  logger.error("Pool error", { reason: error.message }),
);
export const ready = async () => {
  await pool?.query(
    "SELECT o.partner_id,l.symbol,h.holiday_date,u.id,r.permission FROM orders o, order_lines l, holidays h, users u, role_permissions r LIMIT 0",
  );
};
