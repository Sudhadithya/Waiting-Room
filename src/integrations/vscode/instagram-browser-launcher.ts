export const INSTAGRAM_HOME_URL = "https://www.instagram.com/";

export const BROWSER_COMMAND_CANDIDATES = [
  "simpleBrowser.api.open",
  "simpleBrowser.show",
  "workbench.action.openBrowserEditor",
  "workbench.action.browser.open",
] as const;

export type BrowserCommandId = (typeof BROWSER_COMMAND_CANDIDATES)[number];

export type BrowserCommandProbe = {
  command: BrowserCommandId;
  available: boolean;
};

export type BrowserLaunchResult = {
  ok: boolean;
  method: BrowserCommandId | null;
  attempted: BrowserCommandId[];
  available: BrowserCommandProbe[];
  error?: string;
};

export type HostCommands = {
  getCommands(filterInternal?: boolean): Thenable<readonly string[]>;
  executeCommand(command: string, ...rest: unknown[]): Thenable<unknown>;
};

export type UriFactory = {
  parse(value: string): unknown;
};

export function isAllowedInstagramUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (url.hostname === "instagram.com" || url.hostname === "www.instagram.com")
    );
  } catch {
    return false;
  }
}

export async function probeBrowserCommands(
  commands: HostCommands,
): Promise<BrowserCommandProbe[]> {
  const registered = new Set(await commands.getCommands(true));
  return BROWSER_COMMAND_CANDIDATES.map((command) => ({
    command,
    available: registered.has(command),
  }));
}

export async function launchInstagramInEditorTab(
  url: string,
  commands: HostCommands,
  uris: UriFactory,
  viewColumnBeside: unknown,
): Promise<BrowserLaunchResult> {
  const available = await probeBrowserCommands(commands);
  const attempted: BrowserCommandId[] = [];

  if (!isAllowedInstagramUrl(url)) {
    return {
      ok: false,
      method: null,
      attempted,
      available,
      error: "Only https://instagram.com URLs are allowed in this spike.",
    };
  }

  const uri = uris.parse(url);

  for (const probe of available) {
    if (!probe.available) {
      continue;
    }

    attempted.push(probe.command);
    try {
      await invokeBrowserCommand(
        probe.command,
        url,
        uri,
        commands,
        viewColumnBeside,
      );
      return {
        ok: true,
        method: probe.command,
        attempted,
        available,
      };
    } catch {
      // Host errors can include the full URL. Try the next candidate silently.
    }
  }

  return {
    ok: false,
    method: null,
    attempted,
    available,
    error: attempted.length
      ? "Editor browser launch failed."
      : "No supported editor-browser command was available. vscode.env.openExternal is not an editor-tab fallback.",
  };
}

async function invokeBrowserCommand(
  command: BrowserCommandId,
  url: string,
  uri: unknown,
  commands: HostCommands,
  viewColumnBeside: unknown,
): Promise<void> {
  switch (command) {
    case "simpleBrowser.api.open":
      await commands.executeCommand(command, uri, {
        preserveFocus: true,
        viewColumn: viewColumnBeside,
      });
      return;
    case "simpleBrowser.show":
      await commands.executeCommand(command, url);
      return;
    case "workbench.action.openBrowserEditor":
      await commands.executeCommand(command, {
        url,
        preserveFocus: true,
      });
      return;
    case "workbench.action.browser.open":
      await commands.executeCommand(command, {
        url,
        openToSide: true,
      });
      return;
  }
}
