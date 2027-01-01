import { X509Certificate } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { directory, hostname } from "./private-config.mjs";
const run = promisify(execFile);
const original = {
  cert: readFileSync(join(directory, "cert.pem")),
  key: readFileSync(join(directory, "key.pem")),
};
const certificate = new X509Certificate(original.cert);
let current = original;
export async function fallbackCertificate(ip) {
  if (new X509Certificate(current.cert).checkIP(ip)) return;
  if (certificate.checkIP(ip)) return (current = original);
  if (!existsSync(join(directory, "allow-mkcert"))) return;
  // Opt-in only. Never install a CA, change system trust or replace the
  // user's original certificate. Only use the issuer already in use.
  const { stdout } = await run("mkcert", ["-CAROOT"]);
  const ca = new X509Certificate(
    await readFile(join(stdout.trim(), "rootCA.pem")),
  );
  if (!certificate.verify(ca.publicKey)) throw Error("Local issuer mismatch");
  const dir = await mkdtemp(join(directory, "lan-"));
  try {
    const cert = join(dir, "cert.pem"),
      key = join(dir, "key.pem");
    await run("mkcert", ["-cert-file", cert, "-key-file", key, hostname, ip], {
      timeout: 15000,
    });
    const next = { cert: await readFile(cert), key: await readFile(key) };
    const x = new X509Certificate(next.cert);
    if (!x.checkHost(hostname) || !x.checkIP(ip) || !x.verify(ca.publicKey))
      throw Error("Invalid replacement certificate");
    return (current = next);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
