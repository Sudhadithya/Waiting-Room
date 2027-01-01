export const ACTIVITY_SCHEMA_VERSION = 1;
export const ACTIVITY_STATE_KEY = "waitingRoom.activityState";
export const INSTAGRAM_DISCLAIMER = "THIS IS NOT PRODUCTIVE PROLLY.";
export const MAX_INTENT_NOTE_LENGTH = 280;

export type ActivityCategory = "micro" | "short" | "extended";
export type ActivityPersistence = "persistent" | "session";
export type ActivityStatus =
  "not_started" | "active" | "paused" | "completed" | "skipped";

export type ActivityId =
  | "intent-note"
  | "word-puzzle"
  | "developer-trivia"
  | "micro-break"
  | "instagram";

export interface ActivityDescriptor {
  id: ActivityId;
  title: string;
  description: string;
  category: ActivityCategory;
  estimatedDurationSeconds: number;
  enabledByDefault: boolean;
  persistence: ActivityPersistence;
}

export interface ActivityState<T = unknown> {
  activityId: ActivityId;
  schemaVersion: typeof ACTIVITY_SCHEMA_VERSION;
  data: T;
  status: ActivityStatus;
  updatedAt: number;
  runId?: string;
}

export interface ActivitySnapshot {
  schemaVersion: typeof ACTIVITY_SCHEMA_VERSION;
  activities: Record<string, ActivityState>;
}

export type ActivityRestoreSource = "missing" | "stored" | "corrupt";

export interface ActivityRestore {
  snapshot: ActivitySnapshot;
  source: ActivityRestoreSource;
}

export type ActivityIntent = "start" | "pause" | "resume" | "complete" | "skip";
