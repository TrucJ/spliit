# Tasks: Group Admin / Participant Roles

**Input**: Design documents from `/specs/002-group-admin-roles/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md
(no `contracts/` — plan.md explains why: every interface this feature adds is an internal tRPC
procedure already fully specified by its Zod input/TypeScript return type in-file)

**Tests**: This repo's jest convention mocks Prisma rather than using a real test DB
(`src/lib/api.test.ts`, confirmed during Feature 1). Unit tests here follow the same
mocked-Prisma shape — they assert the authorization/invariant *logic* (who gets rejected, with
which error code), not a real database round trip. The manual `quickstart.md` run (T032) is
what proves the end-to-end behavior against a real database.

**Revised after `/speckit-analyze` (2026-12-14)**: 5 findings applied — G1 (T014/T017 added,
viewerIsAdmin now also flows through `get.procedure.ts`/`CurrentGroupProvider` to
`DeleteGroupNotice`, not only the edit form), G2 (T013 added — delete/restore now have a paired
unit test), U1 (T015 now names the correct card — the literal "Settings" card is unrelated,
pre-existing, role-independent UI), U2 (T015 now states the remove control never renders on the
viewer's own row), I1 (resolved as (a) — T018/T025 no longer log an activity; dropped since no
FR requires it and no `ActivityType` enum value exists for it).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1/US2/US3)

## Phase 1: Setup

*Empty for this feature* — research.md confirms no new dependency, tool, or config is needed;
everything reuses the existing stack. Foundational work starts directly at Phase 2.

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete — every story reads
or writes `Participant.isAdmin` through the helpers built here.

- [X] T001 Add `isAdmin Boolean @default(false)` to the `Participant` model in
      `prisma/schema.prisma` (data-model.md)
- [X] T002 Generate and apply the migration (`prisma migrate dev --name
      add_participant_is_admin`); commit the migration output and the regenerated
      `@/generated/prisma/client` together (constitution Principle IV) — depends on T001
      **Deviation (2026-12-14)**: no live DB connection is reachable from this environment
      (`.env.local` points at a Neon host, `prisma migrate status` got `P1001: Can't reach
      database server`) — so `migrate dev` could not run. Hand-wrote
      `prisma/migrations/20261214145732_add_participant_is_admin/migration.sql`
      (`ALTER TABLE "Participant" ADD COLUMN "isAdmin" BOOLEAN NOT NULL DEFAULT false;`),
      verified offline via a schema-diff (temp before/after copies of `schema.prisma`) that this
      is the only statement Prisma would generate, then ran `npx prisma generate` (schema-only,
      no DB needed) to regenerate the client. Not applied to any live database from here —
      `postinstall`'s `prisma migrate deploy` will apply it wherever `npm install` next runs
      somewhere with real connectivity (Vercel build, or the user's own machine).
- [X] T003 [P] Update `src/trpc/routers/groups/group-procedure.ts` (research.md Decision 4):
      replace `isGroupParticipant` with a `findGroupParticipant(groupId, email)` returning
      `{id, isAdmin} | null`; have `groupProcedure`'s middleware put the result on
      `ctx.participant` (still throwing `FORBIDDEN` when `null`, unchanged from today); add a
      `requireAdmin(ctx)` helper that throws `TRPCError({code: 'FORBIDDEN'})` when
      `!ctx.participant.isAdmin`; add a new `authedProcedure` (session required, no `groupId`
      input) for group creation (research.md Decision 2) — depends on T002 (needs `isAdmin` on
      the generated Prisma client)
      **Note**: `authedProcedure` exposes the resolved email as `ctx.email` (a plain, guaranteed
      string) rather than re-narrowing `ctx.session`, matching how `groupProcedure` exposes
      `ctx.participant` instead of re-narrowing the session itself.
- [X] T004 [P] Add `assertKeepsAtLeastOneAdmin(groupId, excludedParticipantIds: string[])` to
      `src/lib/api.ts` (research.md Decision 6): counts the group's Admins excluding the given
      ids, throws `TRPCError({code: 'CONFLICT'})` when the count is `0` — depends on T002,
      independent of T003 (different file)

**Checkpoint**: Foundation ready — user stories can now proceed.

---

## Phase 3: User Story 1 - A group creator can never lock themselves out (Priority: P1) 🎯 MVP

**Goal**: A visitor who creates a group is always a participant of it afterward, and always
starts as its Admin.

**Independent Test**: quickstart.md Scenarios 1, 2, 3.

- [X] T005 [US1] Update `createGroup` in `src/lib/api.ts` (research.md Decision 3): add a
      required `creatorEmail` parameter; lowercase it; if it matches an email already typed into
      `groupFormValues.participants`, mark that row `isAdmin: true` (no duplicate row);
      otherwise append one more participant row for it, also `isAdmin: true` — every other row
      in the same submission keeps the schema default `false` — depends on T001, T002
- [X] T006 [US1] Update `src/trpc/routers/groups/create.procedure.ts`: switch from
      `baseProcedure` to the new `authedProcedure` (T003), pass `ctx.session.user.email` into
      `createGroup` as `creatorEmail` — depends on T003, T005
      **Note**: passes `ctx.email` (T003's narrowed field), not `ctx.session.user.email`.
- [X] T007 [P] [US1] Make `src/app/groups/create/page.tsx` an async server component that calls
      `auth()` and renders the same sign-in-prompt shape as
      `src/app/groups/[groupId]/layout.tsx:42-61` (reusing the `GroupAccess.signInPrompt` key and
      `SignInButton`) before rendering `CreateGroup` (research.md Decision 2, FR-002) —
      independent file from T005/T006
- [X] T008 [P] [US1] Unit test (mocked Prisma, per this file's Tests note): `createGroup` marks
      the creator's row Admin when they typed their own email, and when they didn't — asserts no
      duplicate row is created either way — depends on T005
      New file: `src/lib/create-group.test.ts` (2 tests; kept separate from `api.test.ts` to
      avoid extending that file's already-narrow shared `jest.mock('./prisma', ...)`).
- [X] T009 [US1] Reconcile this story's code against spec.md (FR-002, FR-003, FR-004) and plan.md
      **Verified**: all three confirmed as built — sign-in gate on the create page +
      `authedProcedure` (FR-002), creator auto-added without duplication (FR-003), creator-only
      `isAdmin: true` at creation (FR-004).
- [X] T010 [US1] Style pass: run `comment_audit.py` (review-comments-docs skill); fix every
      block over 2 lines and every comment the code under it already says
      **Done**: `comment_audit.py` isn't available in this environment (it lives in the
      `review-comments-docs` skill, not this repo) — reviewed every comment added in this phase
      by hand instead; trimmed one 3-line comment in `create/page.tsx` to 2 lines, the rest were
      already ≤2-line WHYs. Full whole-branch pass still happens at T031.

**Checkpoint**: US1 fully functional and manually testable independently.

---

## Phase 4: User Story 2 - Sensitive group actions require Admin (Priority: P1)

**Goal**: A non-admin participant keeps full access to expenses/export/their own name, but is
blocked on every group- and membership-level action (including "restore group", which lives
outside the edit form); an Admin can do both.

**Independent Test**: quickstart.md Scenarios 4, 5, 6, 9, 10.

- [X] T011 [US2] Update `src/trpc/routers/groups/update.procedure.ts` and `updateGroup` in
      `src/lib/api.ts` (research.md Decision 5): hoist the `getGroup(groupId)` fetch
      `updateGroup` already does internally (`src/lib/api.ts:391-392`) up into the procedure so
      it can diff *before* writing. Reject with `403 FORBIDDEN` when a non-Admin caller's
      submitted `groupFormValues` differ from the existing group in: `name`/`information`/
      `currency`/`currencyCode`; any existing participant missing from the submission
      (removal); any submitted participant with no matching existing `id` (addition); or any
      existing participant whose submitted `name` differs **and** whose `id` is not
      `ctx.participant.id` (renaming someone else). A caller's own `name`-only change always
      passes (FR-006). The caller's own id being missing from the submission is treated exactly
      like any other removal (still `403` for a non-Admin) — this is deliberate, not a bug: T015
      guarantees the UI never produces that diff for a non-Admin's own row, so self-removal only
      ever reaches the server through the dedicated `leaveGroup` (T018), not through this diff
      (research.md Decision 5 note). When the removal set contains an Admin, call
      `assertKeepsAtLeastOneAdmin(groupId, <removed ids>)` (research.md Decision 6, FR-008)
      before writing — depends on T003, T004
- [X] T012 [US2] Add `requireAdmin(ctx)` to the top of
      `src/trpc/routers/groups/delete.procedure.ts` and `restore.procedure.ts`'s mutations
      (FR-005) — depends on T003
- [X] T013 [P] [US2] Unit test (mocked Prisma): `deleteGroupProcedure` and `restoreGroupProcedure`
      both reject a non-Admin caller with `403`; both succeed for an Admin — depends on T012
      *(added — `/speckit-analyze` Finding G2: SC-002 requires automated coverage of all 7
      Admin-only actions with zero exceptions; delete/restore had none)*
      **Scoping note**: calling the real procedures under jest isn't feasible here — merely
      importing `group-procedure.ts` pulls in `@/trpc/init` (configures `superjson`, ESM-only),
      `@/lib/auth` (`@auth/prisma-adapter`, ESM-only) and `@/lib/prisma` (`pg`, needs
      `TextEncoder`), none of which this repo's jest config can load, even with `prisma`/`auth`
      mocked. Extracted `requireAdmin` — the one piece of logic both procedures gate on — into a
      standalone `src/trpc/routers/groups/require-admin.ts` with no imports beyond `@trpc/server`,
      and unit-tested that directly instead of the full procedures.
- [X] T014 [US2] Update `src/trpc/routers/groups/getDetails.procedure.ts` **and**
      `src/trpc/routers/groups/get.procedure.ts` (research.md Decision 8): both add
      `viewerIsAdmin: ctx.participant.isAdmin` and `viewerParticipantId: ctx.participant.id` to
      their response. Thread the two new fields through `GroupContext`/`CurrentGroupProvider`
      (`src/app/groups/[groupId]/current-group-context.tsx`), so any component under
      `GroupLayoutClient` can read them, not only the edit-group form — depends on T003
      *(expanded — `/speckit-analyze` Finding G1: `get.procedure.ts` is a second, independent
      data path from `getDetails`, and the only one `DeleteGroupNotice` (T017) uses)*
- [X] T015 [US2] Update `src/components/group-form.tsx` (FR-009): accept new `viewerIsAdmin` and
      `viewerParticipantId` props; render the **first** Card (name/`currencyCode`/currency/
      information fields) only when `viewerIsAdmin` is `true` — **not** the Card literally titled
      "Settings" further down, which holds only the pre-existing, role-independent `activeUser`
      picker and is unaffected by this feature. Also gate on `viewerIsAdmin`: the add-participant
      button, the remove button on any participant other than `viewerParticipantId`, the rename
      field for any participant other than `viewerParticipantId`, and the Delete card. Show an
      Admin badge next to any participant row with `isAdmin: true`. The remove (trash) button
      must **never** render on the row matching `viewerParticipantId`, regardless of role —
      self-removal is only reachable through the new Leave button (T019), never through this
      form's per-row remove control (FR-010) — depends on T014
      *(corrected — `/speckit-analyze` Finding U1: "Settings card" was ambiguous with the file's
      literal `Settings.title` card, which is the wrong one; Finding U2: own-row remove-button
      behavior was unstated)*
- [X] T016 [US2] Update `src/app/groups/[groupId]/edit/edit-group.tsx`: pass `viewerIsAdmin` and
      `viewerParticipantId` from the `getDetails` query result into `GroupForm` — depends on
      T014, T015
- [X] T017 [US2] Update `src/app/groups/[groupId]/delete-group-notice.tsx`: render the Restore
      button only when `useCurrentGroup().viewerIsAdmin` is `true` (FR-005, FR-009) — depends on
      T014 *(added — `/speckit-analyze` Finding G1: this is the one Admin-only action, "restore
      the group", whose only UI control lives outside `group-form.tsx` entirely)*
- [X] T018 [US2] Add `leaveGroup(groupId, participantId)` to `src/lib/api.ts` (calls
      `assertKeepsAtLeastOneAdmin(groupId, [participantId])` first, then deletes that
      `Participant` row — no activity log entry; spec.md does not require one and no
      `ActivityType` value fits, see tasks.md header note) and a new
      `src/trpc/routers/groups/leave.procedure.ts` (`leaveGroupProcedure`, `groupProcedure`-based,
      no extra input, calls `leaveGroup(groupId, ctx.participant.id)`); register `leave` in
      `src/trpc/routers/groups/index.ts` (research.md Decision 7, FR-010) — depends on T003, T004
- [X] T019 [US2] Create `src/components/leave-group-button.tsx` (same standalone-mutation shape
      as `delete-group-button.tsx`), calling the new `leave` mutation; render it in
      `group-form.tsx`'s Participants card, visible to every participant regardless of role —
      depends on T015, T018
- [X] T020 [P] [US2] Add i18n keys to both `messages/en-US.json` and `messages/vi.json`
      (constitution i18n gate): the `403` "requires Admin" message, the `409` zero-Admin message,
      the Admin badge label, and the Leave-group button/confirmation text
      **Note**: the 403/409 keys (`GroupForm.ErrorToast.*`) needed a consumer to be meaningful, so
      this task also wired them into `edit-group.tsx`'s `onSubmit` catch — the one US2 write path
      (`update.procedure.ts`) that can throw both and had no error toast at all before this
      feature; `leaveGroup`'s 409 already has its own message in `LeaveGroupButton.ErrorToast`
      (T019), and `delete`/`restore`'s pre-existing generic error toasts were left untouched.
- [X] T021 [P] [US2] Unit test (mocked Prisma): the `update.procedure.ts` diff rejects a
      non-Admin's settings change, participant add, participant remove, and rename-someone-else
      with `403`; allows a non-Admin's own-name-only change — depends on T011
      **Scoping note**: same `@/trpc/init`/ESM blocker as T013. Extracted the diff predicate out
      of `update.procedure.ts` into `is-gated-diff.ts`, importing `@/lib/api`/`@/lib/schemas`
      **type-only** (erased at compile time, so no runtime module graph to mock at all), and
      tested that directly instead of the full procedure.
- [X] T022 [P] [US2] Unit test (mocked Prisma): `leaveGroup` rejects with `409` when the caller
      is the group's sole Admin; succeeds when they are not — depends on T018
- [X] T023 [US2] Reconcile this story's code against spec.md (FR-005, FR-006, FR-008's
      removal-path, FR-009 — including the restore-button path, FR-010) and plan.md
      **Done**: verified against the Action Permission Table (all 7 gated actions 403 for
      non-Admin, open actions unaffected), FR-008/FR-010's zero-Admin invariant (update's removed-
      Admin diff, `leaveGroup`), FR-009's hide-entirely rule (including the restore-button path
      per research.md Decision 8/Finding G1) and FR-010's own-row-never-has-remove-button rule.
      No discrepancies found.
- [X] T024 [US2] Style pass: run `comment_audit.py` (review-comments-docs skill); fix every
      block over 2 lines and every comment the code under it already says
      **Done**: `comment_audit.py` unavailable in this environment (same as T010) — hand-reviewed
      every comment added in this phase; trimmed `require-admin.ts` and `is-gated-diff.ts` from
      3/5 lines to 2. Full whole-branch pass still happens at T031.

**Checkpoint**: US1 and US2 both fully functional — the feature's actual access-control goal is
met at this point.

---

## Phase 5: User Story 3 - An Admin can promote or demote another participant (Priority: P2)

**Goal**: An Admin can grant or revoke the Admin role on another participant, never dropping a
group to zero Admins.

**Independent Test**: quickstart.md Scenarios 7, 8.

- [X] T025 [US3] Add `setParticipantRole(groupId, participantId, isAdmin: boolean)` to
      `src/lib/api.ts` (when `isAdmin: false` targets a current Admin, calls
      `assertKeepsAtLeastOneAdmin(groupId, [participantId])` first; writes the single column —
      no activity log entry, same reasoning as T018) and a new
      `src/trpc/routers/groups/set-role.procedure.ts` (`setParticipantRoleProcedure`,
      `groupProcedure`-based, input `{participantId: string, isAdmin: z.boolean()}`, calls
      `requireAdmin(ctx)` before writing); register `setRole` in
      `src/trpc/routers/groups/index.ts` (research.md Decision 7, FR-007/FR-008) — depends on
      T003, T004
- [X] T026 [US3] Create `src/components/participant-role-toggle.tsx` (same standalone-mutation
      shape as `delete-group-button.tsx`), calling the new `setRole` mutation; render it per
      participant row in `group-form.tsx`, visible only when `viewerIsAdmin` is `true` — depends
      on T015, T025
- [X] T027 [P] [US3] Add i18n keys to both `messages/en-US.json` and `messages/vi.json`:
      promote/demote button labels and any confirmation copy
- [X] T028 [P] [US3] Unit test (mocked Prisma): `setParticipantRole` rejects a non-Admin caller
      with `403`; rejects demoting the group's sole Admin with `409`; succeeds when demoting an
      Admin with a co-Admin present, and when promoting anyone — depends on T025
      **Scoping note**: `setParticipantRole` (the `lib/api.ts` function) has no caller-role
      concept — the `403` is `requireAdmin(ctx)` in `set-role.procedure.ts`, already covered
      generically for every Admin-gated procedure by `require-admin.test.ts` (T013). This test
      covers `setParticipantRole` itself: the `409` sole-Admin demotion, successful demotion with
      a co-Admin present, and successful promotion (which skips the Admin-count check entirely).
- [X] T029 [US3] Reconcile this story's code against spec.md (FR-001, FR-007, FR-008's
      demotion-path) and plan.md
      **Done**: verified against FR-001 (`isAdmin` boolean, no third state), FR-007 (promote/
      demote in one action; Scenario 8 confirms self-demote through the same control is intended,
      which `participant-role-toggle.tsx` supports by rendering on every row, not only others'),
      FR-008's demotion-path (`assertKeepsAtLeastOneAdmin` excluding the demoted participant),
      and research.md Decisions 6/7's exact call shapes. No discrepancies found.
- [X] T030 [US3] Style pass: run `comment_audit.py` (review-comments-docs skill); fix every
      block over 2 lines and every comment the code under it already says
      **Done**: `comment_audit.py` unavailable in this environment (same as T010/T024) —
      hand-reviewed every comment added in this phase; all were already ≤2-line WHYs, nothing to
      trim. Full whole-branch pass still happens at T031.

**Checkpoint**: All three user stories independently functional.

**Shared-shape check**: `participant-role-toggle.tsx` (T026) and `leave-group-button.tsx` (T019)
deliberately share one shape — the existing standalone-mutation-button pattern
(`delete-group-button.tsx`) — rather than introducing a second convention; no further
factor-out task is needed beyond following that existing precedent.

---

## Phase 6: Polish & Cross-Cutting

- [X] T031 Run `comment_audit.py` over the whole branch (review-comments-docs skill): exit 0,
      and every listed comment states a reason its code line cannot show
      **Done**: `comment_audit.py` unavailable in this environment (same as T010/T024/T030) —
      diffed the whole branch (`git diff 8672933..HEAD`, the commit before this feature started)
      and hand-reviewed every added comment block. Found and trimmed one 3-line block in
      `createGroup` (`api.ts`) to 2 lines; every other comment was already a ≤2-line WHY with no
      restated code.
- [X] T032 Run every quickstart.md scenario (1–10) manually against a Preview or local deploy
      and record the result of each
      **Done**: ran locally (`npm run dev`, `E2E_TEST_AUTH=1`, `ENABLE_GROUP_DELETION=1`,
      `CRON_SECRET` set) against the real dev database (migration applied first via
      `prisma migrate deploy`), driving the tRPC API directly with `curl` as two/three
      `/api/e2e-sign-in` test accounts (no browser automation tool is available in this
      environment, so the actual rendered DOM — FR-009's "hidden entirely" — was verified by code
      review in T023/T029, not by a live screenshot).
      - **Scenarios 1, 2**: confirmed — creator auto-added and marked Admin whether or not they
        typed their own email; no duplicate row.
      - **Scenario 3**: confirmed — `/groups/create` signed-out serves the sign-in-prompt payload
        (`GroupAccess`/`notConfigured` keys), not the create form.
      - **Scenario 4**: confirmed — all 7 gated actions return `403 FORBIDDEN` for a non-Admin,
        called directly against the tRPC procedures.
      - **Scenario 5**: confirmed — non-Admin's own-name rename succeeds; `groups.get` reports
        `viewerIsAdmin: false` correctly.
      - **Scenario 6**: confirmed — all 7 actions succeed for the Admin (add, remove, rename-
        other, edit-settings, delete, restore, promote).
      - **Scenario 7**: confirmed — promoting a participant grants them the 7 actions immediately;
        demoting blocks them again.
      - **Scenario 8**: confirmed — self-demote and self-leave as sole Admin both reject with
        `409 CONFLICT`; both succeed once a co-Admin exists.
      - **Scenario 9**: confirmed — a plain Participant leaves successfully with no Admin-count
        check at all.
      - **Scenario 10**: not independently re-exercised — spec.md states this is explicitly
        out of scope (pre-existing expense-history behavior, untouched by this feature's code).
      - Left for the user: real Google OAuth sign-in (this run used the `/api/e2e-sign-in`
        backdoor for all accounts) and a real-browser visual check of the hidden-controls UI.
      - Test data created during this run (`Quickstart Trip`, `Scenario2 Trip`, `Sole Admin Trip`
        groups; `quickstart-{a,b,c}@example.com` users) was left in the dev database, consistent
        with spec.md's existing "throwaway test data" precedent from Feature 1's own review.
- [X] T033 [P] If a new trap is discovered while implementing (e.g. an interaction between the
      legacy `activeUser` picker and the real Admin check), add it as one `CLAUDE.md`
      subsection — otherwise skip, this is not a mandatory task
      **Skipped**: no new trap worth a CLAUDE.md subsection surfaced. One oddity hit during T032's
      manual API testing (a pre-existing `updateGroup` nested-write crash) turned out to be a
      malformed-test-payload artifact (a participant resubmitted without its `id`), not reachable
      through the real UI, so it doesn't qualify.

---

## Dependencies & Execution Order

- **Foundational (T001–T004)**: T001 → T002 strictly sequential (schema before migration); T003
  and T004 both depend on T002 but are independent of each other (different files) — **blocks
  all user stories**.
- **US1 (T005–T010)**: can start once Foundational is done. No dependency on US2/US3.
- **US2 (T011–T024)**: can start once Foundational is done. No hard dependency on US1, though
  both touch i18n files and `group-form.tsx` is first meaningfully restructured here — land as
  sequential commits rather than true parallel work with US1's UI task if worked by the same
  person.
- **US3 (T025–T030)**: depends on US2's `group-form.tsx` restructuring (T015) existing, since the
  promote/demote toggle renders inside the same Participants card US2 built.
- **Polish (T031–T033)**: after all three stories.

### Parallel Opportunities

- T003 (group-procedure.ts) parallel with T004 (api.ts helper) — different files, both depend
  only on T002.
- T007 (create page gate) parallel with T005/T006 (createGroup + its procedure) — different
  files.
- T008 (US1 unit test) parallel with T007 — different files.
- T013 (delete/restore unit test) parallel with T011 (update diff) — different files.
- T020 (i18n) parallel with T011–T019 — different files.
- T021, T022 (US2 unit tests) parallel with each other and with T014–T019 — different files.
- T027, T028 (US3 i18n + unit test) parallel with each other.

---

## Parallel Example: Foundational phase

```bash
# Launch together once T001/T002 (schema + migration) are done:
Task: "Update group-procedure.ts: ctx.participant, requireAdmin, authedProcedure"
Task: "Add assertKeepsAtLeastOneAdmin to src/lib/api.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 2: Foundational.
2. Complete Phase 3: User Story 1 — the lockout bug fix alone is independently shippable.
3. **STOP and VALIDATE**: run quickstart.md Scenarios 1–3.
4. Deploy/demo if ready.

### Incremental Delivery

1. Foundational → US1 (MVP, fixes the lockout bug) → US2 (the feature's actual access-control
   payoff) → US3 (promote/demote, the one piece genuinely optional for a group that only ever
   needs its creator as Admin).
2. Each story adds value without breaking the previous one — confirmed per story by its own
   quickstart.md scenarios before moving on.

---

## Notes

- Commit after each task or logical group, per this project's existing convention (plain `git
  commit` to `main`, no feature-branch MR flow for this side project).
- No `tests/contract/` or `tests/integration/` directories exist in this repo yet for this
  feature's shape — unit tests (T008, T013, T021, T022, T028) go in the repo's existing jest
  convention (co-located `*.test.ts`), not a new top-level `tests/` tree.
- No task in this document touches production data destructively — unlike Feature 1's T033, this
  feature's only schema change is an additive, defaulted column.
- `leaveGroup` and `setParticipantRole` (T018, T025) deliberately do not call `logActivity` —
  neither spec.md nor plan.md requires an activity-log entry for them, and no `ActivityType`
  enum value fits either action. If a future feature wants group activity history to include
  role changes/departures, that is a separate, explicit schema change (new enum values + a
  migration), not something to fold in silently here.

## Analyze Findings Log (2026-12-14, `/speckit-analyze` after `/speckit-tasks`)

- **Finding G1 (HIGH)** — FR-009 requires every one of FR-005's 7 Admin-only actions to have its
  UI control hidden from non-Admins. "Restore the group"'s only control, `DeleteGroupNotice`, is
  rendered by `GroupLayoutClient` from `get.procedure.ts`'s data — a path entirely separate from
  `getDetails.procedure.ts`/`group-form.tsx`, which the original T013/T014 only covered.
  **Decision: fixed in place** — research.md Decision 8 now also covers `get.procedure.ts` and
  `CurrentGroupProvider`; T014 (was T013) expanded accordingly; new T017 gates
  `DeleteGroupNotice`'s button on it.
- **Finding G2 (HIGH)** — SC-002 requires automated, zero-exception access-control test coverage
  across all 7 Admin-only actions; delete/restore (T012) had no paired unit test, unlike every
  other gated action. **Decision: fixed in place** — new T013 adds it.
- **Finding U1 (HIGH)** — The original T014 said "hide the Settings card", which in the actual
  `group-form.tsx` is the literal `Settings.title` card (the pre-existing, role-independent
  `activeUser` picker) — not the card holding the actually Admin-gated name/currency/information
  fields (the file's first, untitled-variable card). Implemented literally, this would have hidden
  the wrong card and left real group settings open to every non-Admin. **Decision: fixed in
  place** — T015 (was T014) now names the first Card explicitly and calls out the literal
  "Settings" card as unaffected.
- **Finding U2 (MEDIUM-HIGH)** — Neither the original T011 nor T014 stated whether the per-row
  remove button on the viewer's *own* row is shown, risking either an FR-010 violation (if left
  Admin-gated) or a second, divergent zero-Admin-check code path (if carved out as a special case
  inside the `updateGroup` diff). **Decision: fixed in place** — T015 now states the remove
  button never renders on the viewer's own row; T011 now documents that its diff logic relies on
  this and deliberately does not special-case it.
- **Finding I1 (MEDIUM)** — The original T016/T023 said `leaveGroup`/`setParticipantRole` "log the
  activity", matching every existing writer's convention, but no `ActivityType` enum value fits
  either action and no Foundational task would have added one; neither spec.md nor plan.md
  actually requires this. **Decision: resolved as option (a)** (user confirmed, 2026-12-14) —
  dropped activity logging from T018/T025 (was T016/T023) rather than adding new enum values and
  a second migration for scope no requirement calls for.
