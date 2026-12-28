import { describe, expect, it, vi } from "vitest";
import {
  INSTAGRAM_HOME_URL,
  isAllowedInstagramUrl,
  launchInstagramInEditorTab,
  probeBrowserCommands,
} from "../../src/integrations/vscode/instagram-browser-launcher";

describe("isAllowedInstagramUrl", () => {
  it("accepts https Instagram hosts and rejects other URLs", () => {
    expect(isAllowedInstagramUrl(INSTAGRAM_HOME_URL)).toBe(true);
    expect(isAllowedInstagramUrl("https://instagram.com/reel/abc")).toBe(true);
    expect(isAllowedInstagramUrl("http://www.instagram.com/")).toBe(false);
    expect(isAllowedInstagramUrl("https://user:pass@instagram.com/")).toBe(
      false,
    );
    expect(isAllowedInstagramUrl("https://user@www.instagram.com/")).toBe(
      false,
    );
    expect(isAllowedInstagramUrl("https://example.com/")).toBe(false);
  });
});

describe("launchInstagramInEditorTab", () => {
  it("prefers simpleBrowser.api.open and does not call openExternal", async () => {
    const executeCommand = vi.fn().mockResolvedValue(undefined);
    const commands = {
      getCommands: vi
        .fn()
        .mockResolvedValue([
          "simpleBrowser.api.open",
          "simpleBrowser.show",
          "vscode.env.openExternal",
        ]),
      executeCommand,
    };

    const result = await launchInstagramInEditorTab(
      INSTAGRAM_HOME_URL,
      commands,
      { parse: (value) => ({ value }) },
      2,
    );

    expect(result.ok).toBe(true);
    expect(result.method).toBe("simpleBrowser.api.open");
    expect(executeCommand).toHaveBeenCalledWith(
      "simpleBrowser.api.open",
      { value: INSTAGRAM_HOME_URL },
      { preserveFocus: true, viewColumn: 2 },
    );
    expect(executeCommand).not.toHaveBeenCalledWith(
      "vscode.env.openExternal",
      expect.anything(),
    );
  });

  it("falls back to the next available editor command", async () => {
    const executeCommand = vi
      .fn()
      .mockRejectedValueOnce(new Error("api unavailable"))
      .mockResolvedValueOnce(undefined);
    const commands = {
      getCommands: vi
        .fn()
        .mockResolvedValue(["simpleBrowser.api.open", "simpleBrowser.show"]),
      executeCommand,
    };

    const result = await launchInstagramInEditorTab(
      INSTAGRAM_HOME_URL,
      commands,
      { parse: (value) => value },
      2,
    );

    expect(result).toMatchObject({
      ok: true,
      method: "simpleBrowser.show",
      attempted: ["simpleBrowser.api.open", "simpleBrowser.show"],
    });
  });

  it("opens the integrated browser to the side when that is the available command", async () => {
    const executeCommand = vi.fn().mockResolvedValue(undefined);
    const result = await launchInstagramInEditorTab(
      INSTAGRAM_HOME_URL,
      {
        getCommands: vi
          .fn()
          .mockResolvedValue(["workbench.action.browser.open"]),
        executeCommand,
      },
      { parse: (value) => value },
      2,
    );

    expect(result).toMatchObject({
      ok: true,
      method: "workbench.action.browser.open",
    });
    expect(executeCommand).toHaveBeenCalledWith(
      "workbench.action.browser.open",
      {
        url: INSTAGRAM_HOME_URL,
        openToSide: true,
      },
    );
  });

  it("reports when no editor-browser command exists", async () => {
    const result = await launchInstagramInEditorTab(
      INSTAGRAM_HOME_URL,
      {
        getCommands: vi.fn().mockResolvedValue(["vscode.env.openExternal"]),
        executeCommand: vi.fn(),
      },
      { parse: (value) => value },
      2,
    );

    expect(result.ok).toBe(false);
    expect(result.error).toContain("openExternal");
  });
});

describe("probeBrowserCommands", () => {
  it("records which candidate commands the host exposes", async () => {
    const probes = await probeBrowserCommands({
      getCommands: vi
        .fn()
        .mockResolvedValue([
          "simpleBrowser.show",
          "workbench.action.browser.open",
        ]),
      executeCommand: vi.fn(),
    });

    expect(probes).toEqual([
      { command: "simpleBrowser.api.open", available: false },
      { command: "simpleBrowser.show", available: true },
      { command: "workbench.action.openBrowserEditor", available: false },
      { command: "workbench.action.browser.open", available: true },
    ]);
  });
});
