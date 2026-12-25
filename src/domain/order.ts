export type Position = {
  symbol: string;
  weightPercent: string;
  price?: string;
};
export type OrderInput = {
  userId: string;
  side: "BUY" | "SELL";
  amount: string;
  portfolio: Position[];
};
export class OrderError extends Error {
  constructor(
    public code: string,
    message: string,
    public field: string,
  ) {
    super(message);
  }
}

export type OrderLine = Position & {
  price: string;
  targetAmount: string;
  quantity: string;
  value: string;
  skipped: boolean;
};
export type Order = Omit<OrderInput, "portfolio"> & {
  id: string;
  createdAt: string;
  executeAt: string;
  quantityPrecision: number;
  lines: OrderLine[];
  unallocatedAmount: string;
};
