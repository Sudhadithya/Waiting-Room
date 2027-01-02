import type { HookDestination } from "../bridge";
import { forwardTurnHook } from "../turn-hook";

function stateFor(name: unknown, notification: unknown) {
  switch (name) {
    case "UserPromptSubmit":
      return "running";
    case "PermissionRequest":
      return "needs_you";
    case "Notification":
      return notification === "permission_prompt" ? "needs_you" : undefined;
    case "Stop":
      return "unknown";
    case "StopFailure":
      return "failed";
  }
}

export function forwardClaudeHook(destination: HookDestination, raw: Buffer) {
  return forwardTurnHook("claude", "prompt_id", stateFor, destination, raw);
}
