import { it, expect } from "vitest";
import { holidays } from "../../src/config/holidays.js";
import { schedule } from "../../src/domain/calendar.js";
it("skips consecutive holidays and weekends across UTC year boundaries", () => {
  const closed = holidays("date,name\n2026-12-31,One\n2027-01-01,Two");
  expect(schedule(new Date("2026-12-31"), closed)).toBe(
    "2027-01-04T00:00:00.000Z",
  );
  expect(schedule(new Date("2027-01-03"), closed)).toBe(
    "2027-01-04T00:00:00.000Z",
  );
  const friday = new Date("2027-01-01T23:59:59.999Z");
  expect(schedule(friday, holidays("date,name"))).toBe(friday.toISOString());
  for (const rows of [
    "2027-02-29,X",
    "2027-01-01,A\n2027-01-01,B",
    "2027-01-01,",
  ])
    expect(() => holidays("date,name\n" + rows)).toThrow();
});
