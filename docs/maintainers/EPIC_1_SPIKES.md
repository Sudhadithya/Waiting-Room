# Execution and agent feasibility · WR-010–014

**Owner** Sudhadithya · **Status** Evidence ready for review · **Recorded** 2026-12-26 · **Claude panel retest** 2026-12-30

These experiments live under [tests/spikes](../../tests/spikes/). They do not run when Waiting Room activates. They test which inputs are available for the [event contract](../contracts/EVENT_CONTRACT.md). Production adapters, event IDs, deduplication, recovery and cross-window routing belong to later issues.

The [observations](../../tests/fixtures/epic-1.json) are a safe projection of live Windows runs. Session and turn fingerprints were replaced with aliases that preserve equality. The host and agents were tested separately. The original successful turns used a local model stub. The 30 December Claude panel retest used an authenticated session. The installed clients executed their own hooks.

## What the host emitted

VS Code 1.151.1, Windows x64, Node 24.12.0, Windows PowerShell. The extension's minimum declared VS Code version, Cursor, other shells, remote hosts and other operating systems remain untested.

| Issue | Experiment | Observation |
| --- | --- | --- |
| WR-010 | First Node command | Start and end paired by execution object. Key `node`, cwd absent, 113 ms, shell exit 0. |
| WR-010 | Second Node command requesting exit 7 | Same key, cwd available, 91 ms. PowerShell reported 1. Treat this as failure and preserve the reported value. |
| WR-011 | Node process task | Task start → process start → process end (0) → task end. 914 ms from task start to process end. |
| WR-011 | Custom pseudoterminal task | The same four events arrived, including process events, in 143 ms. A custom task is not a reliable processless fixture. |

The [shell integration events](https://code.visualstudio.com/api/references/vscode-api#TerminalShellExecution) require a participating shell. A first command may precede directory reporting. The probe records only cwd availability and recognizes three executable names (`node`, `npm`, `git`). Anything else becomes `other`, unsuitable for grouping duration history. Never infer a path from the workspace, read the terminal buffer or treat a missing exit as success. The argument-array invocation of the failure example yielded 0 in an earlier trial. The reproducible probe uses a fixed quoted shell command.

For [tasks](https://code.visualstudio.com/api/references/vscode-api#tasks), listen for task events as well as process events. A provider can finish without supplying a process result. The simulated task-only case ends as `unknown`. The first end consumes the observation, so the later task end cannot emit a second result. The probe uses local object identity and elapsed time, not task names or persisted process IDs.

## Agent evidence and limits

| Issue and surface | Delivered by the client | Interpretation |
| --- | --- | --- |
| WR-012 · Claude CLI 2.1.220 | `UserPromptSubmit` → `Stop` | Same session. A turn stopped with no proof the requested work succeeded. |
| WR-012 · Claude Code VS Code extension 2.1.358 | `UserPromptSubmit` → `StopFailure` | Same session. The panel reported a login failure. |
| WR-012 · Authenticated Claude panel 2.1.358, file request | `UserPromptSubmit` → `PermissionRequest` → `Notification` | Both attention signals came from one request. The file was absent after the reply. No stop was observed for this turn. |
| WR-012 · Same panel session, follow-up without tools | `UserPromptSubmit` → `Stop` | The second turn ended normally. Its outcome remains `unknown`. This stop cannot close the earlier turn by session ID alone. |
| WR-013 · VS Code Copilot harness, bundled Copilot Chat 0.79.0 | `userPromptSubmitted` → `agentStop` | Version 1 repository hooks, matching session IDs, local custom model. The standalone Copilot CLI was absent. |
| WR-014 · Codex CLI 0.172.0 | `UserPromptSubmit` → `Stop` | Same session and turn. Independent attempts yielded distinct identifiers. Discard events missing either ID. |

- **Attention.** [Claude hooks](https://code.claude.com/docs/en/hooks) and [Codex hooks](https://developers.openai.com/codex/hooks/) expose `PermissionRequest`. The tests map this and Claude's `Notification` with `permission_prompt` to `needs_you`. Both signals were observed for a single Claude panel request. They describe one interruption. Codex permission coverage remains synthetic. The earlier noninteractive Claude tool attempt did not deliver a permission hook. Idle notifications, generic tool use and session start provide insufficient evidence. A normal stop is `unknown`, never guaranteed success.
- **Copilot preview.** [VS Code hooks](https://code.visualstudio.com/docs/copilot/customization/hooks) depend on the selected harness, workspace trust, user settings and policy. This host exposed `chat.useHooks` and hook configuration commands. An older configuration produced a migration notice. Use [native event names](https://docs.github.com/en/copilot/reference/hooks-reference) with `sessionId` and `timestamp`. The collector gets the event name from the fixed configuration. Compatible PascalCase aliases use a different payload and were tested only with fixtures. Disabled or untrusted means unavailable. Enabled alone means unverified. Until delivery is established, leave agent status unknown and keep independent IDE probes working.
- **Correlation.** Session IDs group observations. They cannot uniquely identify successive or overlapping turns in Claude or Copilot. Codex uses the pair of session and turn IDs. No probe established IDE window identity. Do not route by cwd alone or infer that a tool event resumes a blocked run.
- **Privacy.** The observer accepts bounded JSON (64 KiB), ignores unknown events and explicit unsupported versions, and retains only allowlisted observations. The test collector hashes IDs and never reads transcript files. Temporary fingerprints are linkable. Replace them with aliases before sharing. Never commit raw payloads, agent profiles or logs.

## Reproduce in a disposable workspace

Run `npm test -- tests/spikes` for deterministic checks. For the live Windows probe, use PowerShell from the repository root with dependencies installed. Review the commands before running them. The test launches its own terminal and two tasks in a new directory. If VS Code asks about trust, review only the temporary folder.

```powershell
npm run build
$probe = Join-Path $env:TEMP ("wr-spike-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path "$probe/workspace","$probe/profile","$probe/extensions"
node_modules\.bin\esbuild.cmd tests/spikes/host.ts --bundle --platform=node --external:vscode "--outfile=$probe/host.cjs"
node_modules\.bin\esbuild.cmd tests/spikes/capture.ts --bundle --platform=node "--outfile=$probe/capture.cjs"
code.cmd --wait "--user-data-dir=$probe/profile" "--extensions-dir=$probe/extensions" "--extensionDevelopmentPath=$PWD" "--extensionTestsPath=$probe/host.cjs" "$probe/workspace"
Get-Content "$probe/observations.json"
```

Check the event order and exit availability, not the exact durations. An untrusted workspace prevented task execution during the first trial. The recorded run used a disposable trusted test workspace. A timeout after 20 seconds is missing evidence.

### Hook verification

The collector checks the probe directory and signals file before appending. Use a private directory owned by the current user. On Windows only the owner, SYSTEM and Administrators may have allow rules. Windows PowerShell must be available to inspect permissions. On POSIX use mode 0700 for the directory and 0600 for the file. Linked files and unverifiable permissions suppress collection. Run `tests/spikes/checkCapture.ps1` in Windows PowerShell for a synthetic check without configuring agents.

Only use a new test profile and an empty folder with explicit consent. In a separate test shell, set `CLAUDE_CONFIG_DIR` and `CODEX_HOME` to separate fresh directories under the probe directory. Start clients from the temporary workspace. Substitute the absolute path to the compiled collector for `C:/probe/capture.cjs` below. Use forward slashes on Windows.

For Claude use `$CLAUDE_CONFIG_DIR/settings.json`. For Codex use `$CODEX_HOME/hooks.json` with the final argument changed from `claude` to `codex` in both commands.

```json
{
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node \"C:/probe/capture.cjs\" claude" }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "node \"C:/probe/capture.cjs\" claude" }] }]
  }
}
```

Repeat the same handler for `PermissionRequest` on both clients and for `Notification` and `StopFailure` on Claude. Use Codex `/hooks` to inspect and approve the exact handlers. The test used the documented one-invocation automation trust option after checking the three isolated handlers. No persistent trust change is needed.

For the authenticated panel retest, use a separate VS Code profile with the installed Claude extension and an empty disposable workspace. Keep the existing sign-in and put the five Claude handlers in the temporary workspace's `.claude/settings.local.json`. Set `permissions.ask` to `["Write", "Edit"]` there. Request a single file creation, decline it and check for matching session aliases. Check a separate no-tool turn for `Stop` if needed. A visible reply alone does not establish hook delivery.

For the Copilot harness, place this in the **temporary workspace** at `.github/hooks/wr.json`.

```json
{
  "version": 1,
  "hooks": {
    "userPromptSubmitted": [{ "type": "command", "command": "node \"C:/probe/capture.cjs\" copilot userPromptSubmitted", "timeoutSec": 10 }],
    "agentStop": [{ "type": "command", "command": "node \"C:/probe/capture.cjs\" copilot agentStop", "timeoutSec": 10 }]
  }
}
```

Select Copilot in VS Code, check the hooks in Agent Customizations and choose an available [model provider](https://code.visualstudio.com/docs/agent-customization/model-providers). For each client send a harmless synthetic request for a one-word response without tools. Inspect `$probe/signals.jsonl` for a start and stop with matching identifiers. To verify attention manually, request an action requiring approval in the disposable workspace and inspect the observation before deciding whether to proceed. Never grant permission just to complete a test.

**Undo** — Close only the probe windows and test shell. Remove the temporary probe folder after checking its path and retaining only sanitized evidence. The normal extension does not register hooks or require any of these files.
