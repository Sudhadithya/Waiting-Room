import type { HookDestination } from "./bridge";
import { maxInputBytes } from "./turn-hook";

// Observers must never return control instructions or expose input on errors.
export function observe(
  target: string | undefined,
  forward: (destination: HookDestination, raw: Buffer) => Promise<boolean>,
) {
  void send().catch(() => {});
  async function send() {
    if (!target) return;
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > maxInputBytes) return;
      chunks.push(chunk);
    }
    await forward(JSON.parse(target), Buffer.concat(chunks));
  }
}
