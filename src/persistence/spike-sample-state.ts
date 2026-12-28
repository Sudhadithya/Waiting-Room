export const SPIKE_STATE_KEY = "waitingRoom.spike.sampleState";
export const SPIKE_SCHEMA_VERSION = 1;
export const MAX_NOTE_LENGTH = 280;

export type SpikeSampleState = {
  schemaVersion: typeof SPIKE_SCHEMA_VERSION;
  note: string;
  updatedAt: number;
};

export type SpikeStateRestore = {
  state: SpikeSampleState;
  source: "missing" | "stored" | "corrupt";
};

export type SpikeStateStore = {
  get(key: string): unknown;
  update(key: string, value: unknown): Thenable<void>;
};

export function defaultSpikeState(): SpikeSampleState {
  return {
    schemaVersion: SPIKE_SCHEMA_VERSION,
    note: "",
    updatedAt: 0,
  };
}

export function parseSpikeState(value: unknown): SpikeStateRestore {
  if (value === undefined) {
    return { state: defaultSpikeState(), source: "missing" };
  }

  if (!isSpikeSampleState(value)) {
    return { state: defaultSpikeState(), source: "corrupt" };
  }

  return { state: value, source: "stored" };
}

export function isSpikeSampleState(value: unknown): value is SpikeSampleState {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (
    keys.length !== 3 ||
    !keys.includes("schemaVersion") ||
    !keys.includes("note") ||
    !keys.includes("updatedAt")
  ) {
    return false;
  }

  return (
    record.schemaVersion === SPIKE_SCHEMA_VERSION &&
    typeof record.note === "string" &&
    record.note.length <= MAX_NOTE_LENGTH &&
    typeof record.updatedAt === "number" &&
    Number.isFinite(record.updatedAt)
  );
}

export async function readSpikeState(
  store: SpikeStateStore,
): Promise<SpikeStateRestore> {
  return parseSpikeState(store.get(SPIKE_STATE_KEY));
}

export async function resetSpikeState(store: SpikeStateStore) {
  const state = defaultSpikeState();
  await store.update(SPIKE_STATE_KEY, state);
  return state;
}

export async function writeSpikeState(
  store: SpikeStateStore,
  note: string,
  now = Date.now(),
): Promise<SpikeSampleState> {
  const state: SpikeSampleState = {
    schemaVersion: SPIKE_SCHEMA_VERSION,
    note: note.slice(0, MAX_NOTE_LENGTH),
    updatedAt: now,
  };
  await store.update(SPIKE_STATE_KEY, state);
  return state;
}
