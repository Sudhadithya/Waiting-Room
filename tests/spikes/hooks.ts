import { createHash } from "node:crypto";

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[\w.-]{1,128}$/.test(value);
}

function fingerprint(id: string) {
  return createHash("sha256").update(id).digest("hex");
}

export function copilotCapability(
  trusted: boolean,
  useHooks: boolean | undefined,
) {
  return trusted && useHooks === true ? "unverified" : "unavailable";
}

type Agent = "claude" | "copilot" | "codex";
type Signal = {
  source: Agent;
  event: string;
  session: string;
  turn?: string;
  state: "running" | "unknown" | "needs_you" | "failed";
};
export function readHook(
  source: Agent,
  raw: string,
  configuredEvent?: string,
): Signal | undefined {
  if (Buffer.byteLength(raw) > 65536) return;
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return;
  }
  if (
    !input ||
    typeof input !== "object" ||
    (input.version !== undefined && input.version !== 1)
  )
    return;
  if (source === "copilot" && configuredEvent !== undefined) {
    if (!validId(input.sessionId) || !Number.isSafeInteger(input.timestamp))
      return;
    const session = fingerprint(input.sessionId);
    if (configuredEvent === "userPromptSubmitted")
      return { source, event: configuredEvent, session, state: "running" };
    if (configuredEvent === "agentStop")
      return { source, event: configuredEvent, session, state: "unknown" };
    return;
  }
  if (!validId(input.session_id)) return;
  const event = input.hook_event_name;
  const session = fingerprint(input.session_id);
  if (source === "codex" && !validId(input.turn_id)) return;
  const turn =
    source === "codex" ? fingerprint(session + ":" + input.turn_id) : undefined;
  const signal = { source, event, session, turn };
  switch (event) {
    case "UserPromptSubmit":
      return { ...signal, state: "running" };
    case "Notification":
      if (
        source === "claude" &&
        input.notification_type === "permission_prompt"
      )
        return { ...signal, state: "needs_you" };
      return;
    case "PermissionRequest":
      if (source !== "copilot") return { ...signal, state: "needs_you" };
      return;
    case "Stop":
      return { ...signal, state: "unknown" };
    case "StopFailure":
      if (source === "claude") return { ...signal, state: "failed" };
      return;
  }
}
