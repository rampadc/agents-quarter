import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { OfficeClient, type OfficeState } from "../src/game/client.ts";

const original = {
  fetch: globalThis.fetch,
  WebSocket: globalThis.WebSocket,
  location: Object.getOwnPropertyDescriptor(globalThis, "location"),
  localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"),
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
};
const clients: OfficeClient[] = [];
afterEach(() => {
  for (const client of clients.splice(0)) client.dispose();
  globalThis.fetch = original.fetch;
  globalThis.WebSocket = original.WebSocket;
  if (original.location)
    Object.defineProperty(globalThis, "location", original.location);
  else delete (globalThis as { location?: Location }).location;
  if (original.localStorage)
    Object.defineProperty(globalThis, "localStorage", original.localStorage);
  else delete (globalThis as { localStorage?: Storage }).localStorage;
  globalThis.setTimeout = original.setTimeout;
  globalThis.clearTimeout = original.clearTimeout;
});

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function state(mode: "demo" | "real", name: string): OfficeState {
  return {
    groups: [],
    projects: [],
    workers: [],
    events: [],
    models: [],
    preferences: { mode } as OfficeState["preferences"],
    integrations: [],
    demo: { playing: false, speed: 1, position: 0, duration: 1 },
    ...({ name } as object),
  };
}
class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  close() {
    this.closed = true;
    this.onclose?.();
  }
  open() {
    this.onopen?.();
  }
  message(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
  lose() {
    this.onclose?.();
  }
}
function setup(
  fetcher: typeof fetch = async () => response(state("demo", "http")),
) {
  FakeSocket.all = [];
  globalThis.fetch = fetcher;
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: { protocol: "https:", host: "office.test" },
  });
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  });
  const events = new EventEmitter();
  const emitted: Array<[string, unknown]> = [];
  events.on("office-state", (value) => emitted.push(["office-state", value]));
  events.on("office-navigation", (value) => emitted.push(["office-navigation", value]));
  events.on("office-connection", (value) =>
    emitted.push(["office-connection", value]),
  );
  const client = new OfficeClient({ events } as never);
  clients.push(client);
  return { client, events, emitted, values };
}
function response(value: unknown, ok = true) {
  return new Response(JSON.stringify(value), {status: ok ? 200 : 400, headers: {"Content-Type":"application/json"}});
}

test("newer websocket snapshot wins over pending HTTP bootstrap", async () => {
  const pending = deferred<Response>();
  const { client } = setup(() => pending.promise);
  FakeSocket.all[0].message({ type: "state", state: state("real", "socket") });
  pending.resolve(response(state("demo", "stale")));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(
    (client.getSnapshot().state as OfficeState & { name: string }).name,
    "socket",
  );
});

test("state emission waits for office-ready and then emits current state", async () => {
  const { client, events, emitted } = setup();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(emitted.length, 0);
  events.emit("office-ready");
  assert.equal(emitted[0][0], "office-state");
  assert.equal(
    (emitted[0][1] as { state: OfficeState & { name: string } }).state.name,
    "http",
  );
});

test("the observer requests real state only and has no demo preference", async () => {
  const { client, values } = setup();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(FakeSocket.all[0].url, /mode=real/);
  assert.equal(client.getSnapshot().state?.preferences.mode, "real");
  client.setScope("observed-office");
  assert.equal(values.get("quarter-office-real"), "observed-office");
  assert.equal(values.has("quarter-office-demo"), false);
  await assert.rejects(
    client.setMode("demo"),
    /observes real integrations only/,
  );
});

test("mutation failure is surfaced and does not report success", async () => {
  const { client } = setup(async (_input, init) =>
    init?.method === "POST"
      ? response({ error: "Denied", details: ["policy"] }, false)
      : response(state("demo", "http")),
  );
  await assert.rejects(client.mutate("groups", { name: "x" }), /Denied policy/);
  assert.equal(client.getSnapshot().error, "Denied policy");
});

test("socket loss reconnects, and disposal cancels reconnect and closes socket", async () => {
  const timers: Array<() => void> = [];
  const cleared: unknown[] = [];
  globalThis.setTimeout = ((callback: TimerHandler) => {
    timers.push(callback as () => void);
    return 42;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((id: unknown) => {
    cleared.push(id);
  }) as typeof clearTimeout;
  const { client } = setup();
  const first = FakeSocket.all[0];
  first.lose();
  assert.equal(client.getSnapshot().connected, false);
  timers[0]();
  assert.equal(FakeSocket.all.length, 2);
  const second = FakeSocket.all[1];
  second.lose();
  client.dispose();
  assert.equal(second.closed, true);
  assert.equal(timers.length, 2);
  assert.deepEqual(cleared, [42]);
});

test("a removed or replaced saved office cannot leave the initial renderer on a stale scope", async () => {
  const pending = deferred<Response>();
  const { client, values } = setup(() => pending.promise);
  values.set("quarter-office-real", "removed-office");
  FakeSocket.all[0].message({
    type: "state",
    state: state("real", "new catalog"),
  });
  assert.equal(client.getSnapshot().scopeId, null);
  pending.resolve(response(state("demo", "stale")));
  await new Promise((resolve) => setImmediate(resolve));
});

test("projects sharing an office still select distinct observed floors and persist project identity", async () => {
  const { groupSchema, projectSchema } = await import("../server/domain");
  const data = state("real", "observed");
  data.groups = [
    groupSchema.parse({ id: "office", kind: "organization", name: "Example" }),
  ];
  data.projects = [
    projectSchema.parse({ id: "p1", name: "First", groupId: "office" }),
    projectSchema.parse({ id: "p2", name: "Second", groupId: "office" }),
  ];
  const { client, events, emitted, values } = setup(async () => response(data));
  await new Promise((resolve) => setImmediate(resolve));
  events.emit("office-ready");
  assert.equal(client.getSnapshot().selectedProjectId, "p1");
  await client.enterProject("p2");
  assert.equal(client.getSnapshot().scopeId, "office");
  assert.equal(client.getSnapshot().selectedProjectId, "p2");
  assert.equal(values.get("quarter-selected-project"), "p2");
  const snapshots = emitted.filter(([event]) => event === "office-state");
  assert.equal(
    (snapshots.at(-1)?.[1] as { projectId: string }).projectId,
    "p2",
  );
});

test("elevator counts only visible unfinished workers on each project", async () => {
  const { groupSchema, projectSchema } = await import("../server/domain");
  const data = state("real", "observed");
  data.groups = [groupSchema.parse({id:"office",kind:"organization",name:"Office"})];
  data.projects = [projectSchema.parse({id:"p1",name:"First",groupId:"office"}), projectSchema.parse({id:"p2",name:"Second",groupId:"office"})];
  data.workers = [
    {id:"working",projectId:"p1"}, {id:"second",projectId:"p2"},
    {id:"hidden",projectId:"p1",hidden:true}, {id:"departed",projectId:"p1",departed:true}, {id:"completed",projectId:"p1",status:"completed"},
  ] as unknown as OfficeState["workers"];
  const {events, emitted} = setup(async () => response(data));
  await new Promise((resolve) => setImmediate(resolve));
  events.emit("office-ready");
  const navigation = emitted.filter(([name]) => name === "office-navigation").at(-1)?.[1] as {offices:Array<{projects:Array<{id:string;agentCount:number}>}>};
  assert.deepEqual(navigation.offices[0].projects.map(({id,agentCount}) => ({id,agentCount})), [{id:"p1",agentCount:1},{id:"p2",agentCount:1}]);
});

test("an older menu refresh cannot revert a newer visibility socket update", async () => {
  const older = deferred<Response>();
  let requests = 0;
  const {client} = setup(async () => ++requests === 1 ? response(state("real", "initial")) : older.promise);
  await new Promise((resolve) => setImmediate(resolve));
  const pending = client.loadConfig();
  FakeSocket.all[0].message({type:"state",state:state("real", "atomic visibility update")});
  older.resolve(response(state("real", "stale menu")));
  await pending;
  assert.equal((client.getSnapshot().config as OfficeState & {name:string}).name, "atomic visibility update");
});

test("entering a hidden project reveals it once; excluded projects remain protected", async () => {
  const {groupSchema, projectSchema} = await import("../server/domain");
  const data = state("real", "hidden entry");
  data.groups = [groupSchema.parse({id:"office",kind:"organization",name:"Default"})];
  data.projects = [projectSchema.parse({id:"hidden",name:"agents-quarter",groupId:"office",visibility:"hidden"}),projectSchema.parse({id:"excluded",name:"Private",groupId:"office",visibility:"excluded"})];
  const writes: unknown[] = [];
  const {client,values} = setup(async (_url, options) => {
    if(options?.method === "PATCH") {
      const body=JSON.parse(String(options.body));
      writes.push(body);
      for(const project of data.projects) if(body.ids.includes(project.id)) project.visibility=body.visibility;
      return response({updated:true});
    }
    return response(data);
  });
  await new Promise(resolve=>setImmediate(resolve));
  await client.enterProject("hidden");
  assert.deepEqual(writes,[{ids:["hidden"],visibility:"visible"}]);
  assert.equal(client.getSnapshot().selectedProjectId,"hidden");
  assert.equal(values.get("quarter-selected-project"),"hidden");
  await assert.rejects(client.enterProject("excluded"),/Include and assign/);
  assert.equal(writes.length,1);
});

test("empty and non-JSON service replies produce a useful retry error", async () => {
  let reply = new Response("", {status: 200});
  const {client} = setup(async () => reply.clone());
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(client.request("workers?includeHidden=true"), /incomplete response.*try again/i);
  reply = new Response("Upstream unavailable", {status:502});
  await assert.rejects(client.request("workers?includeHidden=true"), /HTTP 502.*try again/i);
  reply = new Response(null, {status:204});
  assert.equal(await client.request("workers/test/read", {}), undefined);
});
