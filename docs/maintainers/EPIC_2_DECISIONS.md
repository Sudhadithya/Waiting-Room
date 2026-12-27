# Epic 2 implementation decisions

Sudhadithya owns the portable core. Both maintainers review changes that cross the [event](../contracts/EVENT_CONTRACT.md) or [activity](../contracts/ACTIVITY_CONTRACT.md) boundaries. This note records implementation choices under the [decision register](../decisions/README.md). It changes no binding product decision.

## Public boundaries

Import from [src/core](../../src/core/index.ts). Times and durations use milliseconds. The host supplies time. The core performs no I/O.

| Backlog | Public interface | Responsibility |
| --- | --- | --- |
| WR-020 | `parseWaitingEvent(input)` | Return a validated version 1 event or `null`. |
| WR-021–022 | `RunManager.apply(event)`, `getRun(id)`, `getRuns()`, `recoverStaleRuns(now, staleAfterMs)` | Return immutable run views. Only accepted events produce an updated run. Recovery returns newly expired runs. |
| WR-023, WR-025 | `isEligibleForRecommendation(run, now, prefs)`, `recommendActivities(remainingMs, activities, prefs)` | First check the run, then select enabled activity IDs in catalogue order. Neither function starts an activity. |
| WR-024 | `DurationEstimator.recordObservation(run)`, `estimate(workspaceId, key, elapsedMs)` | Record each accepted completion once. Return `totalMs` and `remainingMs`. |
| WR-026 | `createReturnContext(run, availableActions)` | Project run ID, workspace ID, source, state and available actions for this run. |
| WR-027 | `snapshotCore(workspaceId, runs, estimator)`, `restoreCore(workspaceId, input)` | Produce a JSON-compatible version 1 snapshot and restore a fresh manager and estimator. |

## Event and run rules

- Adapters translate native data and establish outcomes. A missing exit code alone proves nothing. A stop without evidence of success maps to `unknown`. Pass only parsed events to the manager.
- Version 1 rejects extra fields. Use opaque local aliases for IDs and normalized keys. The current parser accepts 1–256 ASCII letters, digits, underscores, dots, hyphens and colons, starting with a letter, digit or underscore. The local cwd limit is 4,096 characters. Adapters must generate safe aliases because syntax alone cannot identify secrets.
- An accepted event ID is consumed once per manager. Keep the run's original source and workspace. Ignore older events. Process ties in arrival order, with a terminal state taking precedence because it is final.
- Accept a terminal event without a start. If the first event is `needs_you`, a later resume cannot establish the original start. Neither case provides a duration sample.
- The caller supplies a positive inactivity timeout. At the cutoff, mark outstanding runs `unknown`. A recommendation timeout is never evidence that a run ended. Session deduplication IDs and terminal views live only for the manager's lifetime.

## Estimation and suggestions

- Group successful, positive, whole-millisecond durations by workspace and safe execution key. Skip unknown, cancelled and failed outcomes. Missing identity or the spike's generic `other` key cannot establish a group.
- Keep the last ten valid observations in recording order. Reject duplicate run IDs within the live sample window. Keep sample IDs out of persisted history. Treat durations over 365 days as anomalous, including on restore. This sanity check never expires a live run. Use 60 seconds until three samples are available, then the median, averaging the middle pair for even counts. Subtract elapsed time and floor the result at zero.
- Require an enabled session and a running execution with at least 15 seconds elapsed. Apply built-in interactive and watcher exclusions plus case-insensitive exact matches from `ignoredKeys`. Adapters supply normalized keys such as `npm:test` or `npm:run:dev`.
- Below 5 seconds, suggest nothing. Micro starts at 5 seconds, Short at 20 and Extended at 60. Above 180 seconds keep Extended as a hint. Pass the user's effective `enabledActivityIds`. Reserve `instagram` for explicit selection. The user can always choose another enabled activity.

## Recovery and return

The snapshot contains one workspace ID, history entries with a key and samples, and interrupted runs with only run ID, source and last update time. Omit cwd, source session IDs, raw payloads, activity data and result targets. On reload, recover interrupted runs as final `unknown` without generating a completion sample. Incompatible, corrupt or cross-workspace data resets both components together.

The optional v1 `closed` array retains up to 4,096 opaque final run IDs for replay protection. Previously saved IDs precede current-session completions ordered by last update. Older v1 snapshots without this field restore with an empty replay list. The host must resume event delivery from a trusted checkpoint to exclude older replays. Do not rely on this list to deduplicate an entire hook log.

Implementation limits are local safeguards for review. Each workspace snapshot permits up to 65,536 interrupted runs and 65,536 history keys. Invalid workspace IDs throw `TypeError` on save. Oversized sections throw `RangeError` on save. WR-038 should retain the previous valid snapshot on failure and enforce a byte limit before decoding stored data.

The host supplies available actions for the specific run. Keep only the corresponding `show-terminal`, `show-task` or `show-agent` action. An empty list is valid. The host must resolve the target again after explicit selection.

## Integration handoff

- **Epic 3** covers terminal and task normalization (WR-031–032), session controls, rendering and notifications (WR-033–037), host storage (WR-038) and eligibility scheduling and navigation (WR-039).
- **Epic 4** owns the catalogue, activity lifecycle and activity persistence (WR-040–047). Run changes never mutate activity state.
- **Epic 5** uses the [Epic 1 findings](EPIC_1_SPIKES.md) and fixtures for the production hook bridge, agent adapters and correlation (WR-050–054).
- **Epic 6** verifies the full wait and return journey (WR-060).

## Manual verification

1. Run `npm test -- tests/unit/engine.test.ts` and inspect the cases in [engine.test.ts](../../tests/unit/engine.test.ts).
2. Run `npm test -- tests/unit/engine.test.ts -t "round trips" --reporter=verbose`. Check that the fixture restores a 20-second median and one interrupted run as `unknown`.
3. Run `npm run typecheck` to compile the core with only ES2022 libraries before the extension check. IDE reload, navigation and focus checks belong to WR-038 and WR-039.
