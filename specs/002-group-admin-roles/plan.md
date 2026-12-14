# Implementation Plan: Group Admin / Participant Roles

**Branch**: `002-group-admin-roles` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-group-admin-roles/spec.md`

## Summary

Add an `isAdmin` boolean to the existing `Participant` row and gate seven group- and
membership-level actions (add/remove/rename-other participant, edit group settings, delete
group, restore group, promote/demote role) behind it with a new `requireAdmin` check, while
every expense/export/own-name action stays open to all participants unchanged. The group
creator is auto-added as a participant and marked Admin at creation time, fixing the lockout
bug. A shared zero-Admin invariant check (FR-008/FR-010) guards the three places a group's
Admin count can shrink: `updateGroup`'s participant-removal diff, a new `leaveGroup`
self-removal mutation, and a new `setParticipantRole` promote/demote mutation. `updateGroup`
stays a single procedure (not split into per-action endpoints) with a diff-based authorization
check, to keep the existing one-form create/edit UX and its existing tests intact.

## Technical Context

**Language/Version**: TypeScript, Next.js 16.3.8 (App Router), Node >=24 — unchanged from
Feature 1.

**Primary Dependencies**: None new. Reuses `@trpc/server@11.19.0`, `@prisma/adapter-pg`,
`prisma`, `next-auth@5` (`auth()`/session, already wired by Feature 1).

**Storage**: PostgreSQL (Neon) — existing `prisma` client singleton (`src/lib/prisma.ts`); one
new column (`Participant.isAdmin`), no new table.

**Testing**: jest (unit) for the new `assertKeepsAtLeastOneAdmin` helper and the `updateGroup`
diff logic; Playwright (`npm run e2e:test`) gains Admin-vs-non-Admin scenarios mirroring the
spec's Acceptance Scenarios — existing repo test runners, no new tooling.

**Target Platform**: Vercel (Next.js serverless functions) + browsers — unchanged.

**Project Type**: web-service (single Next.js App Router project) — unchanged.

**Performance Goals**: SC-003 — a role change is visible on the affected participant's very
next request (no caching/propagation delay to design around; tRPC queries are not cached
across requests here).

**Constraints**: The existing `participantId` parameter already threaded through
`update`/`delete`/`restore` procedures (sourced from the client's legacy `useActiveUser`
localStorage picker, `src/lib/hooks.ts`) is used **only** for `logActivity` attribution — it is
never an authorization signal and must not become one. Every Admin check in this feature reads
the session-derived `ctx.participant` that `groupProcedure` resolves, never `input.participantId`.
Must not disturb Feature 1's existing `groupProcedure` access check (participant-of-group gate)
— this feature only adds a role on top of it.

**Scale/Scope**: Same personal/friends-group scale as Feature 1 — no new scale requirements.

## Substrate Pass

| Question | Finding |
|---|---|
| DDL, indexes and partitioning of every table touched | One existing table altered: `Participant` (`prisma/schema.prisma:29-43`) gains `isAdmin Boolean @default(false)`. No new index needed — it is only ever filtered alongside the existing `groupId` (already indexed via the `@@unique([groupId, email])` constraint) or read directly by participant id. Not partitioned. |
| Existing writers of every column this feature writes | Exactly two existing writers create/touch `Participant` rows: `createGroup` (`src/lib/api.ts:27-56`) and `updateGroup` (`src/lib/api.ts:386-442`). Both must be updated: `createGroup` to mark the creator's row `isAdmin: true` (every other row keeps the schema default `false`); `updateGroup` to authorize its diff before writing (Decision 5) rather than touching `isAdmin` itself — role changes get their own new writer, `setParticipantRole` (Decision 7), so there is exactly one writer of `isAdmin` after creation, not two competing ones. |
| Shared constants/helpers that already exist for this concern | No existing role/authorization-check helper exists anywhere in `src/trpc/routers/groups/**` or `src/lib/api.ts` (confirmed by grep in an earlier pass of this session) — this feature introduces the first one (`requireAdmin`, Decision 4), placed next to the existing `groupProcedure`/`isGroupParticipant` in `group-procedure.ts` rather than a new file, matching that file's existing scope. `randomId()` (nanoid) remains the only id-minting convention; unaffected. |
| Transport each endpoint is actually registered on | Every new/changed behavior is a tRPC procedure under `src/trpc/routers/groups/*`, composed into `groupsRouter` in `src/trpc/routers/groups/index.ts:14-27` — the same HTTP-via-tRPC transport as every other group action. No new Next.js route handler. |
| Infrastructure shared with other features | Same Postgres database and the same `prisma` client singleton as every other feature; no new connection pool or cache. |
| Runtime environment assumptions that differ from other services | None — `isAdmin` is a plain boolean with no timezone/locale handling, unlike `Participant.email`'s case-folding concern from Feature 1 (research.md Decision 8 there), which this feature does not touch. |

## Key Flows

### Flow — Removing or demoting a participant without dropping a group to zero Admins

*Included because the same invariant (FR-008/FR-010) is enforced from three different call
sites — worth tracing once so an implementer doesn't duplicate or miss one.*

```mermaid
sequenceDiagram
    participant Caller as updateGroup / leaveGroup / setParticipantRole
    participant Check as assertKeepsAtLeastOneAdmin()
    participant DB as Postgres (Participant)

    Caller->>Check: groupId, participant ids being removed-or-demoted
    Check->>DB: count Admins in groupId NOT IN (ids being removed/demoted)
    DB-->>Check: remaining Admin count
    alt remaining count == 0
        Check-->>Caller: throw TRPCError 409 CONFLICT
    else remaining count >= 1
        Check-->>Caller: ok, proceed with the write
    end
```

**Failure branches to call out**:
- Two concurrent requests each demote/remove a *different* one of a group's exactly-two Admins
  at the same time → both checks can read "1 remaining Admin" before either write commits,
  letting both through and leaving zero. Accepted as out of scope for this feature (same class
  of race already left unaddressed by `scheduleGroupDeletion`'s own concurrent-update guard,
  `src/lib/api.ts:167`, which this feature does not attempt to generalize) — not called out by
  any spec Success Criterion, which only requires the single-request case.
- The non-Admin, non-last-Admin common case never reaches this check at all: `requireAdmin`
  (Decision 4) rejects it with `403` one step earlier.

## Constitution Check

*Gate re-checked after Phase 1 design below.*

- **I. tRPC-Owned Business Logic** — Pass. `requireAdmin` and `assertKeepsAtLeastOneAdmin` are
  plain functions called from inside procedure/`api.ts` code, same layer as every existing
  check; no authorization logic moves into a component or route handler.
- **II. Server/Client Boundary** — Pass. `viewerIsAdmin` (Decision 8) is serialized tRPC query
  output, not a client-side session read — `group-form.tsx` and its new sibling components stay
  `'use client'` without importing Prisma or `auth()` directly, same pattern Feature 1 already
  established for `sign-in-button.tsx`.
- **III. Schema Is the Single Source of Truth** — Pass. `isAdmin`'s only shape validation is the
  new `setParticipantRole` procedure's `z.boolean()` input; the zero-Admin business rule is not
  a parallel schema, it's a runtime invariant check against the one Prisma source of truth.
- **IV. Generated Code Is Source-Derived** — Pass. The new column ships with a migration and
  `npx prisma generate` output committed together, same convention as Feature 1.
- **V. Document the Why** — Pass by design: the two non-obvious choices (`groupProcedure` now
  resolves the full participant row instead of a boolean; `updateGroup` diffs instead of
  splitting into per-action procedures) each get a one-line WHY comment at the call site, not a
  paragraph.

## Project Structure

### Documentation (this feature)

```text
specs/002-group-admin-roles/
├── spec.md
├── plan.md              # this file
├── research.md
├── data-model.md
├── quickstart.md
└── tasks.md             # Phase 2 output (/speckit-tasks — not created by /speckit-plan)
```

### Source Code (repository root)

```text
prisma/
├── schema.prisma                                   # modified: Participant gains isAdmin
└── migrations/
    └── <timestamp>_add_participant_is_admin/        # new

src/
├── lib/
│   └── api.ts                                      # modified: createGroup (+creatorEmail param, marks creator isAdmin); updateGroup (diff-based authorization); new leaveGroup(), setParticipantRole(), assertKeepsAtLeastOneAdmin()
├── trpc/routers/groups/
│   ├── group-procedure.ts                          # modified: groupProcedure resolves {id, isAdmin} onto ctx.participant; new authedProcedure (session-only, no groupId); new requireAdmin(ctx)
│   ├── create.procedure.ts                         # modified: baseProcedure -> authedProcedure, passes ctx.session.user.email into createGroup
│   ├── update.procedure.ts                         # modified: diffs submitted values against the existing group, calls requireAdmin when the diff touches an Admin-only field
│   ├── delete.procedure.ts                         # modified: + requireAdmin(ctx)
│   ├── restore.procedure.ts                        # modified: + requireAdmin(ctx)
│   ├── leave.procedure.ts                          # new: leaveGroupProcedure (self-removal, FR-010)
│   ├── set-role.procedure.ts                       # new: setParticipantRoleProcedure (promote/demote, FR-007)
│   ├── get.procedure.ts                            # modified: response gains viewerIsAdmin/viewerParticipantId (research.md Decision 8 — feeds GroupLayoutClient, not only the edit form)
│   ├── getDetails.procedure.ts                     # modified: response gains viewerIsAdmin/viewerParticipantId
│   └── index.ts                                    # modified: registers leave, setRole
├── app/groups/
│   ├── create/page.tsx                             # modified: server-side sign-in gate (FR-002), mirrors [groupId]/layout.tsx's existing pattern
│   └── [groupId]/
│       ├── current-group-context.tsx               # modified: GroupContext gains viewerIsAdmin/viewerParticipantId (research.md Decision 8)
│       ├── delete-group-notice.tsx                 # modified: the Restore button renders only when useCurrentGroup().viewerIsAdmin is true (FR-009 — this is one of FR-005's 7 gated actions, on a render path independent of group-form.tsx)
│       └── edit/edit-group.tsx                     # modified: passes viewerIsAdmin/viewerParticipantId from getDetails into GroupForm
└── components/
    ├── group-form.tsx                              # modified: hides the *first* card (name/currency/information — not the literal "Settings" card, which is the pre-existing, role-independent activeUser picker), the add/remove/rename-other participant controls, and the Delete card when !viewerIsAdmin (FR-009); shows an Admin badge per participant; never renders the remove control on the viewer's own row regardless of role (FR-010 — self-removal is the dedicated Leave button only)
    ├── participant-role-toggle.tsx                 # new: promote/demote control, own mutation — same standalone-button shape as delete-group-button.tsx
    └── leave-group-button.tsx                      # new: self-removal control, own mutation, visible to every participant

messages/en-US.json, messages/vi.json                # modified: new keys for Admin badge, 403/409 toasts, Leave-group confirmation, promote/demote labels
```

**Structure Decision**: Single existing Next.js App Router project — no new top-level directory.
Follows the repo's existing one-procedure-per-file convention under
`src/trpc/routers/groups/*` and the existing standalone-mutation-button convention
(`delete-group-button.tsx`) for the two new small components.

**Contracts**: Skipped as a separate `/contracts` directory. The only interfaces this feature
adds or changes are internal tRPC procedures already fully specified by their Zod input and
TypeScript return type in-file (`leave.procedure.ts`, `set-role.procedure.ts`, and the modified
procedures listed above) — consistent with Feature 1's plan, which also skipped `/contracts`
for the same reason.

## Complexity Tracking

*No entries — the Constitution Check above has no violations to justify.*
