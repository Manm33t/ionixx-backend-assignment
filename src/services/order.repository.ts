import type { Order } from "../domain/order.js";
export type Receipt = { order: Order; fingerprint: string };
export type Result<T> = T | Promise<T>;
export interface Writer {
  lookup(
    user: string,
    key: string,
    partner?: string,
  ): Result<Receipt | undefined>;
  save(receipt: Receipt, key?: string, partner?: string): Result<Receipt>;
}
export type HistoryScope =
  | { role: "partner"; partnerId: string }
  | { role: "admin"; partnerId?: string };
export interface Reader {
  list(
    user: string,
    limit: number,
    offset: number,
    scope?: HistoryScope,
  ): Result<Order[]>;
}
