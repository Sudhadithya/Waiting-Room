# Initial Engineering Backlog

Issue owners:
- **Sudhadithya:** core systems and integrations.
- **Harshith:** UI and activity experience.
- **Both:** shared integration and quality.

Priority:
- **P0:** blocks the first end-to-end proof.
- **P1:** required for MVP.
- **P2:** post-MVP or polish.

## Epic 0 — Repository and project foundation

- [x] **WR-001 — Create repository and development scripts**<br>
  **Owner:** Both · **Priority:** P0<br>
  **Scope:** TypeScript setup, lint, format, test, build, extension debug launch.<br>
  **Acceptance:** Fresh clone can install, test, compile, and launch Extension Development Host using documented commands.

- [x] **WR-002 — Create architecture and contract docs**<br>
  **Owner:** Both · **Priority:** P0<br>
  **Scope:** Adopt PRD, architecture, event, activity, contribution, decision docs.<br>
  **Evidence:** [Both owners approved the event and activity contracts](GO_AHEAD_CHECKLIST.md#technical-sign-off) before dependent implementation began.<br>
  **Acceptance:** Both developers approve shared contracts before dependent implementation begins.

## Epic 1 — Feasibility spikes

- [x] **WR-010 — Terminal lifecycle spike**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Demonstrate start/end events, command key, cwd, duration, and exit status where available. Record shell/OS limitations.

- [x] **WR-011 — VS Code task lifecycle spike**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Demonstrate process start/end; document tasks without process lifecycle events.

- [x] **WR-012 — Claude Code hook spike**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Status:** Verified CLI and authenticated panel stops. The panel emitted two attention signals for one permission request. See [spike evidence](EPIC_1_SPIKES.md).<br>
  **Acceptance:** Verify relevant events in terminal and native IDE panel; capture safe fixtures; map needs-you vs completion.

- [x] **WR-013 — Copilot hook spike**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Verify actual event availability in target host version; document preview limitations and fallback.

- [x] **WR-014 — Codex hook spike**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Verify lifecycle events, hook configuration, and correlation; capture safe fixtures.

- [x] **WR-015 — Instagram Simple Browser spike**<br>
  **Owner:** Harshith · **Priority:** P0<br>
  **Evidence:** [Editor browser spike and host limitations](../spikes/WR-015-instagram-browser.md).<br>
  **Acceptance:** Open Instagram in an editor tab in VS Code; test login, Reel URL navigation, and Cursor behaviour. Document exact invocation and limitations.

- [x] **WR-016 — Webview messaging and persistence spike**<br>
  **Owner:** Harshith · **Priority:** P0<br>
  **Evidence:** [Reload test](../spikes/WR-016-webview-persistence.md). Shared contract approval remains separate.<br>
  **Acceptance:** Webview sends typed user intent; extension validates it; sample versioned state survives reload.

## Epic 2 — Core engine

- [x] **WR-020 — Implement normalized event types and validation**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Type-safe schema, runtime validation, versioning, malformed event tests.

- [x] **WR-021 — Implement run manager and state machine**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Independent runs, legal transitions, terminal state immutability, duplicate/out-of-order tests.

- [x] **WR-022 — Implement event deduplication and stale-run recovery**<br>
  **Owner:** Sudhadithya · **Priority:** P1<br>
  **Acceptance:** Repeated and missing events do not create incorrect states; stale runs recover as unknown.

- [x] **WR-023 — Implement ignore rules and activation threshold**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Under-15-second commands do not prompt; known interactive/watcher patterns are excluded from recommendations.

- [x] **WR-024 — Implement median duration estimator**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Fallback under 3 samples; median latest 10 otherwise; invalid observations excluded; deterministic tests.

- [x] **WR-025 — Implement recommendation policy**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Returns eligible recommendations based on remaining estimate, enabled activities, and duration bands; never starts an activity.

- [x] **WR-026 — Implement return-context model**<br>
  **Owner:** Sudhadithya · **Priority:** P1<br>
  **Acceptance:** Stores safe source/run context and available result action; does not invent unavailable result links.

## Epic 3 — IDE shell and UI

WR-030 through WR-033 have merged. WR-034 through WR-037 are implemented on the Epic 3 UI branch. See [IDE adapter verification](EPIC_3_IDE.md). The [Webview message contract](../contracts/WEBVIEW_CONTRACT.md) remains a draft until both owners approve it.

- [x] **WR-030 — Implement extension activation and command registration**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Extension activates reliably; commands registered; failures surfaced safely.

- [x] **WR-031 — Implement terminal adapter**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Normalized events emitted from terminal lifecycle; integration tests cover missing exit status.

- [x] **WR-032 — Implement task adapter**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Acceptance:** Normalized task events emitted where process lifecycle is available.

- [x] **WR-033 — Implement session-level enable/disable**<br>
  **Owner:** Sudhadithya + Harshith · **Priority:** P0<br>
  **Acceptance:** Disabled session creates no new prompts/Waiting Room alerts; active executions remain untouched; state persists as specified.

- [x] **WR-034 — Implement status bar state**<br>
  **Owner:** Harshith · **Priority:** P1<br>
  **Acceptance:** Passive state indicator; no focus stealing; reflects active/needs-you/completed state.

- [x] **WR-035 — Implement Waiting Room sidebar**<br>
  **Owner:** Harshith · **Priority:** P0<br>
  **Acceptance:** Sidebar renders run summary, recommendation, activity entry, and return state from extension-provided view model.

- [x] **WR-036 — Implement typed Webview message bridge**<br>
  **Owner:** Harshith · **Priority:** P0<br>
  **Acceptance:** Validated message types; reject unknown/malformed messages; no direct Webview persistence writes.

- [x] **WR-037 — Implement notification intents and native IDE notifications**<br>
  **Owner:** Sudhadithya + Harshith · **Priority:** P1<br>
  **Acceptance:** Completion/failed/needs-you notifications; deduped; action routes correctly; no focus steal.

## Epic 4 — Activity engine

- [ ] **WR-040 — Define activity lifecycle and persistence contracts**<br>
  **Owner:** Harshith · **Priority:** P0<br>
  **Acceptance:** Activity state independent from run state; schema versioning; both developers approve.

- [ ] **WR-041 — Implement activity manager**<br>
  **Owner:** Harshith · **Priority:** P0<br>
  **Acceptance:** Start/pause/resume/complete/skip; restore; task completion does not mutate activity state.

- [ ] **WR-042 — Implement Intent Note**<br>
  **Owner:** Harshith · **Priority:** P1<br>
  **Acceptance:** Create/edit/save note; associate with run; show on return card.

- [ ] **WR-043 — Implement Word Puzzle**<br>
  **Owner:** Harshith · **Priority:** P1<br>
  **Acceptance:** Local puzzle flow; guesses and state restored after reload.

- [ ] **WR-044 — Implement Developer Trivia**<br>
  **Owner:** Harshith · **Priority:** P1<br>
  **Acceptance:** One-question flow from bundled data; no endless feed.

- [ ] **WR-045 — Implement Micro-break**<br>
  **Owner:** Harshith · **Priority:** P1<br>
  **Acceptance:** Configurable short prompt/timer; can dismiss or finish; timer advisory.

- [ ] **WR-046 — Implement Instagram URL history**<br>
  **Owner:** Harshith · **Priority:** P1<br>
  **Acceptance:** Save/reopen last Reel URL and manually bookmarked URLs; local persistence; empty/error states.

- [ ] **WR-047 — Implement Instagram time-limit reminders**<br>
  **Owner:** Harshith · **Priority:** P1<br>
  **Acceptance:** User-configured timer; Return to Work / Continue Anyway; never closes tab or steals focus.

## Epic 5 — Agent integrations

- [ ] **WR-050 — Implement hook event bridge**<br>
  **Owner:** Sudhadithya · **Priority:** P0<br>
  **Status:** Implemented locally, pending review. See [bridge limits and verification](EPIC_5_AGENTS.md).<br>
  **Acceptance:** Safe local event delivery; schema validation; partial writes/malformed data handled; bounded storage.

- [ ] **WR-051 — Implement Claude adapter**<br>
  **Owner:** Sudhadithya · **Priority:** P1<br>
  **Status:** CLI adapter implemented locally. [Live verification and review pending](EPIC_5_AGENTS.md#wr-051-claude-cli-adapter).<br>
  **Acceptance:** Supported lifecycle and needs-you states mapped with tests; installer shows changes and undo works.

- [ ] **WR-052 — Implement Codex adapter**<br>
  **Owner:** Sudhadithya · **Priority:** P1<br>
  **Status:** CLI adapter implemented locally. [Live verification and review pending](EPIC_5_AGENTS.md#wr-052-codex-cli-adapter).<br>
  **Acceptance:** Supported lifecycle mapped with tests; installer/undo and version notes.

- [ ] **WR-053 — Implement Copilot adapter**<br>
  **Owner:** Sudhadithya · **Priority:** P1<br>
  **Status:** The adapter and synthetic coverage are in PR #10. The follow-up branch adds a Copilot CLI hook sender with per-window bridge routing. Live Copilot CLI delivery through the production sender, bridge and adapter produced `running` then `unknown` for one opaque run ID. Launch and routing from the VS Code extension host remain unverified. Native panel routing remains unavailable through the current public API. Owner review and merge remain open. See [support limits](EPIC_5_AGENTS.md#wr-053-copilot-adapter-preview).<br>
  **Acceptance:** Supported hooks mapped; capability detection and graceful unsupported mode; preview caveats documented.

- [ ] **WR-054 — Implement multi-agent/run correlation**<br>
  **Owner:** Sudhadithya · **Priority:** P1<br>
  **Status:** PR #10 contains the adapter and synthetic multi-agent coverage. The follow-up branch adds a Copilot CLI process hook that uses the launching IDE window's bridge destination and tests concurrent CLI sessions across isolated bridges. Native panel routing across IDE windows remains unavailable because hooks provide no window identity and the public API exposes no built-in Copilot lifecycle events. Owner review and merge remain open. See [support limits](EPIC_5_AGENTS.md#wr-054-window-and-run-correlation).<br>
  **Acceptance:** Multiple concurrent agents and IDE windows do not cross-associate events in test scenarios.

## Epic 6 — Quality, beta and release

- [ ] **WR-060 — Add end-to-end vertical-slice tests**<br>
  **Owner:** Both · **Priority:** P0<br>
  **Acceptance:** Start run → detect → recommend → start activity → complete run → notify → preserve activity → return.

- [ ] **WR-061 — Add VS Code compatibility matrix**<br>
  **Owner:** Both · **Priority:** P1<br>
  **Acceptance:** Document tested versions, OS, shells, tasks, agents, browser behaviour.

- [ ] **WR-062 — Add Cursor compatibility matrix**<br>
  **Owner:** Both · **Priority:** P1<br>
  **Acceptance:** Same scenarios run in target Cursor versions; unsupported cases documented.

- [ ] **WR-063 — Privacy and security review**<br>
  **Owner:** Both · **Priority:** P1<br>
  **Acceptance:** No prompts/output/secrets/full args persisted; hook config consent and undo verified.

- [ ] **WR-064 — Beta instrumentation and tester guide**<br>
  **Owner:** Both · **Priority:** P1<br>
  **Acceptance:** Opt-in local metrics or manual test diary; clear tester instructions and privacy explanation.

- [ ] **WR-065 — Marketplace packaging and docs**<br>
  **Owner:** Both · **Priority:** P1<br>
  **Acceptance:** Extension packaged; README, screenshots/GIF, licence, known limitations, install instructions complete.
