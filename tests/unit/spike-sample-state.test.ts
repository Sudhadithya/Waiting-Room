import { describe, expect, it } from "vitest";
import {
  defaultSpikeState,
  parseSpikeState,
  resetSpikeState,
  SPIKE_STATE_KEY,
  writeSpikeState,
} from "../../src/persistence/spike-sample-state";

describe("parseSpikeState", () => {
  it("restores a valid stored payload", () => {
    const stored = {
      schemaVersion: 1 as const,
      note: "Resume the puzzle.",
      updatedAt: 10,
    };
    expect(parseSpikeState(stored)).toEqual({
      state: stored,
      source: "stored",
    });
  });

  it("falls back safely when state is missing or corrupt", () => {
    expect(parseSpikeState(undefined)).toEqual({
      state: defaultSpikeState(),
      source: "missing",
    });
    expect(parseSpikeState({ schemaVersion: 99, note: "nope" })).toEqual({
      state: defaultSpikeState(),
      source: "corrupt",
    });
    expect(
      parseSpikeState({
        schemaVersion: 1,
        note: "ok",
        updatedAt: 1,
        extra: true,
      }),
    ).toEqual({
      state: defaultSpikeState(),
      source: "corrupt",
    });
  });
});

describe("writeSpikeState", () => {
  it("persists a versioned note", async () => {
    const updates: unknown[] = [];
    const state = await writeSpikeState(
      {
        get: () => undefined,
        update: async (_key, value) => {
          updates.push(value);
        },
      },
      "Keep this note.",
      42,
    );

    expect(state).toEqual({
      schemaVersion: 1,
      note: "Keep this note.",
      updatedAt: 42,
    });
    expect(updates).toEqual([state]);
  });
});

it("resets only the stored spike note", async () => {
  const updates: unknown[] = [];
  const state = await resetSpikeState({
    get: () => undefined,
    update: async (key, value) => {
      updates.push([key, value]);
    },
  });
  expect(state).toEqual(defaultSpikeState());
  expect(updates).toEqual([[SPIKE_STATE_KEY, state]]);
});
