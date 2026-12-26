import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

const name = "portfolio-test-" + randomUUID();
const password = randomBytes(24).toString("hex");
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    env: { ...process.env, POSTGRES_PASSWORD: password },
  }).trim();

execFileSync("docker", ["build", "--tag", "portfolio-api:ci", "."], {
  stdio: "inherit",
});
docker(
  "run",
  "--detach",
  "--rm",
  "--name",
  name,
  "--publish",
  "127.0.0.1::5432",
  "--env",
  "POSTGRES_PASSWORD",
  "--env",
  "POSTGRES_DB=api_test",
  "postgres:18-bookworm",
);
try {
  for (let attempt = 0; ; attempt++) {
    const ready = docker(
      "exec",
      name,
      "sh",
      "-c",
      "pg_isready -h 127.0.0.1 -U postgres -d api_test || true",
    );
    if (ready.includes("accepting connections")) break;
    if (attempt >= 60)
      throw Error("Test PostgreSQL did not start within 30 seconds");
    await wait(500);
  }
  const address = docker("port", name, "5432/tcp");
  const env = {
    ...process.env,
    TEST_DATABASE_URL:
      "postgresql://postgres:" + password + "@" + address + "/api_test",
  };
  execFileSync(process.execPath, [process.env.npm_execpath, "run", "verify"], {
    env,
    stdio: "inherit",
  });
} finally {
  docker("stop", "--timeout", "5", name);
}
