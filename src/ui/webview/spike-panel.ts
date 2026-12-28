import { randomBytes } from "node:crypto";
import * as vscode from "vscode";
import {
  resetSpikeState,
  readSpikeState,
  writeSpikeState,
  type SpikeStateRestore,
} from "../../persistence/spike-sample-state";
import { validateSpikeWebviewMessage } from "./spike-messages";

const VIEW_TYPE = "waitingRoom.spike.webview";

export class SpikeWebviewPanel {
  private panel: vscode.WebviewPanel | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {}

  async show(): Promise<void> {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Beside, true);
      await this.postState(await readSpikeState(this.context.workspaceState));
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      VIEW_TYPE,
      "Waiting Room Spike",
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [],
      },
    );

    this.panel = panel;
    panel.onDidDispose(() => {
      this.panel = undefined;
    });
    panel.webview.onDidReceiveMessage((message: unknown) => {
      void this.handleMessage(message).catch(() => {
        console.warn("Waiting Room: webview message could not be processed.");
      });
    });
    panel.webview.html = renderSpikeHtml(panel.webview);
    await this.postState(await readSpikeState(this.context.workspaceState));
  }

  private async handleMessage(message: unknown): Promise<void> {
    const validation = validateSpikeWebviewMessage(message);
    if (!validation.ok) {
      await this.post({
        type: "error",
        error: validation.error,
      });
      return;
    }

    switch (validation.intent.type) {
      case "ready":
        await this.postState(await readSpikeState(this.context.workspaceState));
        return;
      case "save_note": {
        const state = await writeSpikeState(
          this.context.workspaceState,
          validation.intent.payload.note,
        );
        await this.postState({ state, source: "stored" });
        return;
      }
      case "reset": {
        const state = await resetSpikeState(this.context.workspaceState);
        await this.postState({ state, source: "stored" });
        return;
      }
    }
  }

  private async postState(restore: SpikeStateRestore): Promise<void> {
    await this.post({
      type: "state",
      restore,
    });
  }

  private async post(message: unknown): Promise<void> {
    await this.panel?.webview.postMessage(message);
  }
}

function renderSpikeHtml(webview: vscode.Webview): string {
  const nonce = randomBytes(16).toString("base64");
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"
    />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Waiting Room Spike</title>
    <style>
      body {
        font-family: var(--vscode-font-family);
        color: var(--vscode-foreground);
        background: var(--vscode-editor-background);
        padding: 16px;
      }
      label, p { display: block; margin: 0 0 8px; }
      textarea {
        width: 100%;
        min-height: 96px;
        margin-bottom: 12px;
        color: var(--vscode-input-foreground);
        background: var(--vscode-input-background);
        border: 1px solid var(--vscode-input-border, transparent);
      }
      button { margin-right: 8px; }
      .error { color: var(--vscode-errorForeground); }
    </style>
  </head>
  <body>
    <h1>Webview persistence spike</h1>
    <p id="status">Waiting for host state…</p>
    <label for="note">Sample note</label>
    <textarea id="note" maxlength="280"></textarea>
    <button id="save" type="button">Save note</button>
    <button id="reset" type="button">Reset</button>
    <p id="error" class="error" hidden></p>
    <script nonce="${nonce}">
      const vscode = acquireVsCodeApi();
      const status = document.getElementById("status");
      const note = document.getElementById("note");
      const error = document.getElementById("error");

      function showError(message) {
        error.hidden = !message;
        error.textContent = message || "";
      }

      window.addEventListener("message", (event) => {
        const message = event.data;
        if (message?.type === "state") {
          note.value = message.restore.state.note;
          status.textContent =
            "Restored from " +
            message.restore.source +
            " · schema " +
            message.restore.state.schemaVersion +
            " · updatedAt " +
            message.restore.state.updatedAt;
          showError("");
        }
        if (message?.type === "error") {
          showError(message.error);
        }
      });

      document.getElementById("save").addEventListener("click", () => {
        vscode.postMessage({
          type: "save_note",
          schemaVersion: 1,
          payload: { note: note.value },
        });
      });

      document.getElementById("reset").addEventListener("click", () => {
        vscode.postMessage({ type: "reset", schemaVersion: 1 });
      });

      vscode.postMessage({ type: "ready", schemaVersion: 1 });
    </script>
  </body>
</html>`;
}
