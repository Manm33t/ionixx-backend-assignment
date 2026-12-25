import { randomUUID } from "node:crypto";
import { writeFile, rename, rm } from "node:fs/promises";
import type { Holiday } from "../services/holiday.service.js";

export async function stageCsv(file: string, rows: Holiday[]) {
  const temporary = file + "." + randomUUID() + ".tmp";
  const csv =
    "date,name\n" +
    rows
      .map(({ date, name }) => date + ',"' + name.replaceAll('"', '""') + '"\n')
      .join("");
  const discard = () => rm(temporary, { force: true });
  try {
    await writeFile(temporary, csv, { flag: "wx" });
  } catch (error) {
    await discard();
    throw error;
  }
  return { publish: () => rename(temporary, file), discard };
}
