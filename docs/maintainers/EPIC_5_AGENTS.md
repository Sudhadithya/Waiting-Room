# WR-050 hook event bridge

Sudhadithya owns [WR-050](IMPLEMENTATION_BACKLOG.md#epic-5--agent-integrations). The [event contract](../contracts/EVENT_CONTRACT.md#7-hook-event-bridge) stays at version 1.

## Delivering an event

1. An IDE adapter calls `await session.hookDestination()` on the session returned by [startMonitoring](../../src/extension.ts). The [host](../../src/integrations/vscode/agent-hooks.ts) starts one receiver on demand. An untrusted workspace, a disposed host or a startup failure yields `undefined`. Other IDE listeners remain independent.
2. A trusted adapter gives the intended sender the destination in memory. It contains a local path and a random per-host token. Never log it, put it in command arguments, expose it to Webviews or save it in hook settings. Do not infer the destination from a working directory.
3. The sender calls [sendHookEvent(destination, event)](../../src/integrations/agents/bridge.ts). A `true` result acknowledges receipt at the host. Session policy or the run manager can still ignore the event. On failure the sender returns `false`. Never use that result to fail the underlying agent command.

The host uses a Windows named pipe or a Unix domain socket under a private temporary directory. It opens no TCP port. Each host creates a fresh destination. There is no persistent queue or automatic retry. Events may be lost when the receiver is offline, busy or restarting.

## Wire format and limits

Each connection carries one UTF-8 JSON object with exactly `token` and `event`, followed by a newline. The receiver accepts fragmented writes and checks the complete message before delivery. It replies with `1` for receipt or rejects with `0` or a closed connection. The sender and receiver both validate the event.

- The bridge accepts version 1 events for Claude, Codex and Copilot. Use opaque, globally unique event IDs and stable per-execution run IDs. The bridge excludes `cwd`, `key`, `workspaceId` and `sourceSessionId`. Vendor payloads stay in the adapter. Never encode prompts, arguments or secrets as IDs.
- Frames are limited to 4,096 bytes including the newline. The receiver permits 16 simultaneous connections and enforces a two-second lifetime. Events more than 60 seconds from host time in either direction are dropped.
- The existing run manager owns accepted events and deduplication. While disabled, the host only closes previously tracked runs. It remembers up to 4,096 skipped run IDs in memory to suppress later events. That protection ends at eviction or disposal.

## Verification

Run `npm test -- tests/integration/hook-bridge.test.ts tests/ide.test.ts`. The tests cover explicit window selection, invalid and partial messages, connection cleanup, registration failure, session controls, duplicates and overlapping runs.

On Windows run `.\tests\ideHost.ps1` and `.\tests\ideHost.ps1 -Editor cursor` from the repository root. Both isolated hosts passed on 31 December 2026. The disabled pass produced zero runs. After re-enabling, the expected results are two successful tasks, a successful shell run, a failed shell run and one synthetic Claude run in `needs_you`. A separate local Node sender also delivered a synthetic event to the receiver. POSIX execution remains unverified.

## Handoff

WR-051 through WR-053 own vendor mappings, capability checks and consent for configuration changes. WR-054 must establish how a hook obtains the correct destination and how concurrent turns get distinct run IDs. The [live fixtures](EPIC_1_SPIKES.md) show two Claude turns sharing a session, with two attention signals for one request. Session identity alone cannot resolve either case. WR-050 does not install hooks or implement notifications or activities.

## WR-051 Claude CLI adapter

Sudhadithya owns the Claude adapter. It uses the existing event contract. The three palette commands require a single trusted local folder, Node and the Claude CLI on PATH.

1. Run **Waiting Room: Install Claude Hooks**. Inspect the proposed file path and JSON. Cancel to make no change. Install writes only `claude-hooks-v1.json` in the extension's workspace storage. Repeating the command leaves it unchanged. Personal and project settings are untouched.
2. Run **Waiting Room: Start Claude Code** to open a new transient terminal without moving keyboard focus. Only this launch receives the supplemental [Claude CLI settings](https://code.claude.com/docs/en/cli-reference) and a per-window bridge destination. The terminal and its descendants inherit bridge access, so use trusted tools only. The extension submits no prompt. Existing terminals and native panels are outside this launch path.
3. Run **Waiting Room: Uninstall Claude Hooks** and inspect the removal preview. Undo is available while monitoring is disabled. It removes only an exact match. If the file changed or the extension moved, inspect the reported path and preserve any edits before moving the file aside. Existing processes may keep hooks until exit. Reloading the IDE invalidates the old destination.

### Event mapping and limits

The [sender](../../src/claude-hook.ts) reads at most 64 KiB of hook input and returns no control instructions. The [adapter](../../src/integrations/agents/claude/adapter.ts) hashes the pair of [Claude hook fields](https://code.claude.com/docs/en/hooks#common-input-fields) `session_id` and `prompt_id`. It drops ambiguous, subagent, invalid and oversized inputs. Only normalized events cross the bridge.

| Hook | Run state |
| --- | --- |
| UserPromptSubmit | running |
| PermissionRequest or Notification with permission_prompt | needs_you with permission reason |
| Stop | unknown |
| StopFailure | failed |

Every emitted hook signal has its own event ID. Paired permission hooks keep the same stable run ID, so both signals update the same run without violating the event contract. There is no inferred resume. A dropped stop can leave an active run. WR-054 covers explicit window routing and concurrent run correlation.

### Verification

Run `npm test -- tests/integration/claude.test.ts tests/unit/extension.test.ts`. On Windows the generated command ran in a separate process against a real local bridge with synthetic input. The command tests used a mocked IDE. CLI 2.1.220 was present. The WR-012 fixtures do not establish prompt identity. Live hook delivery, the new terminal launch and POSIX support remain unverified.

For a live check, follow the commands above in a disposable workspace. With a debugger at the host's event receiver, check only normalized states for a short turn and a permission prompt. Confirm the same opaque run ID within one turn and a different one on the next. This optional check may consume Claude credit.

## WR-052 Codex CLI adapter

Sudhadithya owns WR-052. [WR-014](EPIC_1_SPIKES.md) observed UserPromptSubmit and Stop in Codex CLI 0.172.0. The local Windows CLI reports hooks enabled. See the [Codex hook reference](https://developers.openai.com/codex/hooks/) for trust, async execution and event fields. Native IDE panels, POSIX and live delivery from the new launcher remain unverified.

| Hook | Run state | Evidence |
| --- | --- | --- |
| UserPromptSubmit | running | WR-014 and synthetic |
| PermissionRequest | needs_you, permission | Synthetic |
| Stop | unknown | WR-014 and synthetic |
| Interrupt | cancelled | Synthetic |

The [adapter](../../src/integrations/agents/codex/adapter.ts) hashes session_id and turn_id together. IDs are scoped to Codex. Missing IDs, subagent IDs, malformed input, unknown versions and messages over 64 KiB are ignored. Repeated permission signals retain one run ID and receive unique event IDs. The adapter infers no resume or success. Background hooks can arrive out of order or be lost when the CLI exits. A missing terminal event can leave a run active.

### Install, verify and undo

1. In a disposable trusted local folder with Node and Codex on PATH, run **Waiting Room: Install Codex Hooks**. Cancel and verify no changes. Repeat and inspect the JSON before confirming. The installer creates `.codex/hooks.json` only when absent. Keep this machine-specific file out of commits. Existing custom hooks and redirected hook directories cause a conflict.
2. Run **Waiting Room: Start Codex**. Review the four commands with `/hooks` in the new terminal. The extension never bypasses trust. The project hooks may also run in other Codex sessions, but the sender silently skips delivery without `WAITING_ROOM_CODEX_BRIDGE`. This transient terminal and its descendants inherit access to the launching window's bridge. Only use trusted tools. Reloading the IDE invalidates the destination.
3. For optional live verification, observe normalized events at the receiver for one short turn. Check that running and unknown share an opaque run ID. A second turn should have a new ID. This check may use model credit.
4. Run **Waiting Room: Uninstall Codex Hooks**. Confirm the preview and verify that only the matching file disappears. The directory stays in place. If settings changed or the bundle moved, review the file manually. Existing sessions may retain hooks until exit. Codex manages any trust records separately.

Run `npm test -- tests/integration/codex.test.ts tests/unit/extension.test.ts` for offline verification. The tests execute the generated Node command through the real bridge in a disposable project. The IDE launch and consent dialogs use a mock host.

## WR-053 Copilot adapter preview

Sudhadithya owns this adapter. [WR-013](EPIC_1_SPIKES.md) observed the Copilot harness in VS Code with bundled Copilot Chat 0.79.0. [VS Code agent hooks](https://code.visualstudio.com/docs/agent-customization/hooks) are in preview. Harness choice, organization policy and user settings can affect delivery. The [native hook reference](https://docs.github.com/en/copilot/reference/hooks-reference) describes the camelCase payloads.

### Check availability

Run **Waiting Room: Check Copilot Hooks (Preview)** in a local window. It reads workspace trust, `chat.useHooks` and the hook configuration command on request. It changes no settings and does not launch an agent.

| Windows host tested on 31 December 2026 | Initial result | Isolated host check |
| --- | --- | --- |
| VS Code 1.151.1 | Unverified | Synthetic start and stop reached the real bridge. Status changed to received. |
| Cursor 3.11.13 | Unavailable | Terminal, task and other agent monitoring remained independent. |

The isolated VS Code and Cursor host checks were repeated on 2 January 2027 after the connector changes. Both produced two successful task outcomes, successful and failed terminal outcomes, and one synthetic Claude permission event. VS Code reported Copilot `unverified` and accepted the synthetic forwarding check. Cursor reported Copilot `unavailable`. These checks do not establish live native-panel delivery.

Untrusted, remote, disabled or missing hook capabilities and probe failures give unavailable. Unverified means the controls exist. Received means a forwarded signal reached this window's bridge. Neither status establishes automatic live delivery. Session disable suppresses the command and the normal host policy still applies to events.

### Window-local forwarding

The extension exports `forwardCopilotHook(name, raw)` for a connector running in the same extension host. Accepted names are `userPromptSubmitted`, `agentStop`, `subagentStart` and `subagentStop`. The buffer contains one UTF-8 JSON object up to 64 KiB. A true result acknowledges delivery to this window's bridge. The bridge credential and run history are not exposed. Untrusted, disabled, remote or unavailable hosts reject forwarding.

The [adapter](../../src/integrations/agents/copilot/adapter.ts) maps `userPromptSubmitted` and `subagentStart` to `running`. Root `agentStop` and `subagentStop` map to `unknown`, including when `stopReason` is `end_turn`. Copilot stop hooks can block and request another agent turn, and the hook event does not establish a final successful outcome. Copilot's `sessionEnd` is session-level and does not identify which prompt run completed, so it is not mapped to `done`. Root turn IDs combine a hash of the session ID with the start timestamp. Copilot does not provide a root turn ID on stop, so overlapping root turns are closed as unknown. Subagent IDs combine hashes of the session ID and CLI `agentId` or native transcript path. The path and subagent output are never forwarded or persisted. Every emitted signal has a fresh event ID.

### Copilot CLI forwarding

Waiting Room supports a Copilot CLI session started with **Waiting Room: Start Copilot CLI**. The install command previews and writes only `.github/hooks/waiting-room.json` after explicit confirmation. The hook file is visible to Copilot sessions in that project. The hook script is a no-op when `WAITING_ROOM_COPILOT_BRIDGE` is absent, so only a CLI launched by this Waiting Room window forwards events.

The start command passes that window's random local bridge destination in the child process environment. The CLI and its child tools inherit the bridge credential; use trusted CLI tools only. Each hook invocation sends only the event name, opaque `sessionId`, timestamp, and optional opaque `agentId`; it drops prompts, tool input/output, cwd, and other payload fields before IPC. The extension host owns correlation state and normalizes the signal. Hook output is `{}` so the observer does not modify Copilot's decisions. Separate IDE windows launch CLI processes with separate destinations, even when they share the workspace.

To manually verify on Windows, install Copilot CLI from its [official setup guide](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli), open one trusted local folder, run **Waiting Room: Install Copilot CLI Hooks**, review the proposed file, and confirm. Run **Waiting Room: Start Copilot CLI**, submit a harmless prompt that needs no tools, and inspect the Waiting Room run state: it should appear as `running` and end as `unknown`. Repeat from a second IDE window using the same folder; each run should remain in its own window. Then run **Waiting Room: Uninstall Copilot CLI Hooks** and confirm the exact file removal. This uses a real Copilot CLI request and may consume model usage.

An authenticated live check ran Copilot CLI 1.0.129 in a disposable project with the generated hook config, production sender, bridge and adapter. One real CLI prompt delivered `running` and then `unknown` on the same opaque run ID. This did not use a VS Code extension host, so the extension's terminal launch and per-window routing still need manual verification there. Synthetic concurrent-window coverage remains in `tests/integration/copilot-cli.test.ts`.

The [VS Code public extension API](https://github.com/microsoft/vscode/issues/325507) does not expose native Copilot session lifecycle events. Hook payloads do not identify the IDE window. Waiting Room therefore does not claim automatic native-panel delivery; use the explicit CLI launch path above when per-window routing is required. Native VS Code hook forwarding still requires a connector running in the owning extension host. Current VS Code hook documentation remains in preview and host policy can disable it.

## WR-054 Window and run correlation

Each extension host owns a separate local bridge and run manager. Claude, Codex and Copilot CLI launch commands pass only that window's destination to their new terminal. Native Copilot connectors call the exported forwarding function in the owning host. Agent-specific run IDs are namespaced and contain opaque hashes or IDs, not prompts, paths or tool arguments.

Integration tests open two real local bridges and send concurrent Claude, Codex, and Copilot adapter events to distinct destinations. Each window's run manager receives only its own event. Copilot CLI subprocess tests exercise the generated hook command through its window's bridge. Concurrent Copilot subagents use their session ID and agent ID (or native transcript path) to produce distinct run IDs, and stop signals close the corresponding run.

Native Copilot panel routing across multiple windows remains unavailable because the hook payload has no window identity and VS Code exposes no public native-session event API. Guessing from `cwd` would misroute same-workspace windows. Automatic native-panel routing requires a supported window identity or a reviewed routing decision. Native panel delivery is not part of the verified support claim.

Run `npm test -- tests/integration/copilot.test.ts tests/integration/copilot-cli.test.ts tests/integration/copilot-host.test.ts tests/integration/hook-bridge.test.ts` and the two isolated host checks above. Native panel delivery remains unverified. Copilot CLI hook delivery is live-verified through the production sender and bridge; launch and routing from the Waiting Room extension host remain unverified.
