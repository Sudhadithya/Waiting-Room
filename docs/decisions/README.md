# Architecture and Product Decision Register

Each linked record contains the agreed decision and its rationale. Update the record and this index together through a reviewed pull request. Do not silently reinterpret decisions.

## Status labels
- **AGREED:** binding direction for current PoC/MVP.
- **SPIKE REQUIRED:** intended behaviour is agreed, but technical feasibility must be proven.
- **DEFERRED:** explicitly out of current scope.
- **OPEN:** requires a team decision.

## AGREED decisions

| ID | Decision |
| --- | --- |
| [D-001](D-001-vscode.md) | VS Code is the initial release host. |
| [D-002](D-002-cursor.md) | Cursor compatibility is required for initial release. |
| [D-003](D-003-agent-targets.md) | Claude Code, Copilot, and Codex are required agent targets. |
| [D-004](D-004-deterministic-recommendations.md) | PoC/MVP recommendations are deterministic. |
| [D-005](D-005-local-first.md) | The product is local-first. |
| [D-006](D-006-activities.md) | Initial activities are Intent Note, Word Puzzle, Developer Trivia, Micro-break, and Instagram. |
| [D-007](D-007-instagram-opt-in.md) | Instagram is optional and user-selected. |
| [D-008](D-008-instagram-browser.md) | Instagram opens in a VS Code editor browser tab, not the Waiting Room sidebar. |
| [D-009](D-009-instagram-history.md) | Instagram persistence stores Reel URLs/history, not exact playback frame. |
| [D-010](D-010-instagram-reminder.md) | Instagram time-limit expiry is advisory. |
| [D-011](D-011-instagram-disclaimer.md) | Display the disclaimer “THIS IS NOT PRODUCTIVE PROLLY.” under Instagram activity. |
| [D-012](D-012-activation-threshold.md) | Initial activation threshold is 15 seconds. |
| [D-013](D-013-duration-estimator.md) | Initial estimator fallback is 60 seconds with fewer than 3 observations. |
| [D-014](D-014-activity-bands.md) | Activity bands are Micro 5–20s, Short 20–60s, Extended 60–180s. |
| [D-015](D-015-independent-lifecycles.md) | A user may continue an activity after the associated run finishes. |
| [D-016](D-016-focus.md) | No automatic focus stealing. |
| [D-017](D-017-session-controls.md) | Session-level enable/disable is required. |
| [D-018](D-018-preferences.md) | Per-activity and notification preferences are configurable. |
| [D-019](D-019-notification-channels.md) | Notifications have status bar, native IDE, and optional OS levels. |
| [D-020](D-020-return-experience.md) | Rich notification/return experience should be visually polished. |
| [D-021](D-021-privacy.md) | Do not store prompts, terminal output, environment variables, secrets, or full command arguments. |
| [D-022](D-022-portable-core.md) | Core logic must not import VS Code APIs or React. |
| [D-023](D-023-adapter-isolation.md) | Agent adapters must be independent. |
| [D-024](D-024-activity-progress.md) | A run finishing must not destroy activity state. |
| [D-025](D-025-user-choice.md) | No forced activity. |

## SPIKE REQUIRED

| ID | Question | Required evidence |
|---|---|---|
| S-001 | Can the supported VS Code Simple Browser command be invoked by an extension in a stable way? | Minimal extension spike; record command ID/arguments and supported host versions. |
| S-002 | Does Instagram load/authenticate and navigate to Reel URLs in Simple Browser? | Manual VS Code test; document limitations. |
| S-003 | Does the same browser workflow work in Cursor? | Cursor test; document partial support if needed. |
| S-004 | Which Claude Code hook events work in terminal and native IDE panel? | Fixture/log evidence for start, stop, notification, permission. |
| S-005 | Which Codex hooks are available and what lifecycle semantics do they provide? | Versioned test and event mapping. |
| S-006 | What Copilot hook/lifecycle events are available in target VS Code/Cursor versions? | Verify current docs and actual host; preview status must be explicit. |
| S-007 | How can agent events be correlated to the correct IDE window? | Test multi-window and same-workspace scenarios. |
| S-008 | Can OS notifications be offered consistently on supported OSes? | Capability and permission tests; graceful fallback. |

## DEFERRED

- JetBrains support.
- Standalone desktop application/daemon.
- Rust service.
- Cloud sync/accounts.
- LLM activity recommendations.
- Activity marketplace.
- Exact Instagram playback position.
- Social feed or Instagram scraping.
- Automatic focus switching.
- Telemetry enabled by default.

## Change procedure

A decision change must include:
1. Current decision ID.
2. Proposed replacement.
3. Reason and user impact.
4. Architecture/data migration impact.
5. Both owners' approval.
6. Update to this file and affected contracts.
