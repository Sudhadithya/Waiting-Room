import * as vscode from "vscode";
import type { RunManager, WaitingEvent } from "../../core";
import { openHookBridge } from "../agents/bridge";

export function agentHooks(runs: RunManager, enabled: () => boolean) {
  const skipped = new Set<string>();
  let disposed = false;
  let opening: ReturnType<typeof openHookBridge> | undefined;

  function receive(event: WaitingEvent) {
    if (disposed || skipped.has(event.runId)) return;
    if (!enabled()) {
      // Only previously tracked runs may finish while disabled.
      if (!runs.getRun(event.runId)) {
        if (skipped.size === 4096)
          skipped.delete(skipped.values().next().value!);
        skipped.add(event.runId);
        return;
      }
      if (event.state === "running" || event.state === "needs_you") return;
    }
    runs.apply(event);
  }

  return {
    async destination() {
      if (disposed || !vscode.workspace.isTrusted) return;
      opening ??= openHookBridge(receive);
      try {
        const bridge = await opening;
        if (!disposed) return bridge.destination;
      } catch {
        opening = undefined;
        console.warn("Waiting Room: hook bridge unavailable.");
      }
    },
    dispose() {
      disposed = true;
      void opening?.then(
        (bridge) => bridge.dispose(),
        () => {},
      );
    },
  };
}
