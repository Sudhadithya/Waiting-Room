import { isId, isRecord } from "./events";
import { RunManager } from "./runs";
import { DurationEstimator } from "./estimator";

const maxEntries = 65_536;

export function snapshotCore(
  workspaceId: string,
  runs: RunManager,
  estimator: DurationEstimator,
) {
  if (!isId(workspaceId))
    throw new TypeError("Expected an opaque workspace ID");
  const recovery = runs.snapshot(workspaceId);
  const history = estimator.snapshot(workspaceId);
  if (history.length > maxEntries || recovery.interrupted.length > maxEntries)
    throw new RangeError("Workspace snapshot exceeds the recovery limit");
  return { version: 1 as const, workspaceId, ...recovery, history };
}

export function restoreCore(workspaceId: string, input: unknown) {
  if (
    isRecord(input) &&
    input.version === 1 &&
    input.workspaceId === workspaceId &&
    Array.isArray(input.interrupted) &&
    input.interrupted.length <= maxEntries &&
    Array.isArray(input.history) &&
    input.history.length <= maxEntries &&
    Object.keys(input).every((key) =>
      ["version", "workspaceId", "interrupted", "history", "closed"].includes(
        key,
      ),
    )
  ) {
    const runs = RunManager.restore(
      workspaceId,
      input.interrupted,
      input.closed,
    );
    const estimator = DurationEstimator.restore(workspaceId, input.history);
    if (runs && estimator) return { runs, estimator };
  }
  return { runs: new RunManager(), estimator: new DurationEstimator() };
}
