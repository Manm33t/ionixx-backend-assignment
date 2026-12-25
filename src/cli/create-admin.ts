import { Client } from "pg";
import { z } from "zod";
import { passwordHash } from "../services/identity.service.js";
// Provision through a separate owner connection. The API database role cannot create users.
const email = z.email().max(254).parse(process.env.ADMIN_EMAIL).toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!password || password.length < 16 || password.length > 256)
  throw Error("ADMIN_PASSWORD must be 16–256 characters");
const client = new Client();
await client.connect();
try {
  await client.query("INSERT INTO users(email,password_hash) VALUES($1,$2)", [
    email,
    await passwordHash(password),
  ]);
  console.log("Administrator created");
} finally {
  await client.end();
}
