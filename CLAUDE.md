# Spliit — agent notes

Principles, standards and gates live in `.specify/memory/constitution.md`. This file is
only the traps that aren't obvious from reading the code once.

## i18n: a missing `vi.json` key fails silently
`src/i18n/request.ts` deep-merges `messages/vi.json` over `messages/en-US.json`. A key
present in English but missing from Vietnamese renders the English string with no error,
no type check, no test failure. Only the two locales `vi` (default) and `en-US` are active
(`localeLabels` in `src/i18n/request.ts`) — any new or changed user-facing string MUST be
added to both files in the same change; review is the only gate.

## Changing the locale list breaks the build until regenerated
`src/lib/currency-data.json` is generated from `src/i18n/request.ts`'s locale list via
`npm run generate-currency-data`. Adding, removing, or renaming a locale without rerunning
that script leaves `src/lib/currency.ts` referencing a key the generated JSON doesn't have —
a TypeScript build error (`tsc`/Vercel build), not a runtime one.

## `npm install` / `npm ci` runs a DB migration
`postinstall` is `prisma migrate deploy && prisma generate`. It runs on every install,
including Vercel's build step, which is why schema changes ship by adding a migration file,
not by applying it by hand. Locally, with no `POSTGRES_URL_NON_POOLING` set, `npm ci` aborts
at this step (`Connection url is empty`) before `prisma generate` runs — expected and
harmless if you're not touching Prisma; it also means a fresh local checkout has no
generated client until a DB is configured, so `tsc`/lint errors about `@/generated/prisma`
are usually this, not a real regression.

## Server/client boundary
A `'use client'` component importing `@/lib/prisma` (or anything that pulls it in
transitively) is a build-time error, not a lint warning you can rely on catching early —
keep Prisma calls in `src/trpc/routers/*` and Server Components.

## Comments
Two-line WHY max, no WHAT. See the constitution's Code Style section.

## Google sign-in needs all three vars, or every group route goes dark
`checkGroupAccess`/`groupProcedure` (`src/trpc/routers/groups/group-procedure.ts`) treat the
feature as "not configured" — and block every group page and group-scoped tRPC call outright —
unless `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, AND `AUTH_SECRET` are all set. Missing just
one is enough; there's no partial-credit state. `compose.e2e.yaml` sets all three to inert
placeholders (never dialed out to) for exactly this reason, and signs in via the test-only
`/api/e2e-sign-in` route (`E2E_TEST_AUTH=1`) instead of a real Google round trip.
