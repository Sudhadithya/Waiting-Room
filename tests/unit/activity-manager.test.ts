import { describe, expect, it } from "vitest";
import { ACTIVITY_STATE_KEY } from "../../src/activities/contracts";
import { ActivityManager } from "../../src/activities/manager";
import { defaultActivitySnapshot } from "../../src/activities/state";

function createStore(initial?: unknown) {
  const values = new Map<string, unknown>();
  if (initial !== undefined) {
    values.set(ACTIVITY_STATE_KEY, initial);
  }
  return {
    get: (key: string) => values.get(key),
    update: async (key: string, value: unknown) => {
      values.set(key, value);
    },
    values,
  };
}

describe("ActivityManager", () => {
  it("starts, pauses, resumes, completes, and skips without treating skip as complete", async () => {
    const store = createStore();
    const manager = new ActivityManager(store, () => 20);

    await manager.apply("start", "intent-note");
    expect(manager.getActiveActivity()).toMatchObject({
      activityId: "intent-note",
      status: "active",
    });

    await manager.apply("pause");
    expect(manager.getActiveActivity()?.status).toBe("paused");

    await manager.apply("resume");
    await manager.apply("skip");
    expect(manager.getSnapshot().activities["intent-note"].status).toBe(
      "skipped",
    );
    expect(manager.getActiveActivity()).toBeUndefined();
  });

  it("does not change activity state when a run finishes", async () => {
    const manager = new ActivityManager(createStore(), () => 30);
    await manager.apply("start", "word-puzzle");
    const before = manager.getSnapshot();
    manager.onRunFinished();
    expect(manager.getSnapshot()).toEqual(before);
  });

  it("restores a persistent note and ignores illegal transitions", async () => {
    const stored = defaultActivitySnapshot(5);
    stored.activities["intent-note"] = {
      ...stored.activities["intent-note"],
      status: "paused",
      data: { note: "Keep this note." },
      updatedAt: 5,
    };
    const manager = new ActivityManager(createStore(stored), () => 40);

    expect(manager.getRestoreSource()).toBe("stored");
    expect(manager.getActiveActivity()).toMatchObject({
      activityId: "intent-note",
      status: "paused",
      data: { note: "Keep this note." },
    });

    await expect(manager.apply("pause")).rejects.toThrow(/Cannot pause/);
    expect(manager.getActiveActivity()?.status).toBe("paused");
  });
});
