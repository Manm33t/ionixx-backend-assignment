import { parse } from "csv-parse/sync";
export function holidays(csv: string) {
  const [header, ...rows]: string[][] = parse(csv, {
    bom: true,
    trim: true,
    skip_empty_lines: true,
  });
  if (header?.length !== 2 || header[0] !== "date" || header[1] !== "name")
    throw Error("Expected date,name header");
  const dates = new Set<string>();
  for (const [date, name] of rows) {
    if (
      !name ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      dates.has(date)
    )
      throw Error("Invalid or duplicate holiday: " + date);
    dates.add(date);
  }
  return dates;
}
