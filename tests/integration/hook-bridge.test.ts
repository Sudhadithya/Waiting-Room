import { expect, it } from "vitest";
import type { WaitingEvent } from "../../src/core";
import { RunManager } from "../../src/core";
import {
  type HookDestination,
  openHookBridge,
  sendHookEvent,
} from "../../src/integrations/agents/bridge";
import { forwardClaudeHook } from "../../src/integrations/agents/claude/adapter";
import { forwardCodexHook } from "../../src/integrations/agents/codex/adapter";
import { copilotAdapter } from "../../src/integrations/agents/copilot/adapter";
import { createConnection } from "node:net";
import { once } from "node:events";

function start(): WaitingEvent {
  return {
    version: 1,
    source: "claude",
    runId: "turn-1",
    eventId: "event-1",
    state: "running",
    occurredAt: Date.now(),
  };
}

it("delivers a normalized agent event only to the selected window", async ({
  onTestFinished,
}) => {
  const received: WaitingEvent[] = [];
  const other: WaitingEvent[] = [];
  const first = await openHookBridge((event) => {
    received.push(event);
  });
  onTestFinished(first.dispose);
  const second = await openHookBridge((event) => {
    other.push(event);
  });
  onTestFinished(second.dispose);
  const event = start();
  expect(await sendHookEvent(first.destination, event)).toBe(true);
  expect(received).toEqual([event]);
  expect(other).toEqual([]);
});

it("keeps concurrent runs in separate IDE window managers", async ({
  onTestFinished,
}) => {
  const firstRuns: WaitingEvent[] = [];
  const secondRuns: WaitingEvent[] = [];
  const first = await openHookBridge((event) => firstRuns.push(event));
  onTestFinished(first.dispose);
  const second = await openHookBridge((event) => secondRuns.push(event));
  onTestFinished(second.dispose);
  const firstEvent = { ...start(), runId: "claude:first", eventId: "first" };
  const secondEvent = {
    ...start(),
    source: "codex" as const,
    runId: "codex:second",
    eventId: "second",
  };
  await Promise.all([
    sendHookEvent(first.destination, firstEvent),
    sendHookEvent(second.destination, secondEvent),
  ]);
  expect(firstRuns).toEqual([firstEvent]);
  expect(secondRuns).toEqual([secondEvent]);
});

it("keeps concurrent Claude, Codex, and Copilot runs in their owning windows", async ({
  onTestFinished,
}) => {
  const firstRuns = new RunManager();
  const secondRuns = new RunManager();
  const first = await openHookBridge((event) => firstRuns.apply(event));
  onTestFinished(first.dispose);
  const second = await openHookBridge((event) => secondRuns.apply(event));
  onTestFinished(second.dispose);
  const firstCopilot = copilotAdapter();
  const secondCopilot = copilotAdapter();
  const timestamp = Date.now();
  const claude = (hook_event_name: string) =>
    Buffer.from(
      JSON.stringify({
        hook_event_name,
        session_id: "claude-session",
        prompt_id: "claude-turn",
      }),
    );
  const codex = (hook_event_name: string) =>
    Buffer.from(
      JSON.stringify({
        hook_event_name,
        session_id: "codex-session",
        turn_id: "codex-turn",
      }),
    );
  const copilot = (sessionId: string, stopReason?: string) =>
    Buffer.from(JSON.stringify({ sessionId, timestamp, stopReason }));

  const starts = await Promise.all([
    forwardClaudeHook(first.destination, claude("UserPromptSubmit")),
    forwardCodexHook(second.destination, codex("UserPromptSubmit")),
    firstCopilot(first.destination, "userPromptSubmitted", copilot("first")),
    secondCopilot(second.destination, "userPromptSubmitted", copilot("second")),
  ]);
  const stops = await Promise.all([
    firstCopilot(first.destination, "agentStop", copilot("first", "end_turn")),
    secondCopilot(
      second.destination,
      "agentStop",
      copilot("second", "end_turn"),
    ),
  ]);

  expect(starts).toEqual([true, true, true, true]);
  expect(stops).toEqual([true, true]);
  expect(firstRuns.getRuns()).toHaveLength(2);
  expect(
    firstRuns.getRuns().map(({ source, state }) => ({ source, state })),
  ).toEqual(
    expect.arrayContaining([
      { source: "claude", state: "running" },
      { source: "copilot", state: "unknown" },
    ]),
  );
  expect(secondRuns.getRuns()).toHaveLength(2);
  expect(
    secondRuns.getRuns().map(({ source, state }) => ({ source, state })),
  ).toEqual(
    expect.arrayContaining([
      { source: "codex", state: "running" },
      { source: "copilot", state: "unknown" },
    ]),
  );
  const firstRunIds = new Set(firstRuns.getRuns().map((run) => run.runId));
  expect(secondRuns.getRuns().some((run) => firstRunIds.has(run.runId))).toBe(
    false,
  );
});

function frame(destination: HookDestination, event: unknown = start()) {
  return JSON.stringify({ token: destination.token, event }) + "\n";
}

async function transmit(path: string, ...parts: (string | Buffer)[]) {
  const socket = createConnection(path);
  const result = new Promise<boolean>((resolve) => {
    socket.on("error", () => resolve(false));
    socket.on("close", () => resolve(false));
    socket.once("data", (value) => resolve(value.toString() === "1"));
  });
  await once(socket, "connect");
  for (const part of parts) {
    socket.write(part);
    if (parts.length > 1) await new Promise((done) => setTimeout(done, 15));
  }
  socket.end();
  return result;
}

it("waits for the newline across fragmented writes and discards truncated connections", async ({
  onTestFinished,
}) => {
  const events: WaitingEvent[] = [];
  const bridge = await openHookBridge((e) => {
    events.push(e);
  });
  onTestFinished(bridge.dispose);
  const { destination } = bridge;
  const event = start();
  const line = frame(destination, event);
  expect(await transmit(destination.path, line.slice(0, -1))).toBe(false);
  expect(
    await transmit(destination.path, line.slice(0, 17), line.slice(17)),
  ).toBe(true);
  expect(events).toEqual([event]);
});

it("rejects untrusted or stale frames without disabling subsequent delivery", async ({
  onTestFinished,
}) => {
  const events: WaitingEvent[] = [];
  const { destination, dispose } = await openHookBridge((e) => {
    events.push(e);
  });
  onTestFinished(dispose);
  const event = start();
  const line = frame(destination, event);
  for (const invalid of [
    "{bad json}\n",
    Buffer.from([0xff, 10]),
    line + line,
    " ".repeat(4096) + line,
    frame({ ...destination, token: "wrong" }),
    JSON.stringify({ token: destination.token, event, prompt: "private" }) +
      "\n",
    ...[
      { version: 2 },
      { source: "terminal" },
      { source: "task" },
      { prompt: "private" },
      { cwd: "private" },
      { workspaceId: "another" },
      { sourceSessionId: "private" },
      { key: "private" },
      { occurredAt: Date.now() - 120000 },
      { occurredAt: Date.now() + 120000 },
      { state: "invalid" },
    ].map((fields) => frame(destination, { ...event, ...fields })),
  ]) {
    expect(await transmit(destination.path, invalid)).toBe(false);
  }
  expect(await sendHookEvent(destination, event)).toBe(true);
  expect(events).toEqual([event]);
});

it("closes unfinished connections on disposal and fails closed for late senders", async () => {
  const received: WaitingEvent[] = [];
  const bridge = await openHookBridge((e) => {
    received.push(e);
  });
  const socket = createConnection(bridge.destination.path);
  socket.on("error", () => {});
  const closed = new Promise((resolve) => socket.once("close", resolve));
  try {
    await once(socket, "connect");
    socket.write("{");
    await new Promise((done) => setTimeout(done, 40));
    bridge.dispose();
    expect(
      await Promise.race([
        closed.then(() => true),
        new Promise((resolve) => setTimeout(() => resolve(false), 500)),
      ]),
    ).toBe(true);
    expect(await sendHookEvent(bridge.destination, start())).toBe(false);
    expect(received).toEqual([]);
  } finally {
    socket.destroy();
  }
});

it("validates a snapshot before handing it to IPC, even if the caller reuses the object", async ({
  onTestFinished,
}) => {
  const received: WaitingEvent[] = [];
  const { destination, dispose } = await openHookBridge((e) => {
    received.push(e);
  });
  onTestFinished(dispose);
  const event = start();
  const sending = sendHookEvent(destination, event);
  event.state = "done";
  expect(await sending).toBe(true);
  expect(received[0].state).toBe("running");
  expect(await sendHookEvent({ ...destination, path: "" }, event)).toBe(false);
  expect(await sendHookEvent(destination, { ...event, cwd: "private" })).toBe(
    false,
  );
});

it("releases connection capacity after each acknowledged event", async ({
  onTestFinished,
}) => {
  let count = 0;
  const bridge = await openHookBridge(() => {
    count++;
  });
  onTestFinished(bridge.dispose);
  for (let i = 0; i < 40; i++) {
    const event = { ...start(), eventId: "e" + i };
    expect(await sendHookEvent(bridge.destination, event)).toBe(true);
  }
  expect(count).toBe(40);
});
