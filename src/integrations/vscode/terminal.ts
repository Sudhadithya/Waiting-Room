import * as vscode from "vscode";
import {
  isInteractiveExecutable,
  isWatcherKey,
  type RunManager,
} from "../../core";
import { lifecycle, type Session } from "./executions";

function commandKey(value: unknown) {
  if (typeof value !== "string") return;
  // Only emit fixed categories or allowlisted words. Never retain script
  // names, paths or the arguments used to detect watch mode.
  if (/(?:^|\s)--watch(?:all)?(?=\s|$|=true\b)/i.test(value)) return "watch";
  const [exe, first, second] = value.trimStart().toLowerCase().split(/\s+/, 3);
  if (exe === "npm") {
    const script = first === "run" ? second : first;
    if (!script) return;
    if (/^(test|build|lint|dev|watch|start|serve|typecheck)$/.test(script))
      return first === "run" ? `npm:run:${script}` : `npm:${script}`;
    if (isWatcherKey(script)) return "watch";
  }
  const program = exe === "npx" ? first : exe;
  if (!program) return;
  if (/^vite(?:\.exe)?$/.test(program)) {
    const action = exe === "npx" ? second : first;
    if (action === "build" || action === "preview") return `vite:${action}`;
  }
  return isInteractiveExecutable(program) ? program : undefined;
}

export function terminal(
  subscriptions: vscode.Disposable[],
  runs: RunManager,
  session: Session,
) {
  const observer = lifecycle("terminal", runs, session);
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
