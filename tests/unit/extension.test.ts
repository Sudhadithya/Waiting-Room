import { expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";
import { activate } from "../../src/extension";
import manifest from "../../package.json";

const host = vi.hoisted(() => {
  const handlers = new Map<string, () => void>();
  const output = { appendLine: vi.fn(), show: vi.fn(), dispose: vi.fn() };
  return {
    handlers,
    output,
    commands: {
      registerCommand(id: string, handler: () => void) {
        handlers.set(id, handler);
        return { dispose: () => handlers.delete(id) };
      },
    },
    window: {
      showInformationMessage: vi.fn(),
      createOutputChannel: vi.fn(() => output),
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

it("registers and disposes contributed commands and greets only on Hello", () => {
  const id = "waitingRoom.hello";
  const { commands } = manifest.contributes;
  expect(commands).toContainEqual(expect.objectContaining({ command: id }));

  host.commands.registerCommand("other.command", vi.fn());
  const subscriptions: ExtensionContext["subscriptions"] = [];
  activate({ subscriptions } as ExtensionContext);

  expect(subscriptions).toHaveLength(commands.length + 1);
  for (const { command } of commands) {
    expect(host.handlers.get(command)).toBeTypeOf("function");
  }
  expect(host.window.showInformationMessage).not.toHaveBeenCalled();
  const hello = host.handlers.get(id);
  if (!hello) throw new Error(`Missing command: ${id}`);
  hello();
  expect(host.window.showInformationMessage).toHaveBeenCalledExactlyOnceWith(
    "Hello from Waiting Room!",
  );

  for (const subscription of subscriptions) subscription.dispose();
  expect(host.output.dispose).toHaveBeenCalledTimes(1);
  for (const { command } of commands) {
    expect(host.handlers.has(command)).toBe(false);
  }
  expect(host.handlers.has("other.command")).toBe(true);
});
