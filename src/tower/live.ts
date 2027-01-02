import { confirmDismiss } from "../game/dismiss-dialog";
import { movableRoster, laptopView, modelDetails } from "./inspection";
import {
  shared,
  observatoryListing,
  projectFloors,
  projectIndex,
  projectLocation,
  topFloor,
} from "./commons";
import { pendingUpdates, dismissUpdates } from "../game/dismiss";
import { OfficeClient } from "../game/client";
import { onFloor } from "./shift";
import { workerNotice } from "../game/simulation";
import { tenants, type Tenant } from "./feed";
export function connectTower(
  refresh: () => void,
  focus: (index: number) => void,
  walk: (index: number, inspect?: (x: number, y: number) => void) => void,
) {
  const client = new OfficeClient();
  let list: Tenant[] = [],
    page = 0,
    openId: string | undefined,
    seatPage = 0,
    selected: string | undefined;
  const header = document.createElement("aside");
  header.className = "service";
  header.innerHTML =
    '<div class="connection"></div><div class="pages"><button aria-label="Previous projects">‹</button><b></b><button aria-label="Next projects">›</button></div>';
  document.body.append(header);
  const empty = document.createElement("aside");
  empty.className = "empty";
  document.body.append(empty);
  const roster = document.createElement("aside");
  roster.className = "roster";
  document.body.append(roster);
  const detail = document.createElement("details");
  const summary = document.createElement("summary");
  const rows = document.createElement("div");
  detail.append(summary, rows);
  roster.append(detail);
  movableRoster(roster, summary);
  const laptop = laptopView(client);
  function button(label: string, run: () => void) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = run;
    return b;
  }
  let common: Tenant | undefined;
  const current = () => common ?? list.find((t) => t.id === openId);
  const projectAt = (i: number) => list[projectIndex(page, topFloor - i)];
  const commonAt = (i: number) => i === 0 ? observatoryListing : shared[topFloor - 1 - i];
  const at = (i: number) => commonAt(i) ?? projectAt(i);
  let saving = false,
    failure = "";
  function showRoster() {
    const t = current();
    const scroll = rows.scrollTop;
    rows.replaceChildren();
    summary.textContent = t ? t.task : "Project unavailable";
    if (!t) return;
    if (!t.workers.length) rows.textContent = "No agents on this floor.";
    const pending = pendingUpdates(t.workers);
    if (pending.length || saving) {
      const bulk = button(
        saving
          ? "Dismissing…"
          : "Dismiss finished subagent updates (" + pending.length + ")",
        async () => {
          if (!(await confirmDismiss(pending.length, t.name))) return;
          saving = true;
          failure = "";
          showRoster();
          try {
            await dismissUpdates(client, pending);
          } catch (e) {
            if (current()?.id === t.id) failure = String(e);
          } finally {
            saving = false;
            showRoster();
          }
        },
      );
      bulk.disabled = saving;
      rows.append(bulk);
    }
    if (failure) rows.append(document.createTextNode(failure));
    t.workers.forEach((w, i) => {
      const name = t.private ? "Agent " + (i + 1) : w.name;
      const flag = workerNotice(w);
      const b = button("", () => {
        selected = w.id;
        const next = Math.floor(i / 72);
        if (next !== seatPage) {
          seatPage = next;
          refresh();
        }
        focus(i % 72);
        showRoster();
      });
      const identity = document.createElement("strong");
      identity.textContent =
        (flag === "attention" ? "?  " : flag === "completed" ? "✓  " : "") +
        name;
      const status = document.createElement("small");
      status.title = w.status;
      status.textContent = w.betweenTurns
        ? "On break"
        : w.status === "waiting for human input"
          ? "Needs input"
          : w.status === "waiting for another agent"
            ? "Waiting on agent"
            : w.status;
      b.replaceChildren(identity, status);
      if (!t.private) {
        const model = document.createElement("span");
        model.className = "agent-model";
        model.textContent = modelDetails(w);
        b.append(model);
      }
      b.dataset.worker = w.id;
      b.classList.toggle("chosen", selected === w.id);
      rows.append(b);
      if (selected === w.id) {
        const info = document.createElement("p");
        info.textContent = t.private
          ? "Private session"
          : w.attention?.message ||
            (w.completion?.current !== false ? w.completion?.message : null) ||
            w.task ||
            w.sessionTitle ||
            "No task details available.";
        rows.append(info);
        if (onFloor(w) && Math.floor(i / 72) === seatPage)
          rows.append(
            button("Walk to agent", () => {
              detail.open = false;
              walk(i % 72);
            }),
          );
        if (!t.private && Math.floor(i / 72) === seatPage) {
          rows.append(
            button("Inspect agent", () => {
              const reveal = (x: number, y: number) => {
                const floor = current();
                const worker = floor?.workers.find(
                  (agent) => agent.id === w.id,
                );
                if (worker && !floor?.private && selected === w.id)
                  laptop.open(worker, x, y);
              };
              if (!onFloor(w)) reveal(innerWidth / 2, innerHeight / 2);
              else walk(i % 72, reveal);
            }),
          );
        }
      }
    });
    rows.scrollTop = scroll;
  }
  function render() {
    const { connected, state, error } = client.getSnapshot();
    list = state ? tenants(state) : [];
    laptop.sync(current()?.private ? [] : (current()?.workers ?? []));
    page = Math.min(
      page,
      Math.max(0, Math.ceil(list.length / projectFloors) - 1),
    );
    const status = header.querySelector(".connection")!;
    status.textContent = connected
      ? "● Local service"
      : state
        ? "Disconnected · last snapshot"
        : error
          ? "Service offline"
          : "Connecting…";
    empty.hidden = !!list.length;
    empty.replaceChildren();
    if (!list.length) {
      const msg = document.createElement("p");
      msg.textContent = state
        ? "No visible projects yet. Import local Codex sessions or manage visibility in Settings."
        : error
          ? "Start the local service to see your projects."
          : "Looking for local projects…";
      empty.append(msg);
      if (state)
        empty.append(
          button("Import local Codex sessions", () => {
            empty.replaceChildren(
              document.createTextNode(
                "Enable local session discovery and scan every five seconds? This reads session metadata and short activity excerpts.",
              ),
            );
            empty.append(
              button("Enable discovery", async () => {
                try {
                  await client.mutate("integrations/codex/import", {});
                } catch {
                  empty.textContent =
                    "Import failed. Check Connections in Settings.";
                }
              }),
              button("Cancel", render),
            );
          }),
        );
    }
    const pages = header.querySelector<HTMLElement>(".pages")!;
    pages.hidden = list.length <= projectFloors;
    pages.querySelector("b")!.textContent =
      page + 1 + " / " + Math.ceil(list.length / projectFloors);
    pages.querySelectorAll("button").forEach((b, i) => {
      b.disabled = i ? (page + 1) * projectFloors >= list.length : page === 0;
      b.onclick = () => {
        page += i ? 1 : -1;
        const search =
          document.querySelector<HTMLInputElement>(".directory input");
        if (search) search.value = "";
        render();
      };
    });
    if (seatPage * 72 >= (current()?.workers.length ?? 0)) seatPage = 0;
    showRoster();
    refresh();
  }
  client.subscribe(render);
  queueMicrotask(render);
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) client.dispose();
  });
  return {
    pick(index: number) {
      detail.open = true;
      const id = current()?.workers[seatPage * 72 + index]?.id;
      if (!id) return;
      const b = Array.from(
        rows.querySelectorAll<HTMLButtonElement>("button[data-worker]"),
      ).find((b) => b.dataset.worker === id);
      b?.click();
      rows.querySelector(".chosen")?.scrollIntoView({ block: "nearest" });
    },
    at,
    client,
    locate(id: string) {
      const index = list.findIndex((t) => t.id === id);
      if (index < 0) return;
      const location = projectLocation(index);
      page = location.page;
      const search =
        document.querySelector<HTMLInputElement>(".directory input");
      if (search) search.value = "";
      render();
      return location.floor;
    },
    select(id: string) {
      const index = current()?.workers.findIndex((w) => w.id === id) ?? -1;
      if (index < 0) return;
      seatPage = Math.floor(index / 72);
      refresh();
      this.pick(index % 72);
    },
    open(i: number) {
      const space = commonAt(i);
      common =
        space
          ? {
              ...space,
              id: "shared-" + i,
              workers: [],
              private: false,
            }
          : undefined;
      openId = common ? undefined : projectAt(i)?.id;
      roster.hidden = !!common;
      document.body.classList.toggle("shared-floor", !!common);
      seatPage = 0;
      selected = undefined;
      failure = "";
      detail.open = false;
      rows.scrollTop = 0;
      showRoster();
    },
    current,
    page: () => seatPage,
    occupants: () =>
      current()?.workers.slice(seatPage * 72, seatPage * 72 + 72) ?? [],
  };
}
