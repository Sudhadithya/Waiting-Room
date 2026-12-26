import { expect, it } from "vitest";
import {
  parseWaitingEvent,
  createReturnContext,
  isEligibleForRecommendation,
  recommendActivities,
  restoreCore,
  snapshotCore,
} from "../../src/core";

it("suggests an optional activity during a task, returns to its result and restores the estimate", () => {
  const { runs, estimator } = restoreCore("ws", null);
  const prefs = { sessionEnabled: true, enabledActivityIds: ["intent-note"] };
  for (const [i, duration] of [30000, 50000, 40000].entries()) {
    const time = 100000 * i;
    const start = parseWaitingEvent({
      version: 1,
      source: "task",
      state: "running",
      eventId: "s" + i,
      runId: "r" + i,
      occurredAt: time,
      workspaceId: "ws",
      key: "task:build",
      cwd: "private",
    });
    if (!start) throw new Error("Expected valid task");
    const run = runs.apply(start);
    if (!run) throw new Error("Expected new run");
    expect(isEligibleForRecommendation(run, time + 14999, prefs)).toBe(false);
    expect(isEligibleForRecommendation(run, time + 15000, prefs)).toBe(true);
    const estimate = estimator.estimate(run.workspaceId, run.key, 15000);
    expect(
      recommendActivities(
        estimate.remainingMs,
        [{ id: "intent-note", category: "short" }],
        prefs,
      ),
    ).toEqual(["intent-note"]);
    const end = parseWaitingEvent({
      ...start,
      eventId: "e" + i,
      state: "done",
      exitCode: 0,
      occurredAt: time + duration,
    });
    if (!end) throw new Error("Expected valid completion");
    const result = runs.apply(end);
    if (!result) throw new Error("Expected one completion");
    estimator.recordObservation(result);
    expect(runs.apply(end)).toBeUndefined();
    expect(isEligibleForRecommendation(result, time + duration, prefs)).toBe(
      false,
    );
    expect(createReturnContext(result, ["show-task"]).actions).toEqual([
      "show-task",
    ]);
  }
  const saved = JSON.stringify(snapshotCore("ws", runs, estimator));
  expect(saved).not.toContain("private");
  const restored = restoreCore("ws", JSON.parse(saved));
  expect(restored.estimator.estimate("ws", "task:build", 15000)).toEqual({
    totalMs: 40000,
    remainingMs: 25000,
  });
});
