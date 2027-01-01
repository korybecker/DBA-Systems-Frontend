# Phase 5F.2 — Deal and Calendar Integrity Corrections

Tracked progress record for the four outstanding integrity corrections identified
during the Phase 5E.8 independent review. Frontend-only change stacked on
`feat/phase5e-departmental-workspaces` (baseline `51c1daba2d3dcf407902fb25db5b0b6c471080da`,
frontend PR #119).

- Backend baseline: `feat/phase5f-authorization-foundation` at
  `75b483eee1c2e0f94b26819b0122a4b9cd64489c` (draft PR #119) — unchanged.
- Migration head: 119 — unchanged (no migrations added).
- Deliverable PR: https://github.com/korybecker/DBA-Systems-Frontend/pull/120
  (draft, base `feat/phase5e-departmental-workspaces`)
- CI checks: https://github.com/korybecker/DBA-Systems-Frontend/pull/120/checks

## Findings, independent verification and dispositions

### A. Stale Deal mutation reconciliation — confirmed, corrected

- Verified `useDealDetail.runMutation` returned `true` for a persisted response
  even when selection/session/scope/mutation ownership changed while
  `onChanged` awaited. `DealsPresenter.handleSaveDeal` could then reconcile that
  stale response into a newly selected deal and clear its drafts/pending state.
- `useDealDetail.ts`: revalidates the mutation context after awaiting
  `onChanged`; stale post-`onChanged` completions return `false` (so `saveDeal`
  returns `null`), refresh authoritative A only when A is still selected, and
  capture the target lead id before the async mutation.
- `DealsPresenter.tsx`: submission ids + latest detail/selected-lead refs gate
  persistence reconciliation after `await saveDeal`; stale continuations neither
  reconcile nor clear another deal's drafts/edit state/pending submission. A→B→A
  is handled by the hook's epoch/sequence reload path.
- Persisted same-record reconciliation remains authorized and intact.

### B. Stale Calendar post-mutation reload — confirmed, corrected

- Verified `reloadCalendar`/mutation callbacks captured render-time year/month/
  scope/session, and request identity only included session+view, allowing an
  old month/scope response to replace newer data.
- `useCalendar.ts`: reload/load resolve the current authorized
  month/year/view/session/reporting-scope from latest refs at execution time.
  Request identity includes session, authorized view, year, month and reporting
  scope. Manual refresh, workspace revalidation and mutation completion share
  the same context-resolving loader; stale responses are dropped.

### C. Calendar detail survives reporting-scope changes — confirmed, corrected

- Verified live manager roster changes while the view stayed authorized (e.g.
  `all`) left open selected-day/follow-up/offer detail and completion controls
  for a removed report; stale responses/callbacks could also restore old scope
  results.
- `useCalendar.ts`: reporting-scope revocation (removed member options) clears
  calendar data, selected-day, offer and follow-up detail immediately and bumps
  the request sequence; additive roster changes preserve authorized detail while
  refetching. Successful responses revalidate open detail against current scope
  and authoritative event data (clearing detail absent/unauthorized, preserving
  still-authorized detail on ordinary same-scope background refreshes).
  `handleReschedule` checks live item authorization; follow-up completion only
  clears matching detail and suppresses stale errors after scope changes.
- `CalendarContainer.tsx`: completion mutation target closes when the event is
  absent from authoritative data or data clears, invalidating in-flight
  confirmation callbacks so stale completions cannot navigate/reopen restricted
  detail.

### D. Dirty-field-only Deal updates — confirmed, corrected

- Verified `DealsPresenter` submitted all form fields for legacy deals (and
  most fields for Phase 5D deals), risking overwrites of untouched financial,
  buyer or concurrently changed server values.
- `DealsPresenter.tsx`: normalizes form values to wire values and builds
  update payloads from semantically changed fields that are currently
  authorized only. Explicit clearing (`null`), zero values (`0`) and date
  changes are preserved; untouched fields are omitted. Stage-change validation
  uses intended change rather than the `not_started` display default.
  Reconciliation uses the persisted authoritative response intersected with the
  latest current authorization, preserving edits made while pending and
  authorization-revocation redaction. Receipt idempotency and backend API
  contract are unchanged.

## Changed files

- `frontend/src/hooks/useDealDetail.ts`
- `frontend/src/hooks/useCalendar.ts`
- `frontend/src/components/presenters/DealsPresenter.tsx`
- `frontend/src/components/containers/CalendarContainer.tsx`
- `frontend/src/hooks/useDealDetail.integrity.test.tsx` (new)
- `frontend/src/hooks/useCalendar.integrity.test.tsx` (new)
- `frontend/src/components/presenters/DealsPresenter.integrity.test.tsx` (new)
- `frontend/docs/PHASE5F2_PROGRESS.md` (this document)

Workspace verification artifacts (untracked): `outputs/phase5f2/`
(`verify-integrity.cjs`, `results.json`, `semgrep.json`, screenshots).

## Targeted verification

All regression tests use controlled deferred promises rather than timing delays.

- New deterministic regression tests: **13 passed**
  - `useDealDetail.integrity.test.tsx`: 3 tests (A)
  - `useCalendar.integrity.test.tsx`: 5 tests (B/C)
  - `DealsPresenter.integrity.test.tsx`: 5 tests (A/D)
- Directly affected Deal/Calendar + existing mutation-isolation/workspace-
  revalidation suites: **13 files / 55 tests passed**
  (`useDealDetail.integrity`, `useCalendar.integrity`,
  `DealsPresenter.integrity`, `useCalendar.lifecycle`,
  `useCalendar.assignee`, `useDealMutationIsolation`,
  `useDealLiveRevalidation`, `useDeals.lifecycle`,
  `useDealWorkflowHooks.isolation`, `DealsPresenter.reconcile`,
  `DealsPresenter.corrections`, `DealsPresenter.context`,
  `CalendarCommitments`).
- TypeScript: `npx tsc --noEmit --pretty false` — passed.
- Build: `npm run build` — passed (existing >500 kB chunk warning only).
- Focused Semgrep (`p/owasp-top-ten`) on the 4 modified production files:
  0 findings, 0 parse errors (`outputs/phase5f2/semgrep.json`). Semgrep MCP
  remains blocked by the existing Windows cp1252 decode limitation on files
  with non-ASCII banner characters; local CLI fallback was used as in prior
  phases.

## Browser evidence (headed Playwright, local mocked stack)

Reusable script: `outputs/phase5f2/verify-integrity.cjs` (real local auth and
local dev servers; deterministic route-mocked Deal/Calendar/operator responses;
no DB mutations). Results: `outputs/phase5f2/results.json` — **8 checks, 0 failures**.

- **A**: Deal A notes-only save held across `onChanged`; navigation to Deal B
  with a local B notes draft; releasing A response leaves B draft/values intact.
- **B**: Calendar event mutation held; next month selected and view switched to
  authorized `all`; mutation completion issues a reload for the new month/scope
  (not old month/assignee scope).
- **C**: Manager opens report selected-day + reschedule follow-up detail; live
  operator-roster change (manager focus revalidation) closes both; reopening the
  day shows only the still-authorized manager event and restricted follow-up
  never reopens.
- **D**: Captured PATCH bodies: Deal A notes-only payload `{notes}`; Deal B
  explicit clear + zero payload `{notes:null, buyer_assignment_price:0}`; B
  reconciles the persisted response.

Screenshots: `outputs/phase5f2/deal-b-after-stale-a.png`,
`calendar-b-current-context-reload.png`, `calendar-c-after-roster-change.png`.

## CI

GitHub Actions is monitored on PR #120 checks until all required checks pass at
the exact final pushed SHA. Final status and run links are recorded in the PR
checks page above.

## Remaining limitations / boundaries

- No Phase 5F.1B provisioning/schema cleanup and no other refactoring.
- Backend PR #119 intentionally untouched; no backend API contract changes.
- Browser verification uses route-mocked API responses over the local dev stack
  for deterministic async control; comprehensive coverage remains in CI.
- `.env.test`, local `testdb`, QA data, feature flags, mocked integrations and
  running dev stack preserved.
- No production access, real external communications, merges or deployments.
