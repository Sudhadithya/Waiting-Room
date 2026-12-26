import type { Run } from "./runs";

export type ReturnAction = "show-terminal" | "show-task" | "show-agent";

export function createReturnContext(
  run: Run,
  availableActions: readonly ReturnAction[],
) {
  const { runId, source, workspaceId, state } = run;
  const target =
    source === "terminal"
      ? "show-terminal"
      : source === "task"
        ? "show-task"
        : "show-agent";
  return {
    runId,
    source,
    workspaceId,
    state,
    actions: availableActions.filter((action) => action === target),
  };
}
