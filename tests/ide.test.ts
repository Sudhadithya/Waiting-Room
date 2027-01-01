import { Server } from "node:net";
import { isEligibleForRecommendation } from "../src/core";
import { expect, it, vi } from "vitest";
import { startMonitoring } from "../src/extension";
import type { Disposable } from "vscode";
import { readFileSync } from "node:fs";
import { sendHookEvent } from "../src/integrations/agents/bridge";

const host = vi.hoisted(() => ({
  workspace: { isTrusted: true },
  TerminalShellExecutionCommandLineConfidence: { Low: 0 },
  commands: { registerCommand: vi.fn(), executeCommand: vi.fn() },
  window: { showInformationMessage: vi.fn().mockResolvedValue(undefined) },
  tasks: {},
}));
vi.mock("vscode", () => host);

function start() {
  const subscriptions: Disposable[] = [];
  const handlers = new Map<string, () => Promise<void>>();
  host.commands.registerCommand.mockImplementation((id, handler) => {
    handlers.set(id, handler);
    return { dispose: () => handlers.delete(id) };
  });
  const api = startMonitoring(subscriptions);
  return {
    api,
    handlers,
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
  void session.handlers.get("waitingRoom.hello")!();
  expect(host.window.showInformationMessage).toHaveBeenCalledWith(
    "Hello from Waiting Room!",
  );
  session.dispose();
  expect(session.handlers.size).toBe(0);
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

it("silences this session without interfering with executions or replaying skipped events", async () => {
  const { api, handlers, dispose } = start();
  const disable = handlers.get("waitingRoom.disableSession")!;
  const enable = handlers.get("waitingRoom.enableSession")!;
  const hello = handlers.get("waitingRoom.hello")!;
  const active = { terminate: vi.fn() };
  const skippedTask = {},
    skippedShell = {};
  host.window.showInformationMessage.mockClear();
  try {
    taskStart.fire(active);
    const [before] = api.getRuns();
    await disable();
    await disable();
    expect(api.sessionEnabled).toBe(false);
    expect(host.commands.executeCommand).toHaveBeenLastCalledWith(
      "setContext",
      "waitingRoom.disabled",
      true,
    );
    expect(api.getRuns()).toEqual([before]);
    await hello();
    taskStart.fire(skippedTask);
    shellStart.fire(skippedShell);
    shellEnd.fire({}, 1);
    processEnd.fire(active, 0);
    expect(active.terminate).not.toHaveBeenCalled();
    expect(api.getRuns()).toMatchObject([
      { runId: before.runId, state: "done" },
    ]);
    await enable();
    await enable();
    expect(api.sessionEnabled).toBe(true);
    expect(host.commands.executeCommand).toHaveBeenLastCalledWith(
      "setContext",
      "waitingRoom.disabled",
      false,
    );
    processStart.fire(skippedTask);
    taskEnd.fire(skippedTask);
    shellEnd.fire(skippedShell, 0);
    expect(api.getRuns()).toHaveLength(1);
    expect(host.window.showInformationMessage).not.toHaveBeenCalled();
    shellStart.fire({});
    expect(api.getRuns()).toHaveLength(2);
    await hello();
    expect(host.window.showInformationMessage).toHaveBeenCalledOnce();
    await disable();
  } finally {
    dispose();
  }
  const next = start();
  expect(next.api.sessionEnabled).toBe(true);
  next.dispose();
});

it.each([
  ["psql private", false],
  ["cmd.exe", false],
  ["zsh", false],
  ["fish", false],
  ["vi private", false],
  ["npx vite", false],
  ["vite preview", false],
  ["npm test -- --watch", false],
  ["npm run build:watch", false],
  ["npm run private:watch", false],
  ["tsc --watch", false],
  ["npm run build", true],
  ["vite build", true],
  ["npx vite build", true],
  ["npm test -- --watch=false", true],
] as const)(
  "classifies %s before the 15-second policy check",
  (value, eligible) => {
    const { api, dispose } = start();
    try {
      shellStart.fire({ commandLine: { value } });
      const [run] = api.getRuns();
      expect(
        isEligibleForRecommendation(run, run.startedAt! + 15000, api),
      ).toBe(eligible);
      expect(JSON.stringify(run)).not.toContain("private");
    } finally {
      dispose();
    }
  },
);

it("keeps palette controls usable after rejected updates and rapid changes", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { api, handlers, dispose } = start();
  const disable = handlers.get("waitingRoom.disableSession")!;
  const enable = handlers.get("waitingRoom.enableSession")!;
  try {
    host.commands.executeCommand.mockRejectedValueOnce(new Error("private"));
    await disable();
    expect(api.sessionEnabled).toBe(true);
    await disable();
    host.commands.executeCommand.mockRejectedValueOnce(new Error("private"));
    await enable();
    expect(api.sessionEnabled).toBe(false);
    await Promise.all([enable(), disable(), enable()]);
    expect(api.sessionEnabled).toBe(true);
    expect(host.commands.executeCommand).toHaveBeenLastCalledWith(
      "setContext",
      "waitingRoom.disabled",
      false,
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("private");
  } finally {
    dispose();
    warn.mockRestore();
  }
});

it("still registers tasks if a partial terminal subscription throws on disposal", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const window = host.window as typeof host.window & {
    onDidStartTerminalShellExecution: typeof shellStart.subscribe;
    onDidEndTerminalShellExecution: typeof shellEnd.subscribe;
  };
  const fail = () => {
    throw new Error("private");
  };
  try {
    window.onDidStartTerminalShellExecution = () => ({ dispose: fail });
    window.onDidEndTerminalShellExecution = fail;
    const { api, dispose } = start();
    processEnd.fire({}, 0);
    expect(api.getRuns()).toMatchObject([{ source: "task", state: "done" }]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("private");
    dispose();
  } finally {
    window.onDidStartTerminalShellExecution = shellStart.subscribe;
    window.onDidEndTerminalShellExecution = shellEnd.subscribe;
    warn.mockRestore();
  }
});

it("keeps hook IPC closed for untrusted workspaces and disposed sessions", async () => {
  const { api, dispose } = start();
  try {
    host.workspace.isTrusted = false;
    expect(await api.hookDestination()).toBeUndefined();
    processEnd.fire({}, 0);
    expect(api.getRuns()).toMatchObject([{ source: "task", state: "done" }]);
  } finally {
    host.workspace.isTrusted = true;
    dispose();
  }
  expect(await api.hookDestination()).toBeUndefined();
});

it("routes agent events into the window run manager alongside IDE runs", async ({
  onTestFinished,
}) => {
  const { api, dispose } = start();
  onTestFinished(dispose);
  const target = await api.hookDestination();
  if (!target) throw new Error("Expected a hook destination");
  expect(await api.hookDestination()).toEqual(target);
  const event = {
    version: 1,
    source: "claude",
    state: "running",
    eventId: "e1",
    runId: "a",
    occurredAt: Date.now(),
  } as const;
  taskStart.fire({});
  await sendHookEvent(target, event);
  await sendHookEvent(target, {
    ...event,
    source: "codex",
    runId: "b",
    eventId: "e2",
  });
  await sendHookEvent(target, { ...event, state: "done" });
  await sendHookEvent(target, {
    ...event,
    eventId: "e3",
    state: "needs_you",
    attentionReason: "permission",
  });
  await sendHookEvent(target, {
    ...event,
    eventId: "e4",
    state: "running",
    occurredAt: event.occurredAt - 1,
  });
  expect(api.getRuns()).toMatchObject([
    { source: "task", state: "running" },
    { source: "claude", state: "needs_you", attentionReason: "permission" },
    { source: "codex", state: "running" },
  ]);
});

it("keeps concurrent agent events in the run manager for their IDE window", async ({
  onTestFinished,
}) => {
  const first = start();
  const second = start();
  onTestFinished(() => {
    first.dispose();
    second.dispose();
  });
  const firstTarget = await first.api.hookDestination();
  const secondTarget = await second.api.hookDestination();
  if (!firstTarget || !secondTarget)
    throw new Error("Expected a hook destination for each window");
  expect(firstTarget.path).not.toBe(secondTarget.path);
  const now = Date.now();
  const claude = {
    version: 1,
    source: "claude",
    state: "running",
    eventId: "claude-event",
    runId: "claude:opaque-run",
    occurredAt: now,
  } as const;
  const codex = {
    ...claude,
    source: "codex",
    eventId: "codex-event",
    runId: "codex:opaque-run",
  } as const;
  await Promise.all([
    sendHookEvent(firstTarget, claude),
    sendHookEvent(secondTarget, codex),
  ]);
  expect(first.api.getRuns()).toMatchObject([
    { source: "claude", runId: "claude:opaque-run" },
  ]);
  expect(second.api.getRuns()).toMatchObject([
    { source: "codex", runId: "codex:opaque-run" },
  ]);
});

it("silently closes tracked agent runs and ignores disabled runs across re-enable", async () => {
  const { api, handlers, dispose } = start();
  try {
    const target = await api.hookDestination();
    if (!target) throw new Error("Expected a hook destination");
    const active = {
      version: 1,
      source: "copilot",
      state: "running",
      eventId: "a1",
      runId: "active",
      occurredAt: Date.now(),
    } as const;
    await sendHookEvent(target, active);
    await handlers.get("waitingRoom.disableSession")!();
    const skipped = {
      ...active,
      runId: "skipped",
      eventId: "s1",
      occurredAt: Date.now(),
    };
    await sendHookEvent(target, skipped);
    await sendHookEvent(target, {
      ...active,
      eventId: "a2",
      state: "unknown",
      occurredAt: Date.now(),
    });
    expect(api.getRuns()).toMatchObject([
      { runId: "active", state: "unknown" },
    ]);
    await handlers.get("waitingRoom.enableSession")!();
    await sendHookEvent(target, skipped);
    await sendHookEvent(target, {
      ...skipped,
      eventId: "s2",
      state: "done",
      occurredAt: Date.now(),
    });
    await sendHookEvent(target, {
      ...active,
      eventId: "b1",
      runId: "new",
      occurredAt: Date.now(),
    });
    expect(api.getRuns().map((r) => r.runId)).toEqual(["active", "new"]);
  } finally {
    dispose();
  }
});

it("keeps terminal and task tracking available when IPC startup fails", async () => {
  const { api, dispose } = start();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const listen = vi
    .spyOn(Server.prototype, "listen")
    .mockImplementationOnce(() => {
      throw new Error("private");
    });
  try {
    expect(await api.hookDestination()).toBeUndefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      "Waiting Room: hook bridge unavailable.",
    );
    shellStart.fire({});
    processEnd.fire({}, 0);
    expect(api.getRuns()).toMatchObject([
      { source: "terminal", state: "running" },
      { source: "task", state: "done" },
    ]);
    expect(await api.hookDestination()).toBeDefined();
  } finally {
    listen.mockRestore();
    warn.mockRestore();
    dispose();
  }
});
