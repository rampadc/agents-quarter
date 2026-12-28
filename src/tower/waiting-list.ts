import type { OfficeClient } from "../game/client";
import { waitAlerts } from "./alerts";
import { tenants } from "./feed";
import { age, waiting } from "./waiting";

export function waitingList(
  client: OfficeClient,
  open: (projectId: string, workerId: string) => void,
) {
  const title = document.title;
  const list = document.createElement("details");
  list.className = "waiting";
  const summary = document.createElement("summary");
  const panel = document.createElement("div");
  const note = document.createElement("p");
  note.textContent = "Disconnected · last snapshot";
  const rows = document.createElement("div");
  const alerts = waitAlerts((w) => open(w.projectId, w.workerId));
  panel.append(note, rows);
  list.append(summary, panel);
  // Captured before the tower's own Escape, which leaves the floor.
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || !list.open) return;
      if (document.querySelector("dialog[open]")) return;
      e.stopPropagation();
      list.open = false;
      summary.focus();
    },
    true,
  );
  let shown = "";
  const ages = new Map<Text, string>();
  function refreshAges() {
    for (const [label, since] of ages) label.textContent = age(since);
  }
  let timer: number | undefined;
  list.ontoggle = () => {
    window.clearInterval(timer);
    if (list.open) {
      refreshAges();
      timer = window.setInterval(refreshAges, 15_000);
    }
  };
  function render() {
    const { state, connected } = client.getSnapshot();
    const waits = state ? waiting(tenants(state)) : [];
    document.title = waits.length ? `(${waits.length}) ${title}` : title;
    alerts.update(waits);
    list.hidden = !waits.length;
    if (!waits.length) list.open = false;
    summary.textContent = waits.length + " waiting";
    note.hidden = connected;
    const next = JSON.stringify(waits);
    if (next === shown) return;
    shown = next;
    const focused = rows.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.waiting
      : undefined;
    ages.clear();
    rows.replaceChildren(
      ...waits.map((w) => {
        const row = document.createElement("button");
        row.dataset.waiting = w.workerId;
        const agent = document.createElement("strong");
        agent.textContent = w.agent;
        const project = document.createElement("small");
        project.textContent = w.project;
        const need = document.createElement("small");
        const elapsed = document.createTextNode(age(w.since));
        ages.set(elapsed, w.since);
        need.append(w.need + " · ", elapsed);
        row.append(agent, need, project);
        row.onclick = () => {
          list.open = false;
          open(w.projectId, w.workerId);
        };
        return row;
      }),
    );
    if (focused)
      (
        rows.querySelector<HTMLElement>(
          `[data-waiting="${CSS.escape(focused)}"]`,
        ) ?? summary
      ).focus();
  }
  client.subscribe(render);
  render();
  return [list, alerts.button];
}
