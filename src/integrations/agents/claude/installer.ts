import { hookSettings } from "../hook-settings";
export function claudeSettings(directory: string, sender: string) {
  const names = [
    "UserPromptSubmit",
    "PermissionRequest",
    "Notification",
    "Stop",
    "StopFailure",
  ];
  return hookSettings(directory, "claude-hooks-v1.json", sender, names, 5);
}
