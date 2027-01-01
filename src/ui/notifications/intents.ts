import {
  createReturnContext,
  type ReturnAction,
  type Run,
  type RunState,
} from "../../core";

export type NotificationKind =
  "done" | "failed" | "cancelled" | "unknown" | "needs_you";

export interface NotificationIntent {
  id: string;
  runId: string;
  kind: NotificationKind;
  source: Run["source"];
  message: string;
  actions: readonly NotificationAction[];
}

export type NotificationAction = "open_waiting_room" | ReturnAction;

const NOTIFY_STATES = new Set<RunState>([
  "done",
  "failed",
  "cancelled",
  "unknown",
  "needs_you",
]);

export function createNotificationIntents(
  runs: readonly Run[],
  sessionEnabled: boolean,
  delivered: ReadonlySet<string>,
): NotificationIntent[] {
  if (!sessionEnabled) {
    return [];
  }

  const intents: NotificationIntent[] = [];
  for (const run of runs) {
    if (!NOTIFY_STATES.has(run.state)) {
      continue;
    }
    const id = `${run.runId}:${run.state}`;
    if (delivered.has(id)) {
      continue;
    }
    intents.push({
      id,
      runId: run.runId,
      kind: run.state as NotificationKind,
      source: run.source,
      message: notificationMessage(run),
      actions: notificationActions(run),
    });
  }
  return intents;
}

function notificationMessage(run: Run): string {
  const label = run.key ? `${run.source} · ${run.key}` : run.source;
  switch (run.state) {
    case "done":
      return `${label} finished. Your activity can continue.`;
    case "failed":
      return `${label} failed. Your activity can continue.`;
    case "cancelled":
      return `${label} was cancelled. Your activity can continue.`;
    case "unknown":
      return `${label} ended with an unknown result. Your activity can continue.`;
    case "needs_you":
      return `${label} needs you. Waiting Room will not switch focus for you.`;
    default:
      return `${label} updated.`;
  }
}

function notificationActions(run: Run): NotificationAction[] {
  const context = createReturnContext(run, ["show-terminal", "show-task"]);
  return ["open_waiting_room", ...context.actions];
}
