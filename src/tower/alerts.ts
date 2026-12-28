import { newWaits, type Wait } from "./waiting";

const setting = "tower.alerts";

/** Desktop alerts for waits that begin while the page is hidden. Off until chosen. */
export function waitAlerts(open: (wait: Wait) => void) {
  const button = document.createElement("button");
  const supported = "Notification" in window;
  button.hidden = !supported;
  const enabled = () =>
    supported &&
    Notification.permission === "granted" &&
    localStorage.getItem(setting) === "true";
  function show() {
    button.textContent = enabled() ? "Alerts on" : "Alerts off";
    button.title = "Desktop alerts while this tab is hidden";
    button.setAttribute("aria-pressed", String(enabled()));
  }
  button.onclick = async () => {
    const wanted = !enabled();
    const allowed =
      !wanted || (await Notification.requestPermission()) === "granted";
    localStorage.setItem(setting, String(wanted && allowed));
    show();
    if (allowed) return;
    button.textContent = "Alerts blocked";
    button.title = "Allow notifications for this site in your browser first";
  };
  window.addEventListener("storage", show);
  show();
  const fresh = newWaits();
  return {
    button,
    update(waits: Wait[]) {
      for (const wait of fresh(waits)) {
        if (!document.hidden || !enabled()) continue;
        const alert = new Notification(wait.agent + " needs you", {
          body: wait.need + " · " + wait.project,
          tag: wait.workerId + " " + wait.since,
        });
        alert.onclick = () => {
          window.focus();
          alert.close();
          open(wait);
        };
      }
    },
  };
}
