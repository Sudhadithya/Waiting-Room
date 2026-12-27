import { isId, isTime, isRecord } from "./events";
import type { Run } from "./runs";

// A year is a sanity limit for history, never a timeout for live work.
const maxSampleMs = 365 * 24 * 60 * 60 * 1000;
function validSample(value: unknown) {
  return isTime(value) && value > 0 && value <= maxSampleMs;
}

type Sample = { runId?: string; duration: number };
export class DurationEstimator {
  private readonly history = new Map<string, Map<string, Sample[]>>();

  snapshot(workspaceId: string) {
    return Array.from(
      this.history.get(workspaceId) ?? [],
      ([key, samples]) => ({
        key,
        samples: samples.map((sample) => sample.duration),
      }),
    );
  }

  static restore(workspaceId: string, history: unknown) {
    if (!isId(workspaceId) || !Array.isArray(history)) return;
    const estimator = new DurationEstimator();
    const workspace = new Map<string, Sample[]>();
    for (const item of history) {
      if (!isRecord(item) || Object.keys(item).length !== 2) return;
      const { key, samples } = item;
      if (
        !isId(key) ||
        key === "other" ||
        workspace.has(key) ||
        !Array.isArray(samples) ||
        !samples.length ||
        samples.length > 10
      )
        return;
      for (const sample of samples) if (!validSample(sample)) return;
      workspace.set(
        key,
        samples.map((duration) => ({ duration })),
      );
    }
    estimator.history.set(workspaceId, workspace);
    return estimator;
  }

  recordObservation(run: Run) {
    const { workspaceId, key, startedAt, updatedAt } = run;
    if (
      run.state !== "done" ||
      !isId(workspaceId) ||
      !isId(key) ||
      key === "other" ||
      !isTime(startedAt) ||
      !isTime(updatedAt) ||
      !validSample(updatedAt - startedAt)
    )
      return;
    const workspace =
      this.history.get(workspaceId) ?? new Map<string, Sample[]>();
    const samples = workspace.get(key) ?? [];
    if (samples.some((sample) => sample.runId === run.runId)) return;
    samples.push({ runId: run.runId, duration: updatedAt - startedAt });
    workspace.set(key, samples.slice(-10));
    this.history.set(workspaceId, workspace);
  }

  estimate(
    workspaceId: string | undefined,
    key: string | undefined,
    elapsedMs: number,
  ) {
    const samples = this.history.get(workspaceId ?? "")?.get(key ?? "") ?? [];
    const sorted = samples
      .map((sample) => sample.duration)
      .sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const totalMs =
      sorted.length < 3
        ? 60000
        : sorted.length % 2
          ? sorted[mid]
          : (sorted[mid - 1] + sorted[mid]) / 2;
    return {
      totalMs,
      remainingMs: Math.max(0, totalMs - (isTime(elapsedMs) ? elapsedMs : 0)),
    };
  }
}
