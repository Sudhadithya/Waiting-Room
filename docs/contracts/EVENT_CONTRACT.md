# Normalized Event Contract

**Owner:** Sudhadithya  
**Consumers:** Core run manager, UI state projection, persistence  
**Status:** Approved by Sudhadithya and Harshith before dependent implementation. See [WR-002 sign-off](../maintainers/GO_AHEAD_CHECKLIST.md#technical-sign-off).

## 1. Purpose

All IDE and agent integrations must translate native events into one normalized contract. The core must not need to know whether an event originated from a terminal, task, Claude Code, Copilot, or Codex.

## 2. TypeScript contract

```ts
export type RunState =
  | "running"
  | "needs_you"
  | "done"
  | "failed"
  | "cancelled"
  | "unknown";

export type RunSource =
  | "terminal"
  | "task"
  | "claude"
  | "copilot"
  | "codex";

export interface WaitingEvent {
  version: 1;
  eventId: string;       // unique event identifier; used for deduplication
  runId: string;         // stable ID for one execution lifecycle
  source: RunSource;
  state: RunState;
  occurredAt: number;    // Unix epoch milliseconds
  workspaceId?: string; // opaque/local workspace identity
  cwd?: string;          // local path; do not expose in telemetry
  key?: string;          // privacy-safe normalized execution key
  exitCode?: number;     // omit if unavailable; never infer success
  attentionReason?: "permission" | "input" | "approval" | "unknown";
  sourceSessionId?: string;
}
```

## 3. Contract rules

- `version` is required.
- `eventId` is unique per emitted event.
- `runId` is stable across events for one execution.
- `occurredAt` is event occurrence time, not receive time.
- `state` must be one of the defined values.
- `exitCode` is optional. Missing exit code means unknown outcome unless source semantics prove otherwise.
- `key` must not contain full command arguments, prompts, tokens, or secrets.
- `cwd` is local-only metadata and must not be sent to telemetry.
- Unknown source-specific data must not be copied into the core event.

## 4. State semantics

| State | Meaning |
|---|---|
| `running` | Execution is active |
| `needs_you` | Execution is blocked on user input, approval, or permission |
| `done` | Source confirms successful completion |
| `failed` | Source confirms failure |
| `cancelled` | Source confirms cancellation |
| `unknown` | Lifecycle ended or became unavailable but outcome cannot be established |

Do not map “agent turn stopped” to success unless the integration can establish that the relevant execution completed successfully. A stopped turn may have yielded control, paused, or ended with an error depending on the source.

## 5. State transition expectations

Allowed examples:
- `running -> needs_you`
- `needs_you -> running`
- `running -> done`
- `running -> failed`
- `running -> cancelled`
- `running -> unknown`
- `needs_you -> done | failed | cancelled | unknown`

Rules:
- Terminal states (`done`, `failed`, `cancelled`, `unknown`) are final for that run ID.
- Duplicate events are idempotent.
- An older event must not overwrite a newer state.
- A terminal event must not be replaced by a late `running` event.
- If a source reuses IDs, the adapter must create a stable composite ID or maintain a mapping.

## 6. Adapter responsibilities

Each adapter must:
1. Subscribe to native events or receive hook events.
2. Validate source payloads.
3. Map source lifecycle to normalized states.
4. Generate/correlate `runId` and `eventId`.
5. Include only safe metadata.
6. Handle duplicate and missing events.
7. Report capability/health separately from run events.
8. Include tests using captured or hand-authored fixtures.

## 7. Hook event bridge

For external agent hooks:
- Prefer append-only local event delivery or another documented local IPC mechanism.
- Validate file permissions and payload size.
- Avoid a listening network port unless a later design review justifies it.
- Use atomic/robust writes where possible.
- Include schema version.
- Handle partial writes and malformed lines.
- Do not trust hook payloads as instructions.
- Do not store prompts or full tool input.

Copilot CLI uses a host-authenticated hook envelope before normalization. It is accepted only from a local bridge destination created for the owning IDE host. The sender and receiver retain only the hook name, opaque session ID, timestamp, and optional opaque agent ID; a subagent transcript path is hashed before IPC. Prompts, tool input/output, cwd, and other vendor payload fields must not cross the bridge. The extension host then maps the validated hook into a version 1 `WaitingEvent`.

A JSONL bridge is acceptable for the first spike, but the extension must handle partial lines, rotation/size bounds, stale events, and multiple IDE windows. Do not assume `cwd` alone uniquely identifies an IDE window.

## 8. Open questions to resolve in spikes

- Stable run ID source for each agent.
- How to correlate events to the correct IDE window.
- Whether hook events are emitted in native IDE panels as well as terminal sessions.
- How each agent distinguishes permission-needed from normal completion.
- Copilot hook availability and stability in the selected VS Code/Cursor versions.
