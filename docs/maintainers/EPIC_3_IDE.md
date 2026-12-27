# IDE activation and execution tracking

Sudhadithya owns WR-030 through WR-032. The [event contract](../contracts/EVENT_CONTRACT.md) remains at version 1.

After VS Code startup, the extension registers Hello and two independent sets of listeners. Hello also activates the extension on demand. Failed registration removes partial listeners and writes a fixed warning to the extension host log. No execution starts an activity or opens UI.

## What reaches the core

- Each adapter correlates events by execution object. A fresh run UUID identifies the execution and each event gets its own UUID. VS Code supplies no event timestamp here, so the adapter timestamps each callback in epoch milliseconds, validates the event and submits it to the session's RunManager.
- The first end wins. Exit zero means done, other integer exits mean failed and absent or invalid exits mean unknown. End-only runs have no inferred start. Late starts and repeated ends cannot reopen them.
- Tasks can supply task events, process events or both. Process start can stand in for a missing task start. Task end closes a run as unknown if no process result arrived first.
- Shell tracking requires shell integration. The first observation determines whether to accept an execution. VS Code 1.151.1 on Windows also reported a process task as a low-confidence shell execution with the same process ID. We skip low-confidence executions, including some multiline commands. This does not guarantee cross-source deduplication on other hosts.
- Only allowlisted command prefixes become keys, for example `npm:test`. The adapter drops unknown keys, task names, paths, arguments and output. No history is written to storage. Host state lasts until reload. If no end arrives the run can remain active. Scheduling recovery, session controls, workspace history and notifications are outside this slice.

## Verification

1. Run `npm test -- tests/ide.test.ts tests/unit/extension.test.ts` for overlap, absent exits, processless tasks, duplicates, privacy, disposal and unavailable adapters.
2. Build with `npm run build`. Press F5 and run **Waiting Room: Hello**. Expect one greeting. Start a task and terminal command and check that Waiting Room opens no UI and does not interrupt them.
3. From the repository root on Windows with Node and VS Code installed, run `.\tests\ideHost.ps1` in PowerShell. The script disables Workspace Trust only in a temporary VS Code instance with a fresh profile, empty workspace and no user extensions. It prints the temporary directory. The test entry point exposes the same monitoring function to the harness only. It runs the [spike probe](EPIC_1_SPIKES.md) with two disposable tasks and a hidden PowerShell terminal.

On Windows with VS Code 1.151.1 the smoke test recorded exactly four outcomes in order. Both tasks finished as done. The first shell command finished as done and the second as failed. Cursor, VS Code 1.93, remote hosts and other shells remain unverified.
