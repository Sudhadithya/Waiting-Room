<h1 align="center">Waiting Room</h1>

<p align="center">
  <strong>Take a break while the build runs. Come back to the right terminal.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-15765e" alt="MIT License"></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/VS_Code-1.93%2B-1769aa" alt="VS Code 1.93 or later"></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/Node.js-24_LTS-41693e" alt="Node.js 24 LTS"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#a-minute-in-the-waiting-room">Example</a> ·
  <a href="docs/maintainers/IMPLEMENTATION_BACKLOG.md">Shared checklist</a> ·
  <a href="docs/architecture/README.md">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

![Concept timeline showing a test run ending while a word puzzle continues](docs/waiting-room.svg)

You start the test suite, switch tabs, and forget what you wanted to check. Waiting Room is a local-first VS Code extension we're building to bring you back to that exact question when the results arrive.

> [!NOTE]
> **Available today** — The development build tracks supported terminal commands and tasks in memory after startup. The Waiting Room sidebar shows the current run, a recommendation after 15 seconds, activity entry, and return state. A passive status bar reflects idle, running, needs-you, and completed state. Native IDE notifications offer a return action after a run finishes or needs you. **Waiting Room: Hello** checks that the extension is active. See the [IDE adapter checks and limitations](docs/maintainers/EPIC_3_IDE.md). Use **Waiting Room: Disable for This Session** to pause monitoring, then **Waiting Room: Enable for This Session** to resume. Reloading the window starts a new enabled session. Full activity screens are still on the [roadmap](docs/maintainers/IMPLEMENTATION_BACKLOG.md).

## Quick start

You'll need Node.js 24 LTS, npm, and VS Code 1.93 or later. From the repository root, run

```sh
npm ci
npm run build
```

1. Open the repository in VS Code and press **F5** to launch the Extension Development Host.
2. In the new window, open the Command Palette with **Ctrl+Shift+P** or **⇧⌘P**.
3. Run **Waiting Room: Hello**. You should see **Hello from Waiting Room!**
4. Run **Waiting Room: Open Sidebar**. Starting an activity is always a user action.

## A minute in the Waiting Room

Here's how we want a test run to feel.

| Time  | What's happening                                                                                                      |
| ----- | --------------------------------------------------------------------------------------------------------------------- |
| 00:00 | You start the tests. Waiting Room stays quiet.                                                                        |
| 00:15 | The tests are still running. Based on previous runs, there might be 45 seconds left. You choose **Intent Note**.      |
| 00:23 | You write “Did the retry test pass on the first attempt?” and start a **Word Puzzle**.                                |
| 00:51 | The tests finish mid-guess. A notification offers a way back to the test terminal, with your note on the return card. |
| 01:00 | You check the result. Your guesses are still there for the next wait.                                                 |

**You decide when to switch.** No activity opens automatically. You can finish the puzzle, return immediately, or disable Waiting Room for the session without touching the running tests.

<details>
<summary><strong>How will the time estimate work?</strong></summary>

With fewer than three valid runs, Waiting Room will use 60 seconds as a starting estimate. After that, it will take the median of up to ten recent durations for similar runs in the workspace and subtract elapsed time. Suggestions can appear after 15 seconds. The estimate is a hint, and the activity has no deadline.

</details>

<details>
<summary><strong>What else can I do while I wait?</strong></summary>

Alongside **Intent Note** and **Word Puzzle**, the [activity plan](docs/contracts/ACTIVITY_CONTRACT.md) includes **Developer Trivia** for a single question and **Micro-break** for a short stretch or eye rest.

**Instagram** is opt-in and still needs editor browser testing. The plan is to reopen a saved Reel URL in an editor tab and offer a reminder when your chosen time is up.

> THIS IS NOT PRODUCTIVE PROLLY.

</details>

## Under the hood

```mermaid
flowchart LR
    A[Terminal, tasks, agents] -->|Adapters| B[Run tracking]
    B --> C[Time estimate] --> D[Optional suggestion]
    D -->|You choose| E[Activity]
    E <--> F[(Local progress)]
    B -->|Finished or needs input| G[Return card]
```

The planned [run lifecycle](docs/contracts/EVENT_CONTRACT.md) and [activity lifecycle](docs/contracts/ACTIVITY_CONTRACT.md) are independent. The extension will use local history for recommendations without requiring an account, backend, or LLM. Prompts, terminal output, environment variables, secrets, and full command arguments stay out of storage.

The [first five feasibility experiments](docs/maintainers/EPIC_1_SPIKES.md) captured terminal and task events in VS Code on Windows, plus hooks from Claude Code, GitHub Copilot, and Codex. These probes run separately from the extension. Cursor and broader [compatibility testing](docs/decisions/README.md#spike-required) are still ahead.

## Build with us

Pick an item in the [shared checklist](docs/maintainers/IMPLEMENTATION_BACKLOG.md), check its owner and dependencies, and follow the [two-person workflow](CONTRIBUTING.md). When an item meets the definition of done, change `- [ ]` to `- [x]` and commit the update so both contributors see it.

Keep `src/core` [portable](docs/decisions/D-022-portable-core.md). Use literal paths for dynamic imports so lint can check them alongside static imports and re-exports. Keep VS Code, Node built-ins, React, adapters, UI, and the extension entry point outside core.

| Command                | Purpose                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `npm run watch`        | Rebuild on edits with source maps. Reload the development host to pick up changes.        |
| `npm test`             | Test core imports, command registration and disposal, and lifecycle probes with fixtures. |
| `npm run typecheck`    | Check the isolated core and the full project.                                             |
| `npm run lint`         | Check code and core imports.                                                              |
| `npm run format`       | Format project files.                                                                     |
| `npm run format:check` | Check formatting without changing files.                                                  |

[Product requirements](docs/maintainers/PRD.md) · [Kickoff checklist](docs/maintainers/GO_AHEAD_CHECKLIST.md) · [Decision register](docs/decisions/README.md)

## License

Waiting Room is released under the [MIT License](LICENSE). Copyright © 2026 Sudhadithya and Harshith.
