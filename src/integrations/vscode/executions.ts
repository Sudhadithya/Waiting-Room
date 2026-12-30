import { randomUUID } from "node:crypto";
import { parseWaitingEvent, type RunManager } from "../../core";

export type Session = { readonly sessionEnabled: boolean };

// Keep identity after the first end so late starts and duplicate ends stay inert.
// Weak keys let the host release executions without retaining command details.
export function lifecycle(
  source: "terminal" | "task",
  runs: RunManager,
  session: Session,
) {
  const ids = new WeakMap<object, string | null>();
  function record(
    execution: object,
    finished: boolean,
    code?: number,
    key?: string,
  ) {
    if (!execution || typeof execution !== "object") return;
    const previous = ids.get(execution);
    if (previous === null || (!finished && previous !== undefined)) return;
    // Remember skipped identities so a later process start or end cannot
    // resurrect them after re-enabling. Already tracked runs can still close.
    if (previous === undefined && !session.sessionEnabled) {
      ids.set(execution, null);
      return;
    }
    const runId = previous ?? randomUUID();
    const exitCode = Number.isSafeInteger(code) ? code : undefined;
    const state = !finished
      ? "running"
      : exitCode === undefined
        ? "unknown"
        : exitCode === 0
          ? "done"
          : "failed";
    const event = parseWaitingEvent({
      version: 1,
      source,
      runId,
      eventId: randomUUID(),
      occurredAt: Date.now(),
      state,
      ...(key && { key }),
      ...(exitCode !== undefined && { exitCode }),
    });
    if (event && runs.apply(event)) ids.set(execution, finished ? null : runId);
  }
  return {
    start: (execution: object, key?: string) =>
      record(execution, false, undefined, key),
    end: (execution: object, code?: number) => record(execution, true, code),
  };
}
