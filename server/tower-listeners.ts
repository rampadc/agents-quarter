import { createServer, isIP, type Socket } from "node:net";
import type { EventEmitter } from "node:events";

// Only the IPv4 loopback socket may dispatch plaintext HTTP. Bonjour can
// resolve this Mac's own name to loopback too, so route TLS to the same
// authenticated server as Wi-Fi, never to the trusted desktop handler.
export async function bindTower(
  host: string,
  port: number,
  secure: EventEmitter,
  desktop?: EventEmitter,
) {
  if (
    !isIP(host) ||
    host === "0.0.0.0" ||
    host === "::" ||
    (desktop && host !== "127.0.0.1")
  )
    throw Error("Invalid Tower listener");
  const sockets = new Set<Socket>();
  const listener = createServer((socket) => {
    // A peer can reset the raw socket before HTTP or TLS takes ownership.
    socket.on("error", () => socket.destroy());
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    if (!desktop) {
      secure.emit("connection", socket);
      return;
    }
    const expire = () => socket.destroy();
    socket.setTimeout(10000, expire);
    socket.once("readable", () => {
      const chunk = socket.read(1);
      if (!chunk) return socket.destroy();
      socket.off("timeout", expire);
      socket.setTimeout(0);
      socket.unshift(chunk);
      const target = chunk[0] === 0x16 ? secure : desktop;
      target.emit("connection", socket);
      if (target === desktop) socket.resume();
    });
  });
  await new Promise<void>((resolve, reject) => {
    listener.once("error", reject);
    listener.listen({ host, port, ipv6Only: isIP(host) === 6 }, () => {
      listener.off("error", reject);
      resolve();
    });
  });
  return () => {
    listener.close();
    for (const socket of sockets) socket.destroy();
  };
}

export function lanListeners(port: number, secure: EventEmitter) {
  const bound = new Map<string, () => void>();
  return {
    async sync(addresses: string[]) {
      const wanted = new Set(addresses);
      for (const [address, close] of bound) {
        if (!wanted.has(address)) {
          close();
          bound.delete(address);
        }
      }
      for (const address of wanted) {
        if (!bound.has(address)) {
          try {
            bound.set(address, await bindTower(address, port, secure));
          } catch (error) {
            console.warn(
              "Tower could not bind an interface address, will retry",
              (error as NodeJS.ErrnoException).code,
            );
          }
        }
      }
      return [...bound.keys()];
    },
    close() {
      for (const close of bound.values()) close();
      bound.clear();
    },
  };
}
