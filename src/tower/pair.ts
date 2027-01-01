async function checkInvitation(id: string, cancel = false) {
  const response = await fetch("/invite/status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, cancel }),
    keepalive: cancel,
  });
  if (!response.ok) throw Error();
  return (await response.json()).status;
}

export function pairingButton() {
  const pair = document.createElement("button");
  pair.textContent = "Pair device";
  pair.title = "Show a one-time QR code";
  pair.className = "pair-device";
  pair.onclick = async () => {
    const dialog = document.createElement("dialog");
    dialog.className = "fitting pairing";
    dialog.setAttribute("aria-label", "Pair a device");
    dialog.innerHTML =
      "<h2>Pair a device</h2><p role='status'>Preparing invitation…</p><button>Cancel</button>";
    const close = dialog.querySelector("button")!;
    const note = dialog.querySelector("p")!;
    const title = dialog.querySelector("h2")!;
    const alternate = document.createElement("button");
    const target = document.createElement("strong");
    let direct = false;
    const qr = new Image();
    qr.alt = "Single-use sign-in QR code";
    let timer = 0;
    let active: string | undefined;
    function cancel() {
      clearTimeout(timer);
      if (active) void checkInvitation(active, true).catch(() => {});
      active = undefined;
    }
    close.onclick = () => dialog.close();
    dialog.onclose = () => {
      cancel();
      window.removeEventListener("pagehide", cancel);
      dialog.remove();
    };
    function finish(heading: string, message: string) {
      qr.remove();
      alternate.remove();
      target.remove();
      title.textContent = heading;
      note.textContent = message;
      close.textContent = "Done";
    }
    document.body.append(dialog);
    dialog.showModal();
    window.addEventListener("pagehide", cancel);
    try {
      const response = await fetch("/invite", { method: "POST" });
      if (!response.ok) throw Error();
      const invite = await response.json();
      const { expires, id, fallback } = invite;
      active = id;
      if (!dialog.open) return cancel();
      note.before(qr, target);
      if (fallback) close.before(alternate);
      function display() {
        const selected = direct ? fallback : invite;
        qr.src = selected.image;
        target.textContent = selected.target;
        alternate.textContent = direct ? "Use hostname" : "Use direct IP";
        note.textContent =
          (invite.plain
            ? "Scan on trusted Wi-Fi only. HTTP is unencrypted."
            : direct
              ? "Temporary address. Passkeys need the hostname."
              : "Scan privately on the same Wi-Fi. Bookmark this name for passkeys.") +
          " One use until " +
          new Date(expires).toLocaleTimeString() +
          ".";
      }
      alternate.onclick = () => {
        direct = !direct;
        display();
      };
      display();
      async function poll() {
        try {
          const status =
            Date.now() >= expires ? "expired" : await checkInvitation(id);
          if (!dialog.open || !active) return;
          if (status === "waiting") {
            timer = window.setTimeout(poll, 1200);
            return;
          }
          active = undefined;
          if (status === "paired")
            finish(
              "Device paired",
              invite.plain
                ? "Bookmark the Tower on your phone to return."
                : direct
                  ? "Connected by IP. Pair by hostname for passkeys and a stable bookmark."
                  : "Bookmark the Tower on your phone and save a passkey for next time.",
            );
          else
            finish(
              "Code no longer active",
              "Choose Pair device again to get a new code.",
            );
        } catch {
          cancel();
          finish(
            "Connection lost",
            "Check the Tower connection and pair again.",
          );
        }
      }
      timer = window.setTimeout(poll, 1200);
    } catch {
      finish("Could not create invitation", "Reopen the Tower and try again.");
    }
  };
  return pair;
}
