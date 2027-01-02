import { expect, it, vi } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HookDestination } from "../../src/integrations/agents/bridge";

const host = vi.hoisted(() => ({
  workspace: {
    isTrusted: true,
    workspaceFolders: [] as Array<{ uri: { scheme: string; fsPath: string } }>,
  },
  env: { remoteName: undefined as string | undefined },
  window: {
    showInformationMessage: vi.fn(),
    showErrorMessage: vi.fn(),
    createTerminal: vi.fn(),
  },
}));

vi.mock("vscode", () => host);

import { agentCommand } from "../../src/integrations/vscode/agent-commands";

it("installs Copilot CLI hooks with consent and passes only the current window bridge", async ({
  onTestFinished,
}) => {
  const root = await mkdtemp(join(tmpdir(), "wr copilot command-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const sender = join(root, "dist", "copilot-hook.js");
  await mkdir(join(root, "dist"));
  await writeFile(sender, "");
  host.workspace.workspaceFolders = [{ uri: { scheme: "file", fsPath: root } }];
  host.window.showInformationMessage.mockReset();
  host.window.showInformationMessage.mockResolvedValueOnce("Install");
  const target: HookDestination = {
    path: "\\\\.\\pipe\\waiting-room-test",
    token: "test-token",
  };
  const show = vi.fn();
  host.window.createTerminal.mockReturnValue({ show });
  const context = {
    storageUri: { scheme: "file", fsPath: join(root, "storage") },
    asAbsolutePath: (file: string) => join(root, file),
  };
  const session = {
    sessionEnabled: true,
    hookDestination: async () => target,
  };

  await agentCommand("copilot", context as never, session, "install");
  const settingsPath = join(root, ".github", "hooks", "waiting-room.json");
  const content = await readFile(settingsPath, "utf8");
  expect(content).not.toContain("test-token");
  expect(host.window.showInformationMessage).toHaveBeenCalledWith(
    expect.stringContaining("hooks installed"),
  );

  await agentCommand("copilot", context as never, session, "start");
  expect(host.window.createTerminal).toHaveBeenCalledWith(
    expect.objectContaining({
      name: "Copilot CLI (Waiting Room)",
      env: { WAITING_ROOM_COPILOT_BRIDGE: JSON.stringify(target) },
    }),
  );
  expect(show).toHaveBeenCalledWith(true);
});
