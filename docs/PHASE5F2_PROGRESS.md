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

## Correction pass (independent source review follow-up)

Baseline for this pass: frontend PR #120 branch
`feat/phase5f-deal-calendar-integrity` at
`8401894a3a7280898e1d8ffa9aa91f3a9b706de8`; backend PR #119 unchanged at
`75b483eee1c2e0f94b26819b0122a4b9cd64489c`; migration head 119. The defects were
reproduced with failing focused tests before source changes.

### 1. Deal creation versus sparse updates — confirmed, corrected

- Confirmed `emptyForm` mapped a nonexistent deal's authoritative `not_started`
  stage to the display default `buyer_interest`, so the empty-payload early
  return made default **Start deal tracking** a no-op.
- `DealsPresenter.tsx`: initial creation now uses a creation baseline
  (`not_started`) distinct from existing-deal updates, validates creation-stage
  authorization against backend rules, and submits authorized necessary
  creation fields (default `{stage: "buyer_interest"}`, plus explicitly edited
  authorized fields only). Existing-deal updates remain sparse and authorized;
  no-op saves still dispatch nothing.
- Regressions cover default creation, creation with edited fields, unauthorized
  creation, and existing-deal no-op saves.

### 2. Deal save validation and granular permissions — confirmed, corrected

- Confirmed `handleSaveDeal` rejected closing-only stage changes because it
  required `can_manage_engagements` for every stage change; rejected unrelated
  edits when a restricted participant's authoritative buyer ID was redacted;
  and rejected correction-authorized stage changes without disposition
  permission.
- `DealsPresenter.tsx`: stage validation and rendered stage options now mirror
  backend permissions, canonical non-`assignment_signed` progression, backward/
  reopen correction rules and audited reason requirements, closing permission,
  and terminal correction requirements. Closing-only employees can perform
  authorized closing transitions without disposition permission. A redacted/
  restricted buyer is treated as unknown rather than genuinely missing, while a
  visible missing buyer still blocks signing/closing. Disposition-authorized,
  financial-only, closing-only, buyer-restricted, contribution-attribution, and
  correction-authorized sparse saves remain compatible with backend
  authorization/attribution.
- Regressions cover closing-only, buyer-restricted, genuinely missing buyer,
  financial-only, explicit contribution attribution, disposition-authorized, and
  correction-authorized participants.

### 3. Calendar stale-action authorization — confirmed, corrected

- Confirmed `isCalendarItemAuthorized` accepted any event object in the `mine`
  view and member view only checked roster membership; follow-up submission and
  completion dispatch did not independently validate the target against current
  authoritative data/context generation. Retained callbacks could mutate after
  member-to-mine fallback, A→B→A context changes, or authoritative removal/re-add.
- `useCalendar.ts`: `mine` authorization now mirrors the server predicate
  (unassigned, current assignee, creator username, or pending handoff to self);
  member/all predicates also validate item assignment. Reschedule opening,
  follow-up submission, completion, status change, and deletion resolve targets
  against current authoritative calendar data and live authorized scope.
  A monotonic context generation bumps on auth/view/session/roster revocation
  and accepted authoritative responses, and reschedule detail carries its open
  generation; stale callbacks are rejected before any mutation request.
  Ordinary authorized rescheduling, appointment completion, same-scope detail
  preservation, and current-context reload behavior are preserved.
- Regressions cover member-to-mine fallback stale submit/open, A→B→A stale
  reschedule and completion, authoritative removal/re-addition, and fresh
  authorized completion/reschedule in the current context.

### Correction-pass changed files

- `frontend/src/components/presenters/DealsPresenter.tsx`
- `frontend/src/hooks/useCalendar.ts`
- `frontend/src/components/presenters/DealsPresenter.integrity.test.tsx`
- `frontend/src/hooks/useCalendar.integrity.test.tsx`
- `frontend/docs/PHASE5F2_PROGRESS.md` (this document)

### Correction-pass targeted verification

- New regression tests: **14 passed** (11 in
  `DealsPresenter.integrity.test.tsx`, 3 in `useCalendar.integrity.test.tsx`).
- New and directly affected local suites: **7 files / 47 tests passed**
  (`DealsPresenter.integrity` 16, `DealsPresenter.reconcile` 5,
  `DealsPresenter.corrections` 5, `DealsPresenter.context` 3,
  `useCalendar.integrity` 8, `useCalendar.lifecycle` 6,
  `useCalendar.assignee` 4).
- TypeScript: `npx tsc --noEmit --pretty false` — passed.
- Focused Semgrep via MCP on the modified production files: **0 findings**
  (`useCalendar.ts` and an ASCII-sanitized copy of `DealsPresenter.tsx` to work
  around the existing Windows cp1252 decode limitation on banner characters).
- Headed Playwright reusable script (one browser session, one login):
  `outputs/phase5f2/verify-integrity-corrections.cjs`; results
  `outputs/phase5f2/verify-integrity-corrections-results.json` — **6 checks,
  0 failures**: default deal creation payload `{"stage":"buyer_interest"}`;
  closing-only pending-closing payload `{"stage":"pending_closing"}` without
  disposition error; buyer-restricted unrelated update `{"notes":...}` without
  missing-buyer error; member-to-mine fallback stale reschedule click and
  A→B→A stale completion confirm made no mutation; ordinary authorized
  appointment completion still submitted.

### Correction-pass CI

- Correction commit `aabfc079cd9910697f4cc02b404d8012f35db5e0` CI run (passed):
  https://github.com/korybecker/DBA-Systems-Frontend/actions/runs/53085636699
- PR #120 checks: https://github.com/korybecker/DBA-Systems-Frontend/pull/120/checks
  (monitored until all required checks pass at the final pushed correction SHA).
- PR #120: https://github.com/korybecker/DBA-Systems-Frontend/pull/120

### Correction-pass remaining limitations

- No new migrations, backend changes, production access, external
  communications, merges, deployments, or subsequent Phase 5F work.
- Browser verification continues to use route-mocked API responses over the
  local dev stack for deterministic stale-callback checks; full-suite CI remains
  the comprehensive verification gate.
- `.env.test`, local `testdb`, QA datasets, feature flags, mocked integrations
  and running dev services were preserved.

## Calendar ordinary-refresh regression correction

Baseline for this pass: frontend PR #120 branch
`feat/phase5f-deal-calendar-integrity` at
`8928c68799e06e395a63b78f7a097185fec6b50c`; backend PR #119 unchanged at
`75b483eee1c2e0f94b26819b0122a4b9cd64489c`; migration head 119. The defects
were reproduced with 4 failing focused tests before source changes.

### Finding — confirmed, corrected

- Confirmed every successful Calendar retrieval incremented
  `contextGeneration`, so an open reschedule form retained an older
  `followUpContextGeneration` and ordinary same-context background refreshes
  blocked authorized submission; a refresh during an already-dispatched
  reschedule also suppressed its failure error and interfered with completion
  reconciliation.
- `useCalendar.ts`: successful authoritative loads no longer bump
  `contextGeneration`; it now bumps only on auth/session/view changes, reporting
  roster revocations, and accepted 401/403 authorization failures. Per-event
  continuity tokens stay stable while an authorized event remains continuously
  present and are replaced on authoritative removal/re-addition or context
  reset. Reschedule opening/submission and mutation reconciliation validate both
  the authorization-context generation and target-event continuity, and
  reschedule/delete/status/completion callbacks check event continuity plus
  current authoritative authorization. Pending reschedule success/failure
  handling only suppresses errors or preserves detail when scope, context
  generation, and target continuity remain valid. Current-data authorization
  checks and stale-response request-identity isolation are unchanged.
- Regressions cover ordinary refresh preserving an open form/draft and allowing
  submission; pending reschedule success and failure across a background
  refresh; unrelated event removal leaving the form usable while stale callbacks
  for the removed-and-readded event are rejected; and the existing stale
  context, roster revocation, A→B→A, removal/re-addition, and stale-response
  protections remain intact.
- Changed files in this pass:
  - `frontend/src/hooks/useCalendar.ts`
  - `frontend/src/hooks/useCalendar.integrity.test.tsx`
  - `frontend/docs/PHASE5F2_PROGRESS.md` (this document)

### Targeted verification

- Directly affected Calendar suites: **4 files / 24 tests passed**
  (`useCalendar.integrity` 12 including 4 new regressions,
  `useCalendar.lifecycle` 6, `useCalendar.assignee` 4,
  `CalendarCommitments` 2).
- TypeScript: `npx tsc --noEmit --pretty false` — passed.
- Focused Semgrep MCP scan on `useCalendar.ts`: **0 findings, 0 parse errors**.
- Headed Playwright script
  `outputs/phase5f2/verify-calendar-refresh-reschedule.cjs`; results
  `outputs/phase5f2/verify-calendar-refresh-reschedule-results.json` —
  **3 checks, 0 failures**: ordinary background refresh kept the open reschedule
  form and edited draft intact; the refreshed form submitted the preserved draft
  to `/api/events/evt-refresh-self`; successful submission closed the form.
- No backend, migration, deal-correction, test-environment, or running-service
  changes; no merges, deployments, production access, or external
  communications.

## Remaining limitations / boundaries

- No Phase 5F.1B provisioning/schema cleanup and no other refactoring.
- Backend PR #119 intentionally untouched; no backend API contract changes.
- Browser verification uses route-mocked API responses over the local dev stack
  for deterministic async control; comprehensive coverage remains in CI.
- `.env.test`, local `testdb`, QA data, feature flags, mocked integrations and
  running dev stack preserved.
- No production access, real external communications, merges or deployments.
