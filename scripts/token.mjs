import { localUrl, partnerToken } from "./local-api.mjs";
console.log(await partnerToken(localUrl()));
