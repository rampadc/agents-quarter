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

To see every floor at once, turn on **Office menu → Settings → Tower view** and press `T`. Arrows choose a floor, `Enter` goes there and `Esc` returns. Turn the setting off to go back to the office alone. The choice is saved in your browser.

Tower view also lets you walk. You and a companion step out of the lift on each floor. Click the floor or hold `W` `A` `S` `D` to move, and press `Enter` to look at the nearest worker or take the lift. **Walk here** on a worker's card takes you to their desk. `C` sends your companion off or calls them back. `Page Down` from the lowest floor leads to the lobby.

For a production build, run `npm run build` and `npm start`, then open [port 4310](http://127.0.0.1:4310).

## Local data

Import is opt-in and reads local Codex session files. Agents Quarter keeps selected events and short question or completion excerpts on your machine. The README screenshot uses synthetic data.

[Codex setup and optional hooks](docs/integrations-codex.md) · [Local data and service](docs/backend.md) · [Verification](docs/VERIFICATION.md) · [Apache-2.0 license](LICENSE)
