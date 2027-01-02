import {
  sendCopilotHook,
  type CopilotHookName,
  type HookDestination,
} from "./integrations/agents/bridge";

const names: CopilotHookName[] = [
  "userPromptSubmitted",
  "agentStop",
  "subagentStart",
  "subagentStop",
];

async function main() {
  const name = process.argv[2];
  const configured = process.env.WAITING_ROOM_COPILOT_BRIDGE;
  if (!configured || !names.includes(name as CopilotHookName)) {
    process.stdout.write("{}");
    return;
  }
  try {
    const destination = JSON.parse(configured) as HookDestination;
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > 65536) break;
      chunks.push(chunk);
    }
    if (size <= 65536)
      await sendCopilotHook(
        destination,
        name as CopilotHookName,
        Buffer.concat(chunks),
      );
  } catch {
    // Hooks are observational; errors must not interrupt Copilot.
  }
  process.stdout.write("{}");
}

void main();
