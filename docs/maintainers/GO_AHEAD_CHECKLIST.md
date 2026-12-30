# Go-Ahead Checklist

Use this checklist at the project kickoff. The goal is to resolve foundational ambiguity without trying to design every future detail.

## Product sign-off
- [ ] Both owners approve PRD.
- [ ] Both owners approve decisions register.
- [ ] PoC/MVP scope and explicit non-goals are understood.
- [ ] Initial five activities are confirmed.
- [ ] Notification and session-control behaviour is confirmed.

## Technical sign-off

WR-002 confirmation recorded on 30 December 2026. Sudhadithya and Harshith approved the event and activity contracts before dependent implementation began.

See the [execution spike results](EPIC_1_SPIKES.md), [Instagram checks](../spikes/WR-015-instagram-browser.md) and [VS Code and Cursor verification](EPIC_3_IDE.md).
- [x] VS Code extension scaffold runs.
- [x] Terminal lifecycle spike is demonstrated.
- [x] Task lifecycle spike is demonstrated.
- [x] Claude hook spike is demonstrated.
- [x] Copilot capability spike is documented.
- [x] Codex hook spike is demonstrated.
- [x] Instagram Simple Browser spike is demonstrated or limitation documented.
- [x] Cursor compatibility risks are documented.
- [x] [Event contract](../contracts/EVENT_CONTRACT.md) is approved.
- [x] [Activity contract](../contracts/ACTIVITY_CONTRACT.md) is approved.
- [ ] Webview message contract is approved.
- [ ] Persistence approach is approved.

## Team sign-off
- [ ] Sudhadithya and Harshith agree on module ownership.
- [ ] Shared contracts have named owners and reviewers.
- [ ] GitHub issue workflow is established.
- [ ] PR review expectations are agreed.
- [ ] Both developers can run the project locally.

## Ready to build
Implementation can begin when:
- No unresolved question blocks the first vertical slice.
- All uncertain integrations are either validated or have an explicit fallback.
- Both developers can work against the same contracts.
- The first end-to-end acceptance scenario is written as a test plan.
