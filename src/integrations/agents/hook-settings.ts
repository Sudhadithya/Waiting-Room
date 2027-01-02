import { lstat, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

export function hookSettings(
  directory: string,
  filename: string,
  sender: string,
  names: string[],
  timeout: number,
  copilot = false,
) {
  const path = join(directory, filename);
  const script = sender.replaceAll("\\", "/");
  if (!isAbsolute(sender) || !/^[A-Za-z0-9_ .:()/-]+$/.test(script))
    throw new Error("Unsupported hook path");
  const content =
    (copilot
      ? JSON.stringify({
          version: 1,
          hooks: Object.fromEntries(
            names.map((name) => [
              name,
              [
                {
                  type: "command",
                  command: 'node "' + script + '" "' + name + '"',
                  timeoutSec: timeout,
                },
              ],
            ]),
          ),
        })
      : JSON.stringify({
          hooks: Object.fromEntries(
            names.map((name) => [
              name,
              [
                {
                  hooks: [
                    {
                      type: "command",
                      command: 'node "' + script + '"',
                      async: true,
                      timeout,
                    },
                  ],
                },
              ],
            ]),
          ),
        })) + "\n";

  async function status() {
    try {
      if (!(await lstat(directory)).isDirectory()) return "conflict";
      const info = await lstat(path);
      if (
        info.isFile() &&
        info.nlink === 1 &&
        info.size === Buffer.byteLength(content) &&
        (await readFile(path, "utf8")) === content
      )
        return "installed";
      return "conflict";
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "absent";
      throw error;
    }
  }
  return {
    path,
    installed: async () => (await status()) === "installed",
    async change(
      action: "install" | "uninstall",
      confirm: (content: string) => Promise<boolean>,
    ) {
      const current = await status();
      if (current === "conflict") return "conflict";
      if ((current === "installed") === (action === "install"))
        return "unchanged";
      if (!(await confirm(content))) return "cancelled";
      if ((await status()) !== current) return "conflict";
      if (action === "install") {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        if (!(await lstat(directory)).isDirectory()) return "conflict";
        await writeFile(path, content, { flag: "wx", mode: 0o600 });
        return "installed";
      }
      await unlink(path);
      return "removed";
    },
  };
}
