// Run only in an isolated Extension Development Host. The test entry point
// exposes run views to this harness without exporting them in production.
import * as vscode from "vscode";
import { strict as assert } from "node:assert";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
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
  await vscode.commands.executeCommand("waitingRoom.disableSession");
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
  writeFileSync(join(__dirname, "outcomes.json"), JSON.stringify(outcomes));
}
