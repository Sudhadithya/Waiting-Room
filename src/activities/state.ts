import { ACTIVITY_CATALOGUE, isActivityId } from "./catalogue";
import {
  ACTIVITY_SCHEMA_VERSION,
  MAX_INTENT_NOTE_LENGTH,
  type ActivityId,
  type ActivityRestore,
  type ActivitySnapshot,
  type ActivityState,
  type ActivityStatus,
} from "./contracts";

const STATUSES: readonly ActivityStatus[] = [
  "not_started",
  "active",
  "paused",
  "completed",
  "skipped",
];

export function defaultActivityState(
  activityId: ActivityId,
  now = 0,
): ActivityState {
  return {
    activityId,
    schemaVersion: ACTIVITY_SCHEMA_VERSION,
    data: defaultActivityData(activityId),
    status: "not_started",
    updatedAt: now,
  };
}

export function defaultActivitySnapshot(now = 0): ActivitySnapshot {
  const activities: Record<string, ActivityState> = {};
  for (const descriptor of ACTIVITY_CATALOGUE) {
    activities[descriptor.id] = defaultActivityState(descriptor.id, now);
  }
  return {
    schemaVersion: ACTIVITY_SCHEMA_VERSION,
    activities,
  };
}

export function parseActivitySnapshot(value: unknown): ActivityRestore {
  if (value === undefined) {
    return { snapshot: defaultActivitySnapshot(), source: "missing" };
  }

  if (!isActivitySnapshot(value)) {
    return { snapshot: defaultActivitySnapshot(), source: "corrupt" };
  }

  const snapshot = defaultActivitySnapshot();
  for (const descriptor of ACTIVITY_CATALOGUE) {
    const stored = value.activities[descriptor.id];
    if (!stored) {
      continue;
    }
    snapshot.activities[descriptor.id] =
      descriptor.persistence === "session"
        ? defaultActivityState(descriptor.id)
        : stored;
  }

  return { snapshot, source: "stored" };
}

export function isActivitySnapshot(value: unknown): value is ActivitySnapshot {
  if (!isPlainObject(value)) {
    return false;
  }
  if (value.schemaVersion !== ACTIVITY_SCHEMA_VERSION) {
    return false;
  }
  if (!isPlainObject(value.activities)) {
    return false;
  }

  return Object.entries(value.activities).every(([activityId, state]) =>
    isActivityState(state, activityId),
  );
}

export function isActivityState(
  value: unknown,
  expectedId?: string,
): value is ActivityState {
  if (!isPlainObject(value)) {
    return false;
  }
  if (
    typeof value.activityId !== "string" ||
    !isActivityId(value.activityId) ||
    (expectedId !== undefined && value.activityId !== expectedId)
  ) {
    return false;
  }
  if (value.schemaVersion !== ACTIVITY_SCHEMA_VERSION) {
    return false;
  }
  if (!STATUSES.includes(value.status as ActivityStatus)) {
    return false;
  }
  if (
    typeof value.updatedAt !== "number" ||
    !Number.isFinite(value.updatedAt)
  ) {
    return false;
  }
  if (value.runId !== undefined && typeof value.runId !== "string") {
    return false;
  }
  return isActivityData(value.activityId, value.data);
}

export function isActivityData(activityId: ActivityId, data: unknown): boolean {
  if (!isPlainObject(data)) {
    return false;
  }

  switch (activityId) {
    case "intent-note":
      return (
        hasExactKeys(Object.keys(data), ["note"]) &&
        typeof data.note === "string" &&
        data.note.length <= MAX_INTENT_NOTE_LENGTH
      );
    case "word-puzzle":
    case "developer-trivia":
    case "micro-break":
    case "instagram":
      return Object.keys(data).length === 0;
  }
}

export function defaultActivityData(activityId: ActivityId): unknown {
  return activityId === "intent-note" ? { note: "" } : {};
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(actual: string[], expected: string[]): boolean {
  if (actual.length !== expected.length) {
    return false;
  }
  return expected.every((key) => actual.includes(key));
}
