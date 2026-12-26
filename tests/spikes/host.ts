// Runs only as --extensionTestsPath in a disposable development host.
import * as v from "vscode";
import { copilotCapability } from "./hooks";
import { observe } from "./ide";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export async function run() {
  const probe = observe();
  const events: unknown[] = [];
  const record = (event: unknown) => {
    events.push(event);
    console.log(JSON.stringify(event));
    writeFileSync(
      join(__dirname, "observations.json"),
      JSON.stringify(events, null, 2),
    );
  };
  const config = v.workspace.getConfiguration("chat");
  const hookCommands = (await v.commands.getCommands(true)).filter(
    (id) => /hook/i.test(id) && /chat|copilot/i.test(id),
  );
  record({
    copilotHooks: copilotCapability(
      v.workspace.isTrusted,
      config.get<boolean>("useHooks"),
    ),
    hookCommands,
    host: v.version,
    platform: process.platform,
    copilot: v.extensions.getExtension("GitHub.copilot-chat")?.packageJSON
      .version,
    useHooks: config.get("useHooks"),
    trusted: v.workspace.isTrusted,
  });
  const now = () => Math.round(performance.now());
  const listeners: v.Disposable[] = [];
  const waitFor = <T>(subscribe: v.Event<T>, match: (event: T) => boolean) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("No matching event within 20 seconds")),
        20000,
      );
      const listener = subscribe((event) => {
        if (!match(event)) return;
        clearTimeout(timer);
        listener.dispose();
        resolve(event);
      });
      listeners.push(listener);
    });
  try {
    const ours = (e: v.TaskExecution) =>
      e.task.definition.type === "waiting-room-spike";
    listeners.push(
      v.tasks.onDidStartTask(({ execution: e }) => {
        if (ours(e)) record(probe.start("task", e, now()));
      }),
      v.tasks.onDidStartTaskProcess(({ execution: e }) => {
        if (ours(e)) {
          probe.process(e);
          record("processStart");
        }
      }),
      v.tasks.onDidEndTaskProcess(({ execution: e, exitCode }) => {
        if (ours(e)) {
          record("processEnd");
          record(probe.end(e, exitCode, now()));
        }
      }),
      v.tasks.onDidEndTask(({ execution: e }) => {
        if (ours(e)) {
          const end = probe.end(e, undefined, now());
          if (end) record(end);
          record("taskEnd");
        }
      }),
    );
    const close = new v.EventEmitter<number>();
    const write = new v.EventEmitter<string>();
    listeners.push(close, write);
    const jobs = [
      new v.ProcessExecution("node", ["--version"]),
      new v.CustomExecution(async () => ({
        onDidWrite: write.event,
        onDidClose: close.event,
        open() {
          setTimeout(() => close.fire(0), 100);
        },
        close() {},
      })),
    ];
    for (const job of jobs) {
      const name = job instanceof v.ProcessExecution ? "process" : "custom";
      const task = new v.Task(
        { type: "waiting-room-spike", name },
        v.TaskScope.Workspace,
        name,
        "Waiting Room",
        job,
        [],
      );
      task.presentationOptions = {
        reveal: v.TaskRevealKind.Never,
        focus: false,
      };
      const finished = waitFor(
        v.tasks.onDidEndTask,
        (e) => ours(e.execution) && e.execution.task.name === name,
      );
      await Promise.all([finished, v.tasks.executeTask(task)]);
    }
    const terminal = v.window.createTerminal({
      name: "Waiting Room probe",
      hideFromUser: true,
      shellPath: process.platform === "win32" ? "powershell.exe" : undefined,
    });
    listeners.push(terminal);
    const integration =
      terminal.shellIntegration ??
      (
        await waitFor(
          v.window.onDidChangeTerminalShellIntegration,
          (e) => e.terminal === terminal,
        )
      ).shellIntegration;
    listeners.push(
      v.window.onDidStartTerminalShellExecution((e) => {
        if (e.terminal === terminal)
          record(probe.start("terminal", e.execution, now()));
      }),
    );
    for (const command of ["node --version", "node -e 'process.exit(7)'"]) {
      const ended = waitFor(
        v.window.onDidEndTerminalShellExecution,
        (e) => e.terminal === terminal,
      );
      integration.executeCommand(command);
      const result = await ended;
      record(probe.end(result.execution, result.exitCode, now()));
    }
  } finally {
    listeners.forEach((l) => l.dispose());
  }
}
