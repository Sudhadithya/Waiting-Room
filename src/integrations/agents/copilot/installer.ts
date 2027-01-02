import { lstatSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { hookSettings } from "../hook-settings";

const names = [
  "userPromptSubmitted",
  "agentStop",
  "subagentStart",
  "subagentStop",
];

export function copilotSettings(root: string, sender: string) {
  const project = realpathSync.native(root);
  const github = join(project, ".github");
  const settings = hookSettings(
    join(github, "hooks"),
    "waiting-room.json",
    sender,
    names,
    10,
    true,
  );
  function safeParent() {
    const info = lstatSync(github, { throwIfNoEntry: false });
    return !info || (info.isDirectory() && !info.isSymbolicLink());
  }
  return {
    ...settings,
    async installed() {
      return safeParent() && (await settings.installed());
    },
    async change(
      action: "install" | "uninstall",
      confirm: (content: string) => Promise<boolean>,
    ) {
      if (!safeParent()) return "conflict";
      return settings.change(action, async (content) => {
        const approved = await confirm(content);
        return approved && safeParent();
      });
    },
  };
}
