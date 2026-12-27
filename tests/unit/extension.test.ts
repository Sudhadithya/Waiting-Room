import { expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";
import { activate } from "../../src/extension";
import manifest from "../../package.json";

const host = vi.hoisted(() => ({
  registerCommand: vi.fn(),
  showInformationMessage: vi.fn(),
  createOutputChannel: vi.fn(),
}));

vi.mock("vscode", () => ({
  commands: host,
  window: host,
  Uri: { parse: vi.fn() },
  ViewColumn: { Beside: 2 },
  env: { appName: "Cursor" },
  version: "1.147.0",
}));

it("registers the contributed commands and greets only when Hello is invoked", () => {
  const disposable = { dispose: vi.fn() };
  host.registerCommand.mockReturnValue(disposable);
  host.createOutputChannel.mockReturnValue({
    appendLine: vi.fn(),
    show: vi.fn(),
    dispose: vi.fn(),
  });
  const subscriptions: ExtensionContext["subscriptions"] = [];
  activate({ subscriptions } as ExtensionContext);

  expect(subscriptions).toHaveLength(manifest.contributes.commands.length + 1);
  for (const command of manifest.contributes.commands) {
    expect(host.registerCommand).toHaveBeenCalledWith(
      command.command,
      expect.any(Function),
    );
  }
  expect(host.showInformationMessage).not.toHaveBeenCalled();
  const helloHandler = host.registerCommand.mock.calls.find(
    (call) => call[0] === "waitingRoom.hello",
  )?.[1];
  helloHandler();
  expect(host.showInformationMessage).toHaveBeenCalledWith(
    "Hello from Waiting Room!",
  );
});
