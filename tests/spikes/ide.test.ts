import { expect, it } from "vitest";
import { observe } from "./ide";

it("pairs a shell execution by identity and only reports safe metadata", () => {
  const probe = observe();
  const execution = {
    commandLine: { value: "node private-argument" },
    cwd: { path: "/private" },
  };
  const start = probe.start("terminal", execution, 100);
  expect(start).toEqual({
    runId: 1,
    source: "terminal",
    state: "running",
    key: "node",
    hasCwd: true,
  });
  expect(probe.end(execution, undefined, 125)).toEqual({
    ...start,
    state: "unknown",
    durationMs: 25,
  });
});

it("keeps overlapping execution results separate and ignores repeated ends", () => {
  const probe = observe();
  const a = { commandLine: { value: "untrusted.exe secret" } };
  const b = { ...a };
  expect(probe.start("terminal", a, 10)).toMatchObject({
    key: "other",
    hasCwd: false,
  });
  probe.start("terminal", b, 15);
  expect(probe.end(b, 0, 20)).toMatchObject({
    runId: 2,
    state: "done",
    exitCode: 0,
    durationMs: 5,
  });
  expect(probe.end(a, 7, 30)).toMatchObject({
    runId: 1,
    state: "failed",
    exitCode: 7,
    durationMs: 20,
  });
  expect(probe.end(a, 0, 40)).toBeUndefined();
});

it("distinguishes a task process result from a task with no process events", () => {
  const probe = observe();
  const task = {},
    custom = {};
  probe.start("task", task, 0);
  probe.start("task", custom, 1);
  probe.process(task);
  expect(probe.end(task, 0, 2)).toMatchObject({
    source: "task",
    processStarted: true,
    state: "done",
  });
  expect(probe.end(custom, undefined, 3)).toMatchObject({
    processStarted: false,
    state: "unknown",
  });
});
