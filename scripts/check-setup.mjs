import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { localUrl, partnerToken } from "./local-api.mjs";

const base = localUrl();
const auth = { Authorization: "Bearer " + (await partnerToken(base)) };
const url = base + "/api/v1/orders";
assert.equal((await fetch(base + "/docs/")).status, 200);
assert.equal((await fetch(url)).status, 401);
const day = process.argv[2];
if (day) {
  const calendar = await fetch(base + "/api/v1/holidays/" + day, {
    headers: auth,
  });
  assert.equal(calendar.status, 200);
  assert.equal((await calendar.json()).date, day);
}
const userId = randomUUID();
const key = randomUUID();
let original;
for (const replayed of [false, true]) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      ...auth,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
    },
    body: JSON.stringify({
      userId,
      side: "BUY",
      amount: "100.00",
      portfolio: [
        { symbol: "AAPL", weightPercent: "60" },
        { symbol: "TSLA", weightPercent: "40" },
      ],
    }),
  });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("Idempotency-Replayed"), String(replayed));
  const order = await response.json();
  assert.deepEqual(
    order.lines.map((line) => line.targetAmount),
    ["60.00", "40.00"],
  );
  if (replayed) assert.deepEqual(order, original);
  original = order;
}
const history = await fetch(url + "?userId=" + userId, { headers: auth });
assert.deepEqual(await history.json(), [original]);
console.log(
  "Swagger, authentication, order allocation, replay and history passed.",
);
