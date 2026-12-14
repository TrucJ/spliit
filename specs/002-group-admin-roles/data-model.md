# Phase 1 Data Model: Group Admin / Participant Roles

One column added to the existing `Participant` model (`prisma/schema.prisma:29-43`). No new
table — see research.md Decision 1.

## Participant *(existing model, modified)*

| Field | Type | Notes |
|---|---|---|
| `id` | `String @id` | Unchanged — app-minted `nanoid()`. |
| `name` | `String?` | Unchanged. |
| `email` | `String` | Unchanged (Feature 1). |
| `userId` | `String?` | Unchanged (Feature 1). |
| `isAdmin` | `Boolean @default(false)` | **New.** Whether this participant holds the Admin role within their group (spec Key Entities). `true` for exactly the creator's own row at group-creation time (research.md Decision 3); `false` for every other row unless later changed by `setParticipantRole` (research.md Decision 7). Not reset or touched by `updateGroup`'s participant diff (research.md Decision 5) — role changes have exactly one writer. |
| `group` / `groupId` | — | Unchanged. |
| `expensesPaidBy` / `expensesPaidFor` | — | Unchanged. |

**Constraint**: No new constraint. The existing `@@unique([groupId, email])` is untouched —
`isAdmin` is not part of any uniqueness rule.

## Write Invariant detail (expands spec.md's Write Invariants table)

| Column | Writer | Value written | Enforced where |
|---|---|---|---|
| `Participant.isAdmin` (creation) | `createGroup` (`src/lib/api.ts:27-56`) | `true` for the row matching the signed-in creator's (lowercased) email; `false` (schema default, not explicitly set) for every other row in the same submission | `create.procedure.ts`, gated by the new `authedProcedure` (session required — research.md Decision 2/4) |
| `Participant.isAdmin` (change) | `setParticipantRole` (new, `src/lib/api.ts`) | Exactly the boolean the Admin caller submitted | `set-role.procedure.ts`, gated by `requireAdmin` + `assertKeepsAtLeastOneAdmin` when demoting (research.md Decision 6/7) |

No other writer ever sets `isAdmin` — in particular, `updateGroup`'s participant
`updateMany`/`createMany`/`deleteMany` (`src/lib/api.ts:409-439`) never includes it in its data
payload, so editing a participant's email/name through the group-edit form cannot silently
change their role as a side effect.

## Derived values (not stored)

- **`viewerIsAdmin`** (`getGroupDetailsProcedure` response) — `ctx.participant.isAdmin` for the
  signed-in caller making the request; recomputed fresh on every request, never cached
  (satisfies SC-003: a role change takes effect on the very next request).
- **Admin count of a group** — computed on demand inside `assertKeepsAtLeastOneAdmin`
  (`prisma.participant.count({ where: { groupId, isAdmin: true, id: { notIn: excludedIds } } })`);
  not a stored/denormalized counter, since every caller of it already has the exact exclusion
  list the count needs to account for (research.md Decision 6).

## Relationships

Unchanged from Feature 1 — `isAdmin` is a scalar column on an existing row, not a new
relationship:

```
Group 1──* Participant   (unchanged — a Participant always belongs to exactly one Group)
User  1──* Participant   (unchanged, Feature 1 — nullable, SetNull on User deletion)
```
