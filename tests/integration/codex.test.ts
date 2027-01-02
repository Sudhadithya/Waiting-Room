import { expect, it } from "vitest";
import { RunManager, type WaitingEvent } from "../../src/core";
import { openHookBridge } from "../../src/integrations/agents/bridge";
import { forwardCodexHook } from "../../src/integrations/agents/codex/adapter";
import {
  realpath,
  mkdtemp,
  readFile,
  writeFile,
  readdir,
  rm,
  symlink,
  mkdir,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { codexSettings } from "../../src/integrations/agents/codex/installer";
import { buildSync } from "esbuild";
import { exec } from "node:child_process";

function input(hook_event_name: string, extra: Record<string, unknown> = {}) {
  return Buffer.from(
    JSON.stringify({
      hook_event_name,
      session_id: "session-private",
      turn_id: "turn-private",
      prompt: "private",
      last_assistant_message: "private",
      tool_input: { value: "private" },
      ...extra,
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
    send: (name: string, extra?: Record<string, unknown>) =>
      forwardCodexHook(bridge.destination, input(name, extra)),
  };
}

it("keeps Codex turns and sessions distinct and treats Stop as unknown", async ({
  onTestFinished,
}) => {
  const host = await listen();
  onTestFinished(host.dispose);
  await host.send("UserPromptSubmit");
  await host.send("UserPromptSubmit", { turn_id: "other" });
  await host.send("UserPromptSubmit", { session_id: "other" });
  await host.send("Stop");
  expect(host.runs.getRuns()).toMatchObject([
    { source: "codex", state: "unknown" },
    { state: "running" },
    { state: "running" },
  ]);
  expect(JSON.stringify(host.events)).not.toContain("private");
});
it("keeps repeated permission signals on one run with unique event IDs", async ({
  onTestFinished,
}) => {
  const host = await listen();
  onTestFinished(host.dispose);
  await host.send("UserPromptSubmit");
  await host.send("PermissionRequest");
  await host.send("PermissionRequest");
  expect(host.runs.getRuns()).toMatchObject([
    { state: "needs_you", attentionReason: "permission" },
  ]);
  expect(host.events[1].eventId).not.toBe(host.events[2].eventId);
  expect(host.events[1].runId).toBe(host.events[2].runId);
  await host.send("Interrupt");
  await host.send("Stop");
  expect(host.runs.getRuns()).toMatchObject([{ state: "cancelled" }]);
});
it("ignores malformed, ambiguous and unrelated hook input", async ({
  onTestFinished,
}) => {
  const host = await listen();
  onTestFinished(host.dispose);
  for (const raw of [
    input("Stop", { turn_id: undefined, prompt_id: "other" }),
    input("Stop", { session_id: "" }),
    input("Stop", { version: 2 }),
    input("Stop", { agent_id: "child" }),
    input("Stop", { last_assistant_message: "x".repeat(65536) }),
    Buffer.from("{"),
    input("StopFailure"),
    input("PreToolUse"),
  ]) {
    expect(await forwardCodexHook(host.destination, raw)).toBe(false);
  }
  expect(host.events).toEqual([]);
});

async function project() {
  const root = await realpath(await mkdtemp(join(tmpdir(), "wr codex-")));
  const sender = join(root, "codex-hook.js");
  return {
    root,
    sender,
    settings: codexSettings(root, sender),
    dispose: () => rm(root, { recursive: true, force: true }),
  };
}
const yes = async () => true;
it("previews a project-only install, honours cancellation and preserves later edits", async ({
  onTestFinished,
}) => {
  const { root, settings, dispose } = await project();
  onTestFinished(dispose);
  expect(settings.path).toBe(join(root, ".codex", "hooks.json"));
  expect(await settings.change("install", async () => false)).toBe("cancelled");
  expect(await readdir(root)).toEqual([]);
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
    "Stop",
    "Interrupt",
  ]);
  expect(await settings.change("install", yes)).toBe("unchanged");
  expect(await settings.change("uninstall", yes)).toBe("removed");
  expect(await settings.installed()).toBe(false);
  await writeFile(settings.path, "custom");
  expect(await settings.change("install", yes)).toBe("conflict");
  expect(await settings.change("uninstall", yes)).toBe("conflict");
  expect(await readFile(settings.path, "utf8")).toBe("custom");
});
it("refuses to follow a redirected project hook directory", async ({
  onTestFinished,
}) => {
  const { root, settings, dispose } = await project();
  onTestFinished(dispose);
  const other = join(root, "other");
  await mkdir(other);
  await symlink(
    other,
    join(root, ".codex"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(await settings.change("install", yes)).toBe("conflict");
  expect(await readdir(other)).toEqual([]);
});
it("delivers through the generated command only with a Codex destination", async ({
  onTestFinished,
}) => {
  const { settings, sender, dispose } = await project();
  onTestFinished(dispose);
  const host = await listen();
  onTestFinished(host.dispose);
  buildSync({
    entryPoints: ["src/codex-hook.ts"],
    bundle: true,
    platform: "node",
    outfile: sender,
  });
  await settings.change("install", yes);
  const hook = JSON.parse(await readFile(settings.path, "utf8")).hooks
    .UserPromptSubmit[0].hooks[0];
  expect(hook).toMatchObject({ type: "command", async: true, timeout: 3 });
  const target = JSON.stringify(host.destination);
  const run = (value: string) =>
    new Promise<void>((resolve, reject) => {
      const child = exec(
        hook.command,
        {
          windowsHide: true,
          env: {
            ...process.env,
            WAITING_ROOM_BRIDGE: target,
            WAITING_ROOM_CODEX_BRIDGE: value,
          },
        },
        (error, out, err) => {
          if (error || out || err)
            reject(error ?? new Error("Unexpected hook output"));
          else resolve();
        },
      );
      child.stdin!.end(input("UserPromptSubmit"));
    });
  await run("");
  expect(host.events).toHaveLength(0);
  await run(target);
  expect(host.runs.getRuns()).toMatchObject([
    { source: "codex", state: "running" },
  ]);
});

it("refuses a project hook path that is actually the user's global Codex directory", () => {
  expect(() =>
    codexSettings(homedir(), join(tmpdir(), "codex-hook.js")),
  ).toThrow();
});
