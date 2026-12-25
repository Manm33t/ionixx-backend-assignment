import type { Order } from "../domain/order.js";
import type {
  Receipt,
  Reader,
  Writer,
  HistoryScope,
} from "../services/order.repository.js";
export class MemoryOrders implements Writer, Reader {
  private users = new Map<
    string,
    { history: Order[]; keys: Map<string, Receipt> }
  >();
  lookup(user: string, key: string, partner?: string) {
    return structuredClone(
      this.users.get(JSON.stringify([partner, user]))?.keys.get(key),
    );
  }
  save(receipt: Receipt, key?: string, partner?: string) {
    const prior = key && this.lookup(receipt.order.userId, key, partner);
    if (prior) return prior;
    const copy = structuredClone(receipt);
    const user = JSON.stringify([partner, copy.order.userId]);
    const bucket = this.users.get(user) ?? {
      history: new Array<Order>(),
      keys: new Map<string, Receipt>(),
    };
    bucket.history.push(copy.order);
    if (key) bucket.keys.set(key, copy);
    this.users.set(user, bucket);
    return receipt;
  }
  list(user: string, limit: number, offset: number, scope?: HistoryScope) {
    const history =
      this.users.get(JSON.stringify([scope?.partnerId, user]))?.history ?? [];
    const end = Math.max(0, history.length - offset);
    return structuredClone(
      history.slice(Math.max(0, end - limit), end).reverse(),
    );
  }
}
