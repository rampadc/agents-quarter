import "./dismiss-dialog.css";

export function confirmDismiss(
  count: number,
  project?: string,
): Promise<boolean> {
  const dialog = document.createElement("dialog");
  dialog.className = "clear-notices";
  dialog.setAttribute("aria-labelledby", "clear-title");
  dialog.setAttribute("aria-describedby", "clear-description");
  dialog.innerHTML =
    '<form method="dialog"><h2 id="clear-title"></h2><p id="clear-description"></p><div><button autofocus value="cancel">Cancel</button><button value="clear">Clear notifications</button></div></form>';
  dialog.querySelector("h2")!.textContent =
    "Clear " + count + " notification" + (count === 1 ? "" : "s") + "?";
  const scope = project ? "in " + project : "across the listed projects";
  dialog.querySelector("p")!.textContent =
    "This marks finished subagent updates " +
    scope +
    " as read. Running agents and their work stay untouched.";
  document.body.append(dialog);
  return new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === "clear");
    };
    dialog.showModal();
  });
}
