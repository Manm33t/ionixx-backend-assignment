import { TransactionManager } from "../database/transaction-manager.js";
import type { Pool } from "pg";
import { schedule } from "../domain/calendar.js";
export async function databaseSchedule(pool: Pool, now: Date) {
  const { rows } = await pool.query<{ day: string }>(
    "SELECT to_char(holiday_date,'YYYY-MM-DD') AS day FROM holidays WHERE holiday_date >= $1::date",
    [now.toISOString().slice(0, 10)],
  );
  return schedule(now, new Set(rows.map((row) => row.day)));
}

import type { PoolClient } from "pg";
import {
  HolidayError,
  type Holiday,
  type Change,
  type HolidayRepository,
} from "../services/holiday.service.js";
import { stageCsv } from "./holiday-csv.js";

const columns = "to_char(holiday_date,'YYYY-MM-DD') AS date,name";
async function read(db: Pool | PoolClient, date?: string) {
  return (
    await db.query<Holiday>(
      "SELECT " +
        columns +
        " FROM holidays WHERE ($1::date IS NULL OR holiday_date=$1) ORDER BY holiday_date",
      [date ?? null],
    )
  ).rows;
}
async function mutate(db: PoolClient, change: Change) {
  const returning = " RETURNING " + columns;
  switch (change.kind) {
    case "create":
      return db.query<Holiday>(
        "INSERT INTO holidays(holiday_date,name) VALUES($1,$2)" + returning,
        [change.data.date, change.data.name],
      );
    case "update":
      return db.query<Holiday>(
        "UPDATE holidays SET holiday_date=COALESCE($2,holiday_date),name=COALESCE($3,name) WHERE holiday_date=$1" +
          returning,
        [change.date, change.data.date, change.data.name],
      );
    case "delete":
      return db.query<Holiday>(
        "DELETE FROM holidays WHERE holiday_date=$1" + returning,
        [change.date],
      );
  }
}

export class PostgresHolidays implements HolidayRepository {
  constructor(
    private pool: Pool,
    private file: string,
    private readonly transactions = new TransactionManager(pool),
  ) {}
  list(date?: string) {
    return read(this.pool, date);
  }
  change(change: Change) {
    return this.synchronize(change);
  }
  // Serialize writers through publication. Closing this dedicated connection releases
  // the session lock even when the filesystem or transaction fails.
  async synchronize(change?: Change) {
    try {
      const result = await this.transactions.run(
        "holidays.synchronize",
        async (db) => {
          await db.query("SELECT pg_advisory_lock(70194,1)");
          const row = change ? (await mutate(db, change)).rows[0] : undefined;
          if (change && !row) return { row, staged: undefined };
          return { row, staged: await stageCsv(this.file, await read(db)) };
        },
        {
          dedicatedSession: true,
          afterCommit: async ({ staged }) => {
            try {
              await staged?.publish();
            } catch {
              throw new HolidayError(
                "CSV_SYNC_FAILED",
                "Database saved. CSV publication failed. Restart the API to resync.",
              );
            }
          },
          discard: async ({ staged }) => {
            await staged?.discard();
          },
        },
      );
      return result.row;
    } catch (error) {
      if ((error as { code?: string }).code === "23505")
        throw new HolidayError(
          "HOLIDAY_EXISTS",
          "A holiday already exists on this date",
        );
      throw error;
    }
  }
}
