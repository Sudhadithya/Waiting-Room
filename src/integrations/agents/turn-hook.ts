import { createHash, randomUUID } from "node:crypto";
import { sendHookEvent, type HookDestination } from "./bridge";

export const maxInputBytes = 65536;
function validId(id: unknown) {
  return typeof id === "string" && /^[\w.-]{1,128}$/.test(id);
}

export async function forwardTurnHook(
  source: "claude" | "codex",
  idField: "prompt_id" | "turn_id",
  mapState: (
    name: unknown,
    notification: unknown,
  ) => "running" | "needs_you" | "unknown" | "failed" | "cancelled" | undefined,
  destination: HookDestination,
  raw: Buffer,
) {
  if (raw.length > maxInputBytes) return false;
  let input;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  } catch {
    return false;
  }
  if (
    !input ||
    (input.version !== undefined && input.version !== 1) ||
    input.agent_id !== undefined ||
    !validId(input.session_id) ||
    !validId(input[idField])
  )
    return false;
  const state = mapState(input.hook_event_name, input.notification_type);
  if (!state) return false;
  const runId =
    source +
    ":" +
    createHash("sha256")
      .update(JSON.stringify([input.session_id, input[idField]]))
      .digest("hex");
  return sendHookEvent(destination, {
    version: 1,
    source,
    runId,
    eventId: source + ":" + randomUUID(),
    state,
    ...(state === "needs_you" && { attentionReason: "permission" }),
    occurredAt: Date.now(),
  });
}
