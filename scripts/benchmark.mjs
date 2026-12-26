import { compose, localUrl, partnerToken } from "./local-api.mjs";
import assert from "node:assert/strict";
import { cpus, tmpdir } from "node:os";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

async function measure(persist) {
  const base = localUrl();
  const url = base + "/api/v1/orders";
  const auth = { Authorization: "Bearer " + (await partnerToken(base)) };
  console.log("PERSIST_ORDERS=" + persist);
  for (const size of [2, 50, 500]) {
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
  }
}

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), "portfolio-benchmark-"));
const project = "portfolio_bench_" + randomUUID().replaceAll("-", "");
try {
  for (const file of [
    "Dockerfile",
    ".dockerignore",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "src",
    "scripts",
    "db",
    "compose.yaml",
    "config/holidays.csv",
  ])
    cpSync(file, join(dir, file), { recursive: true });
  process.chdir(dir);
  delete process.env.COMPOSE_FILE;
  Object.assign(process.env, {
    COMPOSE_PROJECT_NAME: project,
    API_HOST_PORT: "0",
    DB_HOST_PORT: "0",
    RATE_LIMIT_MAX: "10000",
    QUANTITY_PRECISION: "3",
    PERSIST_ORDERS: "false",
  });
  for (const key of ["POSTGRES_PASSWORD", "APP_PASSWORD", "JWT_SIGNING_KEY"])
    delete process.env[key];
  console.log(process.version, process.platform, process.arch, cpus()[0].model);
  try {
    execFileSync(process.execPath, ["scripts/setup.mjs"], { stdio: "inherit" });
    await measure(false);
    process.env.PERSIST_ORDERS = "true";
    compose(["up", "--no-deps", "--wait", "api"]);
    await measure(true);
  } finally {
    compose(["down", "--volumes", "--rmi", "local"]);
  }
} finally {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
}
