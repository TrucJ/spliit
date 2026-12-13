# Phase 1 Data Model: Google Login & Email-Invited Group Access

Standard Auth.js Prisma adapter schema (`@auth/prisma-adapter@2.11.3`'s documented shape),
added to the existing `prisma/schema.prisma` — plus two columns added to the existing
`Participant` model so a group's participants can be matched against a signed-in identity
(spec FR-008, FR-012–FR-014).

## User

Represents a person who has signed in at least once (spec: **Key Entities → User**).

| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(cuid())` | See research.md Decision 6 — library default, not app `nanoid()`. |
| `name` | `String?` | From the Google profile at first sign-in (FR-003). Never edited in-app (Assumptions). |
| `email` | `String? @unique` | Exactly as returned by Google, no case-folding (spec Write Invariants). |
| `emailVerified` | `DateTime?` | Adapter-managed; unused by this feature's requirements but part of the standard schema the adapter expects. |
| `image` | `String?` | Avatar URL from the Google profile. |
| `accounts` | `Account[]` | One User can in principle link multiple providers; this feature only ever creates a `"google"` one. |
| `sessions` | `Session[]` | |
| `participants` | `Participant[]` | **New** reverse relation — every `Participant` row this User's email has been (or becomes) linked to, across any number of groups (FR-014). |

## Account

The link between a `User` and an external identity provider (spec: **Key Entities → Account**).

| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(cuid())` | |
| `userId` | `String` | FK → `User.id`, `onDelete: Cascade`. |
| `type` | `String` | Auth.js's own classification (`"oauth"` for Google). |
| `provider` | `String` | Literal `"google"` for this feature (spec Write Invariants). |
| `providerAccountId` | `String` | Google's `sub` claim, opaque, never parsed (spec Write Invariants). |
| `refresh_token`, `access_token`, `id_token` | `String? @db.Text` | Adapter-managed OAuth token storage. |
| `expires_at` | `Int?` | |
| `token_type`, `scope`, `session_state` | `String?` | |

**Constraint**: `@@unique([provider, providerAccountId])` — enforces spec FR-004 (reuse, never
duplicate, on repeat sign-in) and the Failure Modes row for concurrent first-time sign-ins.

## Session

An active signed-in browser session tied to one `User` (spec: **Key Entities → Session**).

| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(cuid())` | |
| `sessionToken` | `String @unique` | Opaque token stored in the session cookie. |
| `userId` | `String` | FK → `User.id`, `onDelete: Cascade`. |
| `expires` | `DateTime` | Sign-in instant + 30 days, UTC (spec Write Invariants, FR-005). |

## VerificationToken

Part of Auth.js's standard adapter schema (used by email/passwordless providers). Not
exercised by this feature (Google is the only provider), but required by
`@auth/prisma-adapter`'s shared schema contract.

| Field | Type | Notes |
|---|---|---|
| `identifier` | `String` | |
| `token` | `String @unique` | |
| `expires` | `DateTime` | |

**Constraint**: `@@unique([identifier, token])`.

## Participant *(existing model, modified)*

Unlike the four tables above, this is **not** a new model — it is the app's existing
`Participant` (`prisma/schema.prisma:29-36`), currently `{id, name, group, groupId,
expensesPaidBy, expensesPaidFor}`. Two fields change:

| Field | Type | Notes |
|---|---|---|
| `id` | `String @id` | Unchanged — app-minted `nanoid()`, same as today (research.md Decision 6 does not apply here; this is an existing app-domain model, not one of the adapter's own tables). |
| `name` | `String?` | **Changed**: was `String` (required). Now optional — a per-group display-name override. When absent, the UI falls back to `email`, then to the linked `User.name` if one exists (spec FR-013). |
| `email` | `String` | **New**, required. Lowercased and trimmed at write time (spec Write Invariants). This, not `name`, is now the identifier a participant is added/edited by (FR-012). |
| `userId` | `String?` | **New**, nullable FK → `User.id`, `onDelete: SetNull` — deliberately *not* `Cascade`: deleting a `User` must not delete their expense history, only unlink it back to an unresolved, email-only participant. |
| `user` | `User?` | **New** relation, paired with `userId`. |
| `group` | `Group @relation(...)` | Unchanged. |
| `groupId` | `String` | Unchanged. |
| `expensesPaidBy` | `Expense[]` | Unchanged. |
| `expensesPaidFor` | `ExpensePaidFor[]` | Unchanged. |

**Constraint**: `@@unique([groupId, email])` — enforces case-insensitive per-group email
uniqueness (spec Edge Cases: same email differing only in case is a duplicate). Postgres
`@@unique` is case-sensitive by default and this schema does not enable `citext`, so
case-insensitivity is enforced at the application layer: both the write path and the
group-access check in FR-008 always lowercase the email before comparing or writing — the
`@@unique` constraint itself only guards against two already-lowercased values colliding.

**How `userId` gets set** (FR-014, no manual "claim" step):

1. At group-create/edit time (`createGroup`/`updateGroup`), look up `User` by the lowercased
   email being written; if found, set `userId` immediately.
2. At sign-in time (Auth.js `signIn` event), after the `User` row is resolved, run
   `prisma.participant.updateMany({ where: { email: user.email.toLowerCase(), userId: null },
   data: { userId: user.id } })` to retroactively link any participant rows added by that email
   before this was their first sign-in.

## Relationships

```
User 1──* Account       (one user, any number of linked providers — this feature only ever creates one "google" Account)
User 1──* Session       (one user, any number of active sessions/devices)
User 1──* Participant   (one user, any number of participant rows across any number of groups — may be zero if they've never been invited anywhere)
Group 1──* Participant  (existing, unchanged — a Participant always belongs to exactly one Group)
```

A `Participant.userId` of `null` means that email has never signed in — it is a valid,
expected state (spec User Story 3), not an error or a "pending" status requiring cleanup.
