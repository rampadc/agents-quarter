# Agents Tower

Agents Tower is a local 3D viewer for Codex Desktop and Claude Code. Find a project in the tower, see which agents need input, and inspect recent activity. Questions and approvals stay in the original app.

![The tower opens between its rooftop and plaza to show agents working at desks, planning at a whiteboard, sipping tea, reading, checking a phone on the sofa and watering plants](screenshots/agents-tower.jpg)

*Between turns, agents can take a break and return to their desks when you continue the conversation. These scenes use synthetic agents in the running app.*

[Design brief](docs/TOWER-DESIGN.md) · [Architecture](docs/ARCHITECTURE.md)

## Get started

Use Node.js 22.12 or later in the Node 22 release line.

```sh
npm ci
npm run dev
```

Open [Agents Tower](http://127.0.0.1:5175). Project discovery is opt-in. Use **Import local Codex sessions** on the empty tower or **Classic office → Office menu → Connections**. Open **Settings → Projects & inbox** to preview a case-insensitive project name regex and show or hide the matches. The action applies once and skips ignored and excluded projects.

For a production build, run `npm run build` and `npm start`, then open [port 4310](http://127.0.0.1:4310).

## Explore the tower

| What you see | What it means |
| --- | --- |
| Lit windows | A project has agents on the roster, including breaks and undismissed results. Floors 5–20 host projects, with 16 per directory page. Floor height carries no rank. |
| Open laptops | Agents are working at assigned desks. New arrivals walk in from the lift and pull up a chair. |
| Whiteboard | **Plan** marks planning or a recent plan revision. **Sync** marks communication or delegation between agents on the floor. |
| Break areas | Agents sip tea, turn pages in the library, water plants in the garden or scroll through their phones on the sofa. Main Codex and Claude Code agents also take a break after each turn. They keep their desks and return when work resumes. After 30 minutes they leave the floor. Adjust this in Settings under **Inactive / departure interval**. Finished subagents leave immediately. If the break areas are full, they wait at their desks. |
| Speech bubbles | **?** means a question, **!** flags an item that needs attention, and **…** indicates communication. |

Click an agent or their bubble to walk over with your assistant. Choose **Inspect agent** to see recorded activity on their laptop. The roster keeps unread results after agents leave. **Dismiss finished subagent updates** clears those notifications for the current project and leaves running jobs alone.

### Controls

- **WASD** or click to walk. Drag to pan, scroll to zoom, and press **Escape** to return. Room buttons move the camera.
- **Avatars** changes your character and assistant. **Find us** frames both. Drag the roster header to save its position in this browser.
- **Auto**, **Day**, and **Night** set the lighting. **Sound off** enables spatial audio. Press **H** to hide or show the HUD.
- Use **Lobby & gallery** to visit the shared ground floor. Floors 2–4 house the coffee hall, conference centre and staff lounge.
- [Classic office](http://127.0.0.1:5175/classic.html) retains the original Phaser view, organisation tree and notification controls.

## Local data

Codex import is opt-in and reads local session files. [Claude Code setup](docs/integrations-claude-code.md) uses optional hooks for folders you select on macOS or Linux. Agents Tower keeps selected events and short question or completion excerpts on your machine. Turn on privacy mode before sharing your screen.

[Codex setup and optional hooks](docs/integrations-codex.md) · [Claude Code hooks](docs/integrations-claude-code.md) · [Local data and service](docs/backend.md) · [Verification](docs/VERIFICATION.md) · [3D asset credits](public/workstation/CREDITS.md) · [Apache-2.0 license](LICENSE)
