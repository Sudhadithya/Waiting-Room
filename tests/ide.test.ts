import { expect, it, vi } from "vitest";
import { startMonitoring } from "../src/extension";
import type { Disposable } from "vscode";
import { readFileSync } from "node:fs";

const host = vi.hoisted(() => ({
  TerminalShellExecutionCommandLineConfidence: { Low: 0 },
  commands: { registerCommand: vi.fn() },
  window: { showInformationMessage: vi.fn().mockResolvedValue(undefined) },
  tasks: {},
}));
vi.mock("vscode", () => host);

function start() {
  const subscriptions: Disposable[] = [];
  const command = { dispose: vi.fn() };
  host.commands.registerCommand.mockReturnValue(command);
  const api = startMonitoring(subscriptions);
  return {
    api,
    command,
    dispose: () => subscriptions.forEach((d) => d.dispose()),
  };
}

it("activates on startup and owns the declared command until disposal", () => {
  const manifest = JSON.parse(readFileSync("package.json", "utf8"));
  expect(manifest.activationEvents).toContain("onStartupFinished");
  const session = start();
  expect(host.window.showInformationMessage).not.toHaveBeenCalled();
  expect(host.commands.registerCommand).toHaveBeenCalledWith(
    manifest.contributes.commands[0].command,
    expect.any(Function),
  );
  host.commands.registerCommand.mock.calls.at(-1)![1]();
  expect(host.window.showInformationMessage).toHaveBeenCalledWith(
    "Hello from Waiting Room!",
  );
  session.dispose();
  expect(session.command.dispose).toHaveBeenCalledOnce();
});

function event() {
  const listeners = new Set<(e: unknown) => void>();
  return {
    subscribe: (fn: (e: unknown) => void) => {
      listeners.add(fn);
      return { dispose: () => listeners.delete(fn) };
    },
    fire: (execution: object, exitCode?: unknown) =>
      listeners.forEach((fn) => fn({ execution, exitCode })),
    get size() {
      return listeners.size;
    },
  };
}
const shellStart = event(),
  shellEnd = event();
Object.assign(host.window, {
  onDidStartTerminalShellExecution: shellStart.subscribe,
  onDidEndTerminalShellExecution: shellEnd.subscribe,
});
it("pairs overlapping shell executions, including a missing exit, without retaining arguments", () => {
  const { api, dispose } = start();
  const a = { commandLine: { value: "npm test -- secret" } },
    b = { commandLine: { value: "private" } };
  shellStart.fire(a);
  shellStart.fire(a);
  shellStart.fire(b);
  shellEnd.fire(b, 1);
  shellEnd.fire(a);
  shellEnd.fire(a, 0);
  const runs = api.getRuns();
  expect(runs).toMatchObject([
    { source: "terminal", key: "npm:test", state: "unknown" },
    { state: "failed", exitCode: 1 },
  ]);
  expect(runs[0].exitCode).toBeUndefined();
  expect(JSON.stringify(runs)).not.toMatch(/secret|private/);
  dispose();
  expect(shellStart.size + shellEnd.size).toBe(0);
});

const taskStart = event(),
  taskEnd = event(),
  processStart = event(),
  processEnd = event();
Object.assign(host.tasks, {
  onDidStartTask: taskStart.subscribe,
  onDidEndTask: taskEnd.subscribe,
  onDidStartTaskProcess: processStart.subscribe,
  onDidEndTaskProcess: processEnd.subscribe,
});
it("takes the first task result, accepts process-only events and never infers success", () => {
  const { api, dispose } = start();
  const first = { task: { name: "secret" } },
    second = {},
    third = {},
    late = {};
  taskStart.fire(first);
  processStart.fire(first);
  processStart.fire(second);
  taskStart.fire(third);
  expect(api.getRuns().map((r) => r.state)).toEqual([
    "running",
    "running",
    "running",
  ]);
  processEnd.fire(first, 0);
  taskEnd.fire(first);
  processEnd.fire(second, 7);
  taskEnd.fire(third);
  processEnd.fire(late, "0");
  taskStart.fire(late);
  const runs = api.getRuns();
  expect(runs).toMatchObject([
    { source: "task", state: "done", exitCode: 0 },
    { state: "failed", exitCode: 7 },
    { state: "unknown" },
    { state: "unknown" },
  ]);
  expect(runs[3].startedAt).toBeUndefined();
  expect(JSON.stringify(runs)).not.toContain("secret");
  dispose();
  expect(
    taskStart.size + taskEnd.size + processStart.size + processEnd.size,
  ).toBe(0);
});

it("reports failed registrations without leaking errors or disabling tasks", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const fail = () => {
    throw new Error("secret");
  };
  host.commands.registerCommand.mockImplementationOnce(fail);
  const window = host.window as typeof host.window & {
    onDidEndTerminalShellExecution: typeof shellEnd.subscribe;
  };
  const original = window.onDidEndTerminalShellExecution;
  try {
    window.onDidEndTerminalShellExecution = fail;
    const { api, dispose } = start();
    expect(shellStart.size).toBe(0);
    processEnd.fire({}, 0);
    expect(api.getRuns()).toMatchObject([{ source: "task", state: "done" }]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret");
    dispose();
  } finally {
    window.onDidEndTerminalShellExecution = original;
    warn.mockRestore();
  }
});

it("ignores low-confidence buffer reconstructions that can mirror process tasks", () => {
  const { api, dispose } = start();
  const task = {},
    mirror = { commandLine: { confidence: 0, value: "node" } };
  taskStart.fire(task);
  shellStart.fire(mirror);
  processStart.fire(task);
  shellEnd.fire(mirror, 0);
  processEnd.fire(task, 0);
  expect(api.getRuns()).toMatchObject([{ source: "task", state: "done" }]);
  dispose();
});
