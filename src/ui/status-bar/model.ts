import type { Run, RunState } from "../../core";
import { selectPrimaryRun } from "../sidebar/view-model";

export interface StatusBarModel {
  text: string;
  tooltip: string;
  state: "disabled" | "idle" | RunState;
}

export function createStatusBarModel(
  runs: readonly Run[],
  sessionEnabled: boolean,
): StatusBarModel {
  if (!sessionEnabled) {
    return {
      text: "$(circle-slash) Waiting Room off",
      tooltip:
        "Waiting Room is disabled for this session. Click to open the sidebar.",
      state: "disabled",
    };
  }

  const run = selectPrimaryRun(runs);
  if (!run) {
    return {
      text: "$(watch) Waiting Room",
      tooltip: "No execution is being tracked. Click to open the sidebar.",
      state: "idle",
    };
  }

  const label = [run.source, run.key, run.state].filter(Boolean).join(" · ");
  return {
    text: `$(watch) ${statusLabel(run.state)}`,
    tooltip: `${label}. Click to open the sidebar. Waiting Room will not switch focus on its own.`,
    state: run.state,
  };
}

function statusLabel(state: RunState): string {
  switch (state) {
    case "running":
      return "Waiting Room running";
    case "needs_you":
      return "Waiting Room needs you";
    case "done":
      return "Waiting Room done";
    case "failed":
      return "Waiting Room failed";
    case "cancelled":
      return "Waiting Room cancelled";
    case "unknown":
      return "Waiting Room unknown";
  }
}
