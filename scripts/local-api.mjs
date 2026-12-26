import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

export function compose(args, extra = {}) {
  return execFileSync("docker", ["compose", ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    ...extra,
  })?.trim();
}

export const settings = (file) => parseEnv(readFileSync(file, "utf8"));

export function localUrl() {
  const address = compose(["port", "api", "3000"]);
  if (!/^127\.0\.0\.1:\d+$/.test(address))
    throw Error("Expected a local Compose API");
  return "http://" + address;
}

export async function exchange(base, path, body, headers = {}) {
  const response = await fetch(base + "/api/v1/" + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers,
    body,
  });
  if (!response.ok) throw Error(path + " returned HTTP " + response.status);
  return response.status === 204 ? undefined : response.json();
}

export async function partnerToken(base) {
  const { CLIENT_ID, CLIENT_SECRET } = settings(".env.partner");
  if (!CLIENT_ID || !CLIENT_SECRET) throw Error("Missing partner credentials");
  const basic = Buffer.from(CLIENT_ID + ":" + CLIENT_SECRET).toString("base64");
  const result = await exchange(
    base,
    "oauth/token",
    new URLSearchParams({ grant_type: "client_credentials" }),
    { Authorization: "Basic " + basic },
  );
  return result.access_token;
}
