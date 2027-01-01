import { describe, expect, it } from "vitest";
import type { Run } from "../../src/core";
import { createNotificationIntents } from "../../src/ui/notifications/intents";

const finished: Run = {
  runId: "run-1",
  source: "terminal",
  state: "done",
  key: "npm:test",
  startedAt: 1_000,
  updatedAt: 20_000,
};

describe("createNotificationIntents", () => {
  it("creates completion, failure, and needs-you intents with return actions", () => {
    expect(createNotificationIntents([finished], true, new Set())).toEqual([
      expect.objectContaining({
        id: "run-1:done",
        kind: "done",
        actions: ["open_waiting_room", "show-terminal"],
      }),
    ]);
    expect(
      createNotificationIntents(
        [{ ...finished, state: "failed" }],
        true,
        new Set(),
      )[0]?.kind,
    ).toBe("failed");
    expect(
      createNotificationIntents(
        [{ ...finished, state: "needs_you" }],
        true,
        new Set(),
      )[0]?.actions,
    ).toEqual(["open_waiting_room", "show-terminal"]);
    expect(
      createNotificationIntents(
        [{ ...finished, source: "task", state: "cancelled" }],
        true,
        new Set(),
      )[0],
    ).toMatchObject({
      kind: "cancelled",
      actions: ["open_waiting_room", "show-task"],
    });
  });

  it("dedupes delivered intents and stays silent while the session is disabled", () => {
    expect(
      createNotificationIntents([finished], true, new Set(["run-1:done"])),
    ).toEqual([]);
    expect(createNotificationIntents([finished], false, new Set())).toEqual([]);
    expect(
      createNotificationIntents(
        [{ ...finished, state: "running" }],
        true,
        new Set(),
      ),
    ).toEqual([]);
  });
});
