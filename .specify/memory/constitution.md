# Spliit Constitution

## Core Principles

### I. tRPC-Owned Business Logic
Mutations and queries MUST live in `src/trpc/routers/*`, not inside route handlers
(`src/app/api/**`) or React components. A router procedure owns its Zod input schema and its
Prisma calls; a component or route handler calls the procedure, it never re-implements the
query or re-validates the input.

### II. Server/Client Boundary
Server Components, route handlers and tRPC routers run on the server and may import Prisma
(`@/lib/prisma`) and server-only env vars. A `'use client'` component MUST NOT import Prisma
or a server-only module; it reaches the server only through a tRPC hook or a Server Action.

### III. Schema Is the Single Source of Truth
A tRPC procedure's Zod schema is the only validation for its input shape; `prisma/schema.prisma`
is the only description of persisted shape. No parallel hand-written validation or a second,
drifting copy of a Prisma type.

### IV. Generated Code Is Source-Derived
The Prisma client and `src/lib/currency-data.json` MUST NEVER be hand-edited. Changing
`prisma/schema.prisma` requires `npx prisma generate` (plus a migration); changing the active
locale list (`src/i18n/request.ts`) requires `npm run generate-currency-data`. Commit the
regenerated output in the same change as the source edit.

### V. Document the Why
A non-obvious decision belongs in the commit message, not only in a comment. A comment on a
line of code explains why that line is surprising; it does not restate what the diff did or
reference this ticket/MR.

## Technology & Data Standards
- Next.js App Router, tRPC, Prisma with `@prisma/adapter-pg` (driver adapter, not the binary
  engine), PostgreSQL (Neon in production), next-intl for i18n.
- Locales are intentionally restricted to `vi` (default) and `en-US` — see `src/i18n/request.ts`.
  A feature that adds or changes user-facing text MUST add the key to **both**
  `messages/en-US.json` and `messages/vi.json`; next-intl silently falls back to the English
  string for any key missing from a non-default locale, so a missing `vi.json` key is not an
  error anywhere in the pipeline — it must be caught by review.
- `package.json`'s `postinstall` runs `prisma migrate deploy && prisma generate` automatically
  on every `npm install`, including Vercel's build step — a schema change ships by adding a
  migration, not by applying it manually against production.

## Development Workflow & Quality Gates
Every change MUST satisfy:
- **Boundaries** per Principle II; **Schema** per Principle III.
- **Testing**: `npm run check-types`, `npm run lint` (oxlint), and `npm test` (jest) green.
  A change to a user-facing flow adds or updates a Playwright e2e scenario (`npm run e2e:test`)
  when the flow is already covered, or is agreed to be covered.
- **i18n**: every new or changed key present in both `messages/en-US.json` and
  `messages/vi.json` before merge (Principle, Technology Standards).
- **Comments**: WHY only, two lines max; no WHAT, no restating the commit's own reasoning in
  a comment that will outlive it.

### Code Style & Readability
- *What* a function does MUST be readable from its name and parameters; *why* belongs in a
  comment only when the name and structure cannot express it.
- **Request/options object** for a function with more than ~3–4 related parameters.
- **Mode-free signatures**: a separate function beats a boolean/enum mode switch.
- **No comment on the normal case**: code that does what a reader expects gets none; only an
  oddity does.

## Governance
This constitution supersedes ad-hoc practice. An amendment edits this file and bumps the
version (MAJOR: principle removed/redefined, MINOR: section added or materially expanded,
PATCH: wording).

**Version**: 1.0.0 | **Ratified**: 2026-12-12 | **Last Amended**: 2026-12-12
