import { randomUUID } from "node:crypto";
import { OrderError, type OrderInput, type Position } from "../domain/order.js";
import { split } from "../domain/allocation.js";
import type {
  Writer,
  Reader,
  HistoryScope,
  Receipt,
  Result,
} from "./order.repository.js";

interface OrderDependencies {
  store: Writer & Reader;
  clock: () => Date;
  execute: (now: Date) => Result<string>;
  precision: number;
  priceFor: (p: Position) => string;
}
export class OrderService {
  constructor(private readonly dependencies: Readonly<OrderDependencies>) {}
  list(userId: string, limit: number, offset: number, scope?: HistoryScope) {
    return this.dependencies.store.list(userId, limit, offset, scope);
  }
  async create(input: OrderInput, key?: string, partner?: string) {
    const { store, clock, execute, precision, priceFor } = this.dependencies;
    const { userId, side, amount } = input;
    const fingerprint = JSON.stringify(input);
    const prior = key && (await store.lookup(userId, key, partner));
    if (prior)
      return { order: this.resolveReceipt(prior, fingerprint), replayed: true };
    const now = clock();
    const result = split(input, precision, priceFor);
    const order = {
      id: randomUUID(),
      userId,
      side,
      amount,
      createdAt: now.toISOString(),
      executeAt: await execute(now),
      quantityPrecision: precision,
      ...result,
    };
    const saved = this.resolveReceipt(
      await store.save({ order, fingerprint }, key, partner),
      fingerprint,
    );
    // A concurrent insert can win after the initial lookup.
    return { order: saved, replayed: saved.id !== order.id };
  }
  private resolveReceipt(prior: Receipt, fingerprint: string) {
    if (prior.fingerprint !== fingerprint)
      throw new OrderError(
        "KEY_CONFLICT",
        "Key already used for another order",
        "Idempotency-Key",
      );
    return prior.order;
  }
}
