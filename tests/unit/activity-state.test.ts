import { describe, expect, it } from "vitest";
import {
  defaultActivitySnapshot,
  parseActivitySnapshot,
} from "../../src/activities/state";

describe("parseActivitySnapshot", () => {
  it("restores missing state as empty version 1 records", () => {
    expect(parseActivitySnapshot(undefined)).toEqual({
      snapshot: defaultActivitySnapshot(),
      source: "missing",
    });
  });

  it("falls back safely when stored state is corrupt", () => {
    expect(parseActivitySnapshot({ schemaVersion: 99 })).toEqual({
      snapshot: defaultActivitySnapshot(),
      source: "corrupt",
    });
  });

  it("restores persistent activities and resets session activities", () => {
    const stored = defaultActivitySnapshot(10);
    stored.activities["intent-note"] = {
      ...stored.activities["intent-note"],
      status: "paused",
      data: { note: "Check the failing test." },
      updatedAt: 10,
    };
    stored.activities["developer-trivia"] = {
      ...stored.activities["developer-trivia"],
      status: "active",
      updatedAt: 10,
    };

    const restored = parseActivitySnapshot(stored);
    expect(restored.source).toBe("stored");
    expect(restored.snapshot.activities["intent-note"]).toMatchObject({
      status: "paused",
      data: { note: "Check the failing test." },
    });
    expect(restored.snapshot.activities["developer-trivia"]).toMatchObject({
      status: "not_started",
      data: {},
    });
  });
});
