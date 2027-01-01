import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { hookSettings } from "../hook-settings";
export function codexSettings(root: string, sender: string) {
  if (!relative(root, homedir())) throw new Error("Global Codex directory");
  const project = realpathSync.native(root);
  const directory = join(project, ".codex");
  if (
    !relative(project, homedir()) ||
    (process.env.CODEX_HOME && !relative(directory, process.env.CODEX_HOME))
  ) {
    throw new Error("A project hook must not change global Codex settings");
  }
  return hookSettings(
    directory,
    "hooks.json",
    sender,
    ["UserPromptSubmit", "PermissionRequest", "Stop", "Interrupt"],
    3,
  );
}
