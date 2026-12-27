import { expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";
import { activate } from "../../src/extension";
import manifest from "../../package.json";

const host = vi.hoisted(() => ({
  registerCommand: vi.fn(),
  showInformationMessage: vi.fn(),
}));

vi.mock("vscode", () => ({ commands: host, window: host }));

it("registers the contributed commands and greets only when Hello is invoked", () => {
  const disposable = { dispose: vi.fn() };
  host.registerCommand.mockReturnValue(disposable);
  const subscriptions: ExtensionContext["subscriptions"] = [];
  activate({ subscriptions } as ExtensionContext);

  expect(subscriptions).toHaveLength(manifest.contributes.commands.length);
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
