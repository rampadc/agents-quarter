# Using the Tower on your phone

## Pair over Wi-Fi

1. Follow the [build instructions](../README.md#get-started). If the Tower is running, stop it with Ctrl+C.
2. Run `npm start -- --lan` on your computer. Connect your phone to the same trusted network.
3. Open [Agents Quarter](http://localhost:4310) on the computer and choose **Pair device**.
4. Scan the QR code privately. When **Device paired** appears, bookmark the Tower in your phone browser.

The first person to redeem the code gets full Tower access. Each code works once and expires after ten minutes. **Cancel** or generating a new code invalidates an unused invitation.

Keep the server running while using your phone. Starting again with `npm start` turns off LAN access and hides **Pair device**. Adding `--lan` later lets a paired browser reconnect if its session and address are still valid.

**Use HTTP only on trusted networks.** Traffic and session cookies can be intercepted or modified. Never forward the desktop port or expose the HTTP phone port to the internet. Anyone with access to the local desktop can create invitations.

## Mobile controls

On phones, open **Projects** to choose a floor, or tap **N waiting** to zoom to an agent. Pinch to zoom the Tower or office and drag to pan inside. The browser remembers the mobile desk zoom when storage is available. The building icon opens the last visited floor or an occupied project, and the exit arrow returns to the skyline. Tower animations start on, even when Reduce Motion is enabled on the device. Tap the animation button to turn them off or back on. The browser remembers your choice. The crosshair finds you, the person with a star toggles your assistant and the speaker toggles sound. Tap the roster heading to collapse it, swipe the room buttons horizontally, and open **More** for additional controls.


## Troubleshooting

| Symptom | What to try |
| --- | --- |
| No **Pair device** button | Start with `npm start -- --lan` and refresh the desktop page. |
| The phone times out | Check that both devices can reach each other on Wi-Fi. Guest networks can isolate clients. If the computer has several interfaces, select the Wi-Fi interface with `--host`. |
| A bookmark stops working after an address change | Reopen **Pair device**, scan the new code and replace the bookmark. For a stable address, use a resolvable hostname with `--advertise`. |
| A code fails in a second browser | Generate a fresh code for each browser. Browser sessions are separate. |
| Safari shows a certificate warning | Check that you opened the intended URL. HTTP LAN mode needs no certificate. For HTTPS, verify the hostname and certificate trust before pairing. |
| Audio is silent after a refresh | Tap the speaker to start sound in the current page. Check media volume and the selected audio output. |

## Advanced LAN settings

The desktop stays on loopback at port 4310 by default. The phone listener uses port 4311 and automatically selects a private IPv4 address. It checks the selected interface every three seconds and rebinds when its address changes.

| Option after `npm start -- --lan` | Environment variable | Purpose |
| --- | --- | --- |
| `--host <interface>` | `AGENT_QUARTER_LAN_HOST` | Follow a specific network interface. Supply a literal IPv4 address instead to pin the listener. |
| `--advertise <hostname>` | `AGENT_QUARTER_LAN_ADVERTISE` | Put an existing resolvable name in the QR code. This does not create a DNS record. |
| `--port <port>` | `AGENT_QUARTER_LAN_PORT` | Choose a phone port different from the desktop port. |

For example, if your phone already resolves `tower.local`, run `npm start -- --lan --advertise tower.local --port 4400`. Flags override environment variables. The variables alone never enable LAN access.

`npm start -- --lan --host 0.0.0.0` listens on **all IPv4 interfaces**, including VPNs. The QR still uses a concrete address. Prefer a single interface when possible.

## Optional HTTPS and passkeys

Use `npm run private` instead of HTTP LAN mode for passkeys. The desktop stays on loopback. Phones connect over authenticated HTTPS on the same port using the configured hostname. Never tunnel the login-free desktop listener.

1. Create a private `tower-https` directory under your data directory
   (default `~/.agent-quarter`). Keep the entire directory outside the repo.
2. In that directory, put a stable DNS name without a scheme or port in
   `hostname`, and a LAN interface name or IPv4 address in `address`.
   Each device must resolve the same name. If multicast DNS is unavailable,
   configure a local DNS record. Use an interface name for
   automatic rebinding every three seconds. A literal IP stays fixed.
   For Bonjour on macOS use the output of `scutil --get LocalHostName`
   followed by `.local`. The Tower advertises HTTPS on that interface.
3. Supply a matching HTTPS certificate in `cert.pem` and its private key in
   `key.pem`. Devices must trust the issuer. Never copy the private key or
   CA key to a phone. Keep the hostname stable once you enrol passkeys.
4. Run `npm run build` and `npm run private`. Bookmark the printed HTTPS URL on phones.
   In an interactive terminal, startup prints a one-use QR and writes a
   private `Sign in.html` file. Use `npm run invite` to replace it at any time.
   Noninteractive startup skips invitation generation to keep codes out of logs.

Choose **Pair device** on the desktop and scan the hostname QR. Choose **Create passkey** after pairing or **More → Add passkey** later. If you paired by IP, pair again using the hostname before adding a passkey.

If Bonjour is unreachable, choose **Use direct IP** when the certificate
covers the current IPv4 address. IP sessions have separate cookies and no
passkeys. Reopen **Pair device** for a new fallback after an address change.
With a local mkcert certificate, create an empty `allow-mkcert` file in
`tower-https` to allow temporary certificates for new IPs using the same
local issuer. This leaves the original files and device trust unchanged.

## Sessions and lost devices

Opening the Tower renews a persistent browser cookie. Clearing site data, browser cookie limits or switching browsers can require another sign-in. **More → Sign out** revokes that browser session and leaves enrolled passkeys available. Hiding the HUD keeps you signed in.

HTTP and HTTPS store access data separately under `tower-lan` and `tower-https` in the [data directory](backend.md). To revoke all access after losing a device, stop the server and move `access.sqlite`, any associated `-wal` and `-shm` files, and the `ticket` file if present into secure storage outside the affected directory. Repeat for both modes if needed. Restart and pair trusted devices again. This also removes server-side passkey registrations for the affected mode.
