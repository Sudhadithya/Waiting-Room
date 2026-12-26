# Product Requirements Document — Waiting Room

**Owners:** Sudhadithya and Harshith  
**Initial host:** VS Code extension  
**Required compatibility target:** Cursor  
**Product approach:** Local-first, deterministic PoC/MVP  
**Status:** Product direction agreed; technical spikes pending

## 1. Product summary

Waiting Room is a developer companion that detects background execution in an IDE and offers optional, time-appropriate activities while the developer waits. When execution finishes or needs attention, Waiting Room notifies the developer and helps them return to the relevant work without destroying unfinished activity progress.

The product is not a game panel, feed, task manager, or agent replacement. Its differentiator is the complete loop:

**Detect → Recommend → Let the user choose → Preserve progress → Notify → Return.**

## 2. Problem

Developers wait for builds, tests, installs, deployments, terminal commands, and AI agents. These gaps can be too short for meaningful context switching but long enough to trigger phone use or unrelated browsing. When work completes, developers may miss the notification or lose the context they intended to inspect.

Waiting Room addresses:
- **Unused waiting time:** provide optional activities sized to the predicted remaining wait.
- **Context switching:** keep the experience near the IDE and user-controlled.
- **Lost context:** save activity progress and provide a return card when execution changes state.

## 3. Product principles

1. **Respect attention:** never steal focus or force an activity open.
2. **User control:** users can enable/disable Waiting Room per session and configure activities and notifications.
3. **Execution and activity are independent:** a build finishing must not destroy or forcibly end an activity.
4. **Return is first-class:** returning to the relevant result is as important as the waiting activity.
5. **Local-first:** core functionality works without a cloud account or mandatory network service.
6. **Privacy by default:** do not store prompts, terminal output, environment variables, secrets, or full command arguments.
7. **Deterministic MVP:** recommendations use explicit rules and local history; no LLM dependency.
8. **Modular integrations:** IDE and agent adapters must not leak vendor-specific concepts into the core.

## 4. Target users

Initial users:
- Developers using VS Code or Cursor.
- Developers using terminal builds, tests, tasks, and AI coding agents.
- Students, software engineers, full-stack developers, and AI/ML engineers.

## 5. Platforms and integrations

### IDEs
- **VS Code:** initial release platform.
- **Cursor:** required compatibility target for the initial release, subject to compatibility testing.

### Execution sources
- Integrated terminal shell executions.
- VS Code tasks that expose process lifecycle events.
- Claude Code.
- GitHub Copilot agent workflows.
- OpenAI Codex.

Each source is an independent adapter. One adapter failing must not disable the others.

**Important:** hook availability and behaviour differ by agent version, host, and execution surface. Copilot hooks may be preview/limited. All three agent integrations require real technical spikes and a documented support matrix before being advertised as supported.

## 6. Core user journey

1. User enables Waiting Room for the current session.
2. User starts a build, command, task, or agent run.
3. Waiting Room receives a start event and tracks the run.
4. After the configured threshold (initially 15 seconds), it may show a non-intrusive status indicator and recommendation.
5. User chooses an activity, chooses another activity, or does nothing.
6. The underlying run completes, fails, is cancelled, or needs user attention.
7. Waiting Room updates its status and sends configured notifications without stealing focus.
8. The activity remains intact and can be continued or resumed.
9. A return card offers the relevant execution context/result.

## 7. Functional requirements

### FR-01 — Run detection and lifecycle
The system must represent each execution independently and support:
- `running`
- `needs_you`
- `done`
- `failed`
- `cancelled`
- `unknown`

It must handle overlapping runs, duplicate/out-of-order events, missing exit codes, interrupted IDE sessions, and stale runs.

### FR-02 — Session controls
- A session-level enable/disable control is required.
- Disabling Waiting Room stops new recommendations and Waiting Room notifications.
- Disabling must not stop or alter builds, tasks, terminals, or agents.
- Existing activity progress must remain saved.
- Individual activity types and notification channels are configurable.

### FR-03 — Waiting threshold and ignore rules
- Initial recommendation threshold: 15 seconds.
- Commands that complete before the threshold should not create an activity prompt.
- Interactive shells, REPLs, SSH sessions, editors such as Vim, and known long-running watchers/servers must be ignored or excluded from recommendations.
- Long-running executions may stop receiving recommendations after a configurable cap (initial proposal: 10 minutes) but must remain tracked for completion and notifications.
- Ignore rules must be configurable and testable.

### FR-04 — Duration estimation
Use local execution history and a deterministic estimator.

Initial rules:
- Group observations by a privacy-conscious command key and workspace identity.
- With fewer than 3 valid observations, use a 60-second fallback estimate.
- With 3 or more observations, use the median of up to the latest 10 durations.
- Estimated remaining time is `max(0, estimated_total_duration - elapsed_duration)`.
- Clamp displayed/recommendation values to sensible bounds.
- Do not claim statistical certainty; estimates are heuristic.
- Missing/invalid duration data must fall back safely.

### FR-05 — Activity recommendation
- Recommend activities according to predicted remaining duration.
- Initial duration bands: Micro 5–20s, Short 20–60s, Extended 60–180s.
- These are recommendation bands, not hard limits.
- User may select another activity or no activity.
- Activity may continue after the execution completes.
- No automatic activity opening.

### FR-06 — Initial activity catalogue
The initial catalogue contains exactly:
1. **Intent Note:** write what to inspect when the run finishes; persistent.
2. **Word Puzzle:** daily word puzzle; persist puzzle identity, guesses, and state.
3. **Developer Trivia:** one short CS/programming/technology question; session-based initially.
4. **Micro-break:** short eye-rest/stretch/breathing prompt; session-based initially.
5. **Instagram:** optional, explicitly user-selected activity; opens in a VS Code editor browser tab, has a configurable time limit, and stores recently opened/bookmarked Reel URLs locally.

Instagram disclaimer, shown under the activity:
> THIS IS NOT PRODUCTIVE PROLLY.

Instagram does not need exact playback-frame restoration. Reopening the previously watched Reel URL is sufficient. The extension must not claim it can inspect Instagram's private player state or guarantee that the Reel URL remains available.

### FR-07 — Instagram workflow
- Open Instagram in a VS Code editor browser tab, not embedded in the Waiting Room sidebar.
- Validate the available Simple Browser command/API and Cursor behaviour in a spike.
- Save the last opened Reel URL when the user explicitly saves it or when a reliable URL is available through user interaction.
- Maintain a local recently-opened/bookmarked URL list.
- Offer “Continue where you left off” by reopening the last stored URL.
- Do not scrape Instagram, bypass authentication, or inspect private page internals.
- Time-limit expiry sends a reminder with **Return to Work** and **Continue Anyway** actions.
- Never forcibly close the tab, stop playback, or steal focus.

### FR-08 — Notifications
Three notification levels:
1. Status bar state.
2. Native IDE notification.
3. Optional OS-level notification, where supported and permitted.

Notifications should distinguish:
- Run completed successfully.
- Run failed.
- Run cancelled.
- Agent needs user attention / permission.

Notification presentation should be polished in the Waiting Room UI, with concise native IDE notifications as a reliable alert channel. Notification actions should include relevant options such as opening the result, returning to Waiting Room, or dismissing.

### FR-09 — Return experience
- Associate a run with its source, workspace, and relevant result context where available.
- Show a return card when appropriate.
- Do not automatically switch tabs or steal focus.
- Preserve the activity independently.
- Never fabricate a result location if the host does not expose one.

### FR-10 — Persistence
- Persist user preferences and activity state.
- Use versioned activity state.
- Recover safely after extension host restart or window reload.
- Avoid storing sensitive execution data.
- Start with host-provided extension storage; introduce a database only if a demonstrated requirement exists.

## 8. Non-functional requirements

- No mandatory backend or account.
- Core logic unit-testable without VS Code.
- Adapter failures isolated.
- Low idle CPU and memory overhead.
- No unnecessary polling when event subscriptions are available.
- Accessible keyboard navigation and readable contrast.
- Clear permissions and consent for agent hook configuration.
- Safe handling of untrusted hook input.
- Document supported OS, IDE, shell, and agent versions.

## 9. Out of scope for PoC/MVP

- LLM-generated recommendations.
- Cloud sync or user accounts.
- Social feeds or automatic Instagram scraping.
- Exact Instagram playback timestamp restoration.
- Forcibly closing or controlling external tabs.
- JetBrains support.
- Standalone desktop daemon.
- Large activity marketplace.
- Public telemetry by default.
- Automatic modification of agent configuration without user review.

## 10. MVP acceptance criteria

A successful MVP must demonstrate this end-to-end scenario:

1. A developer enables Waiting Room.
2. A supported command/build/agent run starts.
3. Waiting Room detects and tracks it.
4. The system waits until the activation threshold and recommends an appropriate activity.
5. The user voluntarily starts an activity.
6. The run completes, fails, or needs attention.
7. The user receives the configured notification without focus being stolen.
8. The activity remains saved and resumable.
9. The return card helps the user reopen relevant work.

The MVP is not complete if detection works but return/context restoration is unreliable.

## 11. Validation metrics

Initial hypotheses for a small beta, not industry benchmarks:
- 3 of 5 testers still use the extension after 14 days.
- At least 40% of started activities are completed.
- Median time from run completion to the developer resuming work is under 10 seconds.
- At least 95% correct lifecycle classification in controlled test scenarios.
- 100% successful restoration in defined persistence interruption tests.

Track locally during development. Any telemetry shared externally must be opt-in, documented, minimal, and anonymous. The product must remain useful with telemetry disabled.
