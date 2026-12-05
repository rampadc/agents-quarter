# Codex integration

## Read-only discovery

Open **Office menu → Connections → Import local Codex sessions** to opt in to an immediate scan and periodic collection while Agents Quarter is running. Newly found projects appear in **Projects & inbox**. Apply path exclusions before importing if you want a directory omitted from collection.

Name a project `<org> -- <project name>` in Codex Desktop to group it under that org. Other project names use **Default**. Renames take effect on a later scan while Agents Quarter is running. Agents Quarter matches local directories to the desktop project catalog in `$CODEX_HOME/.codex-global-state.sqlite`. Older installations can supply the catalog through `.codex-global-state.json` when the SQLite file is absent. Both sources are read-only.

The adapter reads the local `sessions` rollout directory under `CODEX_HOME` (default `~/.codex`). It tracks offsets for up to 128 recent files and reads no more than 8 MiB per scan. Initial discovery checks session metadata and recent records. Large files contribute up to 256 KiB of initial settings and a 512 KiB recent tail. Closed historical sessions beyond the recent window and files under `archived_sessions` are outside the scan. Active sessions written in place remain observable as their files change. An unavailable or incomplete record can leave a worker in an unknown state.

The adapter keeps the Codex thread UUID, working directory, detected Git root, timestamps, selected lifecycle events and available model settings. A linked Git worktree resolves to its common checkout. A separate child thread retains its own identity and records its parent when present. When a parent rollout supplies an observed child completion or interruption, the collector uses it. A completed turn keeps its contractor identity. Without definitive evidence of session closure, displayed activity ages to inactive.

The adapter polls local Codex Desktop read receipts for tracked threads. A Codex completion stays unread until a receipt confirms that its published turn has been read. For a child without a matching receipt, a confirmed read of a parent completion from the same time or later can clear the notice. A new completion may stay unread if its client or thread lacks a usable receipt. Opening Agents Quarter history leaves the Codex read state unchanged.

The collector reads selected JSONL fields and refreshes chat titles, subagent nicknames and missing model settings from the local read-only Codex state database when available. Chat titles describe the session. The current task title is available only when telemetry supplies it explicitly. Agents Quarter omits chat titles derived directly from opening prompts, and privacy mode also conceals display names derived from chat titles. Model reasoning **effort** is a configuration value. The adapter discards full prompts, generated content, tool arguments and results, account identifiers, and private reasoning. Changes to Codex's local formats can make individual fields unavailable.

## Optional hooks

From the repository root on macOS or Linux with Node.js 22, inspect the installed binary and preview the local change.

```sh
node scripts/codex-setup.mjs detect
node scripts/codex-setup.mjs preview
node scripts/codex-setup.mjs test
```

The synthetic test exercises the hook subprocess and local spool in temporary directories. It leaves no worker in the office. The preview lists the exact command, target and lifecycle registrations without writing to Codex configuration.

Apply the preview only if you want to opt in.

```sh
node scripts/codex-setup.mjs install --apply
```

Review the Agents Quarter registrations in Codex's `/hooks` view and trust the definitions you want to run. New hooks require Codex's explicit trust review. The installer updates only `$CODEX_HOME/hooks.json`. It keeps other registrations, appends its own groups and makes a private backup before changing an existing file. Install and uninstall without `--apply` show the intended changes.

The handler records startup and resume, prompt submission, permission requests, pre/post tool use, subagent startup, interruption and session end. The rollout remains the source of turn completion. A `Stop` or `SubagentStop` callback can be followed by a continuation. The handler emits no model-visible output and never accepts or denies a permission request.

The spool lives in the Agents Quarter data directory (default `~/.agent-quarter`) and retains selected event fields while the service is down. Start Agents Quarter once to create its local exclusion manifest. The handler checks exclusions before writing and the importer checks them again at delivery. If the manifest is missing or invalid, the handler exits successfully and skips the capture. Each invocation has a 400 ms handler deadline and a one-second Codex hook timeout. An input over 256 KiB, permissions failure or full queue can skip a capture. Hooks never make network requests.

Remove the registrations with these commands.

```sh
node scripts/codex-setup.mjs uninstall
node scripts/codex-setup.mjs uninstall --apply
```

Uninstall removes the Agents Quarter entries and preserves other hooks. If the repository, Node runtime, or data directory moves, preview and reinstall to refresh the absolute command paths. Pass `--codex-home PATH` and `--data-dir PATH` when those locations are configured separately for the app and service. The spool and already imported history are controlled by the app's data and retention settings.

## Verified capabilities

| Surface | Evidence and limits |
| --- | --- |
| Codex CLI 0.165.0 | `codex --version` and `codex features list` confirmed stable lifecycle hooks. A separate local Codex instance with a temporary configuration wrote startup and prompt-submission events through the generated registrations. Its inference address was an unused loopback port. |
| Local rollouts | Read-only discovery verified real contractor and child UUIDs, parent IDs, model and reasoning settings, completed turns, tool events and parent-observed subagent completions. |
| App-server | Generated 0.165.0 bindings expose paginated `thread/list`, `thread/loaded/list` and notification types. In a two-process test sharing an isolated Codex home, the owning app-server listed its loaded thread while the second process returned zero loaded threads. The collector therefore uses local files for discovery and does not attach to the desktop daemon. Desktop-only, cloud-hosted, ephemeral and unflushed activity can be unavailable. |
| Optional assistants | The app offers authenticated, loopback-only MCP tools for self-reported activity, messages and assignments. Remote ChatGPT Dots require a separately authorised remote integration with reachable HTTPS and applicable workspace authentication. This local setup has no verified remote Dot connection or MCP Events subscriptions. |

See the official [Codex hooks](https://learn.chatgpt.com/docs/hooks), [Codex 0.165.0 app-server](https://github.com/openai/codex/blob/rust-v0.165.0/codex-rs/app-server/README.md), [OpenAI MCP server integration](https://developers.openai.com/plugins/build/mcp-server), and [MCP Events](https://developers.openai.com/plugins/build/mcp-events) documentation.
