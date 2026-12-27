import { isTime, isId, isSource, isRecord, type WaitingEvent } from "./events";

export type Run = Readonly<
  Pick<
    WaitingEvent,
    | "runId"
    | "state"
    | "source"
    | "key"
    | "workspaceId"
    | "attentionReason"
    | "exitCode"
  > & { startedAt?: number; updatedAt: number }
>;

function isActive(run: Run) {
  return run.state === "running" || run.state === "needs_you";
}

const replayLimit = 4096;

export class RunManager {
  private readonly runs = new Map<string, Run>();
  private readonly seen = new Set<string>();

  private readonly retired = new Map<string, string>();

  snapshot(workspaceId: string) {
    const closed = [];
    const completed: Run[] = [];
    const interrupted = [];
    for (const [id, workspace] of this.retired) {
      if (workspace === workspaceId) closed.push(id);
    }
    for (const run of this.runs.values()) {
      if (run.workspaceId !== workspaceId) continue;
      const { runId, source, updatedAt } = run;
      if (isActive(run)) interrupted.push({ runId, source, updatedAt });
      else completed.push(run);
    }
    completed.sort((a, b) => a.updatedAt - b.updatedAt);
    for (const run of completed.slice(-replayLimit)) closed.push(run.runId);
    return { interrupted, closed: closed.slice(-replayLimit) };
  }

  static restore(
    workspaceId: string,
    interrupted: unknown,
    closed: unknown = [],
  ) {
    if (!isId(workspaceId) || !Array.isArray(interrupted)) return;
    if (!Array.isArray(closed) || closed.length > replayLimit) return;
    const manager = new RunManager();
    for (const id of closed) {
      if (!isId(id) || manager.retired.has(id)) return;
      manager.retired.set(id, workspaceId);
    }
    for (const item of interrupted) {
      if (!isRecord(item) || Object.keys(item).length !== 3) return;
      const { runId, source, updatedAt } = item;
      if (
        !isId(runId) ||
        !isSource(source) ||
        !isTime(updatedAt) ||
        manager.runs.has(runId) ||
        manager.retired.has(runId)
      )
        return;
      manager.runs.set(
        runId,
        Object.freeze({
          workspaceId,
          runId,
          source,
          updatedAt,
          state: "unknown",
        }),
      );
    }
    return manager;
  }

  getRun(id: string) {
    return this.runs.get(id);
  }

  recoverStaleRuns(now: number, staleAfterMs: number): Run[] {
    const recovered: Run[] = [];
    if (!isTime(now) || !isTime(staleAfterMs) || !staleAfterMs)
      return recovered;
    for (const run of this.runs.values()) {
      if (isActive(run) && now - run.updatedAt >= staleAfterMs) {
        const expired = Object.freeze({
          ...run,
          state: "unknown" as const,
          attentionReason: undefined,
          updatedAt: now,
        });
        this.runs.set(run.runId, expired);
        recovered.push(expired);
      }
    }
    return recovered;
  }
  getRuns() {
    return [...this.runs.values()];
  }

  apply(event: WaitingEvent): Run | undefined {
    const { runId, state, source, occurredAt } = event;
    const last = this.getRun(runId);
    if (this.seen.has(event.eventId) || this.retired.has(runId))
      return undefined;
    if (
      last &&
      (!isActive(last) ||
        last.updatedAt > occurredAt ||
        last.source !== source ||
        (last.workspaceId &&
          event.workspaceId &&
          last.workspaceId !== event.workspaceId))
    )
      return undefined;
    this.seen.add(event.eventId);
    const run = Object.freeze({
      runId,
      state,
      source,
      updatedAt: occurredAt,
      startedAt: last
        ? last.startedAt
        : state === "running"
          ? occurredAt
          : undefined,
      key: last?.key ?? event.key,
      workspaceId: last?.workspaceId ?? event.workspaceId,
      attentionReason:
        state === "needs_you" ? event.attentionReason : undefined,
      exitCode: event.exitCode,
    });
    this.runs.set(runId, run);
    return run;
  }
}
