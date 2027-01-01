import { describe, expect, it } from "vitest";
import type { Run } from "../../src/core";
import { createStatusBarModel } from "../../src/ui/status-bar/model";

const running: Run = {
  runId: "run-1",
  source: "terminal",
  state: "running",
  key: "npm:test",
  startedAt: 1_000,
  updatedAt: 1_000,
};

describe("createStatusBarModel", () => {
  it("shows idle, running, needs-you, and completed states without inventing command text", () => {
    expect(createStatusBarModel([], true).state).toBe("idle");
    expect(createStatusBarModel([running], true)).toMatchObject({
      state: "running",
      text: "$(watch) Waiting Room running",
    });
    expect(
      createStatusBarModel([{ ...running, state: "needs_you" }], true).text,
    ).toContain("needs you");
    expect(
      createStatusBarModel([{ ...running, state: "done" }], true).tooltip,
    ).toContain("npm:test");
  });

  it("shows a disabled indicator and does not report an active run", () => {
    expect(createStatusBarModel([running], false)).toMatchObject({
      state: "disabled",
      text: "$(circle-slash) Waiting Room off",
    });
  });
});
