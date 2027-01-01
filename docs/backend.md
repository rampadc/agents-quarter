# Local service and data

Agents Quarter uses one Fastify service with SQLite and WebSockets. It listens on loopback by default. The browser renders a read model from the current worker snapshots, project configuration, and recent eligible events. Renderer and workforce state are independent. See the [local API](../server/API.md).

The desktop stays on loopback. [Mobile access](mobile.md) adds a separate listener that requires authentication for Tower data and WebSocket connections. HTTP LAN access requires `--lan` on each start. HTTPS mode supports passkeys.

## Database and recovery

The data directory defaults to `~/.agent-quarter`. Set `AGENT_QUARTER_DATA_DIR` to a dedicated owner-only directory to run an independent instance. SQLite runs in WAL mode. The service records each accepted event and updates its worker snapshot in the same transaction, so starting again loads the current state without replaying the event history. Versioned migrations live in [store.ts](../server/store.ts).

A worker ID derives from its provider, instance and external worker identifier. Separate Codex threads therefore remain separate, and resuming a thread uses its previous worker. Metadata updates have independent clocks. Lifecycle changes compare occurrence time before updating current activity, and past-turn results remain available in the timeline without taking over a newer turn. A completed task leaves its session resumable. When an active contractor has been silent beyond the configured interval, the read model can show inferred inactivity while preserving the most recent source evidence.

Events expire after the configured number of days and are capped at 50,000 stored records. The most recent 250 visible events form the office timeline. Worker identity, appearance, project mappings and preferences survive retention. The office export honors visibility and privacy settings. The demo runs in a separate, in-memory SQLite database and uses the same transitions.

## Project routing and privacy

Explicit manual worker assignments take precedence over inferred paths and relative project guesses. Linked worktrees can share a logical project through the parent Git root, with additional paths and glob rules for deliberate overrides. Newly observed directories enter the inbox. Assignment determines where a project appears.

Visibility applies before read-model construction, so hidden projects contribute neither workers nor activity to office summaries. A matched exclusion wins over routing, and events for excluded projects are discarded before inserting into SQLite. The collector reads an atomic local exclusion manifest before writing hook events and checks it again before delivery. Choosing purge removes stored events, snapshots, applicable coordination records, and excluded scanner cursors. The remaining route configuration enforces the exclusion on future events.

Provider ingestion uses the scoped local `ingest-token`. Optional MCP uses a separate credential and each registered employee authenticates its own reporting and coordination calls. Raw prompts, output and transcripts are omitted by the adapter and are not event fields. The privacy switch suppresses task titles, paths and sensitive activity in the read model. It can be reversed without changing the database.

## Provider evidence

The Codex adapter uses supported hooks and an opt-in, bounded read of local rollout records. It cannot detect activity that the installed Codex client has yet to emit or write. A task finishing and a session terminating are recorded separately when the corresponding source evidence exists. Model and reasoning values are shown when the adapter finds them. The configured uniform class is separate from the provider's reported values. See the [Codex integration guide](integrations-codex.md) for tested capabilities and setup.

Optional MCP tools record directly self-reported activity and support persistent employees, assignments and messages. The local server responds over authenticated JSON-RPC HTTP. A remote ChatGPT Dot requires a reachable HTTPS service and client-supported authentication. MCP Events subscriptions are unavailable in the local transport. No remote Dot credentials or account access are required for local Codex.
