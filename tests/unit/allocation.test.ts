import { it, expect } from "vitest";
import { input } from "../fixtures/order.js";
import { split } from "../../src/domain/allocation.js";
it("supports precision changes and sub-cent balances", () => {
  const data = {
    ...input,
    amount: "10",
    portfolio: [{ symbol: "X", weightPercent: "100" }],
  };
  for (const digits of [3, 7]) {
    const result = split(data, digits, () => "30");
    expect(result.lines[0].quantity).toBe("0." + "3".repeat(digits));
    expect(result.unallocatedAmount).toBe("0." + "0".repeat(digits - 2) + "1");
  }
});
it("allocates a tied cent in input order and skips tiny quantities", () => {
  const result = split(
    {
      ...input,
      amount: "0.19",
      portfolio: input.portfolio.map((p) => ({ ...p, weightPercent: "50" })),
    },
    3,
    () => "100",
  );
  expect(result.lines).toMatchObject([
    { targetAmount: "0.10", skipped: false },
    { targetAmount: "0.09", skipped: true },
  ]);
  expect(result.unallocatedAmount).toBe("0.09");
});
it("reconciles exact values across varying weights and prices", () => {
  for (let w = 1; w < 100; w++) {
    const portfolio = input.portfolio.map((p, i) => ({
      ...p,
      weightPercent: String(i ? w : 100 - w),
    }));
    const result = split({ ...input, portfolio }, 3, (p) => p.price ?? "7.23");
    const scaled = (v: string) =>
      BigInt(v.split(".")[0] + (v.split(".")[1] ?? "").padEnd(5, "0"));
    let total = scaled(result.unallocatedAmount),
      target = 0n;
    for (const line of result.lines) {
      expect(scaled(line.value) <= scaled(line.targetAmount)).toBe(true);
      total += scaled(line.value);
      target += scaled(line.targetAmount);
    }
    expect(total).toBe(10000000n);
    expect(target).toBe(total);
  }
});

const single = { symbol: "ONE", weightPercent: "100" };
it("uses whole shares at precision zero and accounts for the remainder", () => {
  const result = split({ ...input, portfolio: [single] }, 0, () => "30");
  expect(result.lines[0]).toMatchObject({ quantity: "3", value: "90.00" });
  expect(result.unallocatedAmount).toBe("10.00");
});
it("preserves cents above Number.MAX_SAFE_INTEGER with an eight-place price", () => {
  const result = split(
    { ...input, amount: "999999999999999.99", portfolio: [single] },
    7,
    () => "0.00000001",
  );
  expect(result.lines[0].quantity).toBe("99999999999999999000000.0000000");
  expect(result.lines[0].value).toBe("999999999999999.99");
  expect(result.unallocatedAmount).toBe("0.00");
});
it("distributes the last cent to the largest fractional remainder", () => {
  const portfolio = ["33.33333333", "33.33333333", "33.33333334"].map(
    (weightPercent, i) => ({ symbol: "S" + i, weightPercent }),
  );
  const { lines } = split(
    { ...input, amount: "1.00", portfolio },
    3,
    () => "1",
  );
  expect(lines.map((line) => line.targetAmount)).toEqual([
    "0.33",
    "0.33",
    "0.34",
  ]);
});
it("rejects a basket whose only line cannot buy one increment", () => {
  expect(() =>
    split({ ...input, amount: "0.01", portfolio: [single] }, 3, () => "100"),
  ).toThrow("All quantities round to zero");
});
