import { getActivityDescriptor, isActivityId } from "./catalogue";
import {
  ACTIVITY_STATE_KEY,
  type ActivityId,
  type ActivityIntent,
  type ActivityRestoreSource,
  type ActivitySnapshot,
  type ActivityState,
  type ActivityStatus,
} from "./contracts";
import {
  defaultActivityData,
  isActivityData,
  parseActivitySnapshot,
} from "./state";
import type { PersistenceStore } from "../persistence/store";

const TRANSITIONS: Record<
  ActivityIntent,
  Partial<Record<ActivityStatus, ActivityStatus>>
> = {
  start: {
    not_started: "active",
    paused: "active",
    completed: "active",
    skipped: "active",
  },
  resume: {
    paused: "active",
  },
  pause: {
    active: "paused",
  },
  complete: {
    active: "completed",
    paused: "completed",
  },
  skip: {
    active: "skipped",
    paused: "skipped",
  },
};

export class ActivityManager {
  private snapshot: ActivitySnapshot;
  private restoreSource: ActivityRestoreSource;
  private activeActivityId: ActivityId | undefined;

  constructor(
    private readonly store: PersistenceStore,
    private readonly now: () => number = Date.now,
  ) {
    const restored = parseActivitySnapshot(store.get(ACTIVITY_STATE_KEY));
    this.snapshot = restored.snapshot;
    this.restoreSource = restored.source;
    this.activeActivityId = findActiveActivityId(this.snapshot);
  }

  getRestoreSource(): ActivityRestoreSource {
    return this.restoreSource;
  }

  getSnapshot(): ActivitySnapshot {
    return this.snapshot;
  }

  getActiveActivity(): ActivityState | undefined {
    return this.activeActivityId
      ? this.snapshot.activities[this.activeActivityId]
      : undefined;
  }

  onRunFinished(): void {
    // Run completion must not mutate activity state.
  }

  async apply(
    intent: ActivityIntent,
    activityId?: string,
  ): Promise<ActivityState> {
    const targetId = this.resolveTarget(intent, activityId);
    const current = this.snapshot.activities[targetId];
    const nextStatus = TRANSITIONS[intent][current.status];
    if (!nextStatus) {
      throw new Error(
        `Cannot ${intent} activity ${targetId} from ${current.status}.`,
      );
    }

    if (intent === "start" || intent === "resume") {
      await this.pauseOtherActive(targetId);
    }

    const next: ActivityState = {
      ...current,
      status: nextStatus,
      updatedAt: this.now(),
    };
    this.snapshot = {
      ...this.snapshot,
      activities: {
        ...this.snapshot.activities,
        [targetId]: next,
      },
    };
    this.activeActivityId =
      nextStatus === "active" || nextStatus === "paused" ? targetId : undefined;
    this.restoreSource = "stored";
    await this.persist();
    return next;
  }

  async saveData(activityId: string, data: unknown): Promise<ActivityState> {
    if (!isActivityId(activityId)) {
      throw new Error("Unknown activity.");
    }
    if (!isActivityData(activityId, data)) {
      throw new Error("Activity data is invalid.");
    }

    const current = this.snapshot.activities[activityId];
    const next: ActivityState = {
      ...current,
      data,
      updatedAt: this.now(),
    };
    this.snapshot = {
      ...this.snapshot,
      activities: {
        ...this.snapshot.activities,
        [activityId]: next,
      },
    };
    this.restoreSource = "stored";
    await this.persist();
    return next;
  }

  private resolveTarget(
    intent: ActivityIntent,
    activityId?: string,
  ): ActivityId {
    if (intent === "start") {
      if (!activityId || !isActivityId(activityId)) {
        throw new Error("start requires a known activity.");
      }
      if (!getActivityDescriptor(activityId)) {
        throw new Error("Unknown activity.");
      }
      return activityId;
    }

    if (!this.activeActivityId) {
      throw new Error(`Cannot ${intent} because no activity is active.`);
    }
    return this.activeActivityId;
  }

  private async pauseOtherActive(nextId: ActivityId): Promise<void> {
    if (!this.activeActivityId || this.activeActivityId === nextId) {
      return;
    }
    const current = this.snapshot.activities[this.activeActivityId];
    if (current.status !== "active") {
      return;
    }
    this.snapshot = {
      ...this.snapshot,
      activities: {
        ...this.snapshot.activities,
        [this.activeActivityId]: {
          ...current,
          status: "paused",
          updatedAt: this.now(),
        },
      },
    };
  }

  private async persist(): Promise<void> {
    await this.store.update(ACTIVITY_STATE_KEY, this.snapshot);
  }
}

export function emptyActivityData(activityId: ActivityId): unknown {
  return defaultActivityData(activityId);
}

function findActiveActivityId(
  snapshot: ActivitySnapshot,
): ActivityId | undefined {
  const match = Object.values(snapshot.activities).find(
    (state) => state.status === "active" || state.status === "paused",
  );
  return match && isActivityId(match.activityId) ? match.activityId : undefined;
}
