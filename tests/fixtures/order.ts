import type { OrderInput } from "../../src/domain/order.js";
export const input: OrderInput = {
  userId: "u1",
  side: "BUY",
  amount: "100.00",
  portfolio: [
    { symbol: "AAPL", weightPercent: "60" },
    { symbol: "TSLA", weightPercent: "40", price: "80" },
  ],
};
