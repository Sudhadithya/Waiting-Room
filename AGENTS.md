# Waiting Room engineering guide

- Install dependencies with `npm ci`.
- Build with `npm run build`.
- Run tests with `npm test`.
- Lint with `npm run lint`.
- Check types with `npm run typecheck`.
- Check formatting with `npm run format:check`.

## Source of truth

Before making a change, read:

- `docs/maintainers/PRD.md`
- `docs/architecture/README.md`
- `docs/decisions/README.md`
- The relevant contract in `docs/contracts/`
- `CONTRIBUTING.md`

If these files conflict, stop and identify the conflict. Do not silently choose an interpretation. `docs/decisions/README.md` records binding product decisions; contracts define implementation boundaries.

## Product identity

Waiting Room is a local-first developer companion that:

1. Detects relevant background execution.
2. Recommends optional activities based on deterministic remaining-time estimates.
3. Preserves activity progress.
4. Notifies without stealing focus.
5. Helps the developer return to the relevant work.

Its differentiator is seamless return, not a large game catalogue.

## Non-negotiable product rules

- Never steal focus.
- Never automatically open an activity.
- Never stop, cancel, or alter the user's build, task, terminal, or agent execution.
- Never destroy activity state because an execution finishes.
- Run lifecycle and activity lifecycle are independent.
- User may continue an activity after the associated run finishes.
- Waiting Room can be disabled for a session; disabling it must not affect underlying execution.
- Activities and notification channels are user-configurable.
- No LLM is required for PoC/MVP recommendations.
- No mandatory backend, account, cloud sync, or network service.
- Instagram is optional, explicitly user-selected, and opens in a VS Code editor browser tab, not the Waiting Room sidebar.
- Instagram only needs to reopen the previously saved Reel URL; exact playback frame is not required.
- Instagram time-limit expiry is advisory: show Return to Work / Continue Anyway. Never close the tab or force focus.
- Show the exact Instagram disclaimer: `THIS IS NOT PRODUCTIVE PROLLY.`

## Required initial activities

Do not add more activities without an explicit product decision:

1. Intent Note — persistent.
2. Word Puzzle — persistent.
3. Developer Trivia — session-based initially.
4. Micro-break — session-based initially.
5. Instagram — optional, local Reel URL history, user-configured time limit.

## Architecture rules

- Keep core business logic independent of VS Code and Cursor APIs.
- Core must not import `vscode`, React, DOM APIs, or host-specific modules.
- Put IDE-specific functionality in IDE adapters.
- Put agent-specific lifecycle interpretation in independent agent adapters.
- Keep UI rendering in the Webview/UI layer.
- Keep persistent state behind a persistence abstraction.
- Webview is not the source of truth. Validate every message from it in the extension host.
- Do not make agent adapters directly render UI or own notification policy.
- One adapter failing must not disable other adapters.
- Prefer event subscriptions over polling.
- Do not introduce a daemon, Rust service, database, or backend without a documented requirement and decision review.

## Event and run rules

Use `docs/contracts/EVENT_CONTRACT.md` as the source of truth.

- Use stable `runId` per execution and unique `eventId` per event.
- Support overlapping runs.
- Deduplicate repeated events.
- Handle out-of-order and stale events.
- Terminal states are final for a run ID.
- Missing exit code is unknown unless source semantics establish the result.
- Do not map an agent stop/turn-end to success without evidence.
- Distinguish `needs_you` from completed execution.
- Never store full prompts, terminal output, environment variables, secrets, or full command arguments.

## Duration and recommendation rules

- Initial activation threshold: 15 seconds.
- Fewer than 3 valid duration samples: use 60-second fallback.
- 3 or more samples: median of latest 10 valid durations.
- Remaining estimate: `max(0, estimatedTotal - elapsed)`.
- Duration bands are hints: Micro 5–20s, Short 20–60s, Extended 60–180s.
- Recommendation logic suggests; it never starts an activity.
- Keep estimator deterministic and unit-testable.
- Do not imply estimates are guaranteed.

## Activity rules

Use `docs/contracts/ACTIVITY_CONTRACT.md`.

- Activity state must be domain state, not only React component state.
- Persist with a schema version.
- Validate restored state and handle corrupt/old data safely.
- Activity UI sends intents to the extension host; it does not write arbitrary storage.
- Task completion does not automatically pause, complete, or delete an activity.
- Skipping is not the same as completing.

## Instagram constraints

- Do not scrape Instagram or inspect private page internals.
- Do not bypass login or site security.
- Do not claim exact playback-position restoration.
- Save URLs only when supplied by a supported explicit user action or reliably available through a supported mechanism.
- Test the Simple Browser launch mechanism in VS Code and Cursor.
- Do not pretend `vscode.env.openExternal` opens an editor tab; it opens an external URI handler.
- If Simple Browser cannot be invoked through a stable supported mechanism, report the limitation and propose a reviewed fallback rather than silently changing the product requirement.

## Privacy and security

Never persist:

- Agent prompts.
- Terminal output.
- Environment variables.
- Secrets/tokens.
- Full command arguments.
- Unnecessary source code.

Treat hook payloads and Webview messages as untrusted input:

- Validate schema and size.
- Reject unknown versions safely.
- Avoid arbitrary file paths or commands from untrusted messages.
- Use consent before changing agent configuration.
- Provide an undo/uninstall path.
- Keep browsing history local.
- Do not enable external telemetry by default.

## Implementation workflow

For every task:

1. Read the relevant source-of-truth docs.
2. Identify the owning module and contract.
3. Check issue dependencies and owner.
4. State assumptions and unresolved questions.
5. Implement the smallest coherent change.
6. Add/update tests.
7. Update documentation if behaviour or contracts changed.
8. Run lint, typecheck, tests, and build as available.
9. Provide manual verification steps.
10. Do not claim completion if a required test was not run.

## Ownership

- Sudhadithya owns core systems, run lifecycle, estimator, terminal/tasks, and agent integrations.
- Harshith owns UI, activity framework and implementations, notification presentation, Instagram workflow, and activity persistence experience.
- Both own shared contracts, cross-boundary reviews, end-to-end testing, compatibility, privacy, and release.
- Do not make unilateral breaking changes to shared contracts.

## Pull request expectations

Every PR must state:

- Problem solved.
- Scope changed.
- Contract impact.
- Tests run.
- Manual verification.
- Known limitations.
- Screenshots for visible UI changes.

Do not merge untested integration changes merely because they compile.

## Decision changes

If implementation requires changing a binding decision:

1. Stop.
2. Identify the decision ID in `docs/decisions/README.md`.
3. Explain user impact, security/privacy impact, migration impact, and alternatives.
4. Get both owners' approval.
5. Update decision register and affected contracts in the same change.

## Definition of done

A change is done only when:

- Acceptance criteria are met.
- Relevant tests pass.
- Errors and edge cases are handled.
- Shared interfaces are documented.
- Manual verification is possible.
- PR is reviewed and merged.

## Product quality test

Always ask:

**Does this help the developer wait intentionally and return effortlessly, without competing for their attention?**

If not, challenge the feature or implementation.
