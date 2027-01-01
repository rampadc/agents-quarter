import { join } from "node:path";
import { writeFileSync } from "node:fs";
import QRCode from "qrcode";
import { directory as dir, origin } from "./private-config.mjs";
import { invitation } from "../server/tower-access.ts";
const { url, expires } = invitation(dir, origin);
const qr = await QRCode.toDataURL(url, { width: 360 });
if (process.stdout.isTTY)
  console.log(await QRCode.toString(url, { type: "terminal", small: true }));
const file = join(dir, "Sign in.html");
writeFileSync(
  file,
  `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Private invitation</title><style>body{margin:8vh auto;max-width:420px;background:#142933;color:#ffebcb;text-align:center;font:16px/1.5 system-ui}img{width:min(90vw,320px);border-radius:16px}a{display:inline-block;background:#ffda9a;color:#142933;border-radius:10px;padding:12px 20px}</style>
<h1>Agents Quarter</h1><p>Scan privately with your phone or open on this Mac.</p>
<img alt="One-time sign-in" src="${qr}"><p><a href="${url}" rel="noreferrer">Open Tower</a></p>
One use · expires ${new Date(expires).toLocaleTimeString()}<p>Close this page after signing in.</p>`,
  { mode: 0o600 },
);
console.log("Private invitation ready at " + file);
