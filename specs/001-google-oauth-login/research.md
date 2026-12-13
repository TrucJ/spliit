# Phase 0 Research: Google OAuth Login

## Decision 1: Auth library

**Decision**: `next-auth@5.0.0-beta.32` (Auth.js v5) + `@auth/prisma-adapter@2.11.3`.

**Rationale**: v5's published peer dependencies are `next: "^14.0.0-0 || ^15.0.0 || ^16.0.0"` and
`react: "^18.2.0 || ^19.0.0"` — an exact match for this repo (`next@^16.3.8`, `react@^19.3.0`),
and it is built for the App Router (Route Handlers, Server Components, Server Actions), unlike
v4 whose current latest (`4.24.15`) targets the Pages Router with App Router support bolted on.
`@auth/prisma-adapter@2.11.3` depends on `@auth/core@0.41.3`, exactly matching
`next-auth@5.0.0-beta.32`'s own `@auth/core` dependency — confirmed compatible pairing, not
assumed.

**Alternatives considered**:
- `next-auth` v4 — rejected: App Router support is a compatibility layer on a Pages-Router-era
  design, not the maintained path.
- Hand-rolled OAuth (raw calls to Google's token endpoint) — rejected: reimplements session
  cookie signing, CSRF/state handling, and token refresh that a maintained library already
  does; far from the smallest diff.
- Lucia — rejected: the library model was discontinued in favor of a copy-paste-your-own-code
  guide, which is more hand-written code than adopting next-auth, not less.

## Decision 2: Session strategy

**Decision**: Database sessions via `@auth/prisma-adapter`'s `Session` table (the adapter's
default), not JWT-only sessions.

**Rationale**: The Prisma adapter is already required to persist `User`/`Account` (FR-003/004),
so it costs nothing extra to let it also own `Session` — one persistence story instead of two.
Session rows directly satisfy the spec's Write Invariants row for `Session.expires`, and keep
the door open for a future "sign out everywhere" without adding a second session mechanism
later.

**Alternatives considered**: JWT-only sessions — rejected: still needs the Prisma adapter for
`User`/`Account`, so there is no diff-size saving, and it would be a second, inconsistent
persistence model next to a codebase that otherwise keeps everything in Postgres.

## Decision 3: Where the auth config and controls live

**Decision**: One `src/lib/auth.ts` exporting `{ handlers, auth, signIn, signOut }` from a single
`NextAuth({...})` call, consumed by:
- `src/app/api/auth/[...nextauth]/route.ts` — exports `GET`/`POST` from `handlers` (Auth.js's
  required fixed route contract for the OAuth redirect).
- `src/trpc/init.ts`'s `createTRPCContext` — calls `auth()` to put the session on tRPC context
  (FR-007: session readable server-side).
- A small header control using the Server-Action-shaped `signIn`/`signOut` exports (a
  `<form action={...}>`), so the client component never imports Prisma or any server-only
  module — satisfies Principle II without extra client-side session-fetching code.

**Rationale**: Matches the existing one-file-per-integration-concern convention
(`src/lib/prisma.ts`, `src/lib/env.ts`) and is exactly the file shape Auth.js's own setup docs
expect — no invented wiring.

## Decision 4: Env vars

**Decision**: Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET` to the existing zod
schema in `src/lib/env.ts`, all `.optional()` — matching that file's established convention for
optional integrations (`OPENAI_API_KEY`, `S3_UPLOAD_*`). The Google provider is only added to
the `NextAuth({...})` providers array when both Google vars are present.

**Rationale**: Satisfies FR-008 — a checkout or environment without these vars must still build
and run exactly as before. `AUTH_SECRET` is Auth.js's own conventional variable name (read
automatically by the library; no custom plumbing needed).

## Decision 5: One Prisma client, no second schema

**Decision**: The new `User`/`Account`/`Session`/`VerificationToken` models are added to the
existing `prisma/schema.prisma` (already generated to `@/generated/prisma/client`). The
existing `prisma` export from `src/lib/prisma.ts` is passed directly into
`PrismaAdapter(prisma)` — no second Prisma client or generator output path.

**Rationale**: `@auth/prisma-adapter`'s peer dependency (`@prisma/client >=2.26.0`) is a
structural contract (it calls `.user.create`, `.account.create`, etc. on whatever client
instance it receives) — it does not care about the custom `output` path this repo already uses.
One database, one client, per constitution Principle IV.

## Decision 6: Row id generation for the 4 new tables

**Decision**: Use Prisma's own `@default(cuid())` for `User.id`, `Account.id`, `Session.id` —
Auth.js's documented standard schema — instead of the app's existing app-minted `nanoid()`
convention (seen in `create.procedure.ts`, minted client-side before the row is sent to the
server).

**Rationale**: `nanoid()` ids are minted by application code for rows a form constructs before
calling the server (`Group`, `Expense`, `Participant`). The 4 new tables are created entirely
inside `@auth/prisma-adapter`'s own internal calls, which never pass an id — fighting that to
inject the app's nanoid convention would mean overriding adapter internals for a table no
user-facing URL ever mints an id for. Matching the library's own default is the smaller, safer
diff.

## Decision 7: Where the per-group access check (FR-008) lives

**Decision**: Two layers, both reading `auth()`'s session:
1. **Primary gate**: `src/app/groups/[groupId]/layout.tsx` — every page under `/groups/[groupId]/*`
   already passes through this one server component. It gains an email-match check against the
   group's `Participant` rows before rendering `children`; on failure it renders the sign-in
   prompt (not signed in) or the "not a participant" message (signed in, no match) instead.
2. **Defense in depth**: a new `groupProcedure` tRPC middleware (`baseProcedure.use(...)`),
   reading the already-validated `input.groupId` that every group-scoped procedure already
   declares (confirmed in `get.procedure.ts` and siblings), re-running the same email-match
   check before any query/mutation runs — so a request that reaches a procedure directly
   (bypassing the page shell) is still blocked.

**Rationale**: The layout is the one place that already wraps every group page (verified by
reading it — it currently only fetches metadata, nothing session-related yet), so it is the
smallest-diff place to add a single check that covers all group pages at once. The tRPC layer
needs its own check regardless, because tRPC procedures are callable independently of which
page rendered — relying on the layout alone would leave the data layer unguarded.

**Alternatives considered**: Checking only in tRPC procedures, with no layout-level gate —
rejected: the page shell (header, tabs, balances) would still render before any data query
runs, very briefly exposing group metadata/structure (though not expense data) to a
non-participant. Checking only in the layout, with no tRPC-level check — rejected: leaves
every mutation/query reachable by anyone who can construct the request directly, which is the
exact gap Finding 1 of the `/speckit-analyze` pass already flagged for a different reason
(unconditional `auth()` calls) — the fix here closes both at once.

## Decision 8: Case-insensitive email matching without a database extension

**Decision**: Normalize every participant email to lowercase (trimmed) at the moment it is
written (`createGroup`, `updateGroup`), and lowercase the signed-in visitor's session email the
same way before comparing it against `Participant.email` in both the layout gate and the tRPC
middleware. The `@@unique([groupId, email])` constraint then only needs to compare
already-lowercased values.

**Rationale**: Postgres' plain `text`/`varchar` comparison is case-sensitive; the `citext`
extension would make this automatic but is not enabled in this database and enabling it is a
new infrastructure dependency for a problem application-layer normalization already solves at
effectively zero cost. `User.email` itself is deliberately left un-normalized (spec Write
Invariants: "exactly as returned by Google, no case-folding") — only the *comparison*, not the
stored `User.email`, is case-folded, so this doesn't touch that existing invariant.

**Alternatives considered**: Enabling `citext` on `Participant.email` — rejected: a new Postgres
extension is a larger, less reversible change than a `.toLowerCase()` call at the 2-3 write/read
sites this feature touches.

## Decision 9: `Participant.userId` is nullable with `onDelete: SetNull`, not `Cascade`

**Decision**: `Participant.userId String?` with `onDelete: SetNull` — distinct from `Account`/
`Session`, which cascade-delete with their `User` (per data-model.md).

**Rationale**: A `Participant` carries real financial history (`expensesPaidBy`,
`expensesPaidFor`) that must survive even if the linked `User` row is ever deleted; `SetNull`
reverts the participant to the same "email-only, unresolved" state it started in (spec User
Story 3), rather than deleting a group's expense history as a side effect of an unrelated
account deletion.

## Decision 10: Group creation itself stays unauthenticated

**Decision**: The create-group form (`src/app/groups/create/page.tsx`) is not gated behind
sign-in, and does not auto-prefill the submitter's own email as a participant even if they are
already signed in.

**Rationale**: Matches the Clarifications answer that login is required specifically to *enter*
a group, not at every step beforehand — keeping the create flow itself public is the smallest
change to that page. Auto-prefilling the creator's email would be a small UX improvement but is
a new behavior nobody asked for yet; it's called out as an accepted gap in spec.md's Assumptions
and Edge Cases instead of being built speculatively.

**Alternatives considered**: Requiring sign-in before showing the create-group form at all, and
auto-adding the signed-in creator as the first participant — rejected for this pass: larger diff
for a convenience not in the confirmed requirements; can be added later without re-touching the
access-control logic in Decision 7.

## Decision 11: Existing groups are deleted, not migrated

**Decision**: The migration that adds `Participant.email` (required, no default) begins by
deleting every row in `Group` (cascading to `Participant`/`Expense`/etc. per the existing
`onDelete: Cascade` relations), then adds `email` as `NOT NULL`.

**Rationale**: `Participant.email` has no sensible default for rows that were created with only
a free-text `name` — there is no reliable source of an email for a participant who was never
asked for one. Confirmed with the user that every group currently in production is
developer/test data (spec FR-015, Assumptions), so deleting them first is safe and is the only
way to add a `NOT NULL` column without inventing placeholder emails that would themselves need
later cleanup.

**Alternatives considered**: Making `Participant.email` optional (nullable) to avoid the delete —
rejected: it would permanently carry forward a class of "no email, can never be matched to any
signed-in visitor" participants that FR-008's access check has no defined behavior for, pushing
the ambiguity into every future read of this column instead of resolving it once, up front.
