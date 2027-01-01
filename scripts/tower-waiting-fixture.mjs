const minutesAgo = (n) => new Date(Date.now() - n * 60_000).toISOString();
const worker = (id, name, projectId, status, minutes, kind) => ({
  id,
  name,
  projectId,
  status,
  provider: "codex",
  type: "employee",
  model: "test-model",
  reasoning: "high",
  task: "Synthetic task",
  since: minutesAgo(minutes),
  attention: kind ? { kind, message: "Which fixture?", tool: null } : null,
});
export const asking = "waiting for human input";
export const waitingFixture = () => ({
  groups: [],
  events: [],
  projects: [
    "Orchid",
    "Relay",
    "Vault",
    ...Array.from({ length: 16 }, (_, i) => "Studio " + (i + 1)),
    "Harbour",
  ].map((name, i) => ({
    id: "p" + i,
    name,
    visibility: name === "Vault" ? "hidden" : "visible",
  })),
  workers: [
    worker("mara", "Mara", "p0", asking, 4, "question"),
    worker("pip", "Pip", "p0", "testing", 1),
    worker("juno", "Juno", "p1", asking, 130, "approval"),
    worker("ines", "Ines", "p2", asking, 2, "question"),
    // A floor seats 72 to a page. These put Theo on the second one.
    ...Array.from({ length: 72 }, (_, i) =>
      worker("crew" + i, "Crew " + i, "p19", "testing", 1),
    ),
    worker("theo", "Theo", "p19", "blocked", 1),
  ],
  preferences: { privacyMode: false },
});
