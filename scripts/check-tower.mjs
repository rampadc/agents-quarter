// Serve only the built assets. The browser fixture supplies state and WebSocket events.
import { preview } from "vite";

const server = await preview({
  configFile: false,
  preview: { host: "127.0.0.1", port: 0 },
});
try {
  process.env.AGENTS_URL = server.resolvedUrls.local[0];
  await import("./verify-agents-tower.mjs");
  await import("./verify-tower-waiting.mjs");
  await import("./verify-tower-alerts.mjs");
} finally {
  await server.close();
}
