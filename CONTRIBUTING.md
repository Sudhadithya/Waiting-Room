# Contributing and Two-Person Engineering Workflow

Follow the [quick start](README.md#quick-start) to launch the extension. Pick an item from the [backlog](docs/maintainers/IMPLEMENTATION_BACKLOG.md) and check its dependencies before starting. The [architecture](docs/architecture/README.md) and [decision register](docs/decisions/README.md) explain the boundaries to keep intact.

Run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before opening a pull request. Include any manual checks you performed.

## 1. Team ownership

### Sudhadithya — Core Systems & Integrations

Primary ownership:

- Core event types and normalisation.
- Run manager and state machine.
- Overlap, deduplication, stale-run handling.
- Duration estimator and recommendation policy.
- Terminal and task adapters.
- Claude Code, Copilot, and Codex adapters.
- Session detection controls.
- Core and adapter tests.
- Integration documentation.

### Harshith — Product Experience & Activities

Primary ownership:

- Webview/React UI foundation.
- Sidebar, activity cards, status bar presentation.
- Notification presentation and interactions.
- Session and activity preferences UI.
- Activity framework and manager.
- Intent Note, Word Puzzle, Developer Trivia, Micro-break.
- Instagram browser workflow and Reel URL history.
- Activity persistence experience and restoration.
- UI and activity tests.

### Shared ownership

- Product decisions and scope changes.
- Contract reviews.
- End-to-end integration.
- VS Code/Cursor compatibility.
- Privacy/security review.
- User testing and release readiness.
- Reviewing cross-boundary changes.

## 2. Parallel work rule

Do not begin large parallel implementation until the following contracts are agreed:

1. Normalized event contract.
2. Run state/read model.
3. Activity descriptor and lifecycle.
4. Persistence interface.
5. Extension-to-Webview message contract.

Sudhadithya owns the first two drafts. Harshith owns the activity and UI-facing drafts. Both approve them.

## 3. Branch and PR workflow

Recommended:

- `main`: releasable code.
- Short-lived feature branches from `main`.
- Pull requests for all changes.
- Avoid a long-lived `develop` branch unless the team finds a concrete need.

Branch examples:

- `feat/run-state-manager`
- `feat/terminal-adapter`
- `feat/claude-hook-adapter`
- `feat/activity-manager`
- `feat/intent-note`
- `feat/instagram-launcher`
- `test/cursor-compatibility`

PR description must include:

1. Problem being solved.
2. Scope and modules changed.
3. Contract changes, if any.
4. Tests run and results.
5. Manual verification steps.
6. Known limitations.
7. Screenshots/GIF for visible UI changes.

## 4. Code review rules

- The other developer reviews changes crossing a shared contract.
- Core changes should include unit tests.
- Adapter changes should include event fixtures.
- UI changes should include interaction/empty/error states.
- Persistence changes should include restore and migration tests.
- No silent breaking changes to shared interfaces.
- Do not merge code that has only been tested on the author's machine when it affects integration.

## 5. Issue format

Every GitHub issue should include:

- Title.
- Owner.
- Problem/context.
- Scope.
- Explicit non-goals.
- Dependencies.
- Acceptance criteria.
- Test plan.
- Documentation impact.

## 6. Definition of Done

A task is done only when:

- Implementation meets acceptance criteria.
- Relevant automated tests pass.
- Errors and edge cases are handled.
- Interfaces and limitations are documented.
- Manual verification is possible.
- PR is reviewed and merged.

## 7. Collaboration cadence

Keep coordination lightweight:

- Short async update: completed, next, blocked.
- Review shared contracts before coding against them.
- Integrate small changes frequently.
- Pair on the first end-to-end vertical slice.
- Hold a product/engineering review when a decision changes scope, privacy, architecture, or user experience.

## 8. Scope control

Do not add a feature merely because it is technically interesting. Every proposed feature must explain:

- Which user problem it solves.
- Whether it is needed for the MVP.
- What it costs in complexity and maintenance.
- Whether it weakens the no-distraction principle.

## 9. Release ownership

Both developers approve:

- Release scope.
- Compatibility claims.
- Privacy documentation.
- Known limitations.
- Marketplace listing and screenshots.
