// Prices and percentages use eight fractional digits internally.
export const scale = 100000000n;
export function units(decimal: string, digits = 8) {
  const [whole, fraction = ""] = decimal.split(".");
  return BigInt(whole + fraction.padEnd(digits, "0"));
}
export function format(value: bigint, digits: number, fixed = false) {
  if (!digits) return String(value);
  const s = String(value).padStart(digits + 1, "0");
  const fraction = s.slice(-digits);
  return (
    s.slice(0, -digits) +
    "." +
    (fixed ? fraction : fraction.replace(/0+$/, "").padEnd(2, "0"))
  );
}
