import type { OfficeClient, OfficeWorker } from "../game/client";
import { dismissUpdates } from "../game/dismiss";
import { hasUnreadCompletion } from "../game/worker-details";
import type { EventRecord } from "../../server/domain";

export function modelDetails(
  worker: Pick<OfficeWorker, "model" | "reasoning">,
) {
  const model = worker.model?.trim() || "Model not reported";
  const effort = worker.reasoning?.trim() || "not reported";
  return model + " · Reasoning: " + effort;
}

export function compactLayout() {
  return matchMedia("(max-width: 760px), (max-height: 500px) and (pointer: coarse)").matches;
}

export function movableRoster(panel: HTMLElement, handle: HTMLElement) {
  const key = "tower.roster.position";
  let position: number[] | undefined;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      Array.isArray(saved) &&
      saved.length === 2 &&
      saved.every(Number.isFinite)
    )
      position = saved;
  } catch {
    /* Keep the default position when storage is unavailable. */
  }
  function place() {
    if (!position || !panel.offsetWidth) return;
    const clamp = (n: number, max: number) => Math.max(4, Math.min(n, max - 6));
    panel.style.left =
      clamp(position[0], innerWidth - panel.offsetWidth) + "px";
    panel.style.top =
      clamp(position[1], innerHeight - panel.offsetHeight) + "px";
    panel.style.right = "auto";
  }
  new ResizeObserver(place).observe(panel);
  window.addEventListener("resize", place);
  let start: number[] | undefined,
    moved = false;
  handle.title = "Drag to move · Click to expand or collapse";
  handle.onpointerdown = (e) => {
    if (e.button || !e.isPrimary || compactLayout()) return;
    handle.setPointerCapture(e.pointerId);
    start = [e.clientX, e.clientY, panel.offsetLeft, panel.offsetTop];
    moved = false;
  };
  handle.onpointermove = (e) => {
    if (!start || !handle.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - start[0],
      dy = e.clientY - start[1];
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    position = [start[2] + dx, start[3] + dy];
    place();
  };
  handle.onlostpointercapture = () => {
    start = undefined;
    if (moved) {
      try {
        localStorage.setItem(key, JSON.stringify(position));
      } catch {
        /* Session only. */
      }
    }
  };
  handle.onclick = (e) => {
    if (moved && e.detail) e.preventDefault();
    moved = false;
  };
}

const labels: Record<string, string> = {
  "agent.message": "Exchanged a message",
  "agent.delegated": "Delegated work",
  "subagent.started": "Started a subagent",
  "subagent.completed": "Subagent finished",
  "approval.requested": "Requested input",
  "approval.resolved": "Received a decision",
  "agent.status_changed": "Changed status",
};
function description({ type, payload }: EventRecord) {
  if (type.startsWith("tool."))
    return (
      (type === "tool.started" ? "Started " : "Finished ") +
      (payload.tool || "a tool")
    );
  const label =
    labels[type] ?? type[0].toUpperCase() + type.slice(1).replace(/[._]/g, " ");
  return payload.status ? label + " · " + payload.status : label;
}
function prose(value?: string | null) {
  return value
    ?.replace(/```[\s\S]*?(?:```|$)/g, "")
    .replace(/`[^`]*`/g, "")
    .trim();
}

export function laptopView(client: OfficeClient) {
  const screen = document.createElement("dialog");
  screen.className = "agent-laptop";
  screen.setAttribute("aria-label", "Agent laptop");
  screen.innerHTML =
    "<header><span>Work journal</span><button>Close</button></header><section><h2></h2><div class='agent-model'></div><strong></strong><p></p><h3>Activity</h3><ol></ol></section>";
  document.body.append(screen);
  screen.querySelector("button")!.onclick = () => screen.close();
  const log = screen.querySelector("ol")!;
  const dismiss = document.createElement("button");
  const feedback = document.createElement("span");
  feedback.setAttribute("role", "status");
  screen.querySelector("h3")!.before(dismiss, feedback);
  let displayed: string | undefined;
  let id: string | undefined,
    version = 0;
  screen.onclose = () => {
    feedback.textContent = "";
    displayed = undefined;
    id = undefined;
    version++;
    log.replaceChildren();
  };
  function update(worker?: OfficeWorker) {
    if (!screen.open) return;
    if (!worker || worker.id !== id) {
      screen.close();
      return;
    }
    screen.querySelector("h2")!.textContent = worker.name;
    const result = worker.provider === "claude-code" &&
      worker.type !== "subagent" && hasUnreadCompletion(worker)
      ? worker.completion?.id : undefined;
    dismiss.hidden = !result;
    if (displayed !== result) {
      displayed = result;
      feedback.textContent = "";
      dismiss.disabled = false;
      dismiss.textContent = "Dismiss update";
      dismiss.onclick = async () => {
        if (!result || result !== displayed) return;
        dismiss.disabled = true;
        feedback.textContent = "";
        try {
          await dismissUpdates(client, [{ worker: worker.id, id: result }]);
          if (displayed === result) dismiss.hidden = true;
        } catch {
          if (displayed !== result) return;
          dismiss.disabled = false;
          feedback.textContent = " Could not dismiss this update. Try again.";
        }
      };
    }
    screen.querySelector(".agent-model")!.textContent =
      (worker.type === "subagent" ? "Subagent" : "Agent") +
      " · " +
      modelDetails(worker);
    screen.querySelector("strong")!.textContent = worker.status.replaceAll(
      "_",
      " ",
    );
    screen.querySelector("p")!.textContent =
      prose(worker.attention?.message) ||
      (worker.completion?.current !== false &&
        prose(worker.completion?.message)) ||
      prose(worker.task) ||
      prose(worker.sessionTitle) ||
      "No task summary available.";
  }
  async function history(workerId: string) {
    const ticket = ++version;
    try {
      const result = await client.request<{ events: EventRecord[] }>(
        "workers/" + encodeURIComponent(workerId) + "/history?mode=real",
      );
      if (ticket !== version || !screen.open) return;
      log.replaceChildren();
      for (const event of result.events
        .filter((e) => e.type !== "agent.metadata_updated")
        .slice(0, 16)) {
        const item = document.createElement("li"),
          time = document.createElement("time");
        time.textContent = new Date(event.occurredAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        item.append(time, description(event));
        log.append(item);
      }
      if (!log.childElementCount) log.textContent = "No activity recorded yet.";
    } catch {
      if (ticket === version) log.textContent = "Activity unavailable.";
    }
  }
  return {
    open(worker: OfficeWorker, x: number, y: number) {
      id = worker.id;
      log.textContent = "Loading activity…";
      screen.showModal();
      update(worker);
      void history(id);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        screen.animate(
          [
            {
              transform:
                "translate(" +
                (x - innerWidth / 2) +
                "px," +
                (y - innerHeight / 2) +
                "px) perspective(900px) rotateX(26deg) scale(.05)",
              opacity: 0,
            },
            { transform: "none", opacity: 1 },
          ],
          { duration: 480, easing: "cubic-bezier(.2,.75,.2,1)" },
        );
    },
    sync(workers: OfficeWorker[]) {
      if (!screen.open) return;
      update(workers.find((w) => w.id === id));
      if (screen.open && id) void history(id);
    },
  };
}
