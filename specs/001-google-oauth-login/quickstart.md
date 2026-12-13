# Quickstart: Validating Google Login & Email-Invited Group Access

## Prerequisites

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET` set (already configured on Vercel
  Production and Development; for local `npm run dev`, pull them with `npx vercel env pull`).
- At least two Google test accounts whose emails are in the OAuth consent screen's **Test
  users** list (Google Cloud Console → Audience) — one to act as an invited participant, one to
  act as an outsider.
- Database migrated: `npx prisma migrate deploy` has run with the new auth tables and the
  `Participant.email`/`userId` columns (automatic via `postinstall` on Vercel; run manually for
  local dev — `npx prisma migrate dev`).

## Scenario 1 — First-time sign-in (US1, US4)

1. Open the app signed out (clear cookies or use a private window).
2. Click **Sign in with Google** in the header.
3. Approve Google's consent screen with a Test user account.
4. **Expect**: redirected back to the page you started from, header now shows your Google
   name/avatar.
5. Inspect the database: exactly one `User` row (matching your Google profile's name/email),
   one `Account` row (`provider = "google"`), one `Session` row — confirms FR-003.

## Scenario 2 — Repeat sign-in, no duplicate (US4)

1. Sign out.
2. Sign in again with the same Google account.
3. **Expect**: no second `User`/`Account` row created — same `User.id` as Scenario 1 (FR-004).

## Scenario 3 — Sign out (US1)

1. While signed in, click **Sign out**.
2. **Expect**: header reverts to the signed-out "Sign in with Google" control; reloading the
   page does not restore the signed-in state (FR-006).

## Scenario 4 — A matching-email participant can view and act in a group (US2)

1. Create a new group and add the two Test user accounts' emails (from Prerequisites) as
   participants.
2. Sign in as the first Test user account.
3. Open the group's link.
4. **Expect**: the group's pages (expenses, balances, settings) render normally — viewing,
   adding, and editing expenses all work (FR-008).

## Scenario 5 — A signed-in non-participant is blocked (US2)

1. Using the same group as Scenario 4, sign in as a third Google account whose email was **not**
   added as a participant.
2. Open the group's link.
3. **Expect**: a clear "you are not a participant of this group" message instead of the group's
   content — no expense data, balances, or settings are shown (FR-008, SC-003).

## Scenario 6 — A signed-out visitor is prompted before group access (US2)

1. Sign out.
2. Open the same group's link directly.
3. **Expect**: a "Sign in with Google" prompt instead of the group's content (FR-001).
4. Sign in with one of the group's participant emails.
5. **Expect**: redirected straight into the group afterward (Scenario 4's result), not back to
   the landing page (FR-002).

## Scenario 7 — Consent denied (Edge Case)

1. Click **Sign in with Google**, then deny/cancel on Google's consent screen.
2. **Expect**: returned to Spliit signed-out, no error page, no `User`/`Account` row created
   (FR-009).

## Scenario 8 — Session persists across a new tab (US1, SC-004)

1. Sign in.
2. Open the app in a new tab in the same browser.
3. **Expect**: shown as signed in without re-authenticating.

## Scenario 9 — A participant's placeholder name resolves to their real identity (US3, SC-005)

1. Create a group with a participant email that has **never signed in anywhere** before.
2. **Expect**: that participant is displayed using their email as the name, wherever
   participants are shown (balances, expense forms).
3. Sign in with a Google account using that exact email (any letter case).
4. Reopen the group.
5. **Expect**: the same participant now displays that account's real Google name and avatar —
   no second participant was created, and any expenses already attributed to them are unchanged.
