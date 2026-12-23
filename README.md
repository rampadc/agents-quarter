# Agents Quarter

Agents Quarter is a local pixel-art office that shows what your agents are doing in Codex Desktop. It gives you one place to see which chats are working, which are finished, and which need you. Projects get their own floors, subagents share desks with their team, and agents in Plan mode head to the whiteboard.

![Agents Quarter office with sixteen synthetic workers](screenshots/fixture-four-seat-islands.png)

## Get started

Use Node.js 22.12 or later in the Node 22 release line.

```sh
npm ci
npm run dev
```

Open [the local office](http://127.0.0.1:5175), then choose **Office menu → Connections → Import local Codex sessions**. Press `E` to switch floors and click a worker to see its status and history. A **?** flags a question or approval, and a blue **!** marks a completion. Respond to questions and approve requests in Codex.

To see every floor at once, press **Tower** at the top right. That turns on Tower view and opens it, and `T` opens it from then on. Arrows choose a floor, `Enter` goes there and `Esc` returns. Turn off **Office menu → Settings → Tower view** to go back to the office alone. The choice is saved in your browser.

Tower view also lets you walk. You and a companion step out of the lift on each floor. Click the floor or hold `W` `A` `S` `D` to move, and press `Enter` to look at the nearest worker or take the lift. Choose a worker on the floor, in the row of portraits, in the tower or from **Who needs me?** and you walk to their desk while their card opens. Choosing someone else on the way changes the trip. `C` sends your companion off or calls them back. `Page Down` from the lowest floor leads to the lobby.

### Work the late shift

With Tower view on, rooms follow the time on this computer: daylight, dusk or night. **Office light** in the settings previews another time.

A desk lamp is on only while the records show someone working there or waiting for you. A disconnected desk goes dark and says when it was last seen. When two workers who have exchanged work before do so again, live, they may share a canned coffee. That never happens for old messages, at a disconnected desk, or to someone who needs you. Turn off **Ambient animation**, or ask your system for reduced motion, and it stops.

### Ask your companion

Press `G`, or choose their name under the floor sign. They answer **Who needs me?**, **What changed?** and **Who worked together?** from the records on that floor, or for the whole building in the lobby, with a link to the evidence. No model is involved. You can name them, change their clothes and say what kind of work each floor does.

They can also pass a question to [a model on your own computer](docs/guide.md). That is off until you set one up and allow it floor by floor.

### Read a desk

Open **History** on a worker's card to see what is known about them, how long ago it was observed, and what the source did not report. New events since your last visit are marked. Your place is kept in this browser only. **Worked together** counts messages, delegations and subagent starts between two workers in the same project and lists the event behind each one. Opening a worker never marks anything as read. Finished work from sources other than Codex now waits until you press **Dismiss update**.

For a production build, run `npm run build` and `npm start`, then open [port 4310](http://127.0.0.1:4310).

## Local data

Import is opt-in and reads local Codex session files. Agents Quarter keeps selected events and short question or completion excerpts on your machine. The README screenshot uses synthetic data.

[Codex setup and optional hooks](docs/integrations-codex.md) · [Claude Code, opt-in](docs/integrations-claude-code.md) · [Local data and service](docs/backend.md) · [Verification](docs/VERIFICATION.md) · [Apache-2.0 license](LICENSE)
