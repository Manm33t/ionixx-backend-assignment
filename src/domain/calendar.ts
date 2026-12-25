export function schedule(now: Date, closed: ReadonlySet<string>) {
  const date = new Date(now);
  while (
    [0, 6].includes(date.getUTCDay()) ||
    closed.has(date.toISOString().slice(0, 10))
  ) {
    date.setUTCHours(24, 0, 0, 0);
  }
  return date.toISOString();
}
