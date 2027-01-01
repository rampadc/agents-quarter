import { X509Certificate } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { isIPv4, isIP } from "node:net";
import { networkInterfaces } from "node:os";

export const directory = join(
  process.env.AGENT_QUARTER_DATA_DIR || join(homedir(), ".agent-quarter"),
  "tower-https",
);
const read = (name) => readFileSync(join(directory, name), "utf8").trim();
export const hostname = read("hostname").toLowerCase();
if (isIP(hostname) || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(hostname))
  throw Error("Set a stable DNS hostname in tower-https/hostname");
export const bind = read("address");
if (!bind || bind === "0.0.0.0")
  throw Error("Specify a single LAN interface or address");
export function currentAddresses(interfaces = networkInterfaces()) {
  if (isIPv4(bind)) return [bind];
  return (interfaces[bind] ?? [])
    .filter((n) => !n.internal)
    .flatMap((n) => {
      if (n.family === "IPv4") return [n.address];
      // Bonjour clients can prefer IPv6. Never bind globally routed IPv6.
      if (/^fe[89ab]/i.test(n.address))
        return [n.address.split("%")[0] + "%" + bind];
      return /^f[cd]/i.test(n.address) ? [n.address] : [];
    });
}
export const origin =
  "https://" + hostname + ":" + Number(process.env.AGENT_QUARTER_PORT || 4310);
if (!new X509Certificate(read("cert.pem")).checkHost(hostname))
  throw Error("TLS certificate does not match configured Tower hostname");
