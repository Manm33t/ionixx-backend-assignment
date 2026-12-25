export type Holiday = { date: string; name: string };
export type Change =
  | { kind: "create"; data: Holiday }
  | { kind: "update"; date: string; data: Partial<Holiday> }
  | { kind: "delete"; date: string };
export interface HolidayRepository {
  list(date?: string): Promise<Holiday[]>;
  change(change: Change): Promise<Holiday | undefined>;
}
export class HolidayError extends Error {
  constructor(
    public code: "HOLIDAY_NOT_FOUND" | "HOLIDAY_EXISTS" | "CSV_SYNC_FAILED",
    message: string,
  ) {
    super(message);
  }
}
export class HolidayService {
  constructor(private readonly repository: HolidayRepository) {}
  list() {
    return this.repository.list();
  }
  async get(date: string) {
    return this.requireHoliday((await this.repository.list(date))[0]);
  }
  async create(data: Holiday) {
    return this.requireHoliday(
      await this.repository.change({ kind: "create", data }),
    );
  }
  async update(date: string, data: Partial<Holiday>) {
    return this.requireHoliday(
      await this.repository.change({ kind: "update", date, data }),
    );
  }
  async remove(date: string) {
    return this.requireHoliday(
      await this.repository.change({ kind: "delete", date }),
    );
  }
  private requireHoliday(row?: Holiday) {
    if (!row)
      throw new HolidayError("HOLIDAY_NOT_FOUND", "No holiday on this date");
    return row;
  }
}
