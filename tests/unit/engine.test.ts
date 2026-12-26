import { it, expect } from "vitest";
import {
  parseWaitingEvent,
  type WaitingEvent,
  RunManager,
  isEligibleForRecommendation,
  type Run,
  DurationEstimator,
  recommendActivities,
  createReturnContext,
  snapshotCore,
  restoreCore,
} from "../../src/core";

const start: WaitingEvent = {
  version: 1,
  eventId: "e1",
  runId: "a",
  source: "terminal",
  state: "running",
  occurredAt: 1000,
  workspaceId: "ws",
  key: "npm:test",
};

it("accepts a normalized event without inventing an exit code", () => {
  expect(parseWaitingEvent(start)).toEqual(start);
});
it.each([
  null,
  [],
  {},
  ...[
    { version: 2 },
    { eventId: "" },
    { runId: " " },
    { source: "shell" },
    { state: "stop" },
    { occurredAt: -1 },
    { occurredAt: Infinity },
    { workspaceId: 3 },
    { cwd: "x".repeat(4097) },
    { key: "npm test --token=secret" },
    { exitCode: 1.5 },
    { attentionReason: "idle" },
    { sourceSessionId: null },
    { prompt: "private" },
  ].map((fields) => ({ ...start, ...fields })),
])("rejects malformed or unsafe events %#", (value) => {
  expect(parseWaitingEvent(value)).toBeNull();
});
function event(
  eventId: string,
  state: WaitingEvent["state"],
  occurredAt: number,
  runId = "a",
): WaitingEvent {
  return { version: 1, eventId, state, occurredAt, runId, source: "terminal" };
}

it("tracks independent runs through attention, resume and completion", () => {
  const runs = new RunManager();
  runs.apply(start);
  runs.apply(event("b1", "running", 1100, "b"));
  runs.apply({ ...event("2", "needs_you", 1200), attentionReason: "approval" });
  expect(runs.getRun("a")).toMatchObject({
    state: "needs_you",
    attentionReason: "approval",
  });
  runs.apply(event("3", "running", 1300));
  expect(runs.getRun("a")?.attentionReason).toBeUndefined();
  runs.apply(event("4", "done", 1400));
  expect(runs.getRuns()).toMatchObject([
    {
      state: "done",
      startedAt: 1000,
      updatedAt: 1400,
      key: "npm:test",
      workspaceId: "ws",
    },
    { state: "running", runId: "b" },
  ]);
});
it.each(["done", "failed", "cancelled", "unknown"] as const)(
  "keeps %s final even without a start event",
  (state) => {
    const runs = new RunManager();
    runs.apply(event("end", state, 2000));
    runs.apply(start);
    runs.apply(event("late", "running", 3000));
    expect(runs.getRun("a")).toMatchObject({ state, startedAt: undefined });
  },
);
it("ignores replay, stale and conflicting events while accepting a simultaneous end", () => {
  const runs = new RunManager();
  runs.apply(start);
  runs.apply(event("wait", "needs_you", 2000));
  expect(runs.apply({ ...start, occurredAt: 3000 })).toBeUndefined();
  expect(runs.apply(event("old", "done", 1500))).toBeUndefined();
  expect(
    runs.apply({ ...event("wrong", "failed", 2500), source: "task" }),
  ).toBeUndefined();
  expect(
    runs.apply({ ...event("other", "done", 2500), workspaceId: "b" }),
  ).toBeUndefined();
  expect(runs.apply(event("end", "unknown", 2000))?.state).toBe("unknown");
});
it("expires only stale active runs at the supplied cutoff, once", () => {
  const runs = new RunManager();
  runs.apply(start);
  runs.apply(event("wait", "needs_you", 2000, "b"));
  runs.apply(event("end", "done", 1000, "c"));
  expect(runs.recoverStaleRuns(3000, 2000)).toMatchObject([
    { runId: "a", state: "unknown", updatedAt: 3000 },
  ]);
  expect(runs.recoverStaleRuns(3000, 2000)).toEqual([]);
  expect(runs.recoverStaleRuns(4000, 2000)).toMatchObject([
    { runId: "b", state: "unknown" },
  ]);
});
const active: Run = {
  runId: "a",
  workspaceId: "ws",
  source: "terminal",
  key: "npm:test",
  state: "running",
  startedAt: 1000,
  updatedAt: 1000,
};
const enabled = { sessionEnabled: true };
it("offers suggestions only for enabled, running executions after 15 seconds", () => {
  expect(isEligibleForRecommendation(active, 15999, enabled)).toBe(false);
  expect(isEligibleForRecommendation(active, 16000, enabled)).toBe(true);
  expect(
    isEligibleForRecommendation(active, 16000, { sessionEnabled: false }),
  ).toBe(false);
  for (const state of [
    "needs_you",
    "done",
    "cancelled",
    "failed",
    "unknown",
  ] as const) {
    expect(
      isEligibleForRecommendation({ ...active, state }, 16000, enabled),
    ).toBe(false);
  }
});
it.each([
  "bash",
  "pwsh",
  "SSH",
  "vim",
  "node",
  "python",
  "repl",
  "npm:run:dev",
  "test:watch",
  "vite",
  "task:server",
  "my:interactive",
])("excludes interactive, watcher and configured keys like %s", (key) => {
  expect(
    isEligibleForRecommendation({ ...active, key }, 16000, {
      ...enabled,
      ignoredKeys: ["my:interactive"],
    }),
  ).toBe(false);
});
const completed = (duration: number): Run => ({
  ...active,
  runId: `run-${duration}`,
  state: "done",
  updatedAt: 1000 + duration,
});
it("uses 60 seconds until three valid successes in the same workspace and key", () => {
  const estimator = new DurationEstimator();
  for (const duration of [20000, 10000, 0, -1, Infinity, NaN])
    estimator.recordObservation(completed(duration));
  for (const state of [
    "failed",
    "cancelled",
    "running",
    "needs_you",
    "unknown",
  ] as const)
    estimator.recordObservation({ ...completed(9000), state });
  estimator.recordObservation({ ...completed(7000), key: "other" });
  estimator.recordObservation({ ...completed(7000), workspaceId: "ws2" });
  expect(estimator.estimate("ws", "npm:test", 15000)).toEqual({
    totalMs: 60000,
    remainingMs: 45000,
  });
  estimator.recordObservation(completed(90000));
  expect(estimator.estimate("ws", "npm:test", 21000)).toEqual({
    totalMs: 20000,
    remainingMs: 0,
  });
  expect(estimator.estimate("ws", undefined, 0).totalMs).toBe(60000);
});
it("averages the central pair of the ten most recent valid observations", () => {
  const estimator = new DurationEstimator();
  for (const duration of [
    99000, 10000, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 0,
  ])
    estimator.recordObservation(completed(duration));
  expect(estimator.estimate("ws", "npm:test", 500)).toEqual({
    totalMs: 5500,
    remainingMs: 5000,
  });
});
const activities = [
  { id: "micro-break", category: "micro" },
  { id: "developer-trivia", category: "short" },
  { id: "intent-note", category: "short" },
  { id: "word-puzzle", category: "extended" },
  { id: "instagram", category: "extended" },
] as const;
const prefs = {
  ...enabled,
  enabledActivityIds: [
    "micro-break",
    "intent-note",
    "word-puzzle",
    "instagram",
  ],
};
it.each([
  [4999, []],
  [5000, ["micro-break"]],
  [19999, ["micro-break"]],
  [20000, ["intent-note"]],
  [59999, ["intent-note"]],
  [60000, ["word-puzzle"]],
  [181000, ["word-puzzle"]],
  [NaN, []],
] as const)(
  "suggests only eligible, enabled activities at %s ms",
  (remaining, expected) => {
    expect(recommendActivities(remaining, activities, prefs)).toEqual(expected);
    expect(
      recommendActivities(remaining, activities, {
        ...prefs,
        sessionEnabled: false,
      }),
    ).toEqual([]);
  },
);
it("exposes only available source actions and safe return identity", () => {
  const run = {
    ...completed(5000),
    runId: "a",
    cwd: "private",
    sourceSessionId: "s",
  };
  const context = {
    runId: "a",
    source: "terminal",
    workspaceId: "ws",
    state: "done",
  };
  expect(createReturnContext(run, [])).toEqual({ ...context, actions: [] });
  expect(createReturnContext(run, ["show-terminal", "show-task"])).toEqual({
    ...context,
    actions: ["show-terminal"],
  });
  expect(
    createReturnContext({ ...run, source: "codex", state: "needs_you" }, [
      "show-agent",
    ]).actions,
  ).toEqual(["show-agent"]);
});
it("round trips workspace history and recovers only interrupted runs as unknown", () => {
  const runs = new RunManager(),
    estimator = new DurationEstimator();
  runs.apply({ ...start, cwd: "private", sourceSessionId: "session" });
  runs.apply({ ...event("b", "done", 3000, "b"), workspaceId: "ws" });
  runs.apply({ ...event("c", "running", 4000, "c"), workspaceId: "elsewhere" });
  for (const duration of [10000, 20000, 30000])
    estimator.recordObservation(completed(duration));
  estimator.recordObservation({ ...completed(8000), workspaceId: "elsewhere" });
  const saved = JSON.parse(JSON.stringify(snapshotCore("ws", runs, estimator)));
  expect(saved).toEqual({
    version: 1,
    workspaceId: "ws",
    interrupted: [{ runId: "a", source: "terminal", updatedAt: 1000 }],
    closed: ["b"],
    history: [{ key: "npm:test", samples: [10000, 20000, 30000] }],
  });
  const restored = restoreCore("ws", saved);
  expect(restored.runs.getRuns()).toMatchObject([
    { state: "unknown", runId: "a", workspaceId: "ws" },
  ]);
  expect(restored.estimator.estimate("ws", "npm:test", 0).totalMs).toBe(20000);
});
const interrupted = [{ runId: "a", source: "task", updatedAt: 10 }];
const history = [{ key: "build", samples: [10, 20, 30] }];
it.each([
  null,
  {},
  ...[
    { version: 2 },
    { workspaceId: "another" },
    { history: null },
    { history: [{ key: "build", samples: [1, -1, 3] }] },
    { history: [{ key: "build", samples: Array(11).fill(5) }] },
    { history: [{ key: "unsafe arg", samples: [1] }] },
    { interrupted: [{ runId: "a", source: "bogus", updatedAt: 10 }] },
    { interrupted: [...interrupted, ...interrupted] },
    { interrupted: [{ ...interrupted[0], prompt: "secret" }] },
  ].map((change) => ({
    version: 1,
    workspaceId: "ws",
    interrupted,
    history,
    ...change,
  })),
])("discards incompatible or corrupt state atomically %#", (input) => {
  const restored = restoreCore("ws", input);
  expect(restored.runs.getRuns()).toEqual([]);
  expect(restored.estimator.estimate("ws", "build", 0).totalMs).toBe(60000);
});
it("does not fabricate an execution start when the first observed event is attention", () => {
  const runs = new RunManager();
  runs.apply(event("attention", "needs_you", 1000));
  runs.apply(event("resume", "running", 2000));
  expect(runs.getRun("a")?.startedAt).toBeUndefined();
});
it("excludes common normalized interactive and watch keys without suppressing builds", () => {
  for (const key of [
    "ssh:session",
    "vim:file",
    "npm:run:test:watch",
    "nodemon",
    "tsc:watch",
    "python:http.server",
  ]) {
    expect(
      isEligibleForRecommendation({ ...active, key }, 16000, enabled),
      key,
    ).toBe(false);
  }
  expect(
    isEligibleForRecommendation(
      { ...active, key: "vite:build" },
      16000,
      enabled,
    ),
  ).toBe(true);
});
it("rejects extra fields even when a required snapshot property is inherited", () => {
  const item = Object.assign(Object.create({ key: "build" }), {
    samples: [10, 20, 30],
    prompt: "private",
  });
  const restored = restoreCore("ws", {
    version: 1,
    workspaceId: "ws",
    interrupted,
    history: [item],
  });
  expect(restored.runs.getRuns()).toEqual([]);
});
it("excludes interactive database clients, language shells and preview servers", () => {
  for (const key of ["sqlite3", "psql", "irb", "jshell", "vite:preview"]) {
    expect(
      isEligibleForRecommendation({ ...active, key }, 16000, enabled),
      key,
    ).toBe(false);
  }
});
it("rejects implausible durations on input and restore without expiring live work", () => {
  const estimator = new DurationEstimator();
  estimator.recordObservation(completed(1_700_000_000_000));
  expect(snapshotCore("ws", new RunManager(), estimator).history).toEqual([]);
  const restored = restoreCore("ws", {
    version: 1,
    workspaceId: "ws",
    interrupted,
    history: [{ key: "build", samples: [10, 20, Number.MAX_SAFE_INTEGER] }],
  });
  expect(restored.runs.getRuns()).toEqual([]);
});
it("keeps completed and interrupted run IDs final across repeated reloads", () => {
  const runs = new RunManager();
  runs.apply(start);
  runs.apply({ ...event("end", "done", 2000), workspaceId: "ws" });
  runs.apply({ ...start, runId: "paused", eventId: "p" });
  const first = restoreCore(
    "ws",
    snapshotCore("ws", runs, new DurationEstimator()),
  );
  const second = restoreCore(
    "ws",
    snapshotCore("ws", first.runs, first.estimator),
  );
  expect(second.runs.apply(start)).toBeUndefined();
  expect(
    second.runs.apply({ ...start, runId: "paused", eventId: "p" }),
  ).toBeUndefined();
  expect(
    second.runs.apply({ ...start, runId: "fresh", eventId: "fresh" }),
  ).toMatchObject({ state: "running" });
});
it("records one accepted completion once even when handed a copied view", () => {
  const estimator = new DurationEstimator();
  const run = completed(20000);
  for (let i = 0; i < 3; i++) estimator.recordObservation({ ...run });
  expect(estimator.estimate("ws", "npm:test", 0).totalMs).toBe(60000);
});
it("rejects oversized snapshot sections before materializing entries", () => {
  const huge = Array.from({ length: 65537 }, (_, i) => ({
    key: "k" + i,
    samples: [10],
  }));
  const restored = restoreCore("ws", {
    version: 1,
    workspaceId: "ws",
    interrupted,
    history: huge,
  });
  expect(restored.runs.getRuns()).toEqual([]);
});
it("refuses to emit an oversized snapshot that cannot be restored", () => {
  const estimator = new DurationEstimator();
  for (let i = 0; i < 65537; i++)
    estimator.recordObservation({
      ...completed(1000),
      key: "k" + i,
      runId: String(i),
    });
  expect(() => snapshotCore("ws", new RunManager(), estimator)).toThrow(
    RangeError,
  );
});
it("keeps the most recently completed run protected when an older execution finishes last", () => {
  const runs = new RunManager();
  runs.apply(start);
  for (let i = 0; i < 4096; i++)
    runs.apply({
      ...event("f" + i, "done", 2000 + i, "r" + i),
      workspaceId: "ws",
    });
  runs.apply(event("last", "done", 8000));
  const saved = snapshotCore("ws", runs, new DurationEstimator());
  expect(saved.closed).toHaveLength(4096);
  expect(restoreCore("ws", saved).runs.apply(start)).toBeUndefined();
});
it("respects a case-insensitive custom ignore rule for an otherwise eligible key", () => {
  expect(isEligibleForRecommendation(active, 16000, enabled)).toBe(true);
  expect(
    isEligibleForRecommendation(active, 16000, {
      ...enabled,
      ignoredKeys: ["NPM:TEST"],
    }),
  ).toBe(false);
});

it("reconciles 10,000 overlapping executions with shuffled delays and repeated deliveries", () => {
  const runs = new RunManager();
  const events: WaitingEvent[] = [];
  for (let i = 0; i < 10000; i++) {
    const id = "r" + i;
    runs.apply({ ...start, runId: id, eventId: "s" + i });
    const end = event("e" + i, "done", 4000, id);
    events.push(
      event("w" + i, "needs_you", 2000, id),
      event("r" + i, "running", 3000, id),
      end,
      end,
    );
  }
  let seed = 42;
  for (let i = events.length - 1; i > 0; i--) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [events[i], events[j]] = [events[j], events[i]];
  }
  let completions = 0;
  for (const e of events) if (runs.apply(e)?.state === "done") completions++;
  expect(completions).toBe(10000);
  expect(runs.getRuns()).toHaveLength(10000);
  expect(
    runs.getRuns().every((r) => r.state === "done" && r.startedAt === 1000),
  ).toBe(true);
});

it("treats invalid recovery and elapsed times conservatively", () => {
  const runs = new RunManager();
  runs.apply(start);
  expect(runs.recoverStaleRuns(100000, 0)).toEqual([]);
  const estimator = new DurationEstimator();
  expect(estimator.estimate(undefined, undefined, NaN)).toEqual({
    totalMs: 60000,
    remainingMs: 60000,
  });
  expect(snapshotCore("ws", runs, estimator).history).toEqual([]);
});

it.each([
  { closed: ["a"] },
  { closed: ["b", "b"] },
  { closed: null },
  { closed: Array(4097).fill("x") },
  { interrupted: [null] },
  { history: [null] },
  { history: [{ key: "x", samples: [] }] },
  { history: [...history, ...history] },
  { prompt: "private" },
])("resets the entire workspace on invalid recovery data %#", (change) => {
  const restored = restoreCore("ws", {
    version: 1,
    workspaceId: "ws",
    interrupted,
    history,
    ...change,
  });
  expect(restored.runs.getRuns()).toEqual([]);
  expect(restored.estimator.estimate("ws", "build", 0).totalMs).toBe(60000);
});
it("blocks unsafe workspace identifiers from both recovery directions", () => {
  const workspaceId = "private workspace path";
  const restored = restoreCore(workspaceId, {
    version: 1,
    workspaceId,
    history,
    interrupted,
  });
  expect(restored.runs.getRuns()).toEqual([]);
  expect(() =>
    snapshotCore(workspaceId, restored.runs, restored.estimator),
  ).toThrow(TypeError);
});
it("keeps restored replay protection local to the saved workspace", () => {
  const { runs, estimator } = restoreCore("ws", {
    version: 1,
    workspaceId: "ws",
    interrupted: [],
    history: [],
    closed: ["private-id"],
  });
  expect(snapshotCore("elsewhere", runs, estimator).closed).toEqual([]);
  expect(snapshotCore("ws", runs, estimator).closed).toEqual(["private-id"]);
});
