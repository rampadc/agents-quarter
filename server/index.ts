import { createServer, type IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  chmodSync,
  createReadStream,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { bindTower, lanListeners } from "./tower-listeners";
import { towerAccess } from "./tower-access";
import QRCode from "qrcode";
import { homedir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import Fastify, { type FastifyRequest } from "fastify";
import { WebSocket, WebSocketServer } from "ws";
import { z } from "zod";
import {
  type Group,
  type Model,
  type Project,
  eventSchema,
  groupSchema,
  id,
  modelSchema,
  projectSchema,
  routeSchema,
  workerUpdateSchema,
} from "./domain";
import { Demo } from "./demo";
import { handleMcp, protocolVersion } from "./mcp";
import { ApiError, Store, safeEmployeeName } from "./store";
import { loadClaudeCode } from "./claude-code";
import { loadCodex, type CodexHealth } from "./provider";

const modes = z.enum(["real", "demo"]);
type Mode = z.infer<typeof modes>;

function persistentToken(dataDirectory: string, filename: string) {
  const path = join(dataDirectory, filename);
  if (!existsSync(path)) {
    try {
      writeFileSync(path, randomBytes(32).toString("base64url") + "\n", {
        mode: 0o600,
        flag: "wx",
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  chmodSync(path, 0o600);
  const token = readFileSync(path, "utf8").trim();
  if (!/^[\w-]{32,100}$/.test(token))
    throw new Error("An Agents Quarter local credential is invalid.");
  return token;
}

function authenticate(request: FastifyRequest, token: string) {
  const expected = Buffer.from("Bearer " + token);
  const actual = Buffer.from(request.headers.authorization ?? "");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
    throw new ApiError(401, "Authentication required.");
}

function requireOrigin(request: FastifyRequest) {
  if (!request.headers.origin)
    throw new ApiError(403, "A local browser Origin is required.");
}

function object(body: unknown) {
  return z.record(z.string(), z.unknown()).parse(body);
}

function record<T>(value: T | undefined) {
  if (!value) throw new ApiError(404, "Record not found.");
  return value;
}

const mimeTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".wav": "audio/wav",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".json": "application/json",
};

export async function createApplication(
  options: {
    privateAddress?: string;
    plainLan?: boolean;
    advertiseLanIp?: boolean;
    lanAddress?: string;
    dataDirectory?: string;
    port?: number;
    enableMcp?: boolean;
    providerPolling?: boolean;
    distDirectory?: string;
  } = {},
) {
  const port = options.port ?? Number(process.env.AGENT_QUARTER_PORT ?? 4310);
  const dataDirectory =
    options.dataDirectory ??
    process.env.AGENT_QUARTER_DATA_DIR ??
    join(homedir(), ".agent-quarter");
  const store = new Store(join(dataDirectory, "quarter.sqlite"), dataDirectory);
  if (store.preferences().mode !== "real")
    store.setPreferences({ mode: "real" });
  const ingestToken = persistentToken(dataDirectory, "ingest-token");
  const mcpEnabled =
    options.enableMcp ?? process.env.AGENT_QUARTER_ENABLE_MCP === "1";
  const mcpToken = mcpEnabled
    ? persistentToken(dataDirectory, "mcp-token")
    : undefined;
  const demo = new Demo();
  const access = options.privateAddress
    ? towerAccess(
        join(dataDirectory, options.plainLan ? "tower-lan" : "tower-https"),
        options.privateAddress + ":" + port,
        options.lanAddress,
        options.plainLan,
        options.advertiseLanIp,
      )
    : undefined;
  const application = Fastify({
    logger: false,
    bodyLimit: 256 * 1024,
    ...(access?.tls ? { https: access.tls, forceCloseConnections: true } : {}),
  });
  // Only requests accepted by the dedicated loopback listener can be trusted.
  // Never infer desktop access from a Host header, forwarded IP or user agent.
  const desktopRequests = new WeakSet<IncomingMessage>();
  const desktop = createServer((request, response) => {
    desktopRequests.add(request);
    application.routing(request, response);
  });
  function validDesktop(request: IncomingMessage) {
    const {host,origin,forwarded} = request.headers;
    const authority = host === "localhost:" + desktopPort || host === "127.0.0.1:" + desktopPort;
    return request.socket.remoteAddress === "127.0.0.1" && authority &&
      (!origin || origin === "http://" + host) &&
      request.headers["sec-fetch-site"] !== "cross-site" && !forwarded &&
      !Object.keys(request.headers).some(key => key.startsWith("x-forwarded-"));
  }
  let desktopPort = port;
  const lan = lanListeners(port, application.server);
  let stopDesktop: (() => void) | undefined;
  async function listenDesktop(listenPort = port) {
    if (!access || stopDesktop) throw Error("Desktop listener unavailable");
    await application.ready();
    desktopPort = listenPort;
    stopDesktop = await bindTower("127.0.0.1", desktopPort, application.server, desktop);
    return "http://localhost:" + desktopPort;
  }
  async function syncLan(addresses: string[], tls?: {cert:Buffer;key:Buffer}, wildcardIp?: string) {
    if (!access || !stopDesktop) throw Error("Start the private Tower first");
    const bound = await lan.sync(addresses);
    if (tls && "setSecureContext" in application.server) {
      (application.server as import("node:https").Server).setSecureContext(tls);
    }
    access.updateAddress(wildcardIp ?? bound.find(addr => !addr.includes(":")),tls?.cert);
    return bound;
  }
  const sockets = new Map<WebSocket, Mode | undefined>();
  const websocket = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const allowed = new Set(["localhost", "127.0.0.1", "[::1]"]);
  for (const hostname of [...allowed]) {
    for (const allowedPort of [
      port,
      Number(process.env.AGENT_QUARTER_UI_PORT ?? 5175),
    ])
      allowed.add(hostname + ":" + allowedPort);
  }

  function localRequest(headers: {
    host?: string;
    origin?: string;
    "sec-fetch-site"?: string;
  }) {
    if (access)
      return (
        access.validHost(headers) && headers["sec-fetch-site"] !== "cross-site"
      );
    const address = application.server.address();
    const dynamicHost =
      port === 0 &&
      address &&
      typeof address !== "string" &&
      ["localhost", "127.0.0.1", "[::1]"].some(
        (name) => headers.host === name + ":" + address.port,
      );
    return (
      (allowed.has(headers.host ?? "") || dynamicHost) &&
      (!headers.origin ||
        (headers.origin.startsWith("http://") &&
          (allowed.has(headers.origin.slice(7)) ||
            (dynamicHost && headers.origin.slice(7) === headers.host)))) &&
      headers["sec-fetch-site"] !== "cross-site"
    );
  }

  const loginFiles = access
    ? {
        html: readFileSync(new URL("./tower-login.html", import.meta.url)),
        unlock: readFileSync(new URL("./tower-login.js", import.meta.url)),
        library: readFileSync(
          new URL(
            "../dist/bundle/index.umd.min.js",
            import.meta.resolve("@simplewebauthn/browser"),
          ),
        ),
      }
    : undefined;
  application.addHook("onRequest", async (request, reply) => {
    const invitation =
      access &&
      request.method === "GET" &&
      request.url === "/signin" &&
      access.validHost(request.headers);
    const trusted = desktopRequests.has(request.raw);
    if (trusted ? !validDesktop(request.raw) : !invitation && !localRequest(request.headers))
      throw new ApiError(403, "Local Agents Quarter access only.");
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Cache-Control", "no-store");
    if (trusted) {
      if (request.url === "/passkey" || request.url.startsWith("/passkey/") ||
          request.url === "/unlock" || request.url === "/logout")
        return reply.code(404).send();
      return;
    }
    if (!access || !loginFiles) return;
    const get = request.method === "GET";
    if (request.headers.host !== access.passkeyHost && request.url.startsWith("/passkey"))
      return reply.code(404).send();
    if (get && (request.url === "/unlock.js" || request.url === "/webauthn.js"))
      return reply
        .type("application/javascript")
        .send(
          request.url === "/unlock.js" ? loginFiles.unlock : loginFiles.library,
        );
    if (
      request.method === "POST" &&
      ["/unlock", "/passkey/login/options", "/passkey/login/verify"].includes(
        request.url,
      )
    )
      return;
    const signedIn = access.session(request.headers.cookie);
    if (
      get &&
      (invitation ||
        request.url === "/passkey" ||
        (!signedIn && request.url === "/"))
    ) {
      if (!signedIn && request.url === "/passkey") return reply.redirect("/");
      reply.header(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      );
      return reply.type("text/html").send(loginFiles.html);
    }
    if (!signedIn) return reply.code(401).send({ error: "Sign in required" });
    if (get && (request.url === "/" || request.url === "/classic.html"))
      reply.header("Set-Cookie", access.renew(request.headers.cookie));
  });

  if (access) {
    application.addHook("onClose", async () => access.close());
    application.get("/session", (_request, reply) => reply.code(204).send());
    application.post("/unlock", (request, reply) => {
      requireOrigin(request);
      const value = access.signIn(object(request.body).code);
      if (!value) return reply.code(401).send({ error: "Invalid invitation" });
      return reply.header("Set-Cookie", value).code(204).send();
    });
    application.post("/invite", async (request) => {
      requireOrigin(request);
      const {url, expires, id, fallback} = access.invite();
      const image = (target:string) => QRCode.toDataURL(target, {width:360});
      return { plain: !!options.plainLan, image: await image(url), expires, id, target: new URL(url).host,
        fallback: fallback && {image: await image(fallback),target:new URL(fallback).host} };
    });
    application.post("/invite/status", (request) => {
      requireOrigin(request);
      const {id, cancel} = z.object({id:z.string().length(43),cancel:z.boolean().optional()}).parse(request.body);
      return {status:access.ticketStatus(id,cancel)};
    });
    for (const kind of ["login", "register"]) {
      const register = kind === "register";
      application.post("/passkey/" + kind + "/options", async (request) => {
        requireOrigin(request);
        return access.options(register, request.headers.cookie);
      });
      application.post(
        "/passkey/" + kind + "/verify",
        async (request, reply) => {
          requireOrigin(request);
          const { flow, response } = object(request.body);
          if (typeof flow !== "string") return reply.code(400).send();
          try {
            const value = await access.verify(
              register,
              flow,
              response,
              request.headers.cookie,
            );
            if (value) reply.header("Set-Cookie", value);
            return reply.code(204).send();
          } catch {
            return reply
              .code(401)
              .send({ error: "Passkey verification failed" });
          }
        },
      );
    }
    application.post("/logout", (request, reply) => {
      requireOrigin(request);
      return reply
        .header("Set-Cookie", access.logout(request.headers.cookie))
        .code(204)
        .send();
    });
  }

  application.setErrorHandler((error, request, reply) => {
    if (error instanceof z.ZodError) {
      return reply.code(400).send({
        error: "Invalid request.",
        details: error.issues.map(
          (issue) => issue.path.join(".") + ": " + issue.message,
        ),
      });
    }
    const failure = error as { statusCode?: number; message?: string };
    const status =
      failure.statusCode &&
      failure.statusCode >= 400 &&
      failure.statusCode < 500
        ? failure.statusCode
        : 500;
    return reply.code(status).send({
      error:
        status >= 500
          ? "Agents Quarter could not complete this request."
          : (failure.message ?? "Invalid request."),
    });
  });

  let codexHealth: CodexHealth | undefined;
  const provider = await loadCodex(store, dataDirectory, (health) => {
    codexHealth = health;
    broadcast();
  });
  const claudeCode = await loadClaudeCode(store, dataDirectory, broadcast);

  function state(mode?: Mode) {
    const preferences = store.preferences();
    if (mode) preferences.mode = mode;
    const office =
      preferences.mode === "demo"
        ? demo.office(preferences)
        : store.office(preferences);
    const presence = store.presence();
    const lastVisible = store.visibilityLastSeen();
    const integrations = [
      {
        id: "codex",
        name: "Codex",
        provider: "codex",
        capabilities: [
          "session lifecycle",
          "tool lifecycle",
          "project discovery",
        ],
        detail: codexHealth?.installedVersion ?? null,
        configured: Boolean(
          codexHealth?.hooksConfigured ||
          store.get<boolean>("settings", "codexScanEnabled"),
        ),
      },
      {
        id: "claude-code",
        name: "Claude Code",
        provider: "claude-code",
        capabilities: ["session lifecycle", "tool lifecycle"],
        detail: null,
        configured: false,
        failed: claudeCode.failed(),
      },
      {
        id: "dots",
        name: "Persistent assistants",
        provider: "dots",
        capabilities: mcpEnabled ? ["MCP", "self-report", "assignments"] : [],
        detail: mcpEnabled ? "Local MCP enabled" : null,
        configured: mcpEnabled,
      },
    ].map((source) => {
      const observed = presence
        .filter((entry) => entry.provider === source.provider)
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
      return {
        id: source.id,
        name: source.name,
        capabilities: source.capabilities,
        detail: source.detail,
        lastSeenAt: lastVisible.get(source.provider) ?? null,
        status: !source.failed && observed.some((entry) => entry.status === "connected")
          ? "connected"
          : observed.length || source.configured || source.failed
            ? "disconnected"
            : "not-configured",
      };
    });
    return {
      ...office,
      preferences,
      demo: demo.status(),
      integrations:
        preferences.mode === "demo"
          ? [
              {
                id: "demo",
                name: "Demo scenario",
                status: "connected",
                capabilities: ["simulation"],
                lastSeenAt: null,
                detail: null,
              },
            ]
          : integrations,
    };
  }

  function broadcast() {
    const messages = new Map<Mode | undefined, string>();
    for (const [socket, mode] of sockets) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (socket.bufferedAmount > 1024 * 1024) {
        socket.close(1013, "Reconnect for the current office");
        continue;
      }
      let message = messages.get(mode);
      if (!message) {
        message = JSON.stringify({ type: "state", state: state(mode) });
        messages.set(mode, message);
      }
      socket.send(message);
    }
  }

  function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    const trusted = desktopRequests.has(request);
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (
        url.pathname !== "/ws" ||
        (trusted ? !validDesktop(request) : !localRequest(request.headers)) ||
        (!trusted && access && !access.session(request.headers.cookie)) ||
        !request.headers.origin
      ) {
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        return;
      }
      const mode = modes
        .optional()
        .parse(url.searchParams.get("mode") ?? undefined);
      websocket.handleUpgrade(request, socket, head, (client) => {
        const session = trusted ? undefined : access?.session(request.headers.cookie);
        session?.add(client);
        client.once("close", () => session?.delete(client));
        sockets.set(client, mode);
        client.on("error", () => client.terminate());
        client.on("close", () => sockets.delete(client));
        client.send(JSON.stringify({ type: "state", state: state(mode) }));
      });
    } catch {
      socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    }
  }
  application.server.on("upgrade", upgrade);
  desktop.on("upgrade", (request,socket,head) => {
    desktopRequests.add(request);
    upgrade(request,socket,head);
  });

  application.get("/api/state", (request) =>
    state(modes.optional().parse((request.query as { mode?: string }).mode)),
  );
  application.get("/api/preferences", () => store.preferences());
  application.patch("/api/preferences", (request) => {
    requireOrigin(request);
    const next = store.setPreferences(object(request.body));
    broadcast();
    return next;
  });

  application.patch("/api/projects/visibility", (request) => {
    requireOrigin(request);
    const { ids, visibility } = z.object({
      ids: z.array(id).min(1).max(1000),
      visibility: z.enum(["visible", "hidden"]),
    }).parse(request.body);
    const projects = store.setProjectVisibility(ids, visibility);
    broadcast();
    return { projects };
  });

  for (const table of ["groups", "projects", "models"] as const) {
    const schema =
      table === "groups"
        ? groupSchema
        : table === "projects"
          ? projectSchema
          : modelSchema;
    application.get("/api/" + table, () => store.office()[table]);
    const save = (request: FastifyRequest, recordId?: string) => {
      requireOrigin(request);
      const raw = object(request.body);
      const previous = recordId
        ? (record(store.get(table, recordId)) as Record<string, unknown>)
        : undefined;
      if (
        table === "projects" &&
        previous &&
        raw.grouping === undefined &&
        ((raw.groupId !== undefined && raw.groupId !== previous.groupId) ||
          (raw.name !== undefined && raw.name !== previous.name) ||
          ["paths", "repositoryRoots", "rules"].some(
            (key) =>
              raw[key] !== undefined &&
              JSON.stringify(raw[key]) !== JSON.stringify(previous[key]),
          ))
      )
        raw.grouping = "manual";
      const body = schema.parse({
        ...(previous || {}),
        ...raw,
        id: recordId ?? raw.id ?? randomUUID(),
      });
      if (!recordId && store.get(table, body.id))
        throw new ApiError(409, "This ID already exists.");
      if (table === "groups") {
        store.saveGroup(body as Group);
        if (
          recordId &&
          previous &&
          ((body as Group).name !== previous.name ||
            (body as Group).parentId !== previous.parentId)
        ) {
          const ids =
            store.get<string[]>("settings", "codex-name-groups") || [];
          if (ids.includes(recordId))
            store.put(
              "settings",
              "codex-name-groups",
              ids.filter((id) => id !== recordId),
            );
        }
      }
      if (table === "projects")
        store.saveProject(
          body as Project,
          z.boolean().optional().parse(raw.purge),
        );
      if (table === "models") store.saveModel(body as Model);
      broadcast();
      return body;
    };
    application.post("/api/" + table, (request, reply) =>
      reply.code(201).send(save(request)),
    );
    application.patch<{ Params: { id: string } }>(
      "/api/" + table + "/:id",
      (request) => save(request, id.parse(request.params.id)),
    );
    application.delete<{ Params: { id: string } }>(
      "/api/" + table + "/:id",
      (request) => {
        requireOrigin(request);
        const recordId = id.parse(request.params.id);
        if (table === "groups") store.deleteGroup(recordId);
        if (table === "projects") store.deleteProject(recordId);
        if (table === "models") store.remove(table, recordId);
        broadcast();
        return { deleted: true };
      },
    );
  }

  application.get(
    "/api/workers",
    (request) =>
      store.office(
        undefined,
        undefined,
        (request.query as { includeHidden?: string }).includeHidden === "true",
      ).workers,
  );
  application.get<{ Params: { id: string }; Querystring: { mode?: string } }>(
    "/api/workers/:id/history",
    (request) => {
      const preferences = store.preferences();
      const mode = modes.optional().parse(request.query.mode) ?? preferences.mode;
      const workerId = id.parse(request.params.id);
      return mode === "demo" ? demo.workerHistory(workerId, preferences) : store.workerHistory(workerId, preferences);
    },
  );
  application.post<{ Params: { id: string }; Querystring: { mode?: string } }>(
    "/api/workers/:id/read",
    (request) => {
      requireOrigin(request);
      const workerId = id.parse(request.params.id);
      const completionId = z.object({ id: id.optional() }).parse(request.body ?? {}).id;
      const mode = modes.optional().parse(request.query.mode) ?? store.preferences().mode;
      const result = mode === "demo" ? demo.markWorkerRead(workerId, completionId) : store.markWorkerRead(workerId, completionId);
      broadcast();
      return result;
    },
  );
  application.post("/api/workers", (request, reply) => {
    requireOrigin(request);
    const body = workerUpdateSchema
      .extend({ name: z.string().trim().min(1).max(120) })
      .parse(request.body);
    const worker = store.createEmployee(safeEmployeeName(body.name), body);
    broadcast();
    return reply.code(201).send(worker);
  });
  application.patch<{ Params: { id: string } }>(
    "/api/workers/:id",
    (request) => {
      requireOrigin(request);
      const worker = store.updateWorker(
        id.parse(request.params.id),
        workerUpdateSchema.parse(request.body),
      );
      broadcast();
      return worker;
    },
  );
  application.delete<{ Params: { id: string } }>(
    "/api/workers/:id",
    (request) => {
      requireOrigin(request);
      store.updateWorker(id.parse(request.params.id), { hidden: true });
      broadcast();
      return { deleted: true };
    },
  );

  application.post("/api/events", (request) => {
    authenticate(request, ingestToken);
    const events = z
      .array(eventSchema)
      .min(1)
      .max(100)
      .parse(Array.isArray(request.body) ? request.body : [request.body]);
    if (
      events.some(
        (event) =>
          event.provider === "demo" ||
          event.provider === "dots" ||
          event.provider === "local",
      )
    ) {
      throw new ApiError(400, "Reserved provider.");
    }
    const results = store.insertEvents(events);
    broadcast();
    return { results };
  });
  application.post("/api/events/resolve", (request) => {
    authenticate(request, ingestToken);
    const project = store.resolve(routeSchema.parse(request.body));
    return {
      projectId: project?.id ?? null,
      visibility: project?.visibility ?? "visible",
    };
  });

  application.post("/api/demo", (request) => {
    requireOrigin(request);
    const input = z
      .object({
        action: z.enum(["start", "pause", "reset", "speed", "seek"]),
        speed: z.number().min(0.25).max(8).optional(),
        position: z.number().nonnegative().optional(),
      })
      .parse(request.body);
    const status = demo.control(input);
    broadcast();
    return status;
  });

  application.get("/api/export", (request, reply) => {
    reply.header(
      "Content-Disposition",
      'attachment; filename="agent-quarter-export.json"',
    );
    const { workers, projects, groups, events, models, preferences } =
      state("real");
    const visibleProjects = new Set(workers.map((worker) => worker.projectId));
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      workers,
      projects: projects.filter((project) => visibleProjects.has(project.id)),
      groups,
      events,
      models,
      preferences,
    };
  });

  application.get("/api/integrations/codex", async () => provider.health());
  application.post("/api/integrations/codex/projects/refresh", (request) => {
    requireOrigin(request);
    return provider.scan(false);
  });
  application.get("/api/integrations/codex/hooks/preview", async () => {
    const hooks = await import(
      new URL("../integrations/codex/setup.mjs", import.meta.url).href
    );
    const plan = hooks.publicHookPlan(
      await hooks.hookPlan({ dataDir: dataDirectory }),
    );
    return store.preferences().privacyMode
      ? {
          ...plan,
          path: "Concealed in privacy mode",
          command: "Concealed in privacy mode",
        }
      : plan;
  });
  application.post("/api/integrations/codex/import", (request) => {
    requireOrigin(request);
    store.put("settings", "codexScanEnabled", true);
    return provider.scan(true);
  });
  application.patch("/api/integrations/codex", (request) => {
    requireOrigin(request);
    const { scanEnabled } = z
      .object({ scanEnabled: z.boolean() })
      .parse(request.body);
    store.put("settings", "codexScanEnabled", scanEnabled);
    broadcast();
    return { scanEnabled };
  });

  if (mcpToken) {
    application.get("/mcp", (request, reply) => {
      authenticate(request, mcpToken);
      return reply.header("Allow", "POST").code(405).send();
    });
    application.post("/mcp", (request, reply) => {
      authenticate(request, mcpToken);
      const requested = request.headers["mcp-protocol-version"];
      if (requested && requested !== protocolVersion)
        throw new ApiError(400, "Unsupported MCP protocol version.");
      const response = handleMcp(store, request.body, broadcast);
      return reply.code(response.status).send(response.body);
    });
  }

  const dist = resolve(options.distDirectory ?? "dist");
  application.get("/*", (request, reply) => {
    if (
      request.url.startsWith("/api/") ||
      request.url.startsWith("/mcp") ||
      request.url.startsWith("/ws")
    ) {
      return reply.code(404).send({ error: "Route not found." });
    }
    const requested = new URL(request.url, "http://127.0.0.1").pathname;
    const path = resolve(dist, "." + requested);
    const asset =
      path.startsWith(dist + sep) && existsSync(path) && extname(path)
        ? path
        : join(dist, "index.html");
    if (!existsSync(asset))
      return reply.code(404).send({
        error: "Build the application or use the Vite development server.",
      });
    reply.header(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    );
    if (options.plainLan && !desktopRequests.has(request.raw) && asset === join(dist,"index.html")) {
      return reply.type("text/html").send(readFileSync(asset,"utf8")
        .replace("<head>",'<head><meta name="tower-lan" content="http">'));
    }
    if (desktopRequests.has(request.raw) && asset === join(dist,"index.html")) {
      return reply.type("text/html").send(readFileSync(asset,"utf8")
        .replace("<head>",'<head><meta name="tower-desktop" content="local">'));
    }
    return reply
      .type(mimeTypes[extname(asset)] ?? "application/octet-stream")
      .send(createReadStream(asset));
  });

  store.prune();
  const tick = setInterval(() => {
    if (demo.status().playing) {
      demo.advance();
      broadcast();
    }
  }, 500).unref();
  const pruning = setInterval(() => store.prune(), 60 * 60 * 1000).unref();
  const presenceTick = setInterval(broadcast, 15_000).unref();
  const providerPolling =
    options.providerPolling ??
    process.env.AGENT_QUARTER_DISABLE_POLLING !== "1";
  const scanning = providerPolling
    ? setInterval(() => {
        void provider.scan().catch(() => undefined);
        void claudeCode.scan().catch(() => undefined);
      }, 5000).unref()
    : undefined;
  if (providerPolling)
    void provider
      .health()
      .then(() => provider.scan())
      .catch(() => undefined);

  application.addHook("preClose", async () => {
    for (const socket of sockets.keys()) socket.terminate();
    websocket.close();
    stopDesktop?.();
    lan.close();
  });
  application.addHook("onClose", async () => {
    clearInterval(tick);
    clearInterval(pruning);
    clearInterval(presenceTick);
    clearInterval(scanning);
    await Promise.all([provider.wait(), claudeCode.wait()]);
    demo.close();
    store.close();
  });

  return { application, store, port, listenDesktop, syncLan };
}

export async function startLocal() {
  const { application, port } = await createApplication();
  await application.listen({ host: "127.0.0.1", port });
  console.log("Agents Quarter is listening at " + application.listeningOrigin);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void application.close();
    });
  }
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) await startLocal();
