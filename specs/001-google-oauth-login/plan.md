# Implementation Plan: Google Login & Email-Invited Group Access

**Branch**: `001-google-oauth-login` | **Date**: 2026-12-13 (revised 2026-12-14) | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-google-oauth-login/spec.md`

## Summary

Add sign-in/sign-out with Google as the sole identity provider, and make it mandatory to enter
any group: a group's participants are now identified by email, and only a signed-in visitor
whose email matches one of a group's participant emails may view or act inside it. Technical
approach: Auth.js v5 (`next-auth@5.0.0-beta.32`) with `@auth/prisma-adapter`, wired into the
existing Prisma client and a new tRPC context field; a shared access check added to the group
route layout and to a new `groupProcedure` tRPC middleware; the existing `Participant` model
gains `email` (required) and `userId` (nullable); every group existing today is deleted as part
of the rollout migration (confirmed test data only).

## Technical Context

**Language/Version**: TypeScript, Next.js 16.3.8 (App Router), Node >=24

**Primary Dependencies**: `next-auth@5.0.0-beta.32`, `@auth/prisma-adapter@2.11.3` (new); existing
`@prisma/adapter-pg@7.10.0`, `prisma@7.10.0`, `@trpc/server@11.19.0`

**Storage**: PostgreSQL (Neon) — existing `prisma` client singleton (`src/lib/prisma.ts`), no new
datastore

**Testing**: jest (unit), Playwright (`npm run e2e:test`) — existing repo test runners; the
existing e2e suite creates and opens groups anonymously and MUST be updated to sign in first
(research.md / tasks.md), since that is no longer possible by design

**Target Platform**: Vercel (Next.js serverless functions) + browsers (Chrome/Safari/Firefox)

**Project Type**: web-service (single Next.js App Router project)

**Performance Goals**: SC-001 — sign-in round trip under 10s under normal network; dominated by
Google's own redirect, not this app's code

**Constraints**: Entering a group now requires a signed-in, matching-email visitor — this is a
deliberate, confirmed behavior change (spec FR-008), not purely additive. `AUTH_SECRET` /
`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` remain `.optional()` at the zod-schema level so the
app still boots without them (Finding 1 of the `/speckit-analyze` pass, 2026-12-14): when any of
them is unset, group routes must render a clear "login isn't configured" state rather than throw
— `auth()` is never called unguarded on a code path that must stay available regardless of
configuration. Must not add a second Prisma client/output path (constitution Principle IV).

**Scale/Scope**: Personal/friends-group scale (≤100 signed-in users, bounded by Google's
Testing-mode Test Users cap per spec Clarifications) — no scale requirements beyond that

## Substrate Pass

| Question | Finding |
|---|---|
| DDL, indexes and partitioning of every table touched | 4 brand-new tables (`User`, `Account`, `Session`, `VerificationToken`) — none altered elsewhere. `Account` has `@@unique([provider, providerAccountId])`; `Session.sessionToken` and `User.email` are `@unique`. One **existing** table is altered: `Participant` (`prisma/schema.prisma:29-36`) gains `email String` (required) and `userId String?`, with `@@unique([groupId, email])` added. No table here is partitioned. |
| Existing writers of every column this feature writes — what convention do they follow? | The 4 new tables have no existing writer (first writer, see spec.md Write Invariants). `Participant` **does** have two existing writers that must change: `src/lib/api.ts`'s `createGroup` (called from `create.procedure.ts`) and `updateGroup` (called from `update.procedure.ts`) — both currently write `{id, name}` only, sourced from `groupFormSchema`'s `participants: {id?, name}[]` (`src/lib/schemas.ts`). Both must be updated to a `{id?, email, name?}` shape, with `name` uniqueness validation swapped for case-insensitive `email` uniqueness. |
| Shared constants/helpers that already exist for this concern (timezone, ids, formatting) | `Participant.id` keeps the app's existing `nanoid()` convention (`randomId()` in `src/lib/api.ts`) unchanged — only `email`/`userId` are new fields on an already-nanoid-keyed row. The 4 Auth.js tables use Prisma's own `@default(cuid())` instead (research.md Decision 6) since the adapter creates them internally without ever passing an id. No existing case-insensitive-comparison helper exists in this codebase; this feature introduces the first one (research.md Decision 8). |
| Transport each endpoint is actually registered on (HTTP / gRPC), and where limits belong | Auth.js's own fixed contract: `src/app/api/auth/[...nextauth]/route.ts`, a Next.js Route Handler (HTTP only) — consistent with every other handler under `src/app/api/**`. The group-access check itself is not a new endpoint — it runs inside the existing `src/app/groups/[groupId]/layout.tsx` server component and inside a new shared tRPC middleware wrapping the existing group-scoped procedures (`get.procedure.ts` and siblings, all of which already take `groupId` as input). |
| Infrastructure shared with other features (same DB, cache client, pool) | Same Postgres database and the same `prisma` client singleton (`src/lib/prisma.ts`) as every other feature. No second connection pool, no new infrastructure. |
| Runtime environment assumptions that differ from other services (TZ, locale, DSN flags) | None found that differ for the 4 new tables. `Participant.email` has no date/locale-sensitive handling either — case-insensitive comparison is a pure string operation (research.md Decision 8), not a TZ/locale concern. |

## Key Flows

### Flow 1 — Sign-in round trip

*Included despite being a simple synchronous flow, because 3 parties are involved (browser,
Spliit server, Google) and tracing it across files is harder than a single-service CRUD call.*

```mermaid
sequenceDiagram
    participant Browser
    participant Spliit as Spliit (Route Handler)
    participant Google
    participant DB as Postgres (User/Account/Session)

    Browser->>Spliit: Click "Sign in with Google" (Server Action: signIn)
    Spliit-->>Browser: Redirect to Google consent screen
    Browser->>Google: Approve (or deny)
    Google-->>Browser: Redirect to /api/auth/callback/google (+ code)
    Browser->>Spliit: GET /api/auth/callback/google?code=...
    Spliit->>Google: Exchange code for profile (server-side)
    Google-->>Spliit: Profile (name, email, image, sub)
    Spliit->>DB: Upsert User + Account (unique on provider+providerAccountId) + create Session
    Spliit->>DB: Link any Participant rows with matching email and userId = null (research.md Decision 9)
    DB-->>Spliit: Row(s)
    Spliit-->>Browser: Set session cookie, redirect to original page
```

**Failure branches to call out**:
- Google consent denied → Google redirects back with an error param; Auth.js lands the browser
  signed-out, no DB write (FR-009).
- Google's token/profile exchange fails or times out → Auth.js surfaces a sign-in-failed error
  page/state; no partial `User`/`Account`/`Session` row is left behind (FR-010).
- Two tabs complete the callback for the same new Google account near-simultaneously → the
  `@@unique([provider, providerAccountId])` constraint makes the second write a no-op/update
  instead of a duplicate insert (Failure Modes & Load in spec.md).

### Flow 2 — Opening a group link

```mermaid
sequenceDiagram
    participant Browser
    participant Layout as src/app/groups/[groupId]/layout.tsx
    participant Auth as auth()
    participant DB as Postgres (Participant)

    Browser->>Layout: GET /groups/:groupId
    Layout->>Auth: auth()
    alt not signed in
        Layout-->>Browser: Render "Sign in with Google" prompt (FR-001)
    else signed in
        Layout->>DB: Does any Participant in :groupId have this email (case-insensitive)?
        alt no match
            Layout-->>Browser: Render "you are not a participant of this group" (FR-008)
        else match
            Layout-->>Browser: Render group pages as normal
        end
    end
```

Every group-scoped tRPC procedure (`get.procedure.ts` and siblings) re-runs the same
email-match check via a shared `groupProcedure` middleware, independent of which page rendered
it (research.md Decision 7) — this is also how Finding 1 from the `/speckit-analyze` pass
(2026-12-14) is resolved: `auth()` is still called for every group request, but a request is
never allowed to silently fall through to "treat as signed out" on a route that depends on it —
when `AUTH_SECRET` isn't configured, the layout and the middleware both render the "login isn't
configured" state explicitly instead of invoking an unguarded `auth()` call.

## Constitution Check

*Gate re-checked after Phase 1 design below.*

- **I. tRPC-Owned Business Logic** — **Justified exception** for the OAuth callback only, see
  Complexity Tracking: Auth.js's callback must live at a fixed HTTP path Google redirects the
  browser to; it cannot be a tRPC procedure. The group-access check itself is **not** an
  exception — it is implemented as a tRPC middleware (`groupProcedure`), keeping that business
  logic inside the tRPC layer as the constitution requires; the layout-level check is a
  UX-only early render, not a second authority.
- **II. Server/Client Boundary** — Pass. The header control is a client component that only
  calls the `signIn`/`signOut` Server Actions exported from `src/lib/auth.ts`; it never imports
  Prisma or any server-only module directly. `src/app/groups/[groupId]/layout.tsx` is already a
  server component; its new access check stays server-side.
- **III. Schema Is the Single Source of Truth** — Pass. No parallel hand-written validation is
  introduced for the 4 new tables; `@auth/prisma-adapter` is their only writer. The
  case-insensitive email comparison (research.md Decision 8) is a read-time normalization, not a
  second source of truth for what's stored — `Participant.email` itself is written once, by the
  same two existing call sites, now validated by an updated `groupFormSchema`.
- **IV. Generated Code Is Source-Derived** — Pass. The new models and the two new `Participant`
  columns ship with a migration and `npx prisma generate` output committed in the same change;
  one Prisma client, no second generator output path (research.md Decision 5).
- **V. Document the Why** — Pass by design: the two non-obvious choices (cuid() ids instead of
  the app's nanoid convention; `onDelete: SetNull` instead of `Cascade` on `Participant.userId`)
  each get a one-line WHY comment in `schema.prisma`, not a paragraph.

## Project Structure

### Documentation (this feature)

```text
specs/001-google-oauth-login/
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
├── schema.prisma                              # modified: + User, Account, Session, VerificationToken; Participant gains email, userId
└── migrations/
    ├── <timestamp>_wipe_existing_groups/       # new — deletes all Group rows (research.md Decision 11)
    └── <timestamp>_add_auth_tables_and_participant_email/  # new

src/
├── lib/
│   ├── auth.ts                                # new: NextAuth({...}) config — Google provider, Prisma adapter, signIn event linking Participant rows
│   ├── env.ts                                 # modified: + GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, AUTH_SECRET (optional)
│   ├── prisma.ts                              # unchanged — its `prisma` export is passed into the adapter
│   ├── api.ts                                 # modified: createGroup/updateGroup write {email, userId} per Participant, not just {name}
│   └── schemas.ts                             # modified: groupFormSchema's participants[] gains required email, name becomes optional, uniqueness check moves to email
├── app/
│   ├── api/auth/[...nextauth]/route.ts        # new: exports GET/POST from auth.ts's `handlers`
│   ├── layout.tsx                             # modified: header gets the sign-in/out control
│   └── groups/[groupId]/layout.tsx            # modified: adds the FR-008 access check (Flow 2) before rendering children
├── components/
│   └── auth/
│       └── sign-in-button.tsx                 # new: header control (client component, calls signIn/signOut Server Actions)
└── trpc/
    ├── init.ts                                # modified: createTRPCContext calls `auth()`, puts session on context
    └── routers/groups/group-procedure.ts      # new: groupProcedure middleware (Decision 7), used by get.procedure.ts and siblings in place of baseProcedure
```

**Structure Decision**: Single existing Next.js App Router project — no new top-level directory.
Follows the repo's existing one-file-per-integration-concern convention under `src/lib/*.ts`
(alongside `prisma.ts`, `env.ts`), and the existing per-procedure-file convention under
`src/trpc/routers/groups/*`.

**Contracts**: Skipped. The only external interface this feature adds is Auth.js's own fixed
`/api/auth/*` route contract, which the library documents itself — not a contract this project
defines. The group-access check is an internal authorization rule on existing tRPC procedures,
not a new external interface.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Auth.js owns `src/app/api/auth/[...nextauth]/route.ts` outside `src/trpc/routers/*` (Principle I) | Google's OAuth redirect is a browser-initiated HTTP GET/POST to a fixed, standards-defined callback path; it cannot be expressed as a tRPC procedure call | A tRPC-shaped alternative doesn't exist: tRPC procedures are invoked by this app's own client code, not by a redirect from an external identity provider — this is a hard constraint of the OAuth protocol, not a convenience choice |
| Existing production `Group` rows are deleted by a migration, not altered in place (research.md Decision 11) | `Participant.email` has no sensible default for rows created with only a free-text `name` | Making `email` nullable to avoid the delete was rejected: it would permanently carry forward participants FR-008's access check has no defined behavior for, instead of resolving the gap once, confirmed safe because production holds only test data |
