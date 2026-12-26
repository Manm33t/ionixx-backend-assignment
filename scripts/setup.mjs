import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import {
  compose,
  exchange,
  localUrl,
  partnerToken,
  settings,
} from "./local-api.mjs";

const secret = () => randomBytes(32).toString("hex");
function create(file, values) {
  const text = Object.entries(values)
    .map(([key, value]) => key + "=" + value)
    .join("\n");
  writeFileSync(file, text + "\n", { flag: "wx", mode: 0o600 });
}

if (!existsSync(".env"))
  create(".env", {
    // Match the checkout owner for the writable CSV bind mount on Linux.
    ...(process.platform === "linux" && process.getuid() !== 0
      ? { API_USER: process.getuid() + ":" + process.getgid() }
      : {}),
    POSTGRES_PASSWORD: secret(),
    APP_PASSWORD: secret(),
    JWT_SIGNING_KEY: secret(),
    PERSIST_ORDERS: "false",
    ENABLE_SWAGGER: "true",
  });
const env = settings(".env");
if (!env.POSTGRES_PASSWORD) throw Error("Set POSTGRES_PASSWORD in .env first");
compose(["up", "--build", "--wait", "--wait-timeout", "120"], {
  stdio: "inherit",
});
const base = localUrl();
const empty =
  compose([
    "exec",
    "-T",
    "db",
    "psql",
    "-U",
    "postgres",
    "-d",
    "portfolio",
    "-Atc",
    "SELECT NOT EXISTS (SELECT FROM users)",
  ]) === "t";
if (empty) {
  if (!existsSync(".env.admin"))
    create(".env.admin", {
      ADMIN_EMAIL: "admin@portfolio.test",
      ADMIN_PASSWORD: secret(),
    });
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = settings(".env.admin");
  compose(
    [
      "exec",
      "-T",
      "-e",
      "PGHOST=db",
      "-e",
      "PGDATABASE=portfolio",
      "-e",
      "PGUSER=postgres",
      "-e",
      "PGPASSWORD",
      "-e",
      "ADMIN_EMAIL",
      "-e",
      "ADMIN_PASSWORD",
      "api",
      "node",
      "dist/cli/create-admin.js",
    ],
    {
      env: {
        ...process.env,
        PGPASSWORD: env.POSTGRES_PASSWORD,
        ADMIN_EMAIL,
        ADMIN_PASSWORD,
      },
    },
  );
}

if (!existsSync(".env.partner")) {
  if (!existsSync(".env.admin"))
    throw Error(
      "Existing database. Restore .env.admin or .env.partner before setup.",
    );
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } =
    settings(".env.admin");
  const json = { "Content-Type": "application/json" };
  const admin = await exchange(
    base,
    "auth/login",
    JSON.stringify({ email, password }),
    json,
  );
  try {
    const partner = await exchange(
      base,
      "partners",
      JSON.stringify({ name: "Local assessment partner" }),
      { ...json, Authorization: "Bearer " + admin.access_token },
    );
    create(".env.partner", {
      CLIENT_ID: partner.client_id,
      CLIENT_SECRET: partner.client_secret,
    });
  } finally {
    await exchange(
      base,
      "auth/logout",
      JSON.stringify({ refresh_token: admin.refresh_token }),
      json,
    );
  }
}
const token = await partnerToken(base);
const history = await fetch(base + "/api/v1/orders?userId=setup", {
  redirect: "error",
  headers: { Authorization: "Bearer " + token },
});
if (!history.ok)
  throw Error("Order history check failed with HTTP " + history.status);
console.log(
  "Authenticated API ready at " +
    base +
    ". Run npm run --silent token for a partner JWT.",
);
if ((process.env.ENABLE_SWAGGER ?? env.ENABLE_SWAGGER) === "true")
  console.log(base + "/docs/");
