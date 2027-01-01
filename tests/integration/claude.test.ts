import { expect, it } from "vitest";
import { RunManager, type WaitingEvent } from "../../src/core";
import { openHookBridge } from "../../src/integrations/agents/bridge";
import { forwardClaudeHook } from "../../src/integrations/agents/claude/adapter";
import { mkdtemp, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeSettings } from "../../src/integrations/agents/claude/installer";
import { buildSync } from "esbuild";
import { exec } from "node:child_process";

function input(hook_event_name: string, fields: Record<string, unknown> = {}) {
  return Buffer.from(
    JSON.stringify({
      hook_event_name,
      session_id: "session-private",
      prompt_id: "prompt-private",
      prompt: "private",
      tool_input: { secret: "private" },
      ...fields,
    }),
  );
}

async function listen() {
  const runs = new RunManager();
  const events: WaitingEvent[] = [];
  const bridge = await openHookBridge((event) => {
    events.push(event);
    runs.apply(event);
  });
  return {
    ...bridge,
    events,
    runs,
    send: (name: string, fields?: Record<string, unknown>) =>
      forwardClaudeHook(bridge.destination, input(name, fields)),
  };
}

it("delivers a Claude start with opaque IDs through the local bridge", async ({
  onTestFinished,
}) => {
  const host = await listen();
  onTestFinished(host.dispose);
  expect(await host.send("UserPromptSubmit")).toBe(true);
  expect(host.runs.getRuns()).toMatchObject([
    { source: "claude", state: "running" },
  ]);
  expect(JSON.stringify(host.events)).not.toContain("private");
});

it("emits unique IDs for paired permission hooks and keeps overlapping prompts separate", async ({
  onTestFinished,
}) => {
  const host = await listen();
  onTestFinished(host.dispose);
  const second = { prompt_id: "turn-b" };
  await host.send("UserPromptSubmit");
  await host.send("UserPromptSubmit", second);
  await host.send("PermissionRequest");
  await host.send("Notification", { notification_type: "permission_prompt" });
  expect(host.events[2].eventId).not.toBe(host.events[3].eventId);
  expect(host.events[2].runId).toBe(host.events[3].runId);
  expect(new Set(host.events.map((event) => event.eventId)).size).toBe(
    host.events.length,
  );
  expect(host.runs.getRuns()).toMatchObject([
    { state: "needs_you", attentionReason: "permission" },
    { state: "running" },
  ]);
  await host.send("Stop", second);
  expect(host.runs.getRuns()).toMatchObject([
    { state: "needs_you" },
    { state: "unknown" },
  ]);
  await host.send("StopFailure");
  await host.send("UserPromptSubmit");
  expect(host.runs.getRuns()).toMatchObject([
    { state: "failed" },
    { state: "unknown" },
  ]);
});

it("drops ambiguous, oversized and malformed payloads without emitting run data", async ({
  onTestFinished,
}) => {
  const host = await listen();
  onTestFinished(host.dispose);
  for (const raw of [
    input("Stop", { prompt_id: undefined }),
    input("Stop", { session_id: {} }),
    input("Stop", { version: 2 }),
    input("Stop", { agent_id: "subagent" }),
    input("SessionStart"),
    input("Notification", { notification_type: "idle_prompt" }),
    input("UserPromptSubmit", { prompt: "x".repeat(65536) }),
    Buffer.from("null"),
    Buffer.from("{"),
    Buffer.from([0xff]),
  ]) {
    expect(await forwardClaudeHook(host.destination, raw)).toBe(false);
  }
  expect(host.events).toEqual([]);
});

async function workspace() {
  const dir = await mkdtemp(join(tmpdir(), "wr claude-"));
  const sender = join(dir, "claude-hook.js");
  return {
    dir,
    sender,
    settings: claudeSettings(dir, sender),
    dispose: () => rm(dir, { recursive: true, force: true }),
  };
}

it("previews an isolated settings file, respects cancellation and undoes only unchanged installs", async ({
  onTestFinished,
}) => {
  const { dir, settings, dispose } = await workspace();
  onTestFinished(dispose);
  const yes = async () => true;
  expect(await settings.change("install", async () => false)).toBe("cancelled");
  expect(await readdir(dir)).toEqual([]);
  let preview = "";
  expect(
    await settings.change("install", async (content) => {
      preview = content;
      return true;
    }),
  ).toBe("installed");
  expect(await readFile(settings.path, "utf8")).toBe(preview);
  expect(Object.keys(JSON.parse(preview).hooks)).toEqual([
    "UserPromptSubmit",
    "PermissionRequest",
    "Notification",
    "Stop",
    "StopFailure",
  ]);
  expect(await settings.installed()).toBe(true);
  expect(await settings.change("install", yes)).toBe("unchanged");
  expect(await settings.change("uninstall", async () => false)).toBe(
    "cancelled",
  );
  expect(await settings.change("uninstall", yes)).toBe("removed");
  expect(await settings.installed()).toBe(false);
  await settings.change("install", yes);
  expect(
    await settings.change("uninstall", async () => {
      await writeFile(settings.path, "edited");
      return true;
    }),
  ).toBe("conflict");
  expect(await settings.change("install", yes)).toBe("conflict");
  expect(await settings.installed()).toBe(false);
  expect(await readFile(settings.path, "utf8")).toBe("edited");
  expect(() => claudeSettings(dir, join(dir, "$unsafe.js"))).toThrow();
});

it("runs the installed command silently with and without a selected host", async ({
  onTestFinished,
}) => {
  const { settings, dispose, sender } = await workspace();
  onTestFinished(dispose);
  const host = await listen();
  onTestFinished(host.dispose);
  buildSync({
    entryPoints: ["src/claude-hook.ts"],
    bundle: true,
    platform: "node",
    outfile: sender,
  });
  await settings.change("install", async () => true);
  const config = JSON.parse(await readFile(settings.path, "utf8"));
  const hook = config.hooks.UserPromptSubmit[0].hooks[0];
  expect(hook).toMatchObject({ type: "command", async: true, timeout: 5 });
  const destination = JSON.stringify(host.destination);
  const run = (value: string, raw: Buffer) =>
    new Promise<void>((resolve, reject) => {
      const child = exec(
        hook.command,
        {
          windowsHide: true,
          env: { ...process.env, WAITING_ROOM_BRIDGE: value },
        },
        (error, out, err) => {
          if (error || out || err)
            reject(error ?? new Error("Unexpected hook output"));
          else resolve();
        },
      );
      child.stdin!.end(raw);
    });
  await run("", input("UserPromptSubmit"));
  await run(destination, Buffer.from("{"));
  expect(host.events).toHaveLength(0);
  await run(destination, input("UserPromptSubmit"));
  expect(host.runs.getRuns()).toMatchObject([{ state: "running" }]);
});
