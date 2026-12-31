import { expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";
import { activate } from "../../src/extension";
import manifest from "../../package.json";

const host = vi.hoisted(() => {
  const handlers = new Map<string, () => void>();
  return {
    handlers,
    commands: {
      executeCommand: vi.fn(),
      getCommands: vi.fn(),
      registerCommand(id: string, handler: () => void) {
        handlers.set(id, handler);
        return { dispose: () => handlers.delete(id) };
      },
    },
    window: {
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
  commands: host.commands,
  window: host.window,
  Uri: { parse: (url: string) => url },
  ViewColumn: { Beside: 2 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  env: { appName: "test" },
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

  expect(subscriptions).toHaveLength(manifest.contributes.commands.length + 3);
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
