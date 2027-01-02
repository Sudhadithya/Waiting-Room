import {
  copilotHooks,
  type WaitingRoomApi,
  type CopilotHookName,
} from "./integrations/vscode/copilot";
import { agentCommand } from "./integrations/vscode/agent-commands";
import * as vscode from "vscode";
import { DurationEstimator, RunManager, type WaitingEvent } from "./core";
import { agentHooks } from "./integrations/vscode/agent-hooks";
import type { Session } from "./integrations/vscode/executions";
import { terminal } from "./integrations/vscode/terminal";
import { tasks } from "./integrations/vscode/tasks";

import {
  INSTAGRAM_HOME_URL,
  isAllowedInstagramUrl,
  launchInstagramInEditorTab,
  probeBrowserCommands,
} from "./integrations/vscode/instagram-browser-launcher";
import { ActivityManager } from "./activities/manager";
import { WaitingRoomNotifications } from "./ui/notifications/presenter";
import {
  SIDEBAR_VIEW_ID,
  WaitingRoomSidebarProvider,
} from "./ui/sidebar/provider";
import { WaitingRoomStatusBar } from "./ui/status-bar/presenter";
import { SpikeWebviewPanel } from "./ui/webview/spike-panel";

export type {
  CopilotHookName,
  WaitingRoomApi,
} from "./integrations/vscode/copilot";

export function activate(context: vscode.ExtensionContext): WaitingRoomApi {
  const { subscriptions } = context;
  const estimator = new DurationEstimator();
  let sidebar: WaitingRoomSidebarProvider | undefined;
  let statusBar: WaitingRoomStatusBar | undefined;
  const notifications = new WaitingRoomNotifications();
  const sessionRef: {
    current?: ReturnType<typeof startMonitoring>;
  } = {};
  const session = startMonitoring(subscriptions, (runs) => {
    for (const run of runs.getRuns()) {
      if (run.state === "done") {
        estimator.recordObservation(run);
      }
    }
    void sidebar?.refresh();
    const current = sessionRef.current;
    if (!current) {
      return;
    }
    try {
      statusBar?.refresh(runs.getRuns(), current.sessionEnabled);
    } catch {
      console.warn("Waiting Room: status bar update unavailable.");
    }
    void notifications
      .refresh(runs.getRuns(), current.sessionEnabled)
      .catch(() => {
        console.warn("Waiting Room: notification unavailable.");
      });
  });
  sessionRef.current = session;

  register(subscriptions, "Waiting Room sidebar", (owned) => {
    const activityManager = new ActivityManager(context.workspaceState);
    sidebar = new WaitingRoomSidebarProvider(activityManager, () => ({
      runs: session.getRuns(),
      now: Date.now(),
      sessionEnabled: session.sessionEnabled,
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

  register(subscriptions, "Status bar", (owned) => {
    statusBar = new WaitingRoomStatusBar();
    statusBar.refresh(session.getRuns(), session.sessionEnabled);
    owned.push(statusBar);
  });

  for (const vendor of ["claude", "codex", "copilot"] as const) {
    register(subscriptions, vendor + " hooks", (owned) => {
      for (const action of ["install", "uninstall", "start"] as const) {
        owned.push(
          vscode.commands.registerCommand(
            "waitingRoom." + vendor + "." + action,
            () =>
              agentCommand(vendor, context, session, action).catch(() =>
                vscode.window.showErrorMessage(
                  "Waiting Room could not configure or start " + vendor + ".",
                ),
              ),
          ),
        );
      }
    });
  }
  register(subscriptions, "Webview spike", (owned) => {
    const spikePanel = new SpikeWebviewPanel(context);
    owned.push(
      vscode.commands.registerCommand("waitingRoom.spike.webview", () => {
        return spikePanel.show().catch(reportSpikeFailure);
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
        if (session.sessionEnabled)
          return openInstagramSpike(
            spikeOutput,
            INSTAGRAM_HOME_URL,
            session,
          ).catch(reportSpikeFailure);
      }),
    );
    owned.push(
      vscode.commands.registerCommand(
        "waitingRoom.spike.openInstagramUrl",
        () => {
          if (session.sessionEnabled)
            return openInstagramUrlSpike(spikeOutput, session).catch(
              reportSpikeFailure,
            );
        },
      ),
    );
    owned.push(
      vscode.commands.registerCommand(
        "waitingRoom.spike.probeBrowserCommands",
        () => {
          if (session.sessionEnabled)
            return probeBrowserCommandsSpike(spikeOutput, session).catch(
              reportSpikeFailure,
            );
        },
      ),
    );
  });
  // A same-host connector can forward observations without receiving the
  // bridge token or access to other runs.
  return {
    forwardCopilotHook: (name: CopilotHookName, raw: Buffer) =>
      session.copilot.forward(name, raw),
  };
}

function reportSpikeFailure() {
  console.warn("Waiting Room: spike command unavailable.");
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
    for (const item of owned) {
      try {
        item.dispose();
      } catch {
        console.warn("Waiting Room: subscription cleanup failed.");
      }
    }
  }
}

export function startMonitoring(
  subscriptions: vscode.Disposable[],
  onChange?: (runs: RunManager) => void,
) {
  const runs = new RunManager();
  const apply = runs.apply.bind(runs);
  runs.apply = (event: WaitingEvent) => {
    const result = apply(event);
    if (result) {
      onChange?.(runs);
    }
    return result;
  };
  let enabled = true;
  const hooks = agentHooks(runs, () => enabled);
  subscriptions.push(hooks);
  const copilot = copilotHooks(hooks.destination);
  hooks.setCopilotForwarder(copilot.forwardReceived);
  const session = {
    hookDestination: hooks.destination,
    copilot,
    get sessionEnabled() {
      return enabled;
    },
    getRuns: () => runs.getRuns(),
  };

  // Serialize palette changes. Silence prompts during either transition.
  let pending: Promise<void> | undefined;
  async function setEnabled(value: boolean): Promise<void> {
    if (pending) return pending.then(() => setEnabled(value));
    if (enabled === value) return;
    pending = updateSession(value);
    try {
      await pending;
    } finally {
      pending = undefined;
    }
  }

  async function updateSession(value: boolean) {
    const previous = enabled;
    enabled = false;
    try {
      await vscode.commands.executeCommand(
        "setContext",
        "waitingRoom.disabled",
        !value,
      );
      enabled = value;
      onChange?.(runs);
    } catch {
      enabled = previous;
      console.warn("Waiting Room: command palette state unavailable.");
    }
  }

  register(subscriptions, "Session controls", (owned) => {
    owned.push(
      vscode.commands.registerCommand("waitingRoom.disableSession", () =>
        setEnabled(false),
      ),
    );
    owned.push(
      vscode.commands.registerCommand("waitingRoom.enableSession", () =>
        setEnabled(true),
      ),
    );
  });
  register(subscriptions, "Copilot preview", (owned) => {
    owned.push(
      vscode.commands.registerCommand(
        "waitingRoom.copilot.status",
        async () => {
          if (!enabled) return;
          const status = await session.copilot.status();
          const messages = {
            unavailable:
              "Copilot hooks (preview) are unavailable. Check workspace trust and hook settings.",
            unverified:
              "Copilot hooks (preview) are enabled. Delivery to this window is unverified.",
            received:
              "Copilot hooks (preview) received a signal in this window.",
          };
          if (enabled)
            await vscode.window.showInformationMessage(messages[status]);
        },
      ),
    );
  });
  register(subscriptions, "Hello command", (owned) => {
    owned.push(
      vscode.commands.registerCommand("waitingRoom.hello", async () => {
        if (!enabled) return;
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
    terminal(owned, runs, session),
  );
  register(subscriptions, "Task monitoring", (owned) =>
    tasks(owned, runs, session),
  );
  return session;
}

async function openInstagramUrlSpike(
  output: vscode.OutputChannel,
  session: Session,
): Promise<void> {
  const entered = await vscode.window.showInputBox({
    title: "Open Instagram URL",
    prompt: "Enter an https://www.instagram.com URL",
    value: INSTAGRAM_HOME_URL,
    ignoreFocusOut: true,
  });

  if (!entered || !session.sessionEnabled) {
    return;
  }

  await openInstagramSpike(output, entered, session);
}

async function openInstagramSpike(
  output: vscode.OutputChannel,
  url: string,
  session: Session,
): Promise<void> {
  if (!isAllowedInstagramUrl(url)) {
    await vscode.window.showErrorMessage(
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

  output.appendLine(`host=${vscode.env.appName} ${vscode.version}`);
  output.appendLine(
    `available=${result.available
      .map((probe) => `${probe.command}:${probe.available ? "yes" : "no"}`)
      .join(", ")}`,
  );
  output.appendLine(`attempted=${result.attempted.join(", ") || "(none)"}`);
  output.appendLine(`method=${result.method ?? "(none)"}`);
  output.appendLine(`ok=${result.ok}`);

  if (!result.ok && session.sessionEnabled) {
    await vscode.window.showErrorMessage(
      `Instagram could not open in an editor tab: ${result.error ?? "unknown error"}`,
    );
  }
}

async function probeBrowserCommandsSpike(
  output: vscode.OutputChannel,
  session: Session,
): Promise<void> {
  const probes = await probeBrowserCommands(vscode.commands);
  if (!session.sessionEnabled) return;
  const summary = probes
    .map((probe) => `${probe.command}: ${probe.available ? "yes" : "no"}`)
    .join(" · ");
  output.appendLine(`probe host=${vscode.env.appName} ${vscode.version}`);
  output.appendLine(summary);
  output.show(true);
  await vscode.window.showInformationMessage(summary);
}
