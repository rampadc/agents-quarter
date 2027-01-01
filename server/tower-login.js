(async () => {
  const code = location.hash.slice(1);
  const status = document.querySelector("p");
  const action = document.querySelector("button");
  const link = document.querySelector("a");
  const direct = location.protocol === "http:" || /^\d+\.\d+\.\d+\.\d+$/.test(location.hostname);
  const register = location.pathname === "/passkey";
  async function post(path, body) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw Error("Request failed");
    return response;
  }
  if (code && location.pathname === "/signin") {
    history.replaceState(null, "", "/");
    status.textContent = "Signing in…";
    try {
      await post("/unlock", { code });
      return location.replace(direct ? "/" : "/passkey");
    } catch {
      status.textContent =
        "Invitation expired or already used. Request a new one.";
    }
  }
  if (direct) {
    if (!code) status.textContent = "Scan a new code from Pair device on your desktop.";
    return;
  }
  if (register) {
    document.querySelector("h1").textContent = "Save a passkey";
    status.textContent =
      "Use your device unlock to return after signing out. Only do this on a trusted device.";
    action.textContent = "Create passkey";
    link.hidden = false;
  }
  const api = window.SimpleWebAuthnBrowser;
  if (!api?.browserSupportsWebAuthn()) {
    status.textContent =
      "Passkeys need a trusted HTTPS connection and a compatible browser.";
    return;
  }
  const route = register ? "/passkey/register" : "/passkey/login";
  action.hidden = false;
  action.onclick = async () => {
    action.disabled = true;
    try {
      const { options, flow } = await (
        await post(route + "/options", {})
      ).json();
      const response = register
        ? await api.startRegistration({ optionsJSON: options })
        : await api.startAuthentication({ optionsJSON: options });
      await post(route + "/verify", { flow, response });
      location.replace("/");
    } catch {
      status.textContent = register
        ? "Passkey not added. Try again or continue to the Tower."
        : "Sign-in cancelled or unavailable. Try again or scan a new invitation.";
      action.disabled = false;
    }
  };
})();
