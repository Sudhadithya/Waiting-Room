import {
  createReturnContext,
  isEligibleForRecommendation,
  recommendActivities,
  type Run,
  type RunState,
} from "../../core";
import { ACTIVITY_CATALOGUE } from "../../activities/catalogue";
import {
  INSTAGRAM_DISCLAIMER,
  type ActivityDescriptor,
  type ActivityRestoreSource,
  type ActivityState,
} from "../../activities/contracts";
import type { ActivityManager } from "../../activities/manager";

export interface RunEstimate {
  totalMs: number;
  remainingMs: number;
}

export interface SidebarSession {
  runs: readonly Run[];
  now: number;
  sessionEnabled: boolean;
  estimate(run: Run, now: number): RunEstimate;
}

export interface WaitingRoomViewModel {
  restoreSource: ActivityRestoreSource;
  runSummary: {
    status: "idle" | RunState;
    detail: string;
  };
  recommendation: {
    activityIds: string[];
    detail: string;
  };
  activities: Array<
    ActivityDescriptor & {
      state: ActivityState;
    }
  >;
  activeActivity: ActivityState | null;
  returnState: {
    available: boolean;
    detail: string;
  };
  instagramDisclaimer: typeof INSTAGRAM_DISCLAIMER;
}

const idleSession: SidebarSession = {
  runs: [],
  now: 0,
  sessionEnabled: true,
  estimate: () => ({ totalMs: 60000, remainingMs: 60000 }),
};

export function createWaitingRoomViewModel(
  manager: ActivityManager,
  session: SidebarSession = idleSession,
): WaitingRoomViewModel {
  const snapshot = manager.getSnapshot();
  const primary = selectPrimaryRun(session.runs);
  return {
    restoreSource: manager.getRestoreSource(),
    runSummary: summarizeRun(primary, session),
    recommendation: summarizeRecommendation(primary, session),
    activities: ACTIVITY_CATALOGUE.map((descriptor) => ({
      ...descriptor,
      state: snapshot.activities[descriptor.id],
    })),
    activeActivity: manager.getActiveActivity() ?? null,
    returnState: summarizeReturn(primary),
    instagramDisclaimer: INSTAGRAM_DISCLAIMER,
  };
}

export function selectPrimaryRun(runs: readonly Run[]): Run | undefined {
  return [...runs].sort((left, right) => {
    const rank = (run: Run) =>
      run.state === "needs_you" ? 0 : run.state === "running" ? 1 : 2;
    return rank(left) - rank(right) || right.updatedAt - left.updatedAt;
  })[0];
}

function summarizeRun(
  run: Run | undefined,
  session: SidebarSession,
): WaitingRoomViewModel["runSummary"] {
  if (!run) {
    return {
      status: "idle",
      detail: "No execution is being tracked.",
    };
  }

  const elapsedSeconds = elapsedSecondsFor(run, session.now);
  const estimate = session.estimate(run, session.now);
  const remainingSeconds = Math.round(estimate.remainingMs / 1000);
  const label = [run.source, run.key, run.state].filter(Boolean).join(" · ");
  if (run.state === "running" || run.state === "needs_you") {
    return {
      status: run.state,
      detail: `${label} · ${elapsedSeconds}s elapsed · about ${remainingSeconds}s remaining. This estimate is a hint, not a guarantee.`,
    };
  }
  return {
    status: run.state,
    detail: `${label}. The activity can continue independently.`,
  };
}

function summarizeRecommendation(
  run: Run | undefined,
  session: SidebarSession,
): WaitingRoomViewModel["recommendation"] {
  if (!session.sessionEnabled) {
    return {
      activityIds: [],
      detail: "Waiting Room is disabled for this session.",
    };
  }
  if (!run || run.state !== "running") {
    return {
      activityIds: [],
      detail:
        "Recommendations appear after a run passes the activation threshold.",
    };
  }
  if (
    !isEligibleForRecommendation(run, session.now, {
      sessionEnabled: session.sessionEnabled,
    })
  ) {
    return {
      activityIds: [],
      detail:
        "This run is still inside the 15-second threshold or is excluded from recommendations.",
    };
  }

  const remainingMs = session.estimate(run, session.now).remainingMs;
  const activityIds = recommendActivities(
    remainingMs,
    ACTIVITY_CATALOGUE.map((activity) => ({
      id: activity.id,
      category: activity.category,
    })),
    {
      sessionEnabled: session.sessionEnabled,
      enabledActivityIds: ACTIVITY_CATALOGUE.filter(
        (activity) => activity.enabledByDefault,
      ).map((activity) => activity.id),
    },
  );
  if (activityIds.length === 0) {
    return {
      activityIds,
      detail:
        "No activity is suggested for the current remaining-time estimate. You can still choose any activity.",
    };
  }
  const titles = activityIds
    .map(
      (id) =>
        ACTIVITY_CATALOGUE.find((activity) => activity.id === id)?.title ?? id,
    )
    .join(", ");
  return {
    activityIds,
    detail: `Suggested: ${titles}. Starting an activity is always your choice.`,
  };
}

function summarizeReturn(
  run: Run | undefined,
): WaitingRoomViewModel["returnState"] {
  if (!run || run.state === "running") {
    return {
      available: false,
      detail:
        "Return actions appear when a connected run finishes or needs you.",
    };
  }

  const context = createReturnContext(run, [
    "show-terminal",
    "show-task",
    "show-agent",
  ]);
  const action = context.actions[0];
  if (!action) {
    return {
      available: false,
      detail: `${run.source} · ${run.state}. No return action is available from the host.`,
    };
  }
  return {
    available: true,
    detail: `${run.source} · ${run.state}. You can return to the ${run.source} when you are ready. Waiting Room will not switch focus for you.`,
  };
}

function elapsedSecondsFor(run: Run, now: number): number {
  if (run.startedAt === undefined) {
    return 0;
  }
  return Math.max(0, Math.round((now - run.startedAt) / 1000));
}
