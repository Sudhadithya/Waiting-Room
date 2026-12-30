import { describe, expect, it } from "vitest";
import { ActivityManager } from "../../src/activities/manager";
import { INSTAGRAM_DISCLAIMER } from "../../src/activities/contracts";
import type { Run } from "../../src/core";
import { createWaitingRoomViewModel } from "../../src/ui/sidebar/view-model";

function createManager() {
  return new ActivityManager({
    get: () => undefined,
    update: async () => undefined,
  });
}

function runningRun(startedAt: number): Run {
  return {
    runId: "run-1",
    source: "terminal",
    state: "running",
    key: "npm:test",
    startedAt,
    updatedAt: startedAt,
  };
}

describe("createWaitingRoomViewModel", () => {
  it("renders idle run state, catalogue, and the exact Instagram disclaimer", () => {
    const model = createWaitingRoomViewModel(createManager());

    expect(model.runSummary.status).toBe("idle");
    expect(model.recommendation.activityIds).toEqual([]);
    expect(model.activities.map((activity) => activity.id)).toEqual([
      "intent-note",
      "word-puzzle",
      "developer-trivia",
      "micro-break",
      "instagram",
    ]);
    expect(model.instagramDisclaimer).toBe(INSTAGRAM_DISCLAIMER);
    expect(model.instagramDisclaimer).toBe("THIS IS NOT PRODUCTIVE PROLLY.");
    expect(model.returnState.available).toBe(false);
  });

  it("recommends a short activity after the threshold without starting it", () => {
    const startedAt = 1_000;
    const model = createWaitingRoomViewModel(createManager(), {
      runs: [runningRun(startedAt)],
      now: startedAt + 20_000,
      sessionEnabled: true,
      estimate: () => ({ totalMs: 60_000, remainingMs: 40_000 }),
    });

    expect(model.runSummary.status).toBe("running");
    expect(model.runSummary.detail).toContain("npm:test");
    expect(model.recommendation.activityIds).toEqual(["intent-note"]);
    expect(model.activeActivity).toBeNull();
    expect(model.returnState.available).toBe(false);
  });

  it("hides recommendations while the session is disabled", () => {
    const startedAt = 1_000;
    const model = createWaitingRoomViewModel(createManager(), {
      runs: [runningRun(startedAt)],
      now: startedAt + 20_000,
      sessionEnabled: false,
      estimate: () => ({ totalMs: 60_000, remainingMs: 40_000 }),
    });

    expect(model.recommendation.activityIds).toEqual([]);
    expect(model.recommendation.detail).toContain("disabled for this session");
  });

  it("shows return state after a run finishes and leaves activity state unchanged", async () => {
    const manager = createManager();
    await manager.apply("start", "intent-note");
    const model = createWaitingRoomViewModel(manager, {
      runs: [
        {
          runId: "run-1",
          source: "terminal",
          state: "done",
          key: "npm:test",
          startedAt: 1_000,
          updatedAt: 30_000,
        },
      ],
      now: 30_000,
      sessionEnabled: true,
      estimate: () => ({ totalMs: 60_000, remainingMs: 0 }),
    });

    expect(model.returnState.available).toBe(true);
    expect(model.returnState.detail).toContain("will not switch focus");
    expect(model.activeActivity).toMatchObject({
      activityId: "intent-note",
      status: "active",
    });
  });
});
