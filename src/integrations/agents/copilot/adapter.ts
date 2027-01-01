import { maxInputBytes } from "../turn-hook";
import { createHash, randomUUID } from "node:crypto";
import { sendHookEvent, type HookDestination } from "../bridge";

export function copilotAdapter() {
  const sessions = new Map<
    string,
    { timestamp: number; runId?: string; pending: number; lastStart: boolean }
  >();
  return async (destination: HookDestination, name: string, raw: Buffer) => {
    if (
      ![
        "userPromptSubmitted",
        "agentStop",
        "subagentStart",
        "subagentStop",
      ].includes(name) ||
      !Buffer.isBuffer(raw) ||
      raw.length > maxInputBytes
    )
      return false;
    let input;
    try {
      input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
    } catch {
      return false;
    }
    if (!input || (input.version !== undefined && input.version !== 1))
      return false;
    const { timestamp, sessionId } = input;
    if (
      !Number.isSafeInteger(timestamp) ||
      Math.abs(Date.now() - timestamp) > 60000 ||
      typeof sessionId !== "string" ||
      !/^[\w.-]{1,128}$/.test(sessionId)
    )
      return false;
    if (name === "subagentStart" || name === "subagentStop") {
      const { transcriptPath, stopReason } = input;
      if (
        typeof transcriptPath !== "string" ||
        !transcriptPath.trim() ||
        transcriptPath.length > 4096 ||
        transcriptPath.includes("\0")
      )
        return false;
      const runId =
        "copilot:subagent:" +
        createHash("sha256")
          .update(JSON.stringify([sessionId, transcriptPath]))
          .digest("hex");
      const state =
        name === "subagentStart"
          ? "running"
          : stopReason === "end_turn"
            ? "done"
            : "unknown";
      return sendHookEvent(destination, {
        version: 1,
        source: "copilot",
        state,
        runId,
        eventId: "copilot:" + randomUUID(),
        occurredAt: timestamp,
      });
    }
    const key = createHash("sha256").update(sessionId).digest("hex");
    const previous = sessions.get(key);
    const start = name === "userPromptSubmitted";
    if (
      previous &&
      (timestamp < previous.timestamp ||
        (timestamp === previous.timestamp && (start || !previous.lastStart)))
    )
      return false;
    if (!previous && sessions.size >= 4096) {
      for (const [id, item] of sessions)
        if (!item.pending && item.timestamp < Date.now() - 60000)
          sessions.delete(id);
      if (sessions.size >= 4096) return false;
    }
    // Native hooks have no turn ID. On overlap close the known run as
    // unknown, then wait for outstanding stops before tracking a fresh turn.
    const pending = Math.max(0, (previous?.pending ?? 0) + (start ? 1 : -1));
    const tracking = start && pending === 1;
    const runId = tracking
      ? "copilot:" + key + ":" + timestamp
      : previous?.runId;
    sessions.set(key, {
      timestamp,
      pending,
      lastStart: start,
      runId: tracking ? runId : undefined,
    });
    if (!runId) return false;
    const state = tracking
      ? "running"
      : name === "agentStop" && input.stopReason === "end_turn"
        ? "done"
        : "unknown";
    return sendHookEvent(destination, {
      version: 1,
      source: "copilot",
      state,
      runId,
      eventId: "copilot:" + randomUUID(),
      occurredAt: timestamp,
    });
  };
}
