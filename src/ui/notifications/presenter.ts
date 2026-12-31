import * as vscode from "vscode";
import type { Run } from "../../core";
import {
  createNotificationIntents,
  type NotificationAction,
  type NotificationIntent,
} from "./intents";

const ACTION_LABELS: Record<NotificationAction, string> = {
  open_waiting_room: "Open Waiting Room",
  "show-terminal": "Show Terminal",
  "show-task": "Show Tasks",
  "show-agent": "Show Agent",
};

export class WaitingRoomNotifications {
  private readonly delivered = new Set<string>();

  async refresh(runs: readonly Run[], sessionEnabled: boolean): Promise<void> {
    if (!sessionEnabled) {
      for (const intent of createNotificationIntents(
        runs,
        true,
        this.delivered,
      )) {
        this.delivered.add(intent.id);
      }
      return;
    }

    const intents = createNotificationIntents(
      runs,
      sessionEnabled,
      this.delivered,
    );
    for (const intent of intents) {
      this.delivered.add(intent.id);
      try {
        await this.present(intent);
      } catch {
        console.warn("Waiting Room: notification unavailable.");
      }
    }
  }

  private async present(intent: NotificationIntent): Promise<void> {
    const labels = intent.actions.map((action) => ACTION_LABELS[action]);
    const choice = await showNativeNotification(intent, labels);
    const action = intent.actions.find(
      (candidate) => ACTION_LABELS[candidate] === choice,
    );
    if (!action) {
      return;
    }
    await routeNotificationAction(action);
  }
}

async function showNativeNotification(
  intent: NotificationIntent,
  labels: string[],
): Promise<string | undefined> {
  if (intent.kind === "failed") {
    return vscode.window.showErrorMessage(intent.message, ...labels);
  }
  if (intent.kind === "needs_you" || intent.kind === "unknown") {
    return vscode.window.showWarningMessage(intent.message, ...labels);
  }
  return vscode.window.showInformationMessage(intent.message, ...labels);
}

async function routeNotificationAction(
  action: NotificationAction,
): Promise<void> {
  if (action === "open_waiting_room") {
    await vscode.commands.executeCommand("waitingRoom.openSidebar");
    return;
  }
  if (action === "show-terminal") {
    await vscode.commands.executeCommand("workbench.action.terminal.focus");
    return;
  }
  if (action === "show-task") {
    await vscode.commands.executeCommand("workbench.action.tasks.showLog");
  }
}
