// Bundle into an isolated probe directory. Never write hook input or reply to the agent.
import {
  appendFileSync,
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { readHook } from "./hooks";

// Only the isolated spike uses this file. Windows mode bits do not describe ACLs.
function privateWindowsPath(path: string) {
  const script = `
    $ErrorActionPreference = 'Stop'
    $acl = Get-Acl -LiteralPath $env:WR_PROBE_PATH
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $sid = [Security.Principal.SecurityIdentifier]
    if ($acl.GetOwner($sid).Value -ne $user) { exit 1 }
    $allowed = @($user, 'S-1-5-18', 'S-1-5-32-544')
    foreach ($rule in $acl.GetAccessRules($true, $true, $sid)) {
      if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $allowed) { exit 1 }
    }
    Write-Output 'private'
  `;
  if (!process.env.SystemRoot) return false;
  const powershell = join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  return (
    execFileSync(
      powershell,
      ["-NoProfile", "-NonInteractive", "-Command", script],
      {
        env: { ...process.env, WR_PROBE_PATH: path },
        windowsHide: true,
        timeout: 5000,
        stdio: ["ignore", "pipe", "ignore"],
        encoding: "utf8",
      },
    ).trim() === "private"
  );
}

function appendObservation(line: string) {
  const directory = lstatSync(__dirname);
  if (!directory.isDirectory()) return;
  const windows = process.platform === "win32";
  if (
    windows
      ? !privateWindowsPath(__dirname)
      : directory.uid !== process.getuid?.() || (directory.mode & 0o077) !== 0
  )
    return;

  const path = join(__dirname, "signals.jsonl");
  const existing = lstatSync(path, { throwIfNoEntry: false });
  if (existing && (!existing.isFile() || existing.nlink !== 1)) return;
  const fd = openSync(path, existing ? "a" : "ax", 0o600);
  try {
    const file = fstatSync(fd);
    if (!file.isFile() || file.nlink !== 1) return;
    if (existing && (existing.dev !== file.dev || existing.ino !== file.ino))
      return;
    if (
      windows
        ? !privateWindowsPath(path)
        : file.uid !== process.getuid?.() || (file.mode & 0o077) !== 0
    )
      return;
    appendFileSync(fd, line);
  } finally {
    closeSync(fd);
  }
}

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
  if (observation) appendObservation(JSON.stringify(observation) + "\n");
}
void capture().catch(() => {
  process.exitCode = 0;
});
