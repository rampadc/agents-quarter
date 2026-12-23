# 2. How Claude Code is observed

Date: 2026-12-23. Status: accepted.

## Decision

Claude Code reports to the office through its documented [hooks](https://code.claude.com/docs/en/hooks). You add the hook settings yourself. Agents Quarter prints them and never writes to a Claude Code file.

Each hook runs `scripts/claude-code-hook.mjs` with `"async": true`. The script keeps a few safe fields, queues them in the private data directory and prints nothing. The service collects the queue every five seconds, as it does for Codex.

## Why

| Source | For | Against |
|---|---|---|
| Hooks | Documented fields for session, subagent, prompt, tool, model and working directory. Claude Code does not wait for an async hook or act on its result. Interrupt ignores `async`, and ignores the hook's output | One short process per event. No timestamp, so we record when the hook ran |
| OpenTelemetry | Carries its own timestamps and subagent parents | No documented project path, so work cannot be placed on a floor. Needs a listening receiver |
| Transcript files | Would show past sessions | The docs promise no stable format, and the files hold everything we must not read |

## Consequences

- Only work under a folder named with `--root` is recorded. Links are resolved first, so a link cannot lead outside it.
- A permission request carries no tool call ID. We match it to the next finished call of the same tool. If two calls of one tool run together, the first to finish clears the notice early.
- Claude Code's internal agents also report that they stopped. A stop alone never makes a worker.
- A session can move out of the approved folders. Its end is still recorded, with no text and no folder, so the worker does not wait forever.
- Read receipts and chat titles are not available. A finished turn stays unread until you dismiss it.
