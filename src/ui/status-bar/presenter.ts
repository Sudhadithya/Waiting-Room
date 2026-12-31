import * as vscode from "vscode";
import type { Run } from "../../core";
import { createStatusBarModel } from "./model";

export class WaitingRoomStatusBar implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Left,
      50,
    );
    this.item.command = "waitingRoom.openSidebar";
    this.item.name = "Waiting Room";
    this.refresh([], true);
    this.item.show();
  }

  refresh(runs: readonly Run[], sessionEnabled: boolean): void {
    const model = createStatusBarModel(runs, sessionEnabled);
    this.item.text = model.text;
    this.item.tooltip = model.tooltip;
  }

  dispose(): void {
    this.item.dispose();
  }
}
