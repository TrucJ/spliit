# Phase 0 Research: Group Admin / Participant Roles

## Decision 1: Schema change

**Decision**: Add `isAdmin Boolean @default(false)` to the existing `Participant` model
(`prisma/schema.prisma:29-43`). No backfill migration.

**Rationale**: Matches spec Key Entities and Assumptions — the only groups in the database
today are throwaway test data (confirmed with the user), so a plain `@default(false)` column
addition is safe; every existing row reads as a non-Admin, with no row needing a special value.

**Alternatives considered**: A separate `GroupAdmin` join table — rejected: a group's Admin set
is 1:1 with "this participant row has the flag", there is no many-to-many relationship to model
(a participant belongs to exactly one group already), so a join table would be pure overhead.

## Decision 2: Group creation requires sign-in (FR-002)

**Decision**: `src/app/groups/create/page.tsx` becomes an async server component that calls
`auth()` directly and renders the same "sign in first" prompt shape as
`src/app/groups/[groupId]/layout.tsx:42-61` (reusing the `GroupAccess.signInPrompt` i18n key and
`SignInButton`) before rendering the existing `CreateGroup` client component.

**Rationale**: This page has no `groupId` yet, so `checkGroupAccess` (which looks up a
`Participant` row) doesn't apply — it only needs "is anyone signed in", which is `auth()`
directly, the same primitive `checkGroupAccess` itself calls. Reusing the layout's exact prompt
shape keeps the sign-in UX consistent across the app instead of inventing a second look for the
same situation.

**Alternatives considered**: A client-side redirect after the page mounts — rejected: would
briefly flash the create form before redirecting, and reimplements a check the server component
can do before any HTML is sent.

## Decision 3: Creator auto-added as Admin (FR-003/FR-004)

**Decision**: `createGroup(groupFormValues, creatorEmail)` gains a required `creatorEmail`
parameter, supplied by `create.procedure.ts` from `ctx.session.user.email` (Decision 2 and
Decision 2's auth gate guarantee this is always present by the time the procedure runs). Inside
`createGroup`: lowercase `creatorEmail`; if it matches an email the caller already typed into
the participants array, mark that row `isAdmin: true` (no duplicate row); otherwise append one
more participant row for it, also `isAdmin: true`. Every other row in the same submission keeps
the schema default `false`.

**Rationale**: This is the spec's core bug fix (User Story 1) — matching by lowercased email
reuses the exact normalization `createGroup` already applies to every other participant email
(`src/lib/api.ts:28-29`), so no new comparison convention is introduced.

**Alternatives considered**: Doing this client-side in `group-form.tsx` (pre-filling the
creator's own email into the form before submit) — rejected: a client-side pre-fill can be
removed or edited by the time the request reaches the server, reintroducing exactly the lockout
bug FR-003 exists to close; the guarantee has to live in the writer, not the form.

## Decision 4: `groupProcedure` resolves the full participant row, not just a boolean

**Decision**: `isGroupParticipant` (`group-procedure.ts:8-17`) is replaced by a
`findGroupParticipant(groupId, email)` that returns `{id, isAdmin} | null`. `groupProcedure`'s
middleware (`group-procedure.ts:41-50`) calls it once and puts the result on
`ctx.participant` instead of discarding it after a boolean check; `FORBIDDEN` is thrown exactly
as before when it's `null`. A new `requireAdmin(ctx)` helper (same file) throws
`TRPCError({code: 'FORBIDDEN'})` when `!ctx.participant.isAdmin`. A new `authedProcedure`
(session-required, no `groupId` input) is added alongside for `create.procedure.ts` (Decision
2/3), since group creation has no group to scope a participant lookup to yet.

**Rationale**: Every procedure that needs an Admin check already pays for exactly this query via
`groupProcedure`'s existing participant lookup (`checkGroupAccess`'s sibling path) — reading one
more column (`isAdmin`) off the same row is free; a second, separate "is this caller an Admin"
query at each of the 6+ call sites would be pure duplication.

**Alternatives considered**: A separate `adminProcedure` wrapping `groupProcedure` with its own
re-query — rejected: doubles the participant lookup for no benefit, since every Admin-only
procedure already goes through `groupProcedure` first.

## Decision 5: `updateGroup` keeps one procedure, gains a diff-based authorization check

**Decision**: `update.procedure.ts` fetches the existing group once (hoisting the
`getGroup(groupId)` call that `updateGroup` — `src/lib/api.ts:391-392` — already makes
internally, so the procedure can compare before writing), then rejects with `403 FORBIDDEN`
(`requireAdmin`-equivalent) when the non-Admin caller's submitted `groupFormValues` differ from
the existing group in any of: `name`/`information`/`currency`/`currencyCode`; any participant
present in the existing group but missing from the submission (removal); any participant in the
submission with no matching existing `id` (addition); or any existing participant whose
submitted `name` differs **and** whose `id` is not `ctx.participant.id` (renaming someone else).
A caller's own `name`-only change always passes, regardless of role (FR-006).

**Rationale**: `group-form.tsx` already bundles group settings and the full participant array
into one submit (`src/lib/api.ts:386-442`, confirmed in this session's earlier Substrate read) —
splitting that into 6 granular procedures (`addParticipant`, `removeParticipant`,
`renameParticipant`, `editSettings`, …) would mean rebuilding the edit form's submit flow around
multiple sequential mutations for a UX that today is one button. A diff computed once, against
data the procedure already has to fetch anyway, is the smaller change that satisfies every FR-005
action individually while leaving the existing single-submit UX and its current tests intact.

**Alternatives considered**: Splitting into one procedure per Action Permission Table row —
rejected for this pass as a materially larger diff (new procedures, new router entries, a
rewritten multi-step client submit flow) for the same authorization outcome; revisit only if the
diff-based check in practice proves hard to keep correct as the form evolves.

**Note (added after `/speckit-analyze`, Finding U2)**: This diff treats the caller's own id being
missing from the submission exactly like removing anyone else — i.e. still Admin-gated. That is
only correct because the UI (`group-form.tsx`) never offers a remove control on the caller's own
row in the first place (tasks.md T015) — self-removal only ever reaches the server through the
dedicated `leaveGroup` (Decision 7), which runs the zero-Admin check instead of the Admin check.
This procedure does not special-case "is the removed id the caller's own" — that would create a
second, divergent path to the same outcome `leaveGroup` already owns.

## Decision 6: Shared zero-Admin invariant helper (FR-008/FR-010)

**Decision**: One exported `assertKeepsAtLeastOneAdmin(groupId, excludedParticipantIds: string[])`
in `src/lib/api.ts` — counts the group's Admin participants whose `id` is not in
`excludedParticipantIds`; throws `TRPCError({code: 'CONFLICT'})` (409) when that count is `0`.
Called from three places: `updateGroup`'s diff (Decision 5) when the removal list contains an
Admin; the new `leaveGroup` (self-removal, excluding the caller); the new `setParticipantRole`
when demoting (excluding the participant being demoted).

**Rationale**: The same rule — "a group must always have at least one Admin" — applies whether
an Admin removes someone else who happens to be the last other Admin, removes themselves, or
demotes themselves or another Admin down to zero; one helper keeps the three call sites from
drifting into three slightly different implementations of the same check.

## Decision 7: `leaveGroup` and `setParticipantRole` are new, standalone procedures

**Decision**: `leave.procedure.ts` (`leaveGroupProcedure`, `groupProcedure`-based, no extra
input) removes `ctx.participant` after the Decision 6 check. `set-role.procedure.ts`
(`setParticipantRoleProcedure`, `groupProcedure`-based, input `{participantId: string, isAdmin:
boolean}`) calls `requireAdmin(ctx)` first, then the Decision 6 check when `isAdmin: false`
targets a current Admin, then writes the single column.

**Rationale**: Neither action fits naturally inside `updateGroup`'s existing
whole-participant-array diff (Decision 5): "leave" is an action on the caller's own row with no
other field in the submitted form, and "promote/demote" changes a field (`isAdmin`) the existing
`groupFormSchema`/`group-form.tsx` doesn't carry at all today — forcing either into the bundled
procedure would mean growing its diff logic for two actions that are naturally one-row,
one-field writes instead.

## Decision 8: Surfacing the viewer's role to the client (FR-009)

**Decision**: **Two** procedures gain the viewer's role, not one — `getGroupDetailsProcedure`
(`getDetails.procedure.ts`, consumed by `EditGroup`/`GroupForm`) **and** `getGroupProcedure`
(`get.procedure.ts`, consumed by `GroupLayoutClient` → `CurrentGroupProvider`) both add
`viewerIsAdmin: ctx.participant.isAdmin` and `viewerParticipantId: ctx.participant.id` to their
response. `GroupContext`/`useCurrentGroup()` (`current-group-context.tsx`) carries the two new
fields alongside `group`/`groupId`, so any component already reading that context —
not only the edit-group form — can role-gate itself.

**Rationale**: `/speckit-analyze` (2026-12-14, Finding G1) found that `get.procedure.ts` is a
second, independent path to the same group data, feeding components outside the edit form —
concretely `DeleteGroupNotice` (its "Restore group" button, one of FR-005's 7 Admin-only
actions), rendered unconditionally by `GroupLayoutClient` for every group page, regardless of
the edit form ever being opened. Adding `viewerIsAdmin` only to `getDetails` would leave that
control visible to non-Admins, violating FR-009 for exactly the one action (`restore`) that
doesn't live inside the bundled edit form. Threading it through the shared context (rather than
having `DeleteGroupNotice` call `getDetails` a second time) reuses the query `GroupLayoutClient`
already makes.

**Alternatives considered**: A new `trpc.groups.isAdmin` query called separately by the client —
rejected: `EditGroup` already calls `getDetails` on mount and needs its result anyway, and
`GroupLayoutClient` already calls `get`; adding a second round trip for one boolean on either
path is strictly worse than including it in the response each already fetches.
