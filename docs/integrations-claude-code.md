# Claude Code

Agents Quarter can show Claude Code sessions beside Codex ones. It is off until you add the hooks yourself. It only observes: it never answers, approves or changes a session.

**Not yet tried with a live Claude Code session.** Tests use made-up messages in the shape the [hooks reference](https://code.claude.com/docs/en/hooks) described on 2026-12-23.

## Turn it on

You need macOS or Linux, and Agents Quarter must have run at least once.

1. Check the hook works on a made-up session:

   ```sh
   npm run claude-code -- test
   ```

2. Print the settings. Name each folder whose work you want to see. Outside those folders, hooks queue only the closing notes described below.

   ```sh
   npm run --silent claude-code -- print --root ~/projects/relay
   ```

3. Merge the printed `hooks` into a Claude Code [settings file](https://code.claude.com/docs/en/settings). This command never edits one for you.

To turn it off, remove those hooks. Work already recorded stays until retention or an exclusion removes it.

If you use a different data directory, add `--data-dir FOLDER` to `print`.

## What it shows

| At the desk | Where it comes from |
|---|---|
| Worker | One per session, and one per subagent beside its parent |
| Activity | Prompt sent, tool started or finished, turn finished, failed or interrupted, session ended |
| Planning | The session's permission mode |
| `?` | The first question of `AskUserQuestion`, or a permission request with the tool's name |
| `!` | A finished turn |
| Model and effort | What the message reported. Needs Claude Code 2.1.345 or later for every event |
| Time | When the hook ran. The message has no time of its own |

Unavailable, and shown that way: chat title, task, progress and read receipts. In the Tower, choose **Inspect agent → Dismiss update** to clear a main session’s notification. In Classic Office, inspecting the session marks the update as read.

## What it keeps

Session, subagent, prompt and tool call identifiers, the working folder, the tool name, the subagent type and the fields above. Two pieces of text are kept, each cut to 240 characters with likely credentials removed: the question being asked, and the first paragraph of the final answer. The Codex adapter keeps the same two.

Prompts, commands, tool input and results, transcripts, transcript paths, error text and subagent answers are dropped before anything is written.

Excluded projects are checked before an event is queued and again before it is stored. A linked folder is checked under both its names.

When a turn or session ends outside your folders, a blank note with only its identifiers and time is queued. It closes a worker you can already see. Otherwise the service discards it on collection.

## Limits

- A permission request does not say which call it is for. If another call of the same tool finishes at about the same time or later, the notice clears early.
- If you deny a request and Claude Code carries on, the `?` stays until that tool runs again, the turn ends or you send a prompt.
- If a session moves into an excluded project, its last known state stays.
- MCP forms, notifications and background tasks are not shown.
- A short `claude -p` run may end before its last hooks finish. Its worker keeps the last state seen. Working states fade to inactive, but a `?` stays until you hide the worker.
- Interruptions need Claude Code 2.1.335 or later.
- If the service is off, up to 4,096 events wait in the private data directory. Later ones are dropped.
