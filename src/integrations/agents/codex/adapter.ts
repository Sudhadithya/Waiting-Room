import type { HookDestination } from "../bridge";
import { forwardTurnHook } from "../turn-hook";
function stateFor(name: unknown) {
  switch (name) {
    case "UserPromptSubmit":
      return "running";
    case "PermissionRequest":
      return "needs_you";
    case "Interrupt":
      return "cancelled";
    case "Stop":
      return "unknown";
  }
}
export function forwardCodexHook(destination: HookDestination, raw: Buffer) {
  return forwardTurnHook("codex", "turn_id", stateFor, destination, raw);
}
