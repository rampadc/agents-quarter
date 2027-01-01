import { networkInterfaces } from "node:os";
import { isIPv4 } from "node:net";
import { createApplication } from "../server/index.ts";

export async function startLan(values) {
  const port = Number(
    values.port ?? process.env.AGENT_QUARTER_LAN_PORT ?? 4311,
  );
  const desktop = Number(process.env.AGENT_QUARTER_PORT ?? 4310);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || port === desktop)
    throw Error(
      "Choose a LAN port from 1–65535 different from the desktop port",
    );
  const bind = values.host ?? process.env.AGENT_QUARTER_LAN_HOST;
  const name = (
    values.advertise ?? process.env.AGENT_QUARTER_LAN_ADVERTISE
  )?.toLowerCase();
  if (
    name !== undefined &&
    (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(name) ||
      new URL("http://" + name).hostname !== name ||
      name === "0.0.0.0")
  )
    throw Error("Advertise a hostname or IPv4 address without scheme or port");
  const wildcard = bind === "0.0.0.0";
  const interfaces = networkInterfaces();
  function ipv4(entries) {
    return entries?.find(
      (a) =>
        a.family === "IPv4" &&
        !a.internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address),
    )?.address;
  }
  const device =
    bind && !wildcard
      ? bind
      : Object.keys(interfaces)
          .filter((key) => ipv4(interfaces[key]))
          .sort(
            (a, b) =>
              Number(/^(en|eth|wl|wi-fi)/i.test(b)) -
              Number(/^(en|eth|wl|wi-fi)/i.test(a)),
          )[0];
  function address() {
    return (
      device && (isIPv4(device) ? device : ipv4(networkInterfaces()[device]))
    );
  }
  const initial = address();
  if (!initial)
    throw Error(
      "No private IPv4 address found. Specify --host with a LAN interface or IPv4 address.",
    );
  const { application, listenDesktop, syncLan } = await createApplication({
    port,
    plainLan: true,
    advertiseLanIp: !name,
    privateAddress: name ?? initial,
    lanAddress: initial,
  });
  console.warn(
    "Unencrypted HTTP. Use only on trusted networks. Network observers can read Tower data and reuse sessions.",
  );
  if (wildcard) console.warn("Listening on ALL IPv4 interfaces.");
  try {
    console.log("Desktop Tower at " + (await listenDesktop(desktop)));
    if (wildcard) await application.listen({ host: bind, port });
    let last;
    let stopped = false;
    let timer;
    async function refresh() {
      const ip = address();
      if (ip !== last) {
        const bound = await syncLan(
          wildcard || !ip ? [] : [ip],
          undefined,
          wildcard ? ip : undefined,
        );
        if (ip && !wildcard && !bound.length)
          throw Error("Unable to listen on LAN port " + port);
        last = ip;
        console.log(
          ip
            ? "Pair device at the desktop for http://" +
                (name ?? ip) +
                ":" +
                port
            : "Waiting for LAN",
        );
      }
    }
    await refresh();
    async function poll() {
      try {
        await refresh();
      } catch (error) {
        console.warn(error.message);
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    }
    timer = setTimeout(poll, 3000);
    for (const signal of ["SIGINT", "SIGTERM"])
      process.once(signal, async () => {
        stopped = true;
        clearTimeout(timer);
        await application.close();
      });
  } catch (error) {
    await application.close();
    throw error;
  }
}
