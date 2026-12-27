import * as vscode from "vscode";
import type { RunManager } from "../../core";
import { lifecycle } from "./executions";

function commandKey(value: unknown) {
  if (typeof value !== "string") return;
  const match =
    /^\s*(npm(?:\s+run)?\s+(?:test|build|lint|dev|watch|start|serve|typecheck)|node|python3?|ssh|vim|nvim|nano|bash|pwsh|powershell|vite)(?=\s|$)/i.exec(
      value,
    );
  return match?.[1].toLowerCase().replace(/\s+/g, ":");
}

export function terminal(subscriptions: vscode.Disposable[], runs: RunManager) {
  const observer = lifecycle("terminal", runs);
  // A task terminal can emit a synthetic low-confidence shell execution.
  // Decide once, as command-line confidence can change before the end.
  const accepted = new WeakMap<vscode.TerminalShellExecution, boolean>();
  function track(execution: vscode.TerminalShellExecution) {
    if (!execution || typeof execution !== "object") return false;
    const known = accepted.get(execution);
    if (known !== undefined) return known;
    const include =
      execution.commandLine?.confidence !==
      vscode.TerminalShellExecutionCommandLineConfidence.Low;
    accepted.set(execution, include);
    return include;
  }
  subscriptions.push(
    vscode.window.onDidStartTerminalShellExecution(({ execution }) => {
      if (track(execution))
        observer.start(execution, commandKey(execution.commandLine?.value));
    }),
  );
  subscriptions.push(
    vscode.window.onDidEndTerminalShellExecution(({ execution, exitCode }) => {
      if (track(execution)) observer.end(execution, exitCode);
    }),
  );
}
