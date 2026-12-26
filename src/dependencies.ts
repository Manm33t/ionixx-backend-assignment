import type { Pool } from "pg";
import type { Logger } from "./config/logger.js";
import type { transactionConfig } from "./config/transactions.js";
import { TransactionManager } from "./database/transaction-manager.js";
import { HolidayService } from "./services/holiday.service.js";
import { IdentityService } from "./services/identity.service.js";
import { IdentityRepository } from "./repositories/postgres.identity.js";
import { MemoryOrders } from "./repositories/memory.orders.js";
import { PostgresOrders } from "./repositories/postgres.orders.js";
import {
  databaseSchedule,
  PostgresHolidays,
} from "./repositories/postgres.holidays.js";
export async function dependencies(
  pool: Pool,
  file: string,
  logger: Logger,
  transactions: ReturnType<typeof transactionConfig>,
  signingKey: string,
  persistOrders: boolean,
) {
  const manager = new TransactionManager(pool, transactions.retry, logger);
  const identity = new IdentityService(
    new IdentityRepository(pool, manager),
    signingKey,
  );
  const authenticate = identity.authenticate.bind(identity);
  const calendar = new PostgresHolidays(pool, file, manager);
  await calendar.synchronize();
  return {
    store: persistOrders
      ? new PostgresOrders(pool, manager)
      : new MemoryOrders(),
    execute: (now: Date) => databaseSchedule(pool, now),
    identity,
    authenticate,
    holidayApi: { service: new HolidayService(calendar), authenticate },
  };
}
