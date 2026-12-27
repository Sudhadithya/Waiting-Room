const sources = ["terminal", "task", "claude", "copilot", "codex"] as const;

export function isSource(value: unknown): value is RunSource {
  return sources.some((s) => s === value);
}
const states = [
  "running",
  "needs_you",
  "done",
  "failed",
  "cancelled",
  "unknown",
] as const;
const reasons = ["permission", "input", "approval", "unknown"] as const;

export type RunSource = (typeof sources)[number];

export type RunState = (typeof states)[number];

export interface WaitingEvent {
  version: 1;
  eventId: string;
  runId: string;
  source: RunSource;
  state: RunState;
  occurredAt: number;
  workspaceId?: string;
  cwd?: string;
  key?: string;
  exitCode?: number;
  attentionReason?: (typeof reasons)[number];
  sourceSessionId?: string;
}

export function parseWaitingEvent(input: unknown): WaitingEvent | null {
  if (!isRecord(input)) return null;
  const event = { ...input };
  return isWaitingEvent(event) ? event : null;
}

function isWaitingEvent(
  e: Record<string, unknown>,
): e is WaitingEvent & Record<string, unknown> {
  if (
    Object.keys(e).some((k) => !fields.includes(k as keyof WaitingEvent)) ||
    e.version !== 1 ||
    !isId(e.eventId) ||
    !isId(e.runId) ||
    !isSource(e.source) ||
    !states.some((s) => s === e.state) ||
    !isTime(e.occurredAt) ||
    (e.workspaceId !== undefined && !isId(e.workspaceId)) ||
    (e.sourceSessionId !== undefined && !isId(e.sourceSessionId)) ||
    (e.key !== undefined && !isId(e.key)) ||
    (e.cwd !== undefined &&
      (typeof e.cwd !== "string" ||
        !e.cwd.trim() ||
        e.cwd.length > 4096 ||
        e.cwd.includes("\0"))) ||
    (e.exitCode !== undefined && !Number.isSafeInteger(e.exitCode)) ||
    (e.attentionReason !== undefined &&
      !reasons.some((r) => r === e.attentionReason))
  )
    return false;
  return true;
}
const fields: (keyof WaitingEvent)[] = [
  "version",
  "eventId",
  "runId",
  "source",
  "state",
  "occurredAt",
  "workspaceId",
  "cwd",
  "key",
  "exitCode",
  "attentionReason",
  "sourceSessionId",
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}

export function isTime(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,255}$/.test(value)
  );
}
