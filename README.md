# Agents Quarter

Agents Quarter is a local viewer for Codex Desktop and Claude Code. Explore the 3D Tower or switch to the original pixel-art Classic Office. Find a project in the tower, see which agents need input, and inspect recent activity. Questions and approvals stay in the original app.

![The tower opens between its rooftop and plaza to show agents working at desks, planning at a whiteboard, sipping tea, reading, checking a phone on the sofa and watering plants](screenshots/agents-tower.jpg)

*Between turns, agents can take a break and return to their desks when you continue the conversation. These scenes use synthetic agents in the running app.*

[Design brief](docs/TOWER-DESIGN.md) · [Architecture](docs/ARCHITECTURE.md)

## Get started

Use Node.js 22.12 or later in the Node 22 release line.

```sh
npm ci
npm run dev
```

Open [Agents Quarter](http://127.0.0.1:5175). Project discovery is opt-in.

For a production build, run `npm run build` and `npm start`, then open [port 4310](http://127.0.0.1:4310).

### Connect Codex Desktop

Choose **Import local Codex sessions** in the empty tower or **Classic Office → Office menu → Connections**. In **Settings → Projects & inbox**, preview a project name pattern and apply it to show or hide matches. Ignored and excluded projects stay unchanged.

### Connect Claude Code

On macOS or Linux, start Agents Quarter once. From the repository, run the synthetic hook test and print settings for the folder you want to observe. Replace the example path with your own.

```sh
npm run claude-code -- test
npm run --silent claude-code -- print --root ~/projects/my-app
```

Merge the printed `hooks` into your Claude Code settings, then start a new session in that folder. The command never edits settings. See the [hook guide](docs/integrations-claude-code.md) for multiple folders, privacy and removal.

Claude Code support has been tested with synthetic events only.

## Explore the tower

| What you see | What it means |
| --- | --- |
| Lit windows | A project has agents on the roster, including breaks and undismissed results. Floors 5–20 host projects, with 16 per directory page. Floor height carries no rank. |
| Open laptops | Agents are working at assigned desks. New arrivals walk in from the lift and pull up a chair. |
| Whiteboard | **Plan** marks planning or a recent plan revision. **Sync** marks communication or delegation between agents on the floor. |
| Break areas | Agents sip tea, turn pages in the library, water plants in the garden or scroll through their phones on the sofa. Main Codex and Claude Code agents also take a break after each turn. They keep their desks and return when work resumes. After 30 minutes they leave the floor. Adjust this in Settings under **Inactive / departure interval**. Finished subagents leave immediately. If the break areas are full, they wait at their desks. |
| Speech bubbles | **?** means a question, **!** flags an item that needs attention, and **…** indicates communication. |

Click an agent or their bubble to walk over with your assistant. Choose **Inspect agent** to see recorded activity on their laptop. The roster keeps unread results after agents leave. **Dismiss finished subagent updates** clears those notifications for the current project and leaves running jobs alone. For a completed main Claude Code turn, open its laptop journal and choose **Dismiss update**.

### Controls

On phones, open **Projects** to choose a floor, or tap **N waiting** to zoom to an agent. Pinch to zoom the Tower or office and drag to pan inside. The browser remembers the mobile desk zoom when storage is available. The building icon opens the last visited floor or an occupied project, and the exit arrow returns to the skyline. Tap the play icon to toggle the opening and closing animation. It follows the device’s Reduce Motion setting until you choose an override. The crosshair finds you, the person with a star toggles your assistant and the speaker toggles sound. Tap the roster heading to collapse it, swipe the room buttons horizontally, and open **More** for additional controls.


- **N waiting** appears in the toolbar and the browser tab when agents need input on any visible floor. It lists them newest first. Choose one to go to its desk, then answer in Codex or Claude Code.
- **WASD** or click to walk. Drag to pan, scroll to zoom, and press **Escape** to return. Room buttons move the camera.
- **Avatars** changes your character and assistant. **Find us** frames both. Drag the roster header to save its position in this browser.
- **Auto**, **Day**, and **Night** set the lighting. **Sound off** enables spatial audio. Press **H** to hide or show the HUD.
- Use **Lobby & gallery** to visit the shared ground floor. Floors 2–4 house the coffee hall, conference centre and staff lounge.
- [Classic office](http://127.0.0.1:5175/classic.html) retains the original Phaser view, organisation tree and notification controls.

## Classic Office

The original pixel-art office remains available at [Classic Office](http://127.0.0.1:5175/classic.html). Projects have floors, subagents share desks, and agents in Plan mode head to the whiteboard. See the [Classic Office guide](docs/classic-office.md) for controls and setup.

![Classic Office with sixteen synthetic workers](screenshots/fixture-four-seat-islands.png)

<details>
<summary>View the Classic Office close-up</summary>

![Close-up of synthetic workers in Classic Office](screenshots/fixture-four-seat-island-closeup.png)

</details>

All screenshots show synthetic agents.

## Local data

Codex import is opt-in and reads local session files. [Claude Code setup](docs/integrations-claude-code.md) uses optional hooks for folders you select on macOS or Linux. Agents Quarter keeps selected events and short question or completion excerpts on your machine. Turn on privacy mode before sharing your screen.

[Codex setup and optional hooks](docs/integrations-codex.md) · [Claude Code hooks](docs/integrations-claude-code.md) · [Local data and service](docs/backend.md) · [Verification](docs/VERIFICATION.md) · [3D asset credits](public/workstation/CREDITS.md) · [Apache-2.0 license](LICENSE)

### Quick LAN pairing over HTTP

Plain `npm start` keeps the Tower on this computer and hides **Pair device**.
To pair a phone, run `npm run build` and start with `npm start -- --lan`.
Restart without `--lan` to turn off LAN access. Pairing never enables it on future starts.

Open [the local desktop](http://localhost:4310),
choose **Pair device** and scan the one-use code on the same Wi-Fi. The
phone connects directly to the selected private IPv4 address on port 4311.
Bookmark it to return. Scan again after signing out or changing IP addresses.
The server checks the selected interface every three seconds. Reopen
**Pair device** to refresh an old QR after a change.

Use only on a trusted network. HTTP exposes Tower data and session cookies
to interception or tampering. Never forward either port to the internet.
No certificates are required. Passkeys require the HTTPS mode below.
HTTP sessions are stored separately under `tower-lan` in the data directory.

- `npm start -- --lan --host <interface>` follows a specific interface. A literal IPv4 address pins the listener.
- `npm start -- --lan --host 0.0.0.0` listens on every IPv4 interface, including VPNs. The QR still uses a concrete private address.
- `npm start -- --lan --advertise tower.local --port 4400` uses an existing resolvable name for the QR and changes the phone port. The desktop remains loopback-only.
- Equivalent environment variables are `AGENT_QUARTER_LAN_HOST`, `AGENT_QUARTER_LAN_ADVERTISE` and `AGENT_QUARTER_LAN_PORT`.

### Private Wi-Fi and passkeys

Run `npm run private` to serve the same Tower through two listeners.
The desktop at `http://localhost:4310` binds only to IPv4 loopback. Anyone
using this computer can access the Tower and create invitations there.
Never forward or tunnel that listener. Use the authenticated HTTPS listener
for every remote connection, including tunnels. The normal development and
start commands remain loopback-only.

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

On the host, open [Agents Quarter](http://localhost:4310) and click **Pair device**. Scan privately with your phone.
The first person to redeem it gains full Tower access. **Cancel** invalidates
the unused code. When the phone signs in, the desktop replaces the code with
**Device paired**. Invitations expire in ten minutes and replace the previous one.

The QR and terminal invitation default to the stable hostname. Bookmark it
and choose **Create passkey** after pairing, or **Add passkey** under **More**
later. If you previously paired by IP, pair once under the hostname.

If Bonjour is unreachable, choose **Use direct IP** when the certificate
covers the current IPv4 address. IP sessions have separate cookies and no
passkeys. Reopen **Pair device** for a new fallback after an address change.
With a local mkcert certificate, create an empty `allow-mkcert` file in
`tower-https` to allow temporary certificates for new IPs using the same
local issuer. This leaves the original files and device trust unchanged.

Sessions survive restarts. Opening the Tower renews a persistent browser cookie.
Clearing site data, browser cookie limits or switching browsers can require
another sign-in. **Sign out** revokes that browser session, leaving passkeys
available. Hiding the HUD does not sign you out. To invalidate all sessions
and passkeys after losing a device, stop the private server, move
`access.sqlite` and its sidecars out of the private directory, replace any
outstanding invitation and restart. Pair again on trusted devices.

Run `npx tsx scripts/verify-private.mjs` after building to check QR redemption,
passkey enrolment, session persistence and sign-out with an isolated server
and virtual authenticator.
