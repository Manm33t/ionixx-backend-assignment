import { OrderError, type OrderInput, type Position } from "./order.js";
import { scale, units, format } from "../helpers/decimal.js";
export function split(
  input: OrderInput,
  precision: number,
  priceFor: (p: Position) => string,
) {
  const cents = units(input.amount, 2);
  if (cents <= 0n)
    throw new OrderError("INVALID_AMOUNT", "Amount must be positive", "amount");
  const symbols = new Set<string>();
  const denominator = 100n * scale;
  let sum = 0n,
    spare = cents;
  const rows = input.portfolio.map((p, index) => {
    const field = "portfolio." + index;
    if (symbols.has(p.symbol))
      throw new OrderError(
        "DUPLICATE_SYMBOL",
        "Symbols must be unique",
        field + ".symbol",
      );
    symbols.add(p.symbol);
    const weight = units(p.weightPercent),
      price = units(priceFor(p));
    if (weight <= 0n || price <= 0n)
      throw new OrderError(
        "INVALID_POSITION",
        "Weight and price must be positive",
        field + (weight <= 0n ? ".weightPercent" : ".price"),
      );
    sum += weight;
    const numerator = cents * weight;
    const target = numerator / denominator;
    spare -= target;
    return { p, price, target, remainder: numerator % denominator };
  });
  if (sum !== denominator)
    throw new OrderError(
      "INVALID_WEIGHTS",
      "Weights must total 100%",
      "portfolio",
    );
  // Stable sort breaks ties by input order without reordering the response.
  const ranked = [...rows].sort((a, b) => Number(b.remainder - a.remainder));
  for (let i = 0; i < Number(spare); i++) ranked[i].target++;
  const perCent = (scale / 100n) * 10n ** BigInt(precision);
  let balance = cents * perCent;
  const lines = rows.map(({ p, price, target }) => {
    const quantity = (target * perCent) / price;
    const value = quantity * price;
    balance -= value;
    return {
      ...p,
      price: format(price, 8),
      targetAmount: format(target, 2),
      quantity: format(quantity, precision, true),
      value: format(value, 8 + precision),
      skipped: quantity === 0n,
    };
  });
  if (lines.every((line) => line.skipped))
    throw new OrderError(
      "NO_TRADES",
      "All quantities round to zero",
      "portfolio",
    );
  return { lines, unallocatedAmount: format(balance, 8 + precision) };
}
