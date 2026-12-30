import * as vscode from "vscode";
import { DurationEstimator, RunManager, type WaitingEvent } from "./core";
import { terminal } from "./integrations/vscode/terminal";
import { tasks } from "./integrations/vscode/tasks";

import {
  INSTAGRAM_HOME_URL,
  isAllowedInstagramUrl,
  launchInstagramInEditorTab,
  probeBrowserCommands,
} from "./integrations/vscode/instagram-browser-launcher";
import { ActivityManager } from "./activities/manager";
import {
  SIDEBAR_VIEW_ID,
  WaitingRoomSidebarProvider,
} from "./ui/sidebar/provider";
import { SpikeWebviewPanel } from "./ui/webview/spike-panel";

export function activate(context: vscode.ExtensionContext): void {
  const { subscriptions } = context;
  const estimator = new DurationEstimator();
  let sidebar: WaitingRoomSidebarProvider | undefined;
  const monitoring = startMonitoring(subscriptions, (runs) => {
    for (const run of runs.getRuns()) {
      if (run.state === "done") {
        estimator.recordObservation(run);
      }
    }
    void sidebar?.refresh();
  });

  register(subscriptions, "Waiting Room sidebar", (owned) => {
    const activityManager = new ActivityManager(context.workspaceState);
    sidebar = new WaitingRoomSidebarProvider(activityManager, () => ({
      runs: monitoring.getRuns(),
      now: Date.now(),
      sessionEnabled: true,
      estimate: (run, now) =>
        estimator.estimate(
          run.workspaceId,
          run.key,
          run.startedAt === undefined ? 0 : Math.max(0, now - run.startedAt),
        ),
    }));
    owned.push(
      vscode.window.registerWebviewViewProvider(SIDEBAR_VIEW_ID, sidebar),
    );
    owned.push(
      vscode.commands.registerCommand("waitingRoom.openSidebar", () => {
        void vscode.commands.executeCommand(`${SIDEBAR_VIEW_ID}.focus`);
      }),
    );
  });

  register(subscriptions, "Webview spike", (owned) => {
    const spikePanel = new SpikeWebviewPanel(context);
    owned.push(
      vscode.commands.registerCommand("waitingRoom.spike.webview", () => {
        void spikePanel.show();
      }),
    );
  });

  register(subscriptions, "Instagram spike", (owned) => {
    const spikeOutput = vscode.window.createOutputChannel(
      "Waiting Room Instagram Spike",
    );
    owned.push(spikeOutput);
    owned.push(
      vscode.commands.registerCommand("waitingRoom.spike.openInstagram", () => {
        void openInstagramSpike(spikeOutput, INSTAGRAM_HOME_URL);
      }),
    );
    owned.push(
      vscode.commands.registerCommand(
        "waitingRoom.spike.openInstagramUrl",
        () => {
          void openInstagramUrlSpike(spikeOutput);
        },
      ),
    );
    owned.push(
      vscode.commands.registerCommand(
        "waitingRoom.spike.probeBrowserCommands",
        () => {
          void probeBrowserCommandsSpike(spikeOutput);
        },
      ),
    );
  });
}

function register(
  subscriptions: vscode.Disposable[],
  name: string,
  install: (owned: vscode.Disposable[]) => void,
) {
  const owned: vscode.Disposable[] = [];
  try {
    install(owned);
    subscriptions.push(...owned);
  } catch {
    console.warn(`Waiting Room: ${name} unavailable.`);
    for (const item of owned) item.dispose();
  }
}

export function startMonitoring(
  subscriptions: vscode.Disposable[],
  onRunChange?: (runs: RunManager) => void,
) {
  const runs = new RunManager();
  const apply = runs.apply.bind(runs);
  runs.apply = (event: WaitingEvent) => {
    const result = apply(event);
    if (result) {
      onRunChange?.(runs);
    }
    return result;
  };
  register(subscriptions, "Hello command", (owned) => {
    owned.push(
      vscode.commands.registerCommand("waitingRoom.hello", async () => {
        try {
          await vscode.window.showInformationMessage(
            "Hello from Waiting Room!",
          );
        } catch {
          console.warn("Waiting Room: message unavailable.");
        }
      }),
    );
  });
  register(subscriptions, "Terminal monitoring", (owned) =>
    terminal(owned, runs),
  );
  register(subscriptions, "Task monitoring", (owned) => tasks(owned, runs));
  return { getRuns: () => runs.getRuns(), runs };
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
