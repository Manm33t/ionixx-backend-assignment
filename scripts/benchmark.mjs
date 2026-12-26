import { standalone } from "./standalone.mjs";
import assert from "node:assert/strict";
import { cpus } from "node:os";
console.log(process.version, process.platform, process.arch, cpus()[0].model);
for (const size of [2, 50, 500]) {
  await standalone(3, async (url, _logs, auth) => {
    const body = JSON.stringify({
      userId: "bench",
      side: "BUY",
      amount: "50000.00",
      portfolio: Array.from({ length: size }, (_, i) => ({
        symbol: "S" + i,
        weightPercent: String(100 / size),
      })),
    });
    async function send() {
      const start = performance.now();
      const response = await fetch(url, {
        method: "POST",
        headers: {
          ...auth,
          "Content-Type": "application/json",
          "Accept-Encoding": "identity",
        },
        body,
      });
      const result = await response.json();
      const elapsed = performance.now() - start;
      assert.equal(response.status, 201);
      assert.equal(result.lines.length, size);
      assert.equal(result.unallocatedAmount, "0.00");
      return elapsed;
    }
    for (let i = 0; i < 20; i++) await send();
    const samples = [];
    const start = performance.now();
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let i = 0; i < 50; i++) samples.push(await send());
      }),
    );
    const seconds = (performance.now() - start) / 1000;
    samples.sort((a, b) => a - b);
    console.log({
      size,
      requests: samples.length,
      p50Ms: samples[99].toFixed(2),
      p95Ms: samples[189].toFixed(2),
      requestsPerSecond: Math.round(samples.length / seconds),
    });
  });
}
