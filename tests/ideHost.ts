// Run only in an isolated Extension Development Host. The test entry point
// exposes run views to this harness without exporting them in production.
import * as vscode from "vscode";
import { strict as assert } from "node:assert";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { sendHookEvent } from "../src/integrations/agents/bridge";
import { startMonitoring } from "../src/extension";
import { run as exerciseHost } from "./spikes/host";

export function activate(context: vscode.ExtensionContext) {
  return startMonitoring(context.subscriptions);
}

export async function run() {
  const extension = vscode.extensions.all.find(
    (e) => e.packageJSON.name === "waiting-room",
  );
  assert(extension);
  const session: ReturnType<typeof startMonitoring> =
    await extension.activate();
  assert((await vscode.commands.getCommands()).includes("waitingRoom.hello"));
  assert(
    (await vscode.commands.getCommands()).includes(
      "waitingRoom.copilot.status",
    ),
  );
  const capability = await session.copilot.status();
  assert(["unavailable", "unverified"].includes(capability));
  const target = await session.hookDestination();
  assert(target, "Agent bridge did not start");
  const event = {
    version: 1,
    source: "claude",
    runId: "probe",
    eventId: "start",
    state: "running",
    occurredAt: Date.now(),
  } as const;
  await vscode.commands.executeCommand("waitingRoom.disableSession");
  assert(
    await sendHookEvent(target, {
      ...event,
      runId: "disabled",
      eventId: "skipped",
    }),
  );
  assert.equal(session.sessionEnabled, false);
  await exerciseHost();
  assert.deepEqual(session.getRuns(), []);
  await vscode.commands.executeCommand("waitingRoom.enableSession");
  assert.equal(session.sessionEnabled, true);
  await exerciseHost();
  const outcomes = session
    .getRuns()
    .map(({ source, state }) => [source, state]);
  assert.deepEqual(outcomes, [
    ["task", "done"],
    ["task", "done"],
    ["terminal", "done"],
    ["terminal", "failed"],
  ]);
  assert(await sendHookEvent(target, { ...event, occurredAt: Date.now() }));
  assert(
    await sendHookEvent(target, {
      ...event,
      eventId: "permission",
      state: "needs_you",
      attentionReason: "permission",
      occurredAt: Date.now(),
    }),
  );
  const last = session.getRuns().at(-1);
  assert.equal(last?.source, "claude");
  assert.equal(last?.state, "needs_you");
  outcomes.push([last.source, last.state]);
  if (capability === "unverified") {
    for (const name of ["userPromptSubmitted", "agentStop"] as const) {
      assert(
        await session.copilot.forward(
          name,
          Buffer.from(
            JSON.stringify({ sessionId: "synthetic", timestamp: Date.now() }),
          ),
        ),
      );
    }
    assert.equal(await session.copilot.status(), "received");
    assert.equal(session.getRuns().at(-1)?.state, "unknown");
  }
  writeFileSync(
    join(__dirname, "outcomes.json"),
    JSON.stringify({ outcomes, capability }),
  );
}
