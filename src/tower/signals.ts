import { drawReaction, type Reaction } from "./reactions";
import type { OfficeWorker, OfficeState } from "../game/client";
import { observedConversations } from "../game/world-layout";
import { workerNotice } from "../game/simulation";
import type { OrthographicCamera, Vector3 } from "three";

export function signal(w: OfficeWorker, talking: boolean) {
  const notice = workerNotice(w);
  const flags = [];
  if (notice === "attention")
    flags.push(
      w.status === "blocked" || w.attention?.kind === "approval" ? "!" : "?",
    );
  else if (w.status === "failed") flags.push("!");
  if (talking || w.status === "collaborating" || w.status === "delegating")
    flags.push("…");
  return flags.join(" ");
}

export function floorSignals(onPick: (index: number) => void) {
  const layer = document.createElement("div");
  layer.className = "signals";
  document.querySelector("main")!.append(layer);
  const you = document.createElement("div");
  you.className = "visitor-marker";
  const destination = document.createElement("div");
  destination.className = "walk-target";
  layer.append(you, destination);
  const until = new Map<string, number>(),
    nodes = new Map<string, HTMLButtonElement>();
  const speakers = new Set<string>();
  const icons = new Map<string, HTMLSpanElement>();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let previous: OfficeState["events"] | undefined;
  let workers: OfficeWorker[] = [];
  return {
    speakers,
    update(events: OfficeState["events"], page: OfficeWorker[]) {
      const visible = new Map(page.map((w) => [w.id, w]));
      if (previous)
        for (const pair of observedConversations(previous, events, visible)) {
          for (const id of pair) until.set(id, performance.now() + 3500);
        }
      previous = events;
      workers = page;
      for (const id of until.keys()) if (!visible.has(id)) until.delete(id);
    },
    reset() {
      previous = undefined;
      until.clear();
      speakers.clear();
    },
    draw(
      camera: OrthographicCamera,
      heads: Map<string, Vector3>,
      pair: import("./visitors").Visitors,
      boardLabels: ReadonlyMap<string, string>,
      reactions: ReadonlyMap<string, Reaction>,
    ) {
      const target = pair.path.at(-1);
      const place = (element: HTMLElement, v: Vector3, h: number) => {
        const p = v.clone();
        p.y += h;
        p.project(camera);
        element.style.left = (p.x + 1) * 50 + "%";
        element.style.top = (1 - p.y) * 50 + "%";
      };
      you.textContent = target ? "Walking…" : "You";
      place(you, pair.people[0].pos, 2.04);
      destination.hidden = !target;
      if (target) place(destination, target, 0.025);
      const keep = new Set<string>();
      speakers.clear();
      workers.forEach((w, index) => {
        const pos = heads.get(w.id);
        if (!pos) return;
        const text =
          boardLabels.get(w.id) ??
          signal(w, (until.get(w.id) ?? 0) > performance.now());
        if (text.includes("…")) speakers.add(w.id);
        const reaction = reactions.get(w.id);
        if (!text && reaction && !reduced.matches) {
          let icon = icons.get(w.id);
          if (!icon) {
            icon = document.createElement("span");
            icon.className = "break-reaction";
            icon.setAttribute("aria-hidden", "true");
            layer.append(icon);
            icons.set(w.id, icon);
          }
          place(icon, pos, 0);
          drawReaction(icon, reaction);
        }
        if (!text) return;
        const p = pos.clone().project(camera);
        if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return;
        let node = nodes.get(w.id);
        if (!node) {
          node = document.createElement("button");
          node.dataset.agent = w.id;
          nodes.set(w.id, node);
          layer.append(node);
        }
        keep.add(w.id);
        if (node.textContent !== text) node.textContent = text;
        node.title =
          (text === "Plan"
            ? "Planning at the board"
            : text === "Sync"
              ? "Coordinating at the board"
              : text.startsWith("?")
                ? "Needs input"
                : text.startsWith("!")
                  ? w.status
                  : "Communicating") + " · Walk to agent";
        node.onclick = () => onPick(index);
        node.dataset.kind = text[0];
        node.style.left = (p.x + 1) * 50 + "%";
        node.style.top = (1 - p.y) * 50 + "%";
      });
      for (const [id, icon] of icons)
        if (
          reduced.matches ||
          !reactions.has(id) ||
          !heads.has(id) ||
          keep.has(id)
        ) {
          icon.remove();
          icons.delete(id);
        }
      for (const [id, node] of nodes)
        if (!keep.has(id)) {
          node.remove();
          nodes.delete(id);
        }
    },
  };
}
