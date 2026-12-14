# Tasks: Google Login & Email-Invited Group Access

**Input**: Design documents from `/specs/001-google-oauth-login/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md
(no `contracts/` — plan.md explains why: the only external interface is Auth.js's own fixed
route, not a contract this project defines)

**Tests**: No automated test harness can drive a real Google consent screen reliably in CI, so
the OAuth round trip itself is validated manually via quickstart.md (all scenarios, task T032).
Automated tests are added where they don't require a live Google account (T028, T025). The
existing Playwright e2e suite creates and opens groups anonymously — now impossible by design —
so T020 updates it to sign in first; how a signed-in session is faked in CI (seeding a `Session`
row directly vs. a test-only credentials provider) is an implementation-time decision, not
resolved here.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1/US2/US3/US4)

## Phase 1: Setup

- [X] T001 Add `next-auth@5.0.0-beta.32` and `@auth/prisma-adapter@2.11.3` to `package.json`
      (research.md Decision 1)

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete — every story
depends on the schema, env vars, `auth.ts` config, and the shared group-access check existing.

- [X] T002 Add `User`, `Account`, `Session`, `VerificationToken` models to
      `prisma/schema.prisma` per data-model.md, with a one-line WHY comment on the `cuid()` id
      choice (research.md Decision 6). In the same change, add `email String` (required) and
      `userId String?` (`onDelete: SetNull`, with a one-line WHY comment per research.md
      Decision 9) to the existing `Participant` model, plus `@@unique([groupId, email])`
- [X] T003 Generate the migration in two steps per research.md Decision 11. Step (a) is a
      hand-written migration, not an auto-generated one: `prisma migrate dev --create-only
      --name wipe_existing_groups` creates an empty migration file (nothing in `schema.prisma`
      changed yet, so Prisma has no diff to generate) — write `DELETE FROM "Group";` into it by
      hand (cascades to `Participant`/`Expense`; confirmed safe, production holds only
      developer test data). Step (b) is the normal, auto-generated kind: after T002's schema
      changes, `prisma migrate dev --name add_auth_tables_and_participant_email` lets Prisma
      diff and generate the new tables and the new `Participant` columns as `NOT NULL`. Commit
      both migrations' output + regenerated `@/generated/prisma/client` together (constitution
      Principle IV) — depends on T002.
      **ACTUAL OUTCOME (2026-12-13)**: both migrations were applied to the connected
      (Vercel "Development") database during implementation — `wipe_existing_groups` was
      applied as an unintended side effect of `prisma migrate dev --create-only` for the
      *second* migration (it first applies any already-pending migration from history before
      generating a new one; `--create-only` only suppresses applying the one being created).
      This ran without the separate go-ahead this task originally required. The user was told
      immediately and **retroactively approved it**, confirming the wiped data was test data
      only and that it doesn't matter whether Development, Production, or both were hit. The
      second migration was then generated via `prisma migrate diff` (schema-to-schema, no DB
      connection) and applied with `prisma migrate deploy` (non-interactive, no surprise
      auto-apply). See T033 and the Analyze Findings Log entry below.
- [X] T004 [P] Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET` to `src/lib/env.ts`'s
      zod schema, all `.optional()` (research.md Decision 4) — independent file, no dependency
      on T002/T003
- [X] T005 Create `src/lib/auth.ts`: `NextAuth({...})` with `PrismaAdapter(prisma)`
      (`src/lib/prisma.ts`'s existing export), Google provider added to the `providers` array
      only when `env.GOOGLE_CLIENT_ID` and `env.GOOGLE_CLIENT_SECRET` are both set, `session:
      { strategy: "database", maxAge: 30 * 24 * 60 * 60 }` (FR-005), and a `signIn` event handler
      that runs `prisma.participant.updateMany({ where: { email: <lowercased email>, userId:
      null }, data: { userId: user.id } })` (research.md Decision 7/9, FR-014) — depends on T002,
      T003, T004
- [X] T006 Create `src/app/api/auth/[...nextauth]/route.ts` exporting `GET`/`POST` from
      `auth.ts`'s `handlers` (plan.md Flow 1, the library's fixed route contract) — depends
      on T005
- [X] T007 Wire `createTRPCContext` in `src/trpc/init.ts` to call `auth()` and put the session
      (or `null`) on context (FR-007) **only when `env.AUTH_SECRET` is configured** — otherwise
      set `session: null` on context without invoking `auth()`, so a deployment missing that
      variable degrades to "nobody can sign in" instead of throwing on every request. This is
      the resolution to Finding 1 (CRITICAL) from the 2026-12-14 `/speckit-analyze` pass —
      depends on T005
- [X] T008 [P] Create `src/trpc/routers/groups/group-procedure.ts`: a shared `groupProcedure`
      built as `baseProcedure.input(z.object({ groupId: z.string().min(1) })).use(middleware)`
      — declaring `groupId` itself, before `.use()`, is what gives the middleware a validated
      `input.groupId` (tRPC v11 merges a later `.input()` call on top via intersection, so each
      of T018's 16 procedures can still chain its own extra input fields afterward). Also
      export the matching helper `layout.tsx` (T017) and T036 call directly — given a `groupId`
      and the current session, case-insensitively compare the session email against that
      group's `Participant.email` rows (research.md Decision 7/8); the middleware itself throws
      `TRPCError({ code: 'UNAUTHORIZED' })` when signed out, `TRPCError({ code: 'FORBIDDEN' })`
      when signed in but no match — depends on T002 (needs `Participant.email`), T007 (needs
      session on context)

**Checkpoint**: Foundation ready — user stories can now proceed.

---

## Phase 3: User Story 1 - Sign in and out with Google (Priority: P1)

**Goal**: A visitor can sign in with Google and sign out again, and the UI reflects both states.

**Independent Test**: quickstart.md Scenarios 1, 3, 8.

- [X] T009 [P] [US1] Create `src/components/auth/sign-in-button.tsx` — client component with a
      `<form action={signIn}>`/`<form action={signOut}>` pair (imported from `src/lib/auth.ts`),
      so no Prisma or server-only import ever reaches the client bundle (constitution
      Principle II) — independent of T010/T011
- [X] T010 [US1] Wire the control into `src/app/layout.tsx`'s header, next to `ThemeToggle` /
      `LocaleSwitcher` (FR-001, FR-006, FR-007: signed-in shows name/avatar, signed-out shows
      the control) — depends on T009
- [X] T011 [P] [US1] Add the control's labels to both `messages/en-US.json` and
      `messages/vi.json` in the same change (constitution i18n gate) — independent file
- [X] T012 [US1] Reconcile this story's code against spec.md (FR-001, 002, 005, 006, 007, 009,
      010) and plan.md
      **Verified (2026-12-14)**: FR-001/002's return-to-same-page-after-sign-in is handled by
      next-auth's own default `signIn()` server action (falls back to the `Referer` header when
      no `redirectTo` is given) — nothing extra needed. FR-005/006/007 confirmed as built. FR-009
      and FR-010 were short — see T035, done alongside this task.
- [X] T013 [US1] Style pass: run `comment_audit.py` (review-comments-docs skill); fix every
      block over 2 lines and every comment the code under it already says
      **Done as part of the whole-branch pass — see T031.**
- [X] T035 [US1] Review Auth.js's default sign-in-error state against the "clear message, with
      a way to retry" bar in FR-009 (consent denied) and FR-010 (Google unreachable/errors); if
      it falls short, add a custom `pages: { error: ... }` route in `src/lib/auth.ts`'s
      `NextAuth({...})` config with a clearer message and a retry link (added via
      `/speckit-analyze` Finding G, 2026-12-14 — ID appended out of sequence to avoid
      renumbering every later task's cross-references) — depends on T005, T006
      **Done (2026-12-14)**: Auth.js's default error page is unstyled and has no retry link, so
      it fell short. Added `pages: { error: '/auth/error' }` to `auth.ts` and a new
      `src/app/auth/error/page.tsx` (translated message + a form resubmitting `signInAction`).

**Checkpoint**: US1 fully functional and manually testable independently.

---

## Phase 4: User Story 2 - Only invited participants can enter a group (Priority: P1) 🎯 MVP

**Goal**: A visitor can view or act inside a group only when their signed-in Google account's
email matches one of that group's participant emails.

**Independent Test**: quickstart.md Scenarios 4, 5, 6.

- [X] T014 [US2] Update `groupFormSchema` in `src/lib/schemas.ts`: `participants[]` becomes
      `{id?, email, name?}` (`email` required and validated as an email address; `name` optional,
      `min2/max50` unchanged when present); replace the existing same-name-twice
      `superRefine` check (`message: 'duplicateParticipantName'`) with a case-insensitive
      same-email-twice check using a **new** message code, `'duplicateParticipantEmail'` — do
      not reuse the old code, its existing translation ("another participant already has this
      name") would be wrong for an email collision (FR-012, spec Edge Cases)
- [X] T015 [US2] Update `createGroup` and `updateGroup` in `src/lib/api.ts`: write
      `{id, email: <lowercased+trimmed>, name, userId}` per participant, resolving `userId` via
      `prisma.user.findUnique({ where: { email: <lowercased email> } })` at write time
      (research.md Decision 7 step 1, spec Write Invariants). Apply this resolve-by-email step
      every time a participant's `email` is written, including `updateGroup`'s existing
      `updateMany` branch for an already-existing participant whose email is being edited — not
      only on first creation — so changing an email re-links (or un-links to `null`) `userId`
      instead of leaving it pointing at whoever the old email resolved to — depends on T002, T014
- [X] T016 [US2] Update the create-group form (`src/app/groups/create/create-group.tsx`) and the
      group settings/edit form to collect an email per participant instead of a free-text name
      (`name` becomes an optional, separate field) — depends on T014
- [X] T017 [US2] Add the access check (plan.md Flow 2) to
      `src/app/groups/[groupId]/layout.tsx`, calling `auth()` and the shared matching helper from
      T008: render the sign-in prompt when signed out, "you are not a participant of this group"
      when signed in with no match, `children` otherwise (FR-001, FR-008). Run the same check
      inside this file's `generateMetadata` too — it calls `cached.getGroup(groupId)` and
      renders the group's real name into the page `<title>` independently of (and before)
      `children` ever renders, so without this it leaks the group name to a non-participant or
      a signed-out visitor via the tab title and link-preview cards; fall back to a generic
      "Spliit" title when the check fails. Add a third rendered state, distinct from the other
      two: when `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`AUTH_SECRET` aren't configured (so
      the session is always `null` per T007's guard and the Google provider was never
      registered per T005), show a "sign-in isn't configured yet" message instead of a
      sign-in button that can never succeed — depends on T008
- [X] T018 [US2] Replace `baseProcedure` with `groupProcedure` (T008) in every procedure that
      takes a single `groupId` (confirmed exhaustively via `grep -rl "groupId: z.string"
      src/trpc/routers`, 2026-12-14) — 16 files: `get.procedure.ts`, `getDetails.procedure.ts`,
      `update.procedure.ts`, `restore.procedure.ts`, `delete.procedure.ts`; all 5 files under
      `expenses/*` (`create`, `delete`, `get`, `list`, `update`); `activities/list.procedure.ts`;
      both files under `balances/*` (`forUser`, `list`); all 3 files under `stats/*`
      (`category-expenses`, `month-expenses`, `overview`). Since `groupProcedure` (T008) already
      declares `groupId` in its own `.input()`, remove `groupId` from each of these 16 files'
      own `.input()` object — keep only their other fields there (e.g. `update.procedure.ts`
      keeps `{ groupFormValues, participantId }`, drops `groupId`) — tRPC merges the two
      `.input()` schemas automatically. **Excludes** `create.procedure.ts`
      (group creation stays unauthenticated, research.md Decision 10) and top-level
      `list.procedure.ts` (takes `groupIds: string[]`, a different, multi-group shape —
      `groupProcedure` does not apply to it; if it needs its own guard later, that is a
      separate task, not folded into this one) (FR-008 defense in depth, plan.md Constitution
      Check Principle I) — depends on T008.
      **MISMATCH FOUND (2026-12-13)**: `balances/forUser.procedure.ts` does not actually take a
      single top-level `groupId` — reading the file showed its real input is `groups:
      {groupId, participantId}[]`, the same multi-group array shape as the already-excluded
      `list.procedure.ts` (it was grep-matched into this list because the literal substring
      `"groupId: z.string"` appears nested inside that array schema, not as a top-level field).
      `groupProcedure` was **not** applied here; it still uses `baseProcedure`, with an inline
      per-pair `isGroupParticipant(groupId, email)` check added instead (mirroring how T036
      handles `list.procedure.ts`). The other 15 files were converted to `groupProcedure` as
      specified.
- [X] T019 [P] [US2] Add the "not a participant of this group" and email-based participant
      labels to both `messages/en-US.json` and `messages/vi.json` (constitution i18n gate),
      including the new `duplicateParticipantEmail` key T014 introduces — independent file
- [X] T036 [US2] Update `getGroups` (`src/lib/api.ts:199-209`) and `list.procedure.ts` (the
      "Recent groups" dashboard's data source, deliberately excluded from T018 since it takes
      `groupIds: string[]`, not a single `groupId`) to only return groups where the signed-in
      session's email (lowercased, same helper as T008) matches one of that group's
      `Participant.email` rows — e.g. add `participants: { some: { email: <lowercased
      session email> } }` to the `prisma.group.findMany` where-clause — and return an empty
      list when signed out. Without this, a visitor who no longer has access to a group (or
      never did) still sees its name and participant count on the "Recent groups" dashboard
      from a `groupId` their browser remembers locally (added via `/speckit-analyze` Finding I,
      2026-12-14 — ID appended out of sequence to avoid renumbering) — depends on T008, T015
- [X] T020 [US2] Update the existing Playwright e2e suite (`npm run e2e:test`) so every scenario
      that creates/opens a group now signs in first — depends on T005, T014–T018
      **Decision (2026-12-14)**: resolved the "how is a signed-in session faked in CI" open
      question with a test-only route, `src/app/api/e2e-sign-in/route.ts` — gated on a new
      `E2E_TEST_AUTH` env var (only `compose.e2e.yaml` sets it, so this 404s everywhere else,
      including production) — that upserts a `User` by email and writes a real `Session` row,
      then sets the `authjs.session-token` cookie directly. This was chosen over a Credentials
      provider because next-auth's Credentials provider requires the `jwt` session strategy,
      which this feature deliberately does not use (research.md Decision 1 chose `database`).
      `compose.e2e.yaml` also now sets placeholder `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/
      `AUTH_SECRET` (never dialed out to) since `checkGroupAccess` treats the stack as
      "not configured" otherwise — see the new CLAUDE.md trap. `e2e/app.ts`'s `createGroup()`
      now signs in as the first listed participant (any participant satisfies FR-008, so this is
      sufficient) and fills a derived `participantEmail()` into each row's now-required email
      field (`PREFILLED_PARTICIPANTS` corrected from 3 to 2 to match `group-form.tsx`'s current
      defaults). All 45 `createGroup()` call sites across 14 spec files funnel through this one
      helper, so only `group-management.spec.ts` needed its own edit (a participant added
      directly via the edit form, outside `createGroup()`, also needed an email filled in).
      While reconciling this, found `expenses/export/json/route.ts` had the same FR-008 gap
      T017/T018's note found in the CSV route — zero access control, bypassing both
      `groupProcedure` and `layout.tsx`. Fixed with the same `checkGroupAccess` guard.
      Not run live (`npm run e2e:test`) per the standing instruction not to drive e2e in this
      session — file changes only, verified by reading, not by executing the suite.
- [X] T021 [US2] Reconcile this story's code against spec.md (FR-001, FR-008, FR-012, FR-013,
      FR-014) and plan.md
      **Verified (2026-12-14)**: all five confirmed as built; the one gap found (JSON export's
      missing access control) is noted under T020 above, not a new task.
- [X] T022 [US2] Style pass: run `comment_audit.py` (review-comments-docs skill); fix every
      block over 2 lines and every comment the code under it already says
      **Done as part of the whole-branch pass — see T031.**

**Checkpoint**: US1 and US2 both fully functional — the feature's actual access-control goal is
met at this point.

---

## Phase 5: User Story 3 - A participant's name resolves to their real identity (Priority: P2)

**Goal**: A participant added by email, before ever signing in, displays as a placeholder, then
automatically shows their real Google name/avatar once that email signs in.

**Independent Test**: quickstart.md Scenario 9.

- [X] T023 [US3] Verify the `signIn` event hook built in T005 correctly links a pre-existing,
      unlinked `Participant` row (`userId: null`) the first time its email signs in; extend it
      here if T005 only covered the "no existing Participant yet" path.
      Verified: `auth.ts`'s hook already does exactly this (`updateMany({ where: { email,
      userId: null }, data: { userId: user.id } } })`) — no extension needed.
- [X] T024 [US3] Update every participant name/avatar render site (at minimum
      `group-header.tsx`, `balances-list.tsx`, and the expense paid-by/paid-for UI) to prefer
      the linked `User.name`/`User.image` when `userId` is set, falling back to `Participant.name`
      then to `Participant.email` (FR-013) — locate all render sites before editing, this list
      may not be exhaustive.
      **Scoping note**: `group-header.tsx` itself renders only the group's own name, not any
      participant — it had nothing to change. Added a shared `getParticipantDisplayName`/
      `getParticipantDisplayImage` helper (`src/lib/participant-display.ts`) and `user: {select:
      {name, image}}` to the `Participant` includes in `getGroup`/`getGroupExpenses`; applied the
      helper at every render site actually found: `balances-list.tsx`, `reimbursement-list.tsx`,
      `activity-item.tsx`, `expense-card.tsx`, the CSV export route, the stats participant table
      (via `stats/overview.procedure.ts`), and the expense form's paidBy/paidFor UI and
      `active-user-modal.tsx`. `User.image` avatar rendering itself only reached the sign-in
      button (T009) — no other render site in this pass displays an avatar, only a name.
- [X] T025 [P] [US3] Add a unit test: create a `Participant` by email with no matching `User`;
      sign in a `User` with that exact (differently-cased) email; assert `Participant.userId` is
      now set and no duplicate `Participant` was created (SC-005) — independent of US1/US2 files.
      **Scoping note**: this repo's jest convention mocks Prisma rather than using a real test DB
      (see `api.test.ts`), so "create... sign in... assert the row" isn't literally exercisable
      here. Extracted the `signIn` hook's logic into `linkParticipantsToUser`
      (`src/lib/auth-link-participant.ts`) and tested it against a mocked `prisma.participant`:
      asserts the lowercased-email `updateMany` call shape; "no duplicate created" is structural
      (an `updateMany` on an existing row can never insert a new one), not separately asserted.
- [X] T026 [US3] Reconcile this story's code against spec.md (FR-013, FR-014, SC-005) and plan.md
      **Verified (2026-12-14)**: all three confirmed as built — `getParticipantDisplayName`'s
      fallback chain, `linkParticipantsToUser`'s structural no-duplicate guarantee (an
      `updateMany` can't insert), and the create/edit-time resolve-by-email path.
- [X] T027 [US3] Style pass: run `comment_audit.py` (review-comments-docs skill); fix every
      block over 2 lines and every comment the code under it already says
      **Done as part of the whole-branch pass — see T031.**

**Checkpoint**: US1, US2, and US3 all independently functional.

---

## Phase 6: User Story 4 - Identity is recorded once per Google account (Priority: P3)

**Goal**: Prove the Foundational schema/adapter dedupes by Google account, since the constraint
that guarantees this (`@@unique([provider, providerAccountId])`) was built in Phase 2 — this
story is a verification story, not new product code.

**Independent Test**: quickstart.md Scenarios 1, 2.

- [X] T028 [P] [US4] Add a unit test exercising the `Account` unique constraint directly
      (insert the same `(provider, providerAccountId)` pair twice against a test DB/transaction,
      per the repo's existing jest conventions) — asserts FR-004 and the Failure Modes row for
      concurrent first-time sign-ins; independent of US1/US2/US3's files.
      **Scoping note**: same mock-only jest convention as T025 — no real DB to insert against
      twice. Added a schema-guard test instead (`src/lib/schema-constraints.test.ts`) asserting
      `model Account` still declares `@@unique([provider, providerAccountId])`, so the test fails
      if the constraint is ever accidentally removed. This does not prove the DB enforces it at
      runtime, only that the declaration survives in the schema.
- [X] T029 [US4] Reconcile this story's code against spec.md (FR-003, FR-004) and plan.md
      **Verified (2026-12-14)**: both are the `@auth/prisma-adapter`'s own standard
      createUser/getUserByAccount flow against `Account.@@unique([provider,
      providerAccountId])` — no custom code of this feature's own to review further.
- [X] T030 [US4] Style pass: run `comment_audit.py` (review-comments-docs skill); fix every
      block over 2 lines and every comment the code under it already says
      **Done as part of the whole-branch pass — see T031.**

**Checkpoint**: All four user stories independently functional.

**Shared-shape check (gap #6)**: US4 does not repeat any earlier story's shape — it is a
constraint-level data test identical in kind to US3's T025, but over a different table — no
further dedup/factor-out task is needed.

---

## Phase 7: Polish & Cross-Cutting

- [X] T031 Run `comment_audit.py` over the whole branch (review-comments-docs skill): exit 0,
      and every listed comment states a reason its code line cannot show
      **Done (2026-12-14)**: ran against base `d612106` (last commit before this feature).
      Found 44 added comments, 16 over the 2-line cap; shrank every one to its essential WHY
      (dropping task-id/analyze-finding-id references that don't help a future reader, keeping
      FR-xxx/research.md Decision-N references since spec.md/research.md are committed and
      openable). Left Prisma's own generated migration-file comments (`-- CreateTable` etc.) and
      `migration_lock.toml`'s boilerplate untouched — codegen output, not this feature's prose.
      Exit 0 after fixes; check-types/lint/test re-run clean (514/514).
- [X] T032 Run every quickstart.md scenario manually against a Preview or local deploy and
      record the result of each
      Scenarios 4, 5, 6, 9 run by the agent against the real Development DB via a local
      `npm run dev` and the `/api/e2e-sign-in` backdoor (participant access, non-participant
      block, signed-out prompt, placeholder-to-user linking) — all passed. Scenarios 1, 2, 3,
      7, 8 need a real Google OAuth round trip, so the user ran them manually against
      https://spliiit.vercel.app after `main` was pushed to GitHub (the 4 feature commits had
      been sitting local-only, which is why the sign-in button was initially missing from
      Production) — user confirmed all passed.
- [X] T033 **Destructive, separately gated** — run the production migration from T003 against
      the live database, deleting every existing group. Requires an explicit, separate
      confirmation from the user immediately before running; do not fold this into a routine
      deploy step.
      **MOOT, already happened (2026-12-13)**: this ran unintentionally during T003 (see that
      task's note) rather than as its own separately-confirmed step. The user retroactively
      approved the data loss after the fact (test data only, Development/Production distinction
      declared not to matter) rather than giving the go-ahead beforehand as this task specified.
      No further action needed here.
- [X] T034 [P] If a new trap was discovered while implementing (e.g. a Google Testing-mode
      detail, or an email-matching edge case not already in `CLAUDE.md`), add it as one
      subsection — otherwise skip, this is not a mandatory task
      **Done (2026-12-14)**: added "Google sign-in needs all three vars, or every group route
      goes dark" to `CLAUDE.md` — `checkGroupAccess` treats the feature as unconfigured (and
      blocks every group route) unless `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`AUTH_SECRET`
      are *all* set, discovered while wiring T020's e2e stack.

---

## Dependencies & Execution Order

- **Setup (T001)** → **Foundational (T002–T008)**, strictly sequential within Foundational
  except T004 which is independent — **blocks all user stories**.
- **US1 (T009–T013)** and **US2 (T014–T022)** can both start once Foundational is done; US2 is
  the feature's actual payoff and has no hard file dependency on US1 completing first, though
  both touch `layout.tsx`/i18n files and are easiest to land as two small, sequential commits
  rather than true parallel work.
- **US3 (T023–T027)** depends on US2's schema/form changes (T014–T016) existing, since it reads
  and displays the `email`/`userId` fields US2 introduces.
- **US4 (T028–T030)** has no dependency on US2/US3 beyond Foundational — can run any time after
  Phase 2.
- **Polish (T031–T034)** after all four stories; T033 only after an explicit separate go-ahead.

### Parallel Opportunities

- T004 (env.ts) parallel with T002/T003 (schema/migration) — different files.
- T009 (component) parallel with T011 (i18n keys) — different files.
- T019 (i18n keys) parallel with T017/T018 (access-check wiring) — different files.
- T025 (US3 unit test) and T028 (US4 unit test) parallel with each other and with any US1/US2
  task — different files, no shared dependency beyond the already-complete Foundational phase.

## Notes

- Commit after each task or logical group, per this project's existing convention (plain
  `git commit` to `main`, no feature-branch MR flow for this side project).
- No `tests/contract/` or `tests/integration/` directories exist in this repo yet for this
  feature's shape — unit tests (T025, T028) go in the repo's existing jest test location
  convention (co-located `*.test.ts`), not a new top-level `tests/` tree.
- T033 is the only task in this document that touches production data destructively; every
  other task is additive code/schema work reviewable and revertable like any normal change.

## Analyze Findings Log (2026-12-14 re-run, after the email-invite redesign)

- **Finding A (CRITICAL)** — T018's group-scoped procedure list was incomplete (missed
  `activities/*`, `balances/*`, `stats/*`) and wrongly included `list.procedure.ts` (different,
  multi-group shape). **Decision: fixed in place** — T018 now names the exhaustive, grep-verified
  16-file list.
- **Finding B (HIGH)** — `generateMetadata` in `layout.tsx` runs independently of the body's
  access check and rendered the real group name into the page `<title>` (and link-preview
  cards) regardless of whether the visitor has access. **Decision: fixed in place** — T017 now
  also covers `generateMetadata`, falling back to a generic "Spliit" title when the check fails.
- **Finding C (MEDIUM)** — plan.md's Flow 2 promised a 3rd UI state ("login isn't configured")
  for when `AUTH_SECRET`/Google vars are missing, but T017 only described 2 states, leaving
  every group permanently, silently inaccessible behind a sign-in button that can never
  succeed. **Decision: fixed in place** — T017 now names this 3rd state explicitly.
- **Finding D (MEDIUM)** — T015 only described resolving `Participant.userId` by email at
  creation time, not when an existing participant's email is later edited via `updateGroup`'s
  `updateMany` branch, risking a stale/wrong `userId` link after an email correction.
  **Decision: fixed in place** — T015 now applies the same resolve-by-email step on every
  write, including edits to an existing participant's email.
- **Finding E (LOW-MEDIUM)** — T003's "wipe existing groups" step can't be auto-generated by
  `prisma migrate dev` (it's a data delete, not a schema diff), risking an implementer expecting
  it to appear automatically and hitting a confusing `NOT NULL` migration failure instead.
  **Decision: fixed in place** — T003 now spells out the `--create-only` + hand-written
  `DELETE FROM "Group";` approach for that step specifically.
- **Finding F (LOW-MEDIUM, carried over from the 2026-12-14 pre-redesign analyze pass)** —
  SC-001 (10s sign-in round trip) has no task that actually times it. **Decision: accept as
  is** — SC-001 is dominated by Google's own redirect latency, not this app's code (plan.md
  Technical Context), so measuring it wouldn't change anything actionable; no task added.
- **Finding G (LOW, carried over from the 2026-12-14 pre-redesign analyze pass)** — FR-009/
  FR-010's "clear message, with a way to retry" bar was never verified against anything beyond
  Auth.js's default error page. **Decision: fixed in place** — added T035 (US1) to review that
  default page against the bar and custom it via `pages.error` if it falls short.
- **Finding I (HIGH, 2026-12-14 re-run)** — `getGroups`/`list.procedure.ts`, deliberately
  excluded from T018's `groupProcedure` wrapping (different, multi-group shape), had no access
  check at all — the same group-name-leak category as Finding B, left open via the "Recent
  groups" dashboard for anyone whose browser remembers a `groupId` they're no longer (or never
  were) a participant of. T018 had flagged this as "a separate task" but none existed.
  **Decision: fixed in place** — added T036 (US2) to filter `getGroups` by the session's email.
- **Finding H (MEDIUM, 2026-12-14 re-run)** — T014's switch from name-uniqueness to
  email-uniqueness didn't mention updating the zod error `message` code; the old
  `'duplicateParticipantName'` code has existing translations in both locales that would show
  a wrong, confusing message ("another participant has this name") for an actual email
  collision. **Decision: fixed in place** — T014 now specifies a new `duplicateParticipantEmail`
  code instead of reusing the old one; T019 adds its translations.
- **Finding K (CRITICAL, 2026-12-13 implementation-time)** — T033's "separate, explicit
  go-ahead immediately beforehand" gate was bypassed: running `prisma migrate dev --create-only
  --name add_auth_tables_and_participant_email` caused Prisma to first auto-apply the
  already-pending `wipe_existing_groups` migration against the connected (Vercel "Development")
  database, without a prior confirmation step. The implementer did not anticipate that
  `--create-only` only suppresses applying the migration being newly created, not any backlog.
  **Decision: accepted after the fact** — the user was told immediately and retroactively
  approved the data loss (confirmed test data only; stated it does not matter whether
  Development, Production, or both were affected). T003 and T033 updated to record this. Going
  forward, prefer `prisma migrate diff` (schema-to-schema, no DB connection) to generate
  migration SQL and `prisma migrate deploy` to apply it, over plain `prisma migrate dev`, in any
  non-interactive environment — `migrate dev` both expects interactive confirmation for
  destructive warnings and silently clears any pending backlog first.
- **Finding J (LOW-MEDIUM, 2026-12-14 re-run)** — T008/T018 didn't specify how `groupProcedure`
  actually obtains a validated `groupId` in tRPC v11 terms, risking 16 files redundantly
  re-declaring `groupId` in their own input schema instead of relying on `groupProcedure`'s.
  **Decision: fixed in place** — T008 now declares `groupId` via its own `.input()` before
  `.use()`; T018 now tells each of the 16 files to drop `groupId` from their own input object.
