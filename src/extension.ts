import * as vscode from "vscode";
import { SpikeWebviewPanel } from "./ui/webview/spike-panel";

export function activate(context: vscode.ExtensionContext): void {
  const spikePanel = new SpikeWebviewPanel(context);

  context.subscriptions.push(
    vscode.commands.registerCommand("waitingRoom.hello", () => {
      void vscode.window.showInformationMessage("Hello from Waiting Room!");
    }),
    vscode.commands.registerCommand("waitingRoom.spike.webview", () => {
      void spikePanel.show();
    }),
  );
}
