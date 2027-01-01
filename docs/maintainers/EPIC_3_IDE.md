# IDE activation and execution tracking

Sudhadithya owns WR-030 through WR-032. Sudhadithya and Harshith share WR-033. The [event contract](../contracts/EVENT_CONTRACT.md) remains at version 1.

After VS Code startup, the extension registers Hello and two independent sets of listeners. Hello also activates the extension on demand. Failed registration removes partial listeners and writes a fixed warning to the extension host log. No execution starts an activity or opens UI.

## What reaches the core

- Each adapter correlates events by execution object. A fresh run UUID identifies the execution and each event gets its own UUID. VS Code supplies no event timestamp here, so the adapter timestamps each callback in epoch milliseconds, validates the event and submits it to the session's RunManager.
- The first end wins. Exit zero means done, other integer exits mean failed and absent or invalid exits mean unknown. End-only runs have no inferred start. Late starts and repeated ends cannot reopen them.
- Tasks can supply task events, process events or both. Process start can stand in for a missing task start. Task end closes a run as unknown if no process result arrived first.
- Shell tracking requires shell integration. The first observation determines whether to accept an execution. VS Code 1.151.1 on Windows also reported a process task as a low-confidence shell execution with the same process ID. We skip low-confidence executions, including some multiline commands. This does not guarantee cross-source deduplication on other hosts.
- Only allowlisted command words and fixed categories become keys. For example, `npm test` becomes `npm:test`, while `npm test -- --watch` becomes `watch`. Interactive programs and Vite preview stay excluded from recommendations. Vite builds remain eligible. Classification recognizes simple command lines and does not parse arbitrary shell expressions. The adapter drops unknown keys, task names, paths, arguments and output. No history is written to storage. Host state lasts until reload. If no end arrives the run can remain active. Scheduling recovery, workspace history and notifications are outside this slice.

## Session controls (WR-033)

Each extension host starts enabled. The Command Palette shows **Waiting Room: Disable for This Session** or **Waiting Room: Enable for This Session**. If a palette update fails, the previous session state is restored. The switch lives in memory and leaves saved activity progress and preferences alone. Reloading the window starts a new session.

While disabled, the adapters remember skipped execution identities weakly so later events cannot create runs for them. Previously tracked runs can finish silently. Neither command controls a task, terminal or agent. Hello and the Instagram spike prompts stay silent. Future recommendation and notification handlers should check the live `sessionEnabled` flag before presenting anything.

## Verification

1. Run `npm test -- tests/ide.test.ts tests/unit/extension.test.ts` for overlap, absent exits, processless tasks, duplicates, privacy, disposal and unavailable adapters.
2. Build with `npm run build`. Press F5 and run **Waiting Room: Hello**. Expect one greeting. Start a task and terminal command and check that Waiting Room opens no UI and does not interrupt them.
3. While a task runs, disable Waiting Room. Confirm the task continues and Hello stays silent. Enable again and verify Hello works. Disable and reload the window to check the enabled default.
4. From the repository root on Windows with Node installed, run `.\tests\ideHost.ps1` for VS Code or `.\tests\ideHost.ps1 -Editor cursor` for Cursor. The script disables Workspace Trust only in a temporary editor instance with a fresh profile, empty workspace and no user extensions. It prints the temporary directory. The test entry point exposes the same monitoring function to the harness only. It runs the [spike probe](EPIC_1_SPIKES.md) with two disposable tasks and a hidden PowerShell terminal, first disabled (no runs) and then enabled (four IDE outcomes). The [WR-050 check](EPIC_5_AGENTS.md) adds a synthetic agent permission request as the fifth outcome.

## Recorded Windows results

On 28 December 2026, VS Code 1.151.1 and Cursor 3.11.13 (VS Code API 1.125.0) both passed the session test. The disabled pass produced no runs. After re-enabling, both tasks finished as done. The first PowerShell command finished as done and the second as failed.

This verifies the session commands and task and terminal listeners on those hosts. It does not establish full Cursor compatibility. VS Code 1.93, remote hosts and other shells remain unverified.
