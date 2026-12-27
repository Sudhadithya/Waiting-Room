type Shell = { commandLine: { value: string }; cwd?: unknown };
type Start = {
  runId: number;
  source: "terminal" | "task";
  state: "running";
  key?: string;
  hasCwd?: boolean;
  processStarted?: boolean;
};

export function observe() {
  let next = 0;
  const active = new WeakMap<object, { start: Start; at: number }>();
  return {
    start(
      ...[source, execution, at]:
        ["terminal", Shell, number] | ["task", object, number]
    ) {
      const key =
        source === "terminal"
          ? (/^\s*(node|npm|git)(?:\s|$)/.exec(
              execution.commandLine.value,
            )?.[1] ?? "other")
          : undefined;
      const start: Start = {
        source,
        runId: ++next,
        state: "running",
        ...(source === "terminal"
          ? { key, hasCwd: !!execution.cwd }
          : { processStarted: false }),
      };
      active.set(execution, { start, at });
      return start;
    },
    process(execution: object) {
      const run = active.get(execution);
      if (run) run.start = { ...run.start, processStarted: true };
    },
    end(execution: object, exitCode: number | undefined, at: number) {
      const run = active.get(execution);
      if (!run) return;
      active.delete(execution);
      return {
        ...run.start,
        exitCode,
        state:
          exitCode === undefined
            ? "unknown"
            : exitCode === 0
              ? "done"
              : "failed",
        durationMs: at - run.at,
      };
    },
  };
}
