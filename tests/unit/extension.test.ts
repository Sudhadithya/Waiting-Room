import { expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";
import { activate } from "../../src/extension";
import manifest from "../../package.json";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const host = vi.hoisted(() => {
  const handlers = new Map<string, () => void>();
  return {
    handlers,
    workspace: {
      isTrusted: true,
      workspaceFolders: [{ uri: { scheme: "file", fsPath: "" } }],
      getConfiguration: vi.fn(() => ({ get: () => true })),
    },
    commands: {
      executeCommand: vi.fn(),
      getCommands: vi.fn(),
      registerCommand(id: string, handler: () => void) {
        handlers.set(id, handler);
        return { dispose: () => handlers.delete(id) };
      },
    },
    window: {
      createTerminal: vi.fn(),
      showInputBox: vi.fn(),
      showErrorMessage: vi.fn(),
      createOutputChannel: vi.fn(),
      showInformationMessage: vi.fn(),
      showWarningMessage: vi.fn(),
      registerWebviewViewProvider: vi.fn(() => ({ dispose: vi.fn() })),
      createStatusBarItem: vi.fn(() => ({
        text: "",
        tooltip: "",
        command: undefined,
        name: "",
        show: vi.fn(),
        hide: vi.fn(),
        dispose: vi.fn(),
      })),
    },
  };
});

vi.mock("vscode", () => ({
  workspace: host.workspace,
  commands: host.commands,
  window: host.window,
  Uri: { parse: (url: string) => url },
  ViewColumn: { Beside: 2 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  env: { appName: "test", remoteName: undefined },
  version: "test",
}));

function activateWithState() {
  const subscriptions: ExtensionContext["subscriptions"] = [];
  activate({
    subscriptions,
    workspaceState: {
      get: () => undefined,
      update: async () => undefined,
    },
  } as unknown as ExtensionContext);
  return subscriptions;
}

it("registers, invokes and disposes Hello independently of other commands", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const output = { dispose: vi.fn() };
  host.window.createOutputChannel.mockReturnValueOnce(output);
  const id = "waitingRoom.hello";
  expect(manifest.contributes.commands).toContainEqual(
    expect.objectContaining({ command: id }),
  );

  host.commands.registerCommand("other.command", vi.fn());
  const subscriptions = activateWithState();
  expect(warn).toHaveBeenCalledWith(
    "Waiting Room: Terminal monitoring unavailable.",
  );
  expect(warn).toHaveBeenCalledWith(
    "Waiting Room: Task monitoring unavailable.",
  );
  warn.mockRestore();

  expect(host.window.registerWebviewViewProvider).toHaveBeenCalledWith(
    "waitingRoom.sidebar",
    expect.any(Object),
  );
  expect(host.window.createStatusBarItem).toHaveBeenCalledOnce();
  for (const { command } of manifest.contributes.commands) {
    expect(host.handlers.get(command)).toEqual(expect.any(Function));
  }

  expect(host.window.showInformationMessage).not.toHaveBeenCalled();
  const hello = host.handlers.get(id);
  if (!hello) throw new Error(`Missing command: ${id}`);
  hello();
  expect(host.window.showInformationMessage).toHaveBeenCalledExactlyOnceWith(
    "Hello from Waiting Room!",
  );

  for (const subscription of subscriptions) subscription.dispose();
  expect(output.dispose).toHaveBeenCalledOnce();
  expect([...host.handlers.keys()]).toEqual(["other.command"]);
  host.handlers.delete("other.command");
});

it("keeps Hello and the webview available if Instagram setup fails", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  host.window.createOutputChannel.mockImplementationOnce(() => {
    throw new Error("Unavailable");
  });
  const subscriptions = activateWithState();
  try {
    expect(host.handlers.has("waitingRoom.hello")).toBe(true);
    expect(host.handlers.has("waitingRoom.spike.webview")).toBe(true);
    expect(host.handlers.has("waitingRoom.openSidebar")).toBe(true);
    expect(warn).toHaveBeenCalledWith(
      "Waiting Room: Instagram spike unavailable.",
    );
  } finally {
    warn.mockRestore();
    for (const subscription of subscriptions) subscription.dispose();
  }
});

it("suppresses new spike prompts and ignores input returned after disabling", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  host.window.createOutputChannel.mockReturnValueOnce({ dispose: vi.fn() });
  host.window.showInputBox.mockResolvedValueOnce("invalid");
  const subscriptions = activateWithState();
  try {
    const prompt = host.handlers.get("waitingRoom.spike.openInstagramUrl")!;
    prompt();
    host.handlers.get("waitingRoom.disableSession")!();
    prompt();
    await Promise.resolve();
    expect(host.window.showInputBox).toHaveBeenCalledOnce();
    expect(host.window.showErrorMessage).not.toHaveBeenCalled();
  } finally {
    warn.mockRestore();
    for (const item of subscriptions) item.dispose();
  }
});

it("keeps URLs and rejected host calls out of diagnostics", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const output = { dispose: vi.fn(), appendLine: vi.fn() };
  host.window.createOutputChannel.mockReturnValueOnce(output);
  const subscriptions = activateWithState();
  host.window.showInputBox.mockResolvedValueOnce(
    "https://instagram.com/reel/private/?token=private",
  );
  host.commands.getCommands
    .mockResolvedValueOnce(["simpleBrowser.show"])
    .mockRejectedValueOnce(new Error("private"));
  host.commands.executeCommand.mockRejectedValueOnce(new Error("private"));
  try {
    await host.handlers.get("waitingRoom.spike.openInstagramUrl")!();
    expect(output.appendLine).toHaveBeenCalledWith("ok=false");
    expect(host.window.showErrorMessage).toHaveBeenCalledOnce();
    await host.handlers.get("waitingRoom.spike.probeBrowserCommands")!();
    await host.handlers.get("waitingRoom.spike.webview")!();
    expect(
      warn.mock.calls.filter(
        ([message]) => message === "Waiting Room: spike command unavailable.",
      ),
    ).toHaveLength(2);
    expect(
      JSON.stringify([
        output.appendLine.mock.calls,
        host.window.showErrorMessage.mock.calls,
        warn.mock.calls,
      ]),
    ).not.toMatch(/private|instagram\.com/i);
  } finally {
    warn.mockRestore();
    for (const item of subscriptions) item.dispose();
  }
});

it("exports a window-local Copilot hook connector", async ({
  onTestFinished,
}) => {
  const subscriptions: ExtensionContext["subscriptions"] = [];
  host.window.createOutputChannel.mockReturnValueOnce({ dispose: vi.fn() });
  const api = activate({ subscriptions } as ExtensionContext);
  onTestFinished(() => subscriptions.forEach((item) => item.dispose()));
  host.commands.getCommands.mockResolvedValue([
    "workbench.action.chat.configure.hooks",
  ]);
  const payload = (timestamp: number) =>
    Buffer.from(
      JSON.stringify({
        sessionId: "session-private",
        timestamp,
        transcriptPath: "C:/private/subagent.jsonl",
        stopReason: "end_turn",
      }),
    );
  expect(
    await api.forwardCopilotHook("subagentStart", payload(Date.now())),
  ).toBe(true);
  expect(
    await api.forwardCopilotHook("subagentStop", payload(Date.now())),
  ).toBe(true);
  await host.handlers.get("waitingRoom.copilot.status")!();
  expect(host.window.showInformationMessage).toHaveBeenCalledWith(
    expect.stringMatching(/received a signal in this window/i),
  );
});

it.for(["claude", "codex"])(
  "%s only launches explicitly with trusted installed hooks and permits undo while disabled",
  async (vendor, { onTestFinished }) => {
    const dir = await mkdtemp(join(tmpdir(), "wr-launch-"));
    const subscriptions: ExtensionContext["subscriptions"] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(async () => {
      host.workspace.isTrusted = true;
      warn.mockRestore();
      for (const sub of subscriptions) sub.dispose();
      await rm(dir, { recursive: true, force: true });
    });
    host.workspace.workspaceFolders[0].uri.fsPath = dir;
    host.window.createTerminal.mockClear();
    const show = vi.fn();
    host.window.createTerminal.mockReturnValue({ show });
    host.window.createOutputChannel.mockReturnValue({ dispose: vi.fn() });
    activate({
      subscriptions,
      storageUri: { scheme: "file", fsPath: dir },
      asAbsolutePath: () => resolve("src/" + vendor + "-hook.ts"),
    } as unknown as ExtensionContext);
    const run = (action: string) =>
      host.handlers.get("waitingRoom." + vendor + "." + action)!();
    await run("start");
    host.workspace.isTrusted = false;
    await run("install");
    host.workspace.isTrusted = true;
    host.window.showInformationMessage.mockResolvedValueOnce("Install");
    await run("install");
    expect(host.window.createTerminal).not.toHaveBeenCalled();
    await run("start");
    expect(show).toHaveBeenCalledWith(true);
    const options = host.window.createTerminal.mock.calls[0][0];
    expect(options.isTransient).toBe(true);
    if (vendor === "codex") {
      expect(options.shellPath + JSON.stringify(options.shellArgs)).toContain(
        "codex",
      );
      expect(JSON.stringify(options.shellArgs)).not.toContain(
        "bypass-hook-trust",
      );
      expect(options.env.WAITING_ROOM_SETTINGS).toBeUndefined();
    }
    expect(
      JSON.parse(
        options.env[
          vendor === "codex"
            ? "WAITING_ROOM_CODEX_BRIDGE"
            : "WAITING_ROOM_BRIDGE"
        ],
      ).token,
    ).toBeTruthy();
    await host.handlers.get("waitingRoom.disableSession")!();
    await run("start");
    host.window.showInformationMessage.mockResolvedValueOnce("Uninstall");
    await run("uninstall");
    await host.handlers.get("waitingRoom.enableSession")!();
    await run("start");
    expect(host.window.createTerminal).toHaveBeenCalledOnce();
  },
);
