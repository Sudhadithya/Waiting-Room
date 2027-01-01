import { expect, it } from "vitest";
import { RunManager, type WaitingEvent } from "../../src/core";
import { openHookBridge } from "../../src/integrations/agents/bridge";
import { copilotAdapter } from "../../src/integrations/agents/copilot/adapter";
import type { CopilotHookName } from "../../src/integrations/vscode/copilot";

async function listen() {
  const runs = new RunManager();
  const events: WaitingEvent[] = [];
  const host = await openHookBridge((event) => {
    events.push(event);
    runs.apply(event);
  });
  const forward = copilotAdapter();
  const now = Date.now();
  function send(
    name: CopilotHookName,
    offset: number,
    sessionId = "private-a",
  ) {
    return forward(
      host.destination,
      name,
      Buffer.from(
        JSON.stringify({
          version: 1,
          sessionId,
          timestamp: now + offset,
          prompt: "private",
          cwd: "private",
        }),
      ),
    );
  }
  return { ...host, runs, events, send, forward, now };
}
const start = "userPromptSubmitted",
  stop = "agentStop";

it("tracks concurrent subagents by opaque run IDs", async ({
  onTestFinished,
}) => {
  const h = await listen();
  onTestFinished(h.dispose);
  const sendSubagent = (name: CopilotHookName, offset: number, path: string) =>
    h.forward(
      h.destination,
      name,
      Buffer.from(
        JSON.stringify({
          sessionId: "private-session",
          timestamp: h.now + offset,
          transcriptPath: path,
          stopReason: "end_turn",
          response: "private response",
        }),
      ),
    );
  await sendSubagent("subagentStart", 1, "C:/private/one.jsonl");
  await sendSubagent("subagentStart", 2, "C:/private/two.jsonl");
  await sendSubagent("subagentStop", 3, "C:/private/two.jsonl");
  await sendSubagent("subagentStop", 4, "C:/private/one.jsonl");
  expect(h.runs.getRuns()).toMatchObject([
    { source: "copilot", state: "unknown" },
    { source: "copilot", state: "unknown" },
  ]);
  expect(h.runs.getRuns()[0].runId).not.toBe(h.runs.getRuns()[1].runId);
  expect(new Set(h.events.map((event) => event.eventId)).size).toBe(
    h.events.length,
  );
  expect(JSON.stringify(h.events)).not.toContain("private");
});

it("pairs native Copilot turns without retaining prompt or session data", async ({
  onTestFinished,
}) => {
  const host = await listen();
  onTestFinished(host.dispose);
  await host.send(start, 0);
  await host.send(start, 1, "private-b");
  await host.send(stop, 2);
  await host.send(start, 3);
  expect(host.runs.getRuns()).toMatchObject([
    {
      source: "copilot",
      state: "unknown",
      startedAt: host.now,
      updatedAt: host.now + 2,
    },
    { state: "running" },
    { state: "running" },
  ]);
  expect(JSON.stringify(host.events)).not.toContain("private");
});

it("keeps root turn stops unknown without a final outcome signal", async ({
  onTestFinished,
}) => {
  const host = await listen();
  onTestFinished(host.dispose);
  const sendStop = (offset: number, stopReason?: string) =>
    host.forward(
      host.destination,
      stop,
      Buffer.from(
        JSON.stringify({
          sessionId: "private-a",
          timestamp: host.now + offset,
          stopReason,
        }),
      ),
    );

  await host.send(start, 0);
  await sendStop(1, "end_turn");
  await host.send(start, 2);
  await sendStop(3, "error");
  await host.send(start, 4);
  await sendStop(5);

  expect(host.runs.getRuns()).toMatchObject([
    { state: "unknown" },
    { state: "unknown" },
    { state: "unknown" },
  ]);
});

it("ignores invalid inputs, unsupported hook names and stale or replayed signals", async ({
  onTestFinished,
}) => {
  const h = await listen();
  onTestFinished(h.dispose);
  const raw = (fields: Record<string, unknown>) =>
    Buffer.from(
      JSON.stringify({ sessionId: "safe", timestamp: h.now, ...fields }),
    );
  for (const bytes of [
    Buffer.from("{"),
    Buffer.from("null"),
    raw({ version: 2 }),
    raw({ sessionId: "" }),
    raw({ timestamp: "now" }),
    raw({ prompt: "x".repeat(65536) }),
    raw({ timestamp: h.now + 70000 }),
    raw({ timestamp: h.now - 70000 }),
  ]) {
    expect(await h.forward(h.destination, start, bytes)).toBe(false);
  }
  await h.send(stop, 1);
  await h.send(start, 0);
  expect(h.events).toEqual([]);
  await h.send(start, 2);
  for (const event of [
    "permissionRequest",
    "subagentStop",
    "Stop",
    "preToolUse",
  ]) {
    expect(
      await h.forward(
        h.destination,
        event,
        Buffer.from(
          JSON.stringify({ sessionId: "safe", timestamp: h.now + 3 }),
        ),
      ),
    ).toBe(false);
  }
  await h.send(start, 2);
  await h.send(stop, 1);
  expect(h.events).toHaveLength(1);
  await h.send(stop, 4);
  await h.send(stop, 4);
  expect(h.events).toHaveLength(2);
});
it("retires an ambiguous turn as unknown until both outstanding stops arrive", async ({
  onTestFinished,
}) => {
  const h = await listen();
  onTestFinished(h.dispose);
  await h.send(start, 0);
  await h.send(start, 1);
  expect(h.runs.getRuns()).toMatchObject([{ state: "unknown" }]);
  await h.send(stop, 2);
  await h.send(stop, 2);
  await h.send(stop, 3);
  await h.send(start, 4);
  expect(h.runs.getRuns()).toMatchObject([
    { state: "unknown" },
    { state: "running" },
  ]);
});
