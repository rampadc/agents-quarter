# Classic Office

Classic Office is the original pixel-art view of Agents Quarter. Projects get their own floors, subagents share desks with their team, and agents in Plan mode head to the whiteboard. A **?** flags a question or approval, and a blue **!** marks a completion. Respond to questions and approve requests in the originating app.

Start the app as described in the [README](../README.md), then open [Classic Office](http://127.0.0.1:5175/classic.html). For a production build, use port 4310 instead. To discover Codex sessions, choose **Office menu → Connections → Import local Codex sessions**. Import is opt-in. See [Codex setup](integrations-codex.md) for details and optional hooks. To show Claude Code sessions, follow the [Claude Code hook setup](integrations-claude-code.md).

Click a worker to see its status and history. These shortcuts work outside form controls.

- **E** opens the elevator. **Page Up** and **Page Down** switch projects.
- **Space** pauses. **F** or **0** fits the view. **+** and **−** zoom.
- **H** toggles the HUD. **Escape** clears the selection or closes the current control.
- **1** and **2** select the first and second workers.

The screenshots in the README use synthetic data. See [local data and service](backend.md) for what is stored.
