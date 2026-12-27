# Epic 2 review and PR notes

Reviewed the working tree against `ea5ed2b` for WR-020–027. The portable core turns normalized events into independent run views, estimates wait time, suggests enabled activities and prepares return actions. It has no IDE integration or visible UI changes. The event and activity contracts remain unchanged. See the [implementation decisions](EPIC_2_DECISIONS.md) for the workspace snapshot format and host obligations.

## Standards

| Finding | Resolution |
| --- | --- |
| High · Terminal events could reopen after reload under event contract §5. | Added bounded workspace replay protection and tests for multiple reloads and overlapping finishes. Host checkpoints remain necessary beyond the retention window. |
| Medium · Live and restored histories accepted epoch-scale anomalies contrary to architecture §7. | Both paths now check the same duration ceiling. |
| Medium · FR-03 preference coverage used a key excluded by default. | Tested an eligible key with a mixed-case custom rule and a control. |
| Evidence · WR-015–016 had no linked verification evidence. | Recorded the limitation in the backlog. Maintainer-reported completion remains unchanged. |
| Design judgment · Three copies of the active-state check could diverge. | RunManager now shares one predicate across recovery, transition checks and snapshots. |

## Spec

| Finding | Resolution |
| --- | --- |
| WR-024 · Repeating one accepted completion could trigger the median prematurely. | Deduplicate run IDs in the current live sample window. Replay protection at event ingestion remains essential. |
| WR-023 · Configured ignore tests could pass with the setting deleted. | Added independent regression coverage. |
| WR-023 · Common interactive clients and preview servers were eligible. | Added SQLite, psql, irb, JShell and Vite preview examples. Adapters must supply normalized keys. |
| WR-024 · Anomalous history could skew estimates indefinitely. | Reject samples beyond a year and reset corrupt snapshots. |

## Verification

Run `npm ci` on a fresh checkout, then `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `npm run test:coverage`. All six checks passed locally on Node 24.12.0. The 110 tests include 85 core unit cases and one cross-module scenario. V8 reported all 156 statements, 201 branches, 39 functions and 138 lines in the six executable core modules covered. The barrel has no executable logic. Open `coverage/index.html` after the coverage run.

For manual inspection, run `npm test -- tests/integration/core.test.ts --reporter=verbose`. Trace the three task events through eligibility at 15 seconds, the Intent Note suggestion, the available task action and restored history. The expected median is 40 seconds with 25 seconds remaining. No IDE or activity is launched.

The seeded overlap test starts 10,000 runs, shuffles 40,000 subsequent events and checks one completion per run. Separate malformed-state tests cover 65,537 entries and reject unsafe workspace identifiers. Lint and formatting exclude generated Modernize runtime files. Prettier also excludes generated coverage output.

## Remaining limits

A local Node process with forced garbage collection retained about 2.7 MiB above baseline at 10,000 completed runs and 12.3 MiB at 50,000. The probe applied one start and one completion per run using short numeric IDs. This measures one simulated workload. Live views and accepted event IDs grow with the session. Evicting them without a replay guarantee could reopen a terminal execution. Review retention alongside host checkpointing before long-running deployments.

IDE navigation, disk recovery, actual hook delivery and activity rendering still need their planned integration checks. Maintainer approval and merge are pending.

**Review summary** — Standards had five findings, with cross-reload replay the highest risk. Spec had four findings, with duplicate observations able to distort the estimator.
