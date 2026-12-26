// Bundle into an isolated probe directory. Never write hook input or reply to the agent.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { readHook } from "./hooks";

async function capture() {
  const source = process.argv[2];
  if (source !== "claude" && source !== "codex" && source !== "copilot") return;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 65536) return;
    chunks.push(chunk);
  }
  const observation = readHook(
    source,
    Buffer.concat(chunks).toString("utf8"),
    process.argv[3],
  );
  if (observation)
    appendFileSync(
      join(__dirname, "signals.jsonl"),
      JSON.stringify(observation) + "\n",
    );
}
void capture().catch(() => {
  process.exitCode = 0;
});
