# Activity Contract

**Owner:** Harshith  
**Consumers:** Activity manager, recommendation service, Webview  
**Status:** Approved by Sudhadithya and Harshith before dependent implementation. See [WR-002 sign-off](../maintainers/GO_AHEAD_CHECKLIST.md#technical-sign-off).

## 1. Design principles

- Activities are optional.
- Activity lifecycle is independent from execution lifecycle.
- An execution finishing never destroys activity state.
- Activities should have a natural stopping point.
- Activities must declare approximate duration, not promise exact completion time.
- Persist state where resuming is meaningful.
- UI components must not own the only copy of persistent state.

## 2. Activity model

Suggested domain contract:

```ts
export type ActivityCategory = "micro" | "short" | "extended";

export interface ActivityDescriptor {
  id: string;
  title: string;
  description: string;
  category: ActivityCategory;
  estimatedDurationSeconds: number;
  enabledByDefault: boolean;
  persistence: "persistent" | "session";
}

export interface ActivityState<T = unknown> {
  activityId: string;
  schemaVersion: number;
  data: T;
  status: "not_started" | "active" | "paused" | "completed";
  updatedAt: number;
}

export interface ActivityController<T = unknown> {
  start(): Promise<void> | void;
  pause(): Promise<void> | void;
  resume(): Promise<void> | void;
  complete(): Promise<void> | void;
  saveState(): Promise<ActivityState<T>> | ActivityState<T>;
  restoreState(state: ActivityState<T>): Promise<void> | void;
}
```

The interface may be refined during implementation, but it must preserve the semantics above.

## 3. Activity lifecycle

Suggested states:
- `not_started`
- `active`
- `paused`
- `completed`

Possible transitions:
- `not_started -> active`
- `active -> paused`
- `paused -> active`
- `active -> completed`
- `paused -> completed`

Skipping an activity is a user action and should be recorded separately from successful completion. An activity can be paused when the user leaves it, but task completion does not imply activity pause or completion.

## 4. Initial activity catalogue

### Intent Note
- User writes what they intend to inspect when the run finishes.
- Save automatically or on explicit action.
- Associate with a run when useful.
- Restore after reload/restart.
- Return card can display the note.

### Word Puzzle
- One puzzle per configured day/timezone policy.
- Save puzzle identifier, guesses, keyboard/board state, and completion state.
- Do not lose a partially completed puzzle after a run ends.
- Avoid requiring a network request for the core puzzle experience.

### Developer Trivia
- One short question at a time.
- Initial MVP may use a bundled local question set.
- Save current question only for the current session initially.
- Avoid an infinite feed or endless quiz flow.

### Micro-break
- Offer a short eye-rest, stretch, or breathing prompt.
- Timer is advisory.
- Do not claim to provide medical advice.
- User can end early or continue.

### Instagram
- Optional and explicitly user-selected.
- Launch Instagram in a VS Code editor browser tab, not the Waiting Room sidebar.
- Show: “THIS IS NOT PRODUCTIVE PROLLY.”
- Configurable time limit.
- Store a local list of Reel URLs and timestamps when URLs are available through supported, explicit user actions.
- Offer “Continue where you left off” by reopening the last stored URL.
- Exact video frame/time restoration is not required.
- Do not scrape the page, access private player state, or promise that Instagram will always retain the URL.
- On time-limit expiry, notify and offer “Return to Work” / “Continue Anyway”.
- Never close the tab or force focus.

## 5. Recommendation compatibility

Activities should expose duration metadata to the recommendation service. The recommendation service chooses an eligible activity based on estimated remaining wait and user preferences.

Initial bands:
- Micro: 5–20 seconds.
- Short: 20–60 seconds.
- Extended: 60–180 seconds.

These are recommendation hints, not constraints. Users can choose any activity and continue it after the run ends.

## 6. Persistence

Persisted activity state must:
- Include activity ID and schema version.
- Be validated on restore.
- Handle missing/corrupt/older state gracefully.
- Be written atomically where practical.
- Avoid secrets and unnecessary personal data.

Do not serialize React component state as the long-term activity contract. Persist domain state.

## 7. UI contract

The activity manager provides a view model to the UI. The UI sends user intents such as:
- `start_activity`
- `pause_activity`
- `resume_activity`
- `complete_activity`
- `skip_activity`
- `save_activity_state`

The extension host validates and processes these intents. The Webview must not directly write arbitrary persisted data.
