import type { Run } from "./runs";
import { isTime } from "./events";

export interface RecommendationPreferences {
  sessionEnabled: boolean;
  ignoredKeys?: readonly string[];
}

const interactive =
  /^(?:bash|zsh|sh|fish|cmd|powershell|pwsh|node|python3?|ipython|irb|jshell|sqlite3|psql|repl|vite|ssh|vim|vi|nvim|nano|emacs|nodemon)(?:\.exe)?$/;

export function isInteractiveExecutable(name: string) {
  return interactive.test(name);
}

const interactiveKey =
  /^(?:vite:preview$|(?:ssh|vim|vi|nvim|nano|emacs|nodemon)(?:\.exe)?:)/;
const watcher =
  /(^|[:.-])(dev|watch|watcher|serve|server|repl|start|interactive)([:.-]|$)/;

export function isWatcherKey(key: string) {
  return watcher.test(key);
}

export function isEligibleForRecommendation(
  run: Run,
  now: number,
  prefs: RecommendationPreferences,
) {
  const key = run.key?.toLowerCase();
  if (
    key &&
    (isInteractiveExecutable(key) ||
      interactiveKey.test(key) ||
      isWatcherKey(key) ||
      prefs.ignoredKeys?.some((k) => k.toLowerCase() === key))
  )
    return false;
  return (
    prefs.sessionEnabled &&
    run.state === "running" &&
    isTime(now) &&
    isTime(run.startedAt) &&
    now - run.startedAt >= 15000
  );
}

export interface ActivityOption {
  id: string;
  category: "micro" | "short" | "extended";
}

export function recommendActivities(
  remainingMs: number,
  activities: readonly ActivityOption[],
  prefs: RecommendationPreferences & { enabledActivityIds: readonly string[] },
): string[] {
  if (
    !prefs.sessionEnabled ||
    !Number.isFinite(remainingMs) ||
    remainingMs < 5000
  )
    return [];
  const band =
    remainingMs < 20000 ? "micro" : remainingMs < 60000 ? "short" : "extended";
  return activities
    .filter(
      (a) =>
        a.category === band &&
        a.id !== "instagram" &&
        prefs.enabledActivityIds.includes(a.id),
    )
    .map((a) => a.id);
}
