import { expect, it } from "vitest";
import observations from "../fixtures/epic-1.json";
import { readHook, copilotCapability } from "./hooks";

it("reduces Claude prompt submission to a session signal without prompt or path", () => {
  const input = {
    hook_event_name: "UserPromptSubmit",
    session_id: "session-a",
    prompt: "private",
    cwd: "/private",
    tool_input: { token: "private" },
  };
  expect(readHook("claude", JSON.stringify(input))).toEqual({
    source: "claude",
    event: "UserPromptSubmit",
    state: "running",
    session: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
});
it("separates explicit Claude attention, idle notifications, failed turns and unconfirmed stops", () => {
  const signal = (hook_event_name: string, notification_type?: string) =>
    readHook(
      "claude",
      JSON.stringify({ hook_event_name, notification_type, session_id: "s" }),
    );
  expect(signal("PermissionRequest")?.state).toBe("needs_you");
  expect(signal("Notification", "permission_prompt")?.state).toBe("needs_you");
  expect(signal("Notification", "idle_prompt")).toBeUndefined();
  expect(signal("Stop")?.state).toBe("unknown");
  expect(signal("StopFailure")?.state).toBe("failed");
  expect(signal("SessionStart")?.state).toBeUndefined();
});
it("keeps the Claude panel permission request distinct from the next turn's stop", () => {
  const panel = observations.signals.filter(
    (s) => s.surface === "claude-panel" && s.session === "session-5",
  );
  expect(panel.map(({ event, state }) => [event, state])).toEqual([
    ["UserPromptSubmit", "running"],
    ["PermissionRequest", "needs_you"],
    ["Notification", "needs_you"],
    ["UserPromptSubmit", "running"],
    ["Stop", "unknown"],
  ]);
  for (const { event, session, state } of panel) {
    const payload = JSON.stringify({
      session_id: session,
      hook_event_name: event,
      ...(event === "Notification" && {
        notification_type: "permission_prompt",
      }),
    });
    expect(readHook("claude", payload)).toMatchObject({ event, state });
  }
});

it("rejects malformed, oversized, unknown version or uncorrelatable input without throwing", () => {
  const valid = { session_id: "s", hook_event_name: "Stop" };
  for (const raw of [
    "{",
    "null",
    "[]",
    JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, session_id: 3 }),
    JSON.stringify({ ...valid, session_id: "" }),
    JSON.stringify({ ...valid, text: "x".repeat(65536) }),
  ]) {
    expect(readHook("claude", raw)).toBeUndefined();
  }
});
it("accepts only observed Copilot compatible events, never guessing permission from tool use", () => {
  const signal = (hook_event_name: string) =>
    readHook("copilot", JSON.stringify({ session_id: "a", hook_event_name }));
  expect(signal("UserPromptSubmit")?.state).toBe("running");
  expect(signal("Stop")?.state).toBe("unknown");
  expect(signal("PreToolUse")).toBeUndefined();
  expect(signal("PermissionRequest")).toBeUndefined();
  expect(signal("StopFailure")).toBeUndefined();
});
it("pairs Codex events by session AND turn, rejecting session-only events", () => {
  const signal = (
    hook_event_name: string,
    turn_id?: string,
    session_id = "s",
  ) =>
    readHook("codex", JSON.stringify({ session_id, turn_id, hook_event_name }));
  const start = signal("UserPromptSubmit", "a");
  expect(start?.turn).toMatch(/^[a-f0-9]{64}$/);
  expect(signal("PermissionRequest", "a")).toMatchObject({
    turn: start?.turn,
    state: "needs_you",
  });
  expect(signal("Stop", "a")).toMatchObject({
    turn: start?.turn,
    state: "unknown",
  });
  expect(signal("Stop", "b")?.turn).not.toBe(start?.turn);
  expect(signal("Stop", "a", "other")?.turn).not.toBe(start?.turn);
  expect(signal("Stop")).toBeUndefined();
  expect(signal("StopFailure", "a")).toBeUndefined();
});
it("reads Copilot v1 sessionId only for the configured hook, without inferring an event from text", () => {
  const body = JSON.stringify({
    sessionId: "s",
    timestamp: 123,
    prompt: "agentStop",
  });
  expect(readHook("copilot", body)).toBeUndefined();
  expect(readHook("copilot", body, "userPromptSubmitted")?.state).toBe(
    "running",
  );
  expect(readHook("copilot", body, "agentStop")?.state).toBe("unknown");
  expect(readHook("copilot", body, "postToolUse")).toBeUndefined();
});
it("reports disabled or untrusted Copilot hooks as unavailable and enabled hooks as unverified", () => {
  expect(copilotCapability(true, false)).toBe("unavailable");
  expect(copilotCapability(false, true)).toBe("unavailable");
  expect(copilotCapability(true, undefined)).toBe("unavailable");
  expect(copilotCapability(true, true)).toBe("unverified");
});
