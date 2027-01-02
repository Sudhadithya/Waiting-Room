import * as vscode from "vscode";
import type { HookDestination } from "../agents/bridge";
import {
  copilotAdapter,
  type CopilotHookName,
} from "../agents/copilot/adapter";

export type { CopilotHookName } from "../agents/copilot/adapter";

export interface WaitingRoomApi {
  forwardCopilotHook(name: CopilotHookName, raw: Buffer): Promise<boolean>;
}

export function copilotHooks(
  destination: () => Promise<HookDestination | undefined>,
) {
  const adapter = copilotAdapter();
  let received = false;
  async function status() {
    try {
      if (!vscode.workspace.isTrusted || vscode.env.remoteName)
        return "unavailable";
      if (received) return "received";
      if (vscode.workspace.getConfiguration("chat").get("useHooks") !== true)
        return "unavailable";
      const commands = await vscode.commands.getCommands(true);
      if (commands.includes("workbench.action.chat.configure.hooks"))
        return received ? "received" : "unverified";
    } catch {
      // Missing host APIs and policy restrictions are a normal preview fallback.
    }
    return "unavailable";
  }
  return {
    status,
    async forward(name: CopilotHookName, raw: Buffer) {
      if ((await status()) === "unavailable") return false;
      return forwardReceived(name, raw);
    },
    forwardReceived,
  };

  async function forwardReceived(name: CopilotHookName, raw: Buffer) {
    const target = await destination();
    if (!target) return false;
    const delivered = await adapter(target, name, raw);
    if (delivered) received = true;
    return delivered;
  }
}
