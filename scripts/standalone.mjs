import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { createInterface } from "node:readline";
export async function standalone(precision, run) {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  const token = crypto.randomUUID();
  const child = spawn(process.execPath, ["scripts/test-server.mjs"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: {
      TEST_TOKEN: token,
      PATH: process.env.PATH,
      PORT: String(port),
      QUANTITY_PRECISION: String(precision),
      RATE_LIMIT_MAX: "100000",
    },
  });
  const exit = once(child, "exit");
  const lines = createInterface({ input: child.stdout });
  const logs = [];
  const timer = setTimeout(() => child.kill("SIGKILL"), 60000);
  try {
    const started = new Promise((resolve, reject) => {
      lines.on("line", (line) => {
        const log = JSON.parse(line);
        if (log.message === "Listening") resolve();
        else if (log.message === "request") logs.push(log);
      });
      child.once("exit", () => reject(Error("Server stopped before startup")));
    });
    await started;
    await run("http://127.0.0.1:" + port + "/api/v1/orders", logs, {
      Authorization: "Bearer " + token,
    });
  } finally {
    child.kill("SIGTERM");
    const [code] = await exit;
    clearTimeout(timer);
    assert.equal(code, 0);
  }
}

export async function verifyRestart() {
  for (const precision of [3, 7]) {
    await standalone(precision, async (url, logs, auth) => {
      const history = async () =>
        (await fetch(url + "?userId=u1", { headers: auth })).json();
      assert.deepEqual(await history(), []);
      for (const side of ["BUY", "SELL"]) {
        const input = {
          userId: "u1",
          side,
          amount: "100.00",
          portfolio: [
            { symbol: "AAPL", weightPercent: "60" },
            { symbol: "TSLA", weightPercent: "40" },
          ],
        };
        const response = await fetch(url, {
          method: "POST",
          headers: {
            ...auth,
            "Content-Type": "application/json",
            "Idempotency-Key": side,
          },
          body: JSON.stringify(input),
        });
        assert.equal(response.status, 201);
        const order = await response.json();
        assert.equal(order.side, side);
        assert.equal(order.quantityPrecision, precision);
        assert.deepEqual(
          order.lines.map((line) => line.targetAmount),
          ["60.00", "40.00"],
        );
        assert.deepEqual(
          order.lines.map((line) => line.quantity),
          [0.6, 0.4].map((n) => n.toFixed(precision)),
        );
      }
      assert.equal((await history()).length, 2);
      assert.ok(
        logs.some(
          (row) => row.method === "POST" && Number.isFinite(row.durationMs),
        ),
      );
    });
  }
  console.log(
    "Two standalone processes passed: BUY, SELL, precision 3/7, timing, empty history and fresh retry keys.",
  );
}
