import { exec } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSync } from "esbuild";
import { expect, it } from "vitest";
import { RunManager, type WaitingEvent } from "../../src/core";
import { copilotSettings } from "../../src/integrations/agents/copilot/installer";
import { copilotAdapter } from "../../src/integrations/agents/copilot/adapter";
import {
  openHookBridge,
  sendCopilotHook,
} from "../../src/integrations/agents/bridge";

async function workspace() {
  const root = await mkdtemp(join(tmpdir(), "wr copilot-"));
  const sender = join(root, "copilot-hook.js");
  return {
    root,
    sender,
    settings: copilotSettings(root, sender),
    dispose: () => rm(root, { recursive: true, force: true }),
  };
}

it("previews and reverses an exact Copilot CLI hook file", async ({
  onTestFinished,
}) => {
  const { root, settings, dispose } = await workspace();
  onTestFinished(dispose);
  expect(await settings.change("install", async () => false)).toBe("cancelled");
  expect(await readdir(root)).toEqual([]);
  let preview = "";
  expect(
    await settings.change("install", async (content) => {
      preview = content;
      return true;
    }),
  ).toBe("installed");
  expect(settings.path).toBe(
    join(root, ".github", "hooks", "waiting-room.json"),
  );
  expect(JSON.parse(preview)).toMatchObject({
    version: 1,
    hooks: {
      userPromptSubmitted: [
        {
          type: "command",
          command: expect.stringContaining('"userPromptSubmitted"'),
          timeoutSec: 10,
        },
      ],
    },
  });
  expect(preview).not.toContain("WAITING_ROOM_COPILOT_BRIDGE");
  expect(await settings.installed()).toBe(true);
  expect(await settings.change("install", async () => true)).toBe("unchanged");
  expect(await settings.change("uninstall", async () => true)).toBe("removed");
  expect(await settings.installed()).toBe(false);
});

it("refuses a redirected .github hook directory", async ({
  onTestFinished,
}) => {
  const { root, settings, dispose } = await workspace();
  onTestFinished(dispose);
  const outside = await mkdtemp(join(tmpdir(), "wr outside-"));
  onTestFinished(() => rm(outside, { recursive: true, force: true }));
  await symlink(
    outside,
    join(root, ".github"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(await settings.change("install", async () => true)).toBe("conflict");
  expect(await readdir(outside)).toEqual([]);
});

it("forwards live-format CLI hook events through the owning window bridge", async ({
  onTestFinished,
}) => {
  const { settings, sender, dispose } = await workspace();
  onTestFinished(dispose);
  const runs = new RunManager();
  const events: WaitingEvent[] = [];
  const adapter = copilotAdapter();
  const holder: {
    destination?: Awaited<ReturnType<typeof openHookBridge>>["destination"];
  } = {};
  const host = await openHookBridge(
    (event) => {
      events.push(event);
      runs.apply(event);
    },
    (name, raw) => adapter(holder.destination!, name, raw),
  );
  holder.destination = host.destination;
  onTestFinished(host.dispose);
  buildSync({
    entryPoints: ["src/copilot-hook.ts"],
    bundle: true,
    platform: "node",
    outfile: sender,
  });
  expect(await settings.change("install", async () => true)).toBe("installed");
  const config = JSON.parse(await readFile(settings.path, "utf8"));
  const start = config.hooks.userPromptSubmitted[0].command;
  const stop = config.hooks.agentStop[0].command;
  const subagentStart = config.hooks.subagentStart[0].command;
  const subagentStop = config.hooks.subagentStop[0].command;
  const invoke = (command: string, input: Record<string, unknown>) =>
    new Promise<string>((resolve, reject) => {
      const child = exec(
        command,
        {
          windowsHide: true,
          env: {
            ...process.env,
            WAITING_ROOM_COPILOT_BRIDGE: JSON.stringify(host.destination),
          },
        },
        (error, stdout, stderr) => {
          if (error || stderr) reject(error ?? new Error(stderr));
          else resolve(stdout);
        },
      );
      child.stdin!.end(JSON.stringify(input));
    });
  const now = Date.now();
  const root = {
    sessionId: "private-session",
    timestamp: now,
    prompt: "secret",
  };
  expect(await invoke(start, root)).toBe("{}");
  expect(
    await invoke(subagentStart, {
      ...root,
      transcriptPath: "C:/private/agent.jsonl",
    }),
  ).toBe("{}");
  expect(
    await invoke(subagentStop, {
      ...root,
      timestamp: now + 1,
      agentId: "private-agent",
      transcriptPath: "C:/private/agent.jsonl",
      response: "secret output",
    }),
  ).toBe("{}");
  expect(await invoke(stop, { ...root, timestamp: now + 2 })).toBe("{}");
  expect(runs.getRuns()).toMatchObject([
    { source: "copilot", state: "unknown" },
    { source: "copilot", state: "unknown" },
  ]);
  expect(events).toHaveLength(4);
  expect(new Set(events.map((event) => event.runId)).size).toBe(2);
  expect(JSON.stringify(events)).not.toContain("private");
  expect(JSON.stringify(events)).not.toContain("secret");
});

it("does not forward without its window-local destination", async ({
  onTestFinished,
}) => {
  const { settings, sender, dispose } = await workspace();
  onTestFinished(dispose);
  buildSync({
    entryPoints: ["src/copilot-hook.ts"],
    bundle: true,
    platform: "node",
    outfile: sender,
  });
  await settings.change("install", async () => true);
  const command = JSON.parse(await readFile(settings.path, "utf8")).hooks
    .agentStop[0].command;
  const output = await new Promise<string>((resolve, reject) => {
    const child = exec(command, { windowsHide: true }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
    child.stdin!.end(
      JSON.stringify({ sessionId: "private-session", timestamp: Date.now() }),
    );
  });
  expect(output).toBe("{}");
});

it("routes concurrent Copilot CLI sessions to their own IDE windows", async ({
  onTestFinished,
}) => {
  const firstRuns = new RunManager();
  const secondRuns = new RunManager();
  const firstAdapter = copilotAdapter();
  const secondAdapter = copilotAdapter();
  const firstHolder: {
    destination?: Awaited<ReturnType<typeof openHookBridge>>["destination"];
  } = {};
  const first = await openHookBridge(
    (event) => firstRuns.apply(event),
    (name, raw) => firstAdapter(firstHolder.destination!, name, raw),
  );
  firstHolder.destination = first.destination;
  const secondHolder: {
    destination?: Awaited<ReturnType<typeof openHookBridge>>["destination"];
  } = {};
  const second = await openHookBridge(
    (event) => secondRuns.apply(event),
    (name, raw) => secondAdapter(secondHolder.destination!, name, raw),
  );
  secondHolder.destination = second.destination;
  onTestFinished(() => {
    first.dispose();
    second.dispose();
  });
  const timestamp = Date.now();
  const input = (sessionId: string, at: number) =>
    Buffer.from(JSON.stringify({ sessionId, timestamp: at }));
  await Promise.all([
    sendCopilotHook(
      first.destination,
      "userPromptSubmitted",
      input("session-first", timestamp),
    ),
    sendCopilotHook(
      second.destination,
      "userPromptSubmitted",
      input("session-second", timestamp),
    ),
  ]);
  await Promise.all([
    sendCopilotHook(
      first.destination,
      "agentStop",
      input("session-first", timestamp + 1),
    ),
    sendCopilotHook(
      second.destination,
      "agentStop",
      input("session-second", timestamp + 1),
    ),
  ]);
  expect(firstRuns.getRuns()).toMatchObject([
    { source: "copilot", state: "unknown" },
  ]);
  expect(secondRuns.getRuns()).toMatchObject([
    { source: "copilot", state: "unknown" },
  ]);
  expect(firstRuns.getRuns()[0].runId).not.toBe(secondRuns.getRuns()[0].runId);
});
