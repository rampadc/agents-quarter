import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
const apiPort = Number(process.env.AGENT_QUARTER_API_PORT || 4310);
export default defineConfig({
  plugins: [
    react(),
    {
      name: "prototype-pages",
      configureServer(server) {
        if (server.config.mode === "prototypes") return;
        server.middlewares.use((req, res, next) => {
          if (/^\/(tower|workstation)\.html(?:\?|$)/.test(req.url ?? "")) {
            res.writeHead(302, { Location: "/" });
            res.end();
          } else next();
        });
      },
    },
  ],
  build: {
    rollupOptions: {
      input: ["index.html", "classic.html"],
    },
  },
  server: {
    port: Number(process.env.AGENT_QUARTER_WEB_PORT || 5175),
    strictPort: true,
    host: "127.0.0.1",
    proxy: {
      "/api": `http://127.0.0.1:${apiPort}`,
      "/ws": { target: `ws://127.0.0.1:${apiPort}`, ws: true },
    },
  },
});
