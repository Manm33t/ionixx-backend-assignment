import { TransactionManager } from "../database/transaction-manager.js";
import type { Pool } from "pg";
import type { Order } from "../domain/order.js";
import type {
  Receipt,
  Reader,
  Writer,
  HistoryScope,
} from "../services/order.repository.js";
// Keep NUMERIC fields as decimal strings, including inside the aggregated lines.
const selectOrder = (
  admin = false,
) => `SELECT id,${admin ? 'partner_id AS "partnerId",' : ""}user_id AS "userId",side,amount::text,
created_at AS "createdAt", execute_at AS "executeAt",quantity_precision AS "quantityPrecision",
unallocated_amount::text AS "unallocatedAmount", fingerprint,
(SELECT json_agg(json_build_object('symbol',symbol,'weightPercent',weight_percent::text,
'price',price::text,'targetAmount',target_amount::text,'quantity',quantity::text,
'value',value::text,'skipped',quantity=0) ORDER BY position)
FROM order_lines WHERE order_id=o.id) AS lines FROM orders o WHERE ${admin ? "(user_id=$1 OR $1='') AND (partner_id=$2 OR $2::uuid IS NULL)" : "user_id=$1 AND partner_id=$2"}`;
type Row = Omit<Order, "createdAt" | "executeAt"> & {
  createdAt: Date;
  executeAt: Date;
  fingerprint: string;
};
function receipt({ fingerprint, createdAt, executeAt, ...rest }: Row): Receipt {
  return {
    fingerprint,
    order: {
      ...rest,
      createdAt: createdAt.toISOString(),
      executeAt: executeAt.toISOString(),
    },
  };
}
export class PostgresOrders implements Reader, Writer {
  constructor(
    private readonly pool: Pool,
    private readonly transactions = new TransactionManager(pool),
  ) {}
  async list(
    user: string,
    limit: number,
    offset: number,
    scope?: HistoryScope,
  ) {
    if (!scope) throw Error("Missing partner scope");
    const { rows } = await this.pool.query<Row>(
      selectOrder(scope.role === "admin") +
        " ORDER BY sequence_no DESC LIMIT $3 OFFSET $4",
      [user, scope.partnerId, limit, offset],
    );
    return rows.map((row) => receipt(row).order);
  }
  async lookup(user: string, key: string, partner?: string) {
    if (!partner || !user) throw Error("Missing partner scope");
    const { rows } = await this.pool.query<Row>(
      selectOrder() + " AND idempotency_key=$3",
      [user, partner, key],
    );
    return rows[0] && receipt(rows[0]);
  }
  async save(candidate: Receipt, key?: string, partner?: string) {
    if (!partner) throw Error("Missing partner scope");

    const o = candidate.order;
    return this.transactions.run("orders.save", async (client) => {
      const inserted = await client.query(
        `INSERT INTO orders
 (id,user_id,side,amount,created_at,execute_at,quantity_precision,unallocated_amount,idempotency_key,fingerprint,partner_id)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
 ON CONFLICT (partner_id,user_id,idempotency_key) DO NOTHING`,
        [
          o.id,
          o.userId,
          o.side,
          o.amount,
          o.createdAt,
          o.executeAt,
          o.quantityPrecision,
          o.unallocatedAmount,
          key,
          key ? candidate.fingerprint : null,
          partner,
        ],
      );
      if (!inserted.rowCount) {
        const { rows } = await client.query<Row>(
          selectOrder() + " AND idempotency_key=$3",
          [o.userId, partner, key],
        );
        return receipt(rows[0]);
      }
      await client.query(
        `INSERT INTO order_lines(order_id,position,symbol,weight_percent,price,target_amount,quantity,value)
 SELECT $1,ord-1,line->>'symbol',(line->>'weightPercent')::numeric,(line->>'price')::numeric,
 (line->>'targetAmount')::numeric,(line->>'quantity')::numeric,(line->>'value')::numeric
 FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS x(line,ord)`,
        [o.id, JSON.stringify(o.lines)],
      );

      return candidate;
    });
  }
}
