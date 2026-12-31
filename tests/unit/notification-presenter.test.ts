import { beforeEach, expect, it, vi } from "vitest";
import type { Run } from "../../src/core";
import { WaitingRoomNotifications } from "../../src/ui/notifications/presenter";

const host = vi.hoisted(() => ({
  commands: { executeCommand: vi.fn() },
  window: {
    showInformationMessage: vi.fn(),
    showWarningMessage: vi.fn(),
    showErrorMessage: vi.fn(),
  },
}));

vi.mock("vscode", () => ({
  commands: host.commands,
  window: host.window,
}));

const finished: Run = {
  runId: "run-1",
  source: "terminal",
  state: "done",
  key: "npm:test",
  startedAt: 1_000,
  updatedAt: 20_000,
};

beforeEach(() => {
  host.commands.executeCommand.mockReset();
  host.window.showInformationMessage.mockReset();
  host.window.showWarningMessage.mockReset();
  host.window.showErrorMessage.mockReset();
});

it("shows a native completion alert and routes a deliberate return action", async () => {
  host.window.showInformationMessage.mockResolvedValueOnce("Show Terminal");
  const notifications = new WaitingRoomNotifications();

  await notifications.refresh([finished], true);

  expect(host.window.showInformationMessage).toHaveBeenCalledExactlyOnceWith(
    "terminal · npm:test finished. Your activity can continue.",
    "Open Waiting Room",
    "Show Terminal",
  );
  expect(host.commands.executeCommand).toHaveBeenCalledExactlyOnceWith(
    "workbench.action.terminal.focus",
  );
});

it("stays silent while disabled and does not replay the same alert later", async () => {
  const notifications = new WaitingRoomNotifications();

  await notifications.refresh([finished], false);
  await notifications.refresh([finished], true);
  await notifications.refresh([finished], true);

  expect(host.window.showInformationMessage).not.toHaveBeenCalled();
  expect(host.window.showWarningMessage).not.toHaveBeenCalled();
  expect(host.window.showErrorMessage).not.toHaveBeenCalled();
});
