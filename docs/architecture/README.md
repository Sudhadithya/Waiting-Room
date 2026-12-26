# Architecture — Waiting Room

## 1. Architecture goals

- Keep the core independent of VS Code and Cursor APIs.
- Keep agent-specific lifecycle semantics inside adapters.
- Keep activity state independent from execution state.
- Keep UI presentation separate from business logic.
- Prefer host-provided storage and event subscriptions over a daemon or backend.
- Make every boundary testable with fixtures.

## 2. Logical architecture

```text
IDE HOST
  VS Code / Cursor
      |
      +-- IDE adapters
      |     +-- Terminal adapter
      |     +-- Task adapter
      |
      +-- Agent adapters
            +-- Claude Code
            +-- GitHub Copilot
            +-- Codex
                    |
                    v
              Event normalizer
                    |
                    v
                Core engine
        +-----------+-------------+
        |           |             |
    Run manager  Estimator   Recommendation
        |           |             |
        +-----------+-------------+
                    |
             Activity manager
                    |
          Persistence abstraction
                    |
             Extension/UI bridge
                    |
       +------------+-------------+
       |            |             |
    Sidebar     Status bar    Notifications
       |
  Activity views / Instagram launch action
```

## 3. Runtime boundaries

### Extension host
Responsibilities:
- Subscribe to IDE APIs.
- Register commands and status bar item.
- Own run manager and core services.
- Own trusted local persistence.
- Receive and validate agent hook events.
- Send typed state updates to the Webview.
- Invoke supported browser/editor commands.

### Webview
Responsibilities:
- Render Waiting Room UI.
- Render activity interfaces.
- Collect user interactions.
- Send typed messages to the extension host.
- Never be the source of truth for execution lifecycle or persistent state.

The Webview is an untrusted UI boundary. Validate every message received from it.

### Core package
Responsibilities:
- Run lifecycle and state transitions.
- Event deduplication and reconciliation.
- Duration estimation.
- Activity recommendation.
- Return-context model.
- Pure types and deterministic logic.

The core package must not import `vscode`, React, DOM APIs, Node globals, or host-specific APIs unless an explicitly designed platform abstraction is used.

### Adapters
Responsibilities:
- Subscribe to native events or receive hook events.
- Translate source-specific data into normalized events.
- Preserve source identifiers for correlation.
- Report adapter health/capability.
- Never implement recommendation or UI policy.

## 4. Suggested repository layout

Start with one repository. Do not introduce complex monorepo tooling until required.

```text
waiting-room/
  src/
    core/
      tsconfig.json
      events/
      runs/
      estimator/
      recommendations/
      return-context/
    integrations/
      vscode/
      terminal/
      tasks/
      agents/
        claude/
        copilot/
        codex/
    activities/
      contracts/
      manager/
      intent-note/
      word-puzzle/
      developer-trivia/
      micro-break/
      instagram/
    persistence/
    ui/
      webview/
      status-bar/
      notifications/
    extension.ts
  media/
  tests/
    unit/
    integration/
    fixtures/
  docs/
    architecture/
    contracts/
    decisions/
    maintainers/
  CONTRIBUTING.md
  package.json
  tsconfig.json
```

This is a logical starting point. Keep modules small and avoid creating empty abstractions in advance.

## 5. Event flow

1. Adapter receives a source event.
2. Adapter translates it to the normalized contract.
3. Normalizer validates required fields and maps source-specific states.
4. Run manager reconciles the event against the current run.
5. Estimator updates duration/remaining-time estimate.
6. Recommendation service may offer an activity after threshold.
7. UI receives a state snapshot.
8. Completion/needs-you events generate notification intents.
9. Persistence stores the minimal required state.

## 6. Run state model

States:
- `running`
- `needs_you`
- `done`
- `failed`
- `cancelled`
- `unknown`

A run is not an activity. A run can finish while an activity remains active.

Recommended transition rules:
- `running -> needs_you`
- `needs_you -> running` when the source explicitly resumes
- `running -> done | failed | cancelled | unknown`
- `needs_you -> done | failed | cancelled | unknown`
- Terminal states are immutable for a given run ID; a new execution requires a new ID.
- Duplicate events are idempotent.
- Out-of-order events must not regress a terminal state.
- If an adapter cannot reliably distinguish success/failure, use `unknown`, not `done`.

## 7. Duration estimation

Initial deterministic estimator:
- Key observations by a normalized command/task/agent key and workspace identity.
- Keep a bounded history (latest 10 valid observations).
- Fewer than 3 observations: estimated total duration = 60 seconds.
- 3 or more observations: estimated total duration = median(history).
- Estimated remaining = `max(0, estimateTotal - elapsed)`.
- Do not use raw full command arguments as keys or persist them.
- Avoid grouping commands whose arguments materially change execution time if a safe normalized key cannot be defined.
- Exclude cancelled, invalid, or obviously anomalous runs from history unless later product decisions say otherwise.

This is a heuristic, not a prediction guarantee. Keep estimator logic behind an interface so it can evolve without changing adapters.

## 8. Recommendation policy

Initial activation:
- Do not offer activities before 15 seconds of elapsed execution.
- Recommend based on estimated remaining time.
- Offer Micro (5–20s), Short (20–60s), Extended (60–180s) categories.
- If estimate is uncertain, present a conservative recommendation or no recommendation.
- User can choose any enabled activity.
- Never automatically open an activity.
- Once started, activity lifecycle is independent of run lifecycle.

## 9. Persistence design

Use a persistence interface. Initial implementation may map to VS Code `workspaceState` and `globalState`.

Suggested partition:
- Global preferences: enabled activities, notification preferences, defaults.
- Workspace state: workspace-scoped execution history and notes, where appropriate.
- Activity state: versioned payload per activity.
- Instagram history: local URLs and timestamps, no scraping or hidden page data.

Do not store sensitive values. Avoid a custom SQLite database until there is a concrete need for cross-process access, querying, or scale.

All persisted payloads must be versioned and have migration/fallback behaviour.

## 10. IDE compatibility strategy

- Build one extension codebase against the supported VS Code extension API.
- Test on VS Code stable and the target Cursor release.
- Detect capabilities rather than assuming all host versions expose identical features.
- Isolate host-specific behaviour in adapters.
- Document partial compatibility explicitly.
- Do not claim Cursor support until the compatibility test suite passes.

## 11. Agent integration strategy

Each agent adapter must document:
- Supported agent version(s).
- Supported host/surface (terminal, native IDE panel, etc.).
- Event names and semantics.
- How events are correlated to a run and workspace.
- How permissions are installed and removed.
- Known limitations and fallback behaviour.

Do not assume Claude, Copilot, and Codex have equivalent hooks. Copilot capabilities may be preview or host-version dependent. Validate each integration separately.

## 12. Instagram browser strategy

Requirement: open Instagram in a VS Code editor browser tab, not inside the Waiting Room sidebar.

Implementation is a technical spike:
- Verify whether the host's Simple Browser command can be invoked safely and consistently.
- Verify command identifier and argument contract against current host versions.
- Test in VS Code and Cursor.
- If the browser feature is not exposed as a stable extension API, isolate the invocation behind an `InstagramBrowserLauncher` interface and document the limitation.
- Do not use `vscode.env.openExternal` as if it opens an editor tab; it opens an external URI handler.
- Save only Reel URLs explicitly provided/selected by the user or reliably available through supported interaction.
- Never scrape Instagram internals, bypass authentication, or promise exact playback position.
- Time-limit expiry is a reminder only. Never close the tab or force focus.

## 13. Notifications

The extension host owns notification decisions. The Webview owns richer visual presentation.

- Status bar: passive current state.
- Native IDE notification: reliable completion/needs-you alert.
- OS notification: optional and capability/permission dependent.
- No focus stealing.
- Notification click actions must not silently switch context; they should offer a deliberate action.
- Avoid duplicate alerts when multiple adapters report the same event.

## 14. Testing strategy

Core unit tests:
- Run state transitions.
- Duplicate and out-of-order events.
- Overlapping runs.
- Duration estimator.
- Recommendation thresholds.
- Activity/run independence.
- Return context.

Adapter tests:
- Fixtures based on actual source payloads.
- Missing fields.
- Unknown event names.
- Repeated events.
- Version changes.

Integration tests:
- Extension activation.
- Terminal/task lifecycle.
- Hook-to-event bridge.
- Webview message validation.
- Persistence restore.
- Notification actions.

Manual compatibility:
- VS Code Windows/macOS.
- Cursor Windows/macOS where available.
- Claude terminal and native panel.
- Copilot supported agent surfaces.
- Codex supported surfaces.
- Instagram Simple Browser launch.

## 15. Architecture decision rule

If a feature requires an IDE-specific API, implement it in an adapter. If a feature describes product policy or business logic, implement it in core. If a feature renders or collects user interaction, implement it in UI. If a feature saves/restores state, use the persistence interface.
