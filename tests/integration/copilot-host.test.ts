import { expect, it, vi } from "vitest";
import { startMonitoring } from "../../src/extension";
import type { Disposable } from "vscode";
const host = vi.hoisted(() => ({
  workspace: {
    isTrusted: true,
    getConfiguration: vi.fn(() => ({ get: (): boolean => true })),
  },
  env: { remoteName: undefined },
  commands: {
    registerCommand: vi.fn<(id: string, handler: () => unknown) => Disposable>(
      () => ({
        dispose() {},
      }),
    ),
    getCommands: vi.fn(),
    executeCommand: vi.fn(),
  },
  window: { showInformationMessage: vi.fn() },
  tasks: {},
}));
vi.mock("vscode", () => host);
const input = () =>
  Buffer.from(JSON.stringify({ sessionId: "probe", timestamp: Date.now() }));
it("reports unavailable when hooks are disabled, untrusted, absent or fail to probe", async ({
  onTestFinished,
}) => {
  const subs: Disposable[] = [];
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  onTestFinished(() => {
    host.workspace.isTrusted = true;
    subs.forEach((d) => d.dispose());
    warn.mockRestore();
  });
  const session = startMonitoring(subs);
  host.workspace.isTrusted = false;
  expect(await session.copilot.status()).toBe("unavailable");
  host.workspace.isTrusted = true;
  host.workspace.getConfiguration.mockReturnValueOnce({ get: () => false });
  expect(await session.copilot.status()).toBe("unavailable");
  host.commands.getCommands.mockResolvedValueOnce([]);
  expect(await session.copilot.status()).toBe("unavailable");
  host.commands.getCommands.mockRejectedValueOnce(new Error("private"));
  expect(await session.copilot.forward("userPromptSubmitted", input())).toBe(
    false,
  );
  expect(session.getRuns()).toEqual([]);
  expect(host.window.showInformationMessage).not.toHaveBeenCalled();
  expect(JSON.stringify(warn.mock.calls)).not.toContain("private");
});
it("keeps preview capability unverified until a native signal reaches this window", async ({
  onTestFinished,
}) => {
  const subs: Disposable[] = [];
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  onTestFinished(() => {
    subs.forEach((d) => d.dispose());
    warn.mockRestore();
  });
  host.commands.getCommands.mockResolvedValue([
    "workbench.action.chat.configure.hooks",
  ]);
  const session = startMonitoring(subs);
  expect(await session.copilot.status()).toBe("unverified");
  expect(await session.copilot.forward("userPromptSubmitted", input())).toBe(
    true,
  );
  expect(session.getRuns()).toMatchObject([
    { source: "copilot", state: "running" },
  ]);
  expect(await session.copilot.status()).toBe("received");
  expect(await session.copilot.forward("agentStop", input())).toBe(true);
  expect(session.getRuns()).toMatchObject([{ state: "unknown" }]);
  subs.forEach((d) => d.dispose());
  expect(await session.copilot.forward("userPromptSubmitted", input())).toBe(
    false,
  );
});
it("reports preview limits only on request", async ({ onTestFinished }) => {
  const subs: Disposable[] = [];
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  onTestFinished(() => {
    subs.forEach((d) => d.dispose());
    warn.mockRestore();
  });
  host.commands.getCommands.mockResolvedValue([
    "workbench.action.chat.configure.hooks",
  ]);
  host.commands.registerCommand.mockClear();
  startMonitoring(subs);
  const command = host.commands.registerCommand.mock.calls.find(
    ([id]) => id === "waitingRoom.copilot.status",
  );
  expect(command).toBeDefined();
  await command![1]();
  expect(host.window.showInformationMessage).toHaveBeenCalledWith(
    expect.stringMatching(/preview.*unverified/i),
  );
});
