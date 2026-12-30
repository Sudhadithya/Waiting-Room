import { expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";
import { activate } from "../../src/extension";
import manifest from "../../package.json";

const host = vi.hoisted(() => {
  const handlers = new Map<string, () => void>();
  return {
    handlers,
    commands: {
      registerCommand(id: string, handler: () => void) {
        handlers.set(id, handler);
        return { dispose: () => handlers.delete(id) };
      },
      executeCommand: vi.fn(),
    },
    window: {
      createOutputChannel: vi.fn(),
      showInformationMessage: vi.fn(),
      registerWebviewViewProvider: vi.fn(() => ({ dispose: vi.fn() })),
    },
  };
});

vi.mock("vscode", () => ({
  commands: host.commands,
  window: host.window,
  Uri: { parse: vi.fn() },
  ViewColumn: { Beside: 2 },
  env: { appName: "Cursor" },
  version: "1.147.0",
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

  expect(subscriptions).toHaveLength(manifest.contributes.commands.length + 2);
  expect(host.window.registerWebviewViewProvider).toHaveBeenCalledWith(
    "waitingRoom.sidebar",
    expect.any(Object),
  );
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
