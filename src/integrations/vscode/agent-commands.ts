import * as vscode from "vscode";
import { access } from "node:fs/promises";
import { claudeSettings } from "../agents/claude/installer";
import { codexSettings } from "../agents/codex/installer";
import { copilotSettings } from "../agents/copilot/installer";
import type { HookDestination } from "../agents/bridge";

type Action = "install" | "uninstall" | "start";
type Session = {
  readonly sessionEnabled: boolean;
  hookDestination(): Promise<HookDestination | undefined>;
};
export async function agentCommand(
  vendor: "codex" | "claude" | "copilot",
  context: vscode.ExtensionContext,
  session: Session,
  action: Action,
) {
  const codex = vendor === "codex";
  const copilot = vendor === "copilot";
  const claude = vendor === "claude";
  const name = copilot ? "Copilot CLI" : codex ? "Codex" : "Claude";
  const folders = vscode.workspace.workspaceFolders;
  const storage = context.storageUri;
  if (
    !vscode.workspace.isTrusted ||
    folders?.length !== 1 ||
    folders[0].uri.scheme !== "file" ||
    storage?.scheme !== "file" ||
    vscode.env.remoteName
  ) {
    return vscode.window.showErrorMessage(
      name + " hooks require a single trusted local folder.",
    );
  }
  if (action !== "uninstall" && !session.sessionEnabled) return;
  const sender = context.asAbsolutePath("dist/" + vendor + "-hook.js");
  if (action !== "uninstall") await access(sender);
  const settings = copilot
    ? copilotSettings(folders[0].uri.fsPath, sender)
    : codex
      ? codexSettings(folders[0].uri.fsPath, sender)
      : claudeSettings(storage.fsPath, sender);
  if (action !== "start") {
    const button = action === "install" ? "Install" : "Uninstall";
    const result = await settings.change(action, async (content) => {
      const answer = await vscode.window.showInformationMessage(
        button + " Waiting Room hooks for new " + name + " CLI sessions?",
        {
          modal: true,
          detail: [
            action === "install"
              ? codex
                ? "Create project hooks visible to Codex in this project. This file contains a local path and may appear in Git. Review trust with /hooks. Start Codex grants the terminal and its children local bridge access."
                : copilot
                  ? "Create a project hook file visible to Copilot sessions in this project. It forwards only validated session/agent IDs and timestamps when a Copilot CLI was launched by Waiting Room with its window's local bridge. The CLI and its child tools inherit the bridge credential; use trusted tools only."
                  : "Create this separate settings file for Start Claude Code. The terminal and its child processes receive local bridge access."
              : "Remove this file. Existing sessions may retain hooks until they exit.",
            settings.path,
            content,
          ].join("\n\n"),
        },
        button,
      );
      return (
        answer === button &&
        vscode.workspace.isTrusted &&
        (action === "uninstall" || session.sessionEnabled)
      );
    });
    if (result === "conflict")
      return vscode.window.showErrorMessage(
        name +
          " hook settings differ. Review the file before retrying: " +
          settings.path,
      );
    if (result !== "cancelled")
      await vscode.window.showInformationMessage(
        "Waiting Room " +
          name +
          " hooks " +
          result +
          "." +
          ((codex || copilot) && result === "installed"
            ? " Use Start " + name + " and review /hooks."
            : ""),
      );
    return;
  }
  if (!(await settings.installed()))
    return vscode.window.showErrorMessage(
      "Run Waiting Room: Install " + name + " Hooks first.",
    );
  const target = await session.hookDestination();
  if (!target || !session.sessionEnabled || !vscode.workspace.isTrusted) return;
  const windows = process.platform === "win32";
  vscode.window
    .createTerminal({
      name:
        (copilot ? "Copilot CLI" : codex ? "Codex" : "Claude Code") +
        " (Waiting Room)",
      cwd: folders[0].uri,
      isTransient: true,
      env: copilot
        ? { WAITING_ROOM_COPILOT_BRIDGE: JSON.stringify(target) }
        : codex
          ? { WAITING_ROOM_CODEX_BRIDGE: JSON.stringify(target) }
          : {
              WAITING_ROOM_BRIDGE: JSON.stringify(target),
              WAITING_ROOM_SETTINGS: settings.path,
            },
      shellPath: windows ? "powershell.exe" : vendor,
      shellArgs: windows
        ? [
            "-NoProfile",
            "-Command",
            "$cli = Get-Command " +
              vendor +
              ".exe," +
              vendor +
              ".cmd -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1; if (!$cli) { throw 'Agent CLI missing' }; & $cli.Source" +
              (claude ? " --settings $env:WAITING_ROOM_SETTINGS" : ""),
          ]
        : claude
          ? ["--settings", settings.path]
          : [],
    })
    .show(true);
}
