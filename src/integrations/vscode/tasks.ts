import * as vscode from "vscode";
import type { RunManager } from "../../core";
import { lifecycle, type Session } from "./executions";

export function tasks(
  subscriptions: vscode.Disposable[],
  runs: RunManager,
  session: Session,
) {
  const observer = lifecycle("task", runs, session);
  const start = ({ execution }: vscode.TaskStartEvent) =>
    observer.start(execution);
  subscriptions.push(vscode.tasks.onDidStartTask(start));
  subscriptions.push(vscode.tasks.onDidStartTaskProcess(start));
  subscriptions.push(
    vscode.tasks.onDidEndTaskProcess(({ execution, exitCode }) =>
      observer.end(execution, exitCode),
    ),
  );
  subscriptions.push(
    vscode.tasks.onDidEndTask(({ execution }) => observer.end(execution)),
  );
}
