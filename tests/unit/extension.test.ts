import { expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";
import { activate } from "../../src/extension";
import manifest from "../../package.json";

const host = vi.hoisted(() => ({
  registerCommand: vi.fn(),
  showInformationMessage: vi.fn(),
}));

vi.mock("vscode", () => ({ commands: host, window: host }));

it("registers the contributed command and greets only when invoked", () => {
  const disposable = { dispose: vi.fn() };
  host.registerCommand.mockReturnValue(disposable);
  const subscriptions: ExtensionContext["subscriptions"] = [];
  activate({ subscriptions } as ExtensionContext);

  expect(subscriptions).toContain(disposable);
  expect(host.registerCommand).toHaveBeenCalledWith(
    manifest.contributes.commands[0].command,
    expect.any(Function),
  );
  expect(host.showInformationMessage).not.toHaveBeenCalled();
  const handler = host.registerCommand.mock.calls[0][1];
  handler();
  expect(host.showInformationMessage).toHaveBeenCalledWith(
    "Hello from Waiting Room!",
  );
});
