import {
  MAX_NOTE_LENGTH,
  SPIKE_SCHEMA_VERSION,
} from "../../persistence/spike-sample-state";

export const MAX_WEBVIEW_MESSAGE_BYTES = 4096;

export type SpikeWebviewIntent =
  | { type: "ready"; schemaVersion: typeof SPIKE_SCHEMA_VERSION }
  | {
      type: "save_note";
      schemaVersion: typeof SPIKE_SCHEMA_VERSION;
      payload: { note: string };
    }
  | { type: "reset"; schemaVersion: typeof SPIKE_SCHEMA_VERSION };

export type SpikeMessageValidation =
  { ok: true; intent: SpikeWebviewIntent } | { ok: false; error: string };

export function validateSpikeWebviewMessage(
  value: unknown,
): SpikeMessageValidation {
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

  const keys = Object.keys(value);
  if (value.schemaVersion !== SPIKE_SCHEMA_VERSION) {
    return { ok: false, error: "Unsupported schema version." };
  }

  switch (value.type) {
    case "ready":
    case "reset":
      if (!hasExactKeys(keys, ["type", "schemaVersion"])) {
        return { ok: false, error: "Unexpected message fields." };
      }
      return {
        ok: true,
        intent: { type: value.type, schemaVersion: SPIKE_SCHEMA_VERSION },
      };
    case "save_note":
      if (!hasExactKeys(keys, ["type", "schemaVersion", "payload"])) {
        return { ok: false, error: "Unexpected message fields." };
      }
      if (!isPlainObject(value.payload)) {
        return { ok: false, error: "save_note requires a payload object." };
      }
      if (!hasExactKeys(Object.keys(value.payload), ["note"])) {
        return { ok: false, error: "Unexpected payload fields." };
      }
      if (typeof value.payload.note !== "string") {
        return { ok: false, error: "Note must be a string." };
      }
      if (value.payload.note.length > MAX_NOTE_LENGTH) {
        return { ok: false, error: "Note exceeds the length limit." };
      }
      return {
        ok: true,
        intent: {
          type: "save_note",
          schemaVersion: SPIKE_SCHEMA_VERSION,
          payload: { note: value.payload.note },
        },
      };
    default:
      return { ok: false, error: "Unknown message type." };
  }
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
