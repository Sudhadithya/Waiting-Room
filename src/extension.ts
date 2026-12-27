import * as vscode from "vscode";
import {
  INSTAGRAM_HOME_URL,
  isAllowedInstagramUrl,
  launchInstagramInEditorTab,
  probeBrowserCommands,
} from "./integrations/vscode/instagram-browser-launcher";

export function activate(context: vscode.ExtensionContext): void {
  const spikeOutput = vscode.window.createOutputChannel(
    "Waiting Room Instagram Spike",
  );

  context.subscriptions.push(
    spikeOutput,
    vscode.commands.registerCommand("waitingRoom.hello", () => {
      void vscode.window.showInformationMessage("Hello from Waiting Room!");
    }),
    vscode.commands.registerCommand("waitingRoom.spike.openInstagram", () => {
      void openInstagramSpike(spikeOutput, INSTAGRAM_HOME_URL);
    }),
    vscode.commands.registerCommand(
      "waitingRoom.spike.openInstagramUrl",
      () => {
        void openInstagramUrlSpike(spikeOutput);
      },
    ),
    vscode.commands.registerCommand(
      "waitingRoom.spike.probeBrowserCommands",
      () => {
        void probeBrowserCommandsSpike(spikeOutput);
      },
    ),
  );
}

async function openInstagramUrlSpike(
  output: vscode.OutputChannel,
): Promise<void> {
  const entered = await vscode.window.showInputBox({
    title: "Open Instagram URL",
    prompt: "Enter an https://www.instagram.com URL",
    value: INSTAGRAM_HOME_URL,
    ignoreFocusOut: true,
  });

  if (!entered) {
    return;
  }

  await openInstagramSpike(output, entered);
}

async function openInstagramSpike(
  output: vscode.OutputChannel,
  url: string,
): Promise<void> {
  if (!isAllowedInstagramUrl(url)) {
    void vscode.window.showErrorMessage(
      "Only https://instagram.com URLs can be opened.",
    );
    return;
  }

  const result = await launchInstagramInEditorTab(
    url,
    vscode.commands,
    vscode.Uri,
    vscode.ViewColumn.Beside,
  );

  output.appendLine(`launch url=${url}`);
  output.appendLine(`host=${vscode.env.appName} ${vscode.version}`);
  output.appendLine(
    `available=${result.available
      .map((probe) => `${probe.command}:${probe.available ? "yes" : "no"}`)
      .join(", ")}`,
  );
  output.appendLine(`attempted=${result.attempted.join(", ") || "(none)"}`);
  output.appendLine(`method=${result.method ?? "(none)"}`);
  output.appendLine(`ok=${result.ok}`);
  if (result.error) {
    output.appendLine(`error=${result.error}`);
  }

  if (!result.ok) {
    void vscode.window.showErrorMessage(
      `Instagram could not open in an editor tab: ${result.error ?? "unknown error"}`,
    );
  }
}

async function probeBrowserCommandsSpike(
  output: vscode.OutputChannel,
): Promise<void> {
  const probes = await probeBrowserCommands(vscode.commands);
  const summary = probes
    .map((probe) => `${probe.command}: ${probe.available ? "yes" : "no"}`)
    .join(" · ");
  output.appendLine(`probe host=${vscode.env.appName} ${vscode.version}`);
  output.appendLine(summary);
  output.show(true);
  void vscode.window.showInformationMessage(summary);
}

async function openInstagramUrlSpike(
  output: vscode.OutputChannel,
): Promise<void> {
  const entered = await vscode.window.showInputBox({
    title: "Open Instagram URL",
    prompt: "Enter an https://www.instagram.com URL",
    value: INSTAGRAM_HOME_URL,
    ignoreFocusOut: true,
  });

  if (!entered) {
    return;
  }

  await openInstagramSpike(output, entered);
}

async function openInstagramSpike(
  output: vscode.OutputChannel,
  url: string,
): Promise<void> {
  if (!isAllowedInstagramUrl(url)) {
    void vscode.window.showErrorMessage(
      "Only https://instagram.com URLs can be opened.",
    );
    return;
  }

  const result = await launchInstagramInEditorTab(
    url,
    vscode.commands,
    vscode.Uri,
    vscode.ViewColumn.Beside,
  );

  output.appendLine(`launch url=${url}`);
  output.appendLine(`host=${vscode.env.appName} ${vscode.version}`);
  output.appendLine(
    `available=${result.available
      .map((probe) => `${probe.command}:${probe.available ? "yes" : "no"}`)
      .join(", ")}`,
  );
  output.appendLine(`attempted=${result.attempted.join(", ") || "(none)"}`);
  output.appendLine(`method=${result.method ?? "(none)"}`);
  output.appendLine(`ok=${result.ok}`);
  if (result.error) {
    output.appendLine(`error=${result.error}`);
  }

  if (!result.ok) {
    void vscode.window.showErrorMessage(
      `Instagram could not open in an editor tab: ${result.error ?? "unknown error"}`,
    );
  }
}

async function probeBrowserCommandsSpike(
  output: vscode.OutputChannel,
): Promise<void> {
  const probes = await probeBrowserCommands(vscode.commands);
  const summary = probes
    .map((probe) => `${probe.command}: ${probe.available ? "yes" : "no"}`)
    .join(" · ");
  output.appendLine(`probe host=${vscode.env.appName} ${vscode.version}`);
  output.appendLine(summary);
  output.show(true);
  void vscode.window.showInformationMessage(summary);
}
