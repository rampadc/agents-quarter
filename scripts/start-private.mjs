import { createApplication } from "../server/index.ts";
import { bind, currentAddresses, hostname, origin } from "./private-config.mjs";
import { spawn, execFileSync } from "node:child_process";
import { isIPv4 } from "node:net";
import { fallbackCertificate } from "./tower-certificate.mjs";

const { application, port, listenDesktop, syncLan } = await createApplication({
  privateAddress: hostname,
});
console.log("Desktop Tower listening at " + (await listenDesktop()));
console.log("Private Tower listening at " + origin);

const bonjour =
  process.platform === "darwin" &&
  hostname.endsWith(".local") &&
  !isIPv4(bind) &&
  execFileSync("/usr/sbin/scutil", ["--get", "LocalHostName"], {
    encoding: "utf8",
  })
    .trim()
    .toLowerCase() +
    ".local" ===
    hostname;
let advertisement;
let last = "";
let timer;
let stopped = false;
let running;
async function refresh() {
  const addresses = currentAddresses();
  const signature = addresses.slice().sort().join(",");
  if (signature !== last) {
    advertisement?.kill();
    advertisement = undefined;
    const bound = await syncLan(addresses);
    if (stopped) return;
    last = bound.slice().sort().join(",");
    console.log(
      bound.length ? "LAN listeners updated" : "Waiting for LAN connection",
    );
    const ip = bound.find(isIPv4);
    if (ip) {
      const tls = await fallbackCertificate(ip);
      if (tls && !stopped) await syncLan(bound, tls);
    }
  }
  if (bonjour && last && !advertisement && !stopped) {
    // macOS owns the host A/AAAA records. Advertise only on the selected
    // interface, without duplicating or competing with the host records.
    const child = spawn(
      "/usr/bin/dns-sd",
      [
        "-i",
        bind,
        "-R",
        "Agents Quarter",
        "_https._tcp",
        "local.",
        String(port),
        "path=/",
      ],
      { stdio: "ignore" },
    );
    advertisement = child;
    child.on("error", () => console.warn("Bonjour registration failed"));
    child.on("close", () => {
      if (advertisement === child) advertisement = undefined;
    });
  }
}
function poll() {
  running = refresh()
    .catch((error) => console.warn("Network refresh failed", error.message))
    .finally(() => {
      if (!stopped) timer = setTimeout(poll, 3000);
    });
}
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, async () => {
    stopped = true;
    clearTimeout(timer);
    advertisement?.kill();
    await running;
    await application.close();
  });
}
poll();
if (process.stdout.isTTY) await import("./tower-invite.mjs");
