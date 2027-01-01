# Agents Quarter

Agents Quarter is a local viewer for Codex Desktop and Claude Code. Explore the 3D Tower or switch to the original pixel-art Classic Office. Find a project in the tower, see which agents need input, and inspect recent activity. Questions and approvals stay in the original app.

![The tower opens between its rooftop and plaza to show agents working at desks, planning at a whiteboard, sipping tea, reading, checking a phone on the sofa and watering plants](screenshots/agents-tower.jpg)

*Between turns, agents can take a break and return to their desks when you continue the conversation. These scenes use synthetic agents in the running app.*

[Design brief](docs/TOWER-DESIGN.md) · [Architecture](docs/ARCHITECTURE.md)

## Get started

Use Node.js 22.12 or later in the Node 22 release line.

```sh
npm ci
npm run build
```

Choose one command each time you start the Tower.

| Command | Access |
| --- | --- |
| `npm start` | This computer only |
| `npm start -- --lan` | This computer and paired phones on trusted Wi-Fi |

Open [Agents Quarter](http://localhost:4310) on your computer. Project discovery is opt-in.

**On your phone** use the same Wi-Fi, choose **Pair device** on the desktop and scan the QR code. LAN traffic is unencrypted. See the [mobile guide](docs/mobile.md) for controls, troubleshooting and secure access.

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

- **N waiting** appears in the toolbar and the browser tab when agents need input on any visible floor. It lists them newest first. Choose one to go to its desk, then answer in Codex or Claude Code.
- **WASD** or click to walk. Drag to pan, scroll to zoom, and press **Escape** to return. Room buttons move the camera.
- **Avatars** changes your character and assistant. **Find us** frames both. Drag the roster header to save its position in this browser.
- **Auto**, **Day**, and **Night** set the lighting. **Sound off** enables spatial audio. Press **H** to hide or show the HUD.
- Use **Lobby & gallery** to visit the shared ground floor. Floors 2–4 house the coffee hall, conference centre and staff lounge.
- [Classic office](http://localhost:4310/classic.html) retains the original Phaser view, organisation tree and notification controls.

## Classic Office

The original pixel-art office remains available at [Classic Office](http://localhost:4310/classic.html). Projects have floors, subagents share desks, and agents in Plan mode head to the whiteboard. See the [Classic Office guide](docs/classic-office.md) for controls and setup.

![Classic Office with sixteen synthetic workers](screenshots/fixture-four-seat-islands.png)

<details>
<summary>View the Classic Office close-up</summary>

![Close-up of synthetic workers in Classic Office](screenshots/fixture-four-seat-island-closeup.png)

</details>

All screenshots show synthetic agents.

## Local data

Codex import is opt-in and reads local session files. [Claude Code setup](docs/integrations-claude-code.md) uses optional hooks for folders you select on macOS or Linux. Agents Quarter keeps selected events and short question or completion excerpts on your machine. Turn on privacy mode before sharing your screen.

[Codex setup and optional hooks](docs/integrations-codex.md) · [Claude Code hooks](docs/integrations-claude-code.md) · [Local data and service](docs/backend.md) · [Verification](docs/VERIFICATION.md) · [3D asset credits](public/workstation/CREDITS.md) · [Apache-2.0 license](LICENSE)
