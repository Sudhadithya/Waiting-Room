import { isActivityId } from "../../activities/catalogue";
import { isActivityData } from "../../activities/state";
import type { ActivityId } from "../../activities/contracts";

export const WEBVIEW_SCHEMA_VERSION = 1;
export const MAX_WEBVIEW_MESSAGE_BYTES = 4096;

export type HostBoundIntent =
  | { type: "ready"; schemaVersion: typeof WEBVIEW_SCHEMA_VERSION }
  | {
      type: "start_activity";
      schemaVersion: typeof WEBVIEW_SCHEMA_VERSION;
      payload: { activityId: ActivityId };
    }
  | { type: "pause_activity"; schemaVersion: typeof WEBVIEW_SCHEMA_VERSION }
  | { type: "resume_activity"; schemaVersion: typeof WEBVIEW_SCHEMA_VERSION }
  | { type: "complete_activity"; schemaVersion: typeof WEBVIEW_SCHEMA_VERSION }
  | { type: "skip_activity"; schemaVersion: typeof WEBVIEW_SCHEMA_VERSION }
  | {
      type: "save_activity_state";
      schemaVersion: typeof WEBVIEW_SCHEMA_VERSION;
      payload: { activityId: ActivityId; data: unknown };
    }
  | {
      type: "open_instagram";
      schemaVersion: typeof WEBVIEW_SCHEMA_VERSION;
      payload: { url?: string };
    };

export type MessageValidation =
  { ok: true; intent: HostBoundIntent } | { ok: false; error: string };

export function validateWebviewMessage(value: unknown): MessageValidation {
  const size = messageSize(value);
  if (size === null) {
    return { ok: false, error: "Message must be JSON-serializable." };
  }
  if (size > MAX_WEBVIEW_MESSAGE_BYTES) {
    return { ok: false, error: "Message exceeds the size limit." };
  }
  if (!isPlainObject(value)) {
    return { ok: false, error: "Message must be an object." };
  }
  if (value.schemaVersion !== WEBVIEW_SCHEMA_VERSION) {
    return { ok: false, error: "Unsupported schema version." };
  }

  switch (value.type) {
    case "ready":
    case "pause_activity":
    case "resume_activity":
    case "complete_activity":
    case "skip_activity":
      if (!hasExactKeys(Object.keys(value), ["type", "schemaVersion"])) {
        return { ok: false, error: "Unexpected message fields." };
      }
      return {
        ok: true,
        intent: { type: value.type, schemaVersion: WEBVIEW_SCHEMA_VERSION },
      };
    case "start_activity":
      return validateStart(value);
    case "save_activity_state":
      return validateSave(value);
    case "open_instagram":
      return validateInstagram(value);
    default:
      return { ok: false, error: "Unknown message type." };
  }
}

function validateStart(value: Record<string, unknown>): MessageValidation {
  if (!hasExactKeys(Object.keys(value), ["type", "schemaVersion", "payload"])) {
    return { ok: false, error: "Unexpected message fields." };
  }
  if (!isPlainObject(value.payload)) {
    return { ok: false, error: "start_activity requires a payload object." };
  }
  if (!hasExactKeys(Object.keys(value.payload), ["activityId"])) {
    return { ok: false, error: "Unexpected payload fields." };
  }
  if (
    typeof value.payload.activityId !== "string" ||
    !isActivityId(value.payload.activityId)
  ) {
    return { ok: false, error: "Unknown activity." };
  }
  return {
    ok: true,
    intent: {
      type: "start_activity",
      schemaVersion: WEBVIEW_SCHEMA_VERSION,
      payload: { activityId: value.payload.activityId },
    },
  };
}

function validateSave(value: Record<string, unknown>): MessageValidation {
  if (!hasExactKeys(Object.keys(value), ["type", "schemaVersion", "payload"])) {
    return { ok: false, error: "Unexpected message fields." };
  }
  if (!isPlainObject(value.payload)) {
    return {
      ok: false,
      error: "save_activity_state requires a payload object.",
    };
  }
  if (!hasExactKeys(Object.keys(value.payload), ["activityId", "data"])) {
    return { ok: false, error: "Unexpected payload fields." };
  }
  if (
    typeof value.payload.activityId !== "string" ||
    !isActivityId(value.payload.activityId)
  ) {
    return { ok: false, error: "Unknown activity." };
  }
  if (!isActivityData(value.payload.activityId, value.payload.data)) {
    return { ok: false, error: "Activity data is invalid." };
  }
  return {
    ok: true,
    intent: {
      type: "save_activity_state",
      schemaVersion: WEBVIEW_SCHEMA_VERSION,
      payload: {
        activityId: value.payload.activityId,
        data: value.payload.data,
      },
    },
  };
}

function validateInstagram(value: Record<string, unknown>): MessageValidation {
  if (!hasExactKeys(Object.keys(value), ["type", "schemaVersion", "payload"])) {
    return { ok: false, error: "Unexpected message fields." };
  }
  if (!isPlainObject(value.payload)) {
    return { ok: false, error: "open_instagram requires a payload object." };
  }
  const keys = Object.keys(value.payload);
  if (keys.length === 0) {
    return {
      ok: true,
      intent: {
        type: "open_instagram",
        schemaVersion: WEBVIEW_SCHEMA_VERSION,
        payload: {},
      },
    };
  }
  if (!hasExactKeys(keys, ["url"]) || typeof value.payload.url !== "string") {
    return { ok: false, error: "Unexpected payload fields." };
  }
  return {
    ok: true,
    intent: {
      type: "open_instagram",
      schemaVersion: WEBVIEW_SCHEMA_VERSION,
      payload: { url: value.payload.url },
    },
  };
}

function messageSize(value: unknown): number | null {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return null;
  }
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
