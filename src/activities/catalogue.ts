import type { ActivityDescriptor, ActivityId } from "./contracts";

export const ACTIVITY_CATALOGUE: readonly ActivityDescriptor[] = [
  {
    id: "intent-note",
    title: "Intent Note",
    description: "Write what you want to inspect when the run finishes.",
    category: "short",
    estimatedDurationSeconds: 45,
    enabledByDefault: true,
    persistence: "persistent",
  },
  {
    id: "word-puzzle",
    title: "Word Puzzle",
    description: "A local puzzle you can leave and resume later.",
    category: "extended",
    estimatedDurationSeconds: 120,
    enabledByDefault: true,
    persistence: "persistent",
  },
  {
    id: "developer-trivia",
    title: "Developer Trivia",
    description: "One short question from a bundled local set.",
    category: "micro",
    estimatedDurationSeconds: 15,
    enabledByDefault: true,
    persistence: "session",
  },
  {
    id: "micro-break",
    title: "Micro-break",
    description: "A short eye-rest, stretch, or breathing prompt.",
    category: "micro",
    estimatedDurationSeconds: 20,
    enabledByDefault: true,
    persistence: "session",
  },
  {
    id: "instagram",
    title: "Instagram",
    description: "Optional. Opens in an editor browser tab when you choose it.",
    category: "extended",
    estimatedDurationSeconds: 90,
    enabledByDefault: false,
    persistence: "persistent",
  },
];

export function getActivityDescriptor(
  activityId: string,
): ActivityDescriptor | undefined {
  return ACTIVITY_CATALOGUE.find((activity) => activity.id === activityId);
}

export function isActivityId(value: string): value is ActivityId {
  return ACTIVITY_CATALOGUE.some((activity) => activity.id === value);
}
