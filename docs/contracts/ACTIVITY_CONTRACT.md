# Activity Contract

**Owner:** Harshith  
**Consumers:** Activity manager, recommendation service, Webview  
**Status:** Draft for WR-040; both owners must approve before this is treated as agreed  
**Related decisions:** D-006, D-007, D-008, D-011, D-014, D-015, D-018, D-024, D-025

## 1. Design principles

- Activities are optional.
- Activity lifecycle is independent from execution lifecycle.
- An execution finishing never destroys, pauses, completes, or skips activity state.
- Activities should have a natural stopping point.
- Activities must declare approximate duration, not promise exact completion time.
- Persist state where resuming is meaningful.
- UI components must not own the only copy of persistent state.
- Skipping is not completing.

## 2. Activity model

```ts
export type ActivityCategory = "micro" | "short" | "extended";
export type ActivityPersistence = "persistent" | "session";
export type ActivityStatus =
  | "not_started"
  | "active"
  | "paused"
  | "completed"
  | "skipped";

export interface ActivityDescriptor {
  id: string;
  title: string;
  description: string;
  category: ActivityCategory;
  estimatedDurationSeconds: number;
  enabledByDefault: boolean;
  persistence: ActivityPersistence;
}

export interface ActivityState<T = unknown> {
  activityId: string;
  schemaVersion: number;
  data: T;
  status: ActivityStatus;
  updatedAt: number;
  runId?: string;
}
```

`schemaVersion` for the current activity snapshot is `1`.

## 3. Activity lifecycle

Legal transitions:

- `not_started -> active`
- `paused -> active`
- `completed -> active`
- `skipped -> active`
- `active -> paused`
- `active -> completed`
- `paused -> completed`
- `active -> skipped`
- `paused -> skipped`

Illegal transitions are rejected and leave state unchanged.

A run finishing is not an activity transition.

## 4. Initial activity catalogue

Only the D-006 activities are in the catalogue:

| ID | Title | Category | Persistence | Enabled by default |
| --- | --- | --- | --- | --- |
| `intent-note` | Intent Note | short | persistent | yes |
| `word-puzzle` | Word Puzzle | extended | persistent | yes |
| `developer-trivia` | Developer Trivia | micro | session | yes |
| `micro-break` | Micro-break | micro | session | yes |
| `instagram` | Instagram | extended | persistent | no |

Instagram remains optional and user-selected. Recommendation must not start it. The exact disclaimer is `THIS IS NOT PRODUCTIVE PROLLY.`

## 5. Recommendation compatibility

Activities expose `id` and `category` to the recommendation service. Duration bands remain hints. The user may choose any enabled activity, including one outside the suggested band.

## 6. Persistence

Persisted snapshot:

```ts
{
  schemaVersion: 1,
  activities: Record<string, ActivityState>
}
```

Rules:

- Include activity ID and schema version.
- Validate on restore.
- Missing state restores empty `not_started` records.
- Corrupt or unknown-version state restores empty records and reports `corrupt`.
- Session activities restore as `not_started` with empty data after reload.
- Persistent activities restore their last valid domain state.
- The Webview never writes storage. The host writes through a persistence interface.
- Do not persist prompts, terminal output, secrets, or React component state.

Storage key: `waitingRoom.activityState`

## 7. UI contract

The activity manager provides a view model to the UI. The UI sends user intents:

- `start_activity`
- `pause_activity`
- `resume_activity`
- `complete_activity`
- `skip_activity`
- `save_activity_state`
- `open_instagram`

The extension host validates and processes these intents.
