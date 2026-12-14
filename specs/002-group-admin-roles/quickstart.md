# Quickstart: Validating Group Admin / Participant Roles

## Prerequisites

- Feature 1 live: signed-in, email-matched group access already working (see
  `specs/001-google-oauth-login/quickstart.md`'s prerequisites).
- At least two Google test accounts whose emails are in the OAuth consent screen's Test users
  list, so you can act as two different participants in the same group.
- Database migrated with `Participant.isAdmin` (`npx prisma migrate dev` locally; automatic via
  `postinstall` elsewhere).

## Scenario 1 — Creator is never locked out of their own group (US1, SC-001)

1. Sign in as Test account A.
2. Go to "Create group", fill in **only** Test account B's email as a participant (leave your
   own email out).
3. Submit.
4. **Expect**: redirected into the new group's page, not an access-denied message — your own
   email (account A) was added automatically (FR-003).
5. Open the group's edit/participants view.
6. **Expect**: your own row shows the Admin badge; Test account B's row does not (FR-004).

## Scenario 2 — Creator who does type their own email isn't duplicated (US1)

1. Sign in as Test account A. Create a group, this time typing account A's own email as one of
   the participant rows.
2. **Expect**: the group has exactly one participant row for account A (not two), marked Admin.

## Scenario 3 — Creating a group requires sign-in (US1, FR-002)

1. Sign out.
2. Open `/groups/create` directly.
3. **Expect**: a sign-in prompt (same shape as opening a group signed-out), not the create form.

## Scenario 4 — Non-Admin is blocked on every Admin-only action (US2, SC-002)

Using the group from Scenario 1 (account A = Admin, account B = plain Participant):

1. Sign in as account B. Open the group's edit/participants screen.
2. **Expect** (FR-009): no "add participant" control, no remove button on any other
   participant's row, no rename field for anyone but yourself, no group
   name/currency/description fields, no "Delete group" section, no promote/demote control — all
   absent from the page, not merely disabled.
3. Attempt each of the following directly (e.g. via browser devtools calling the tRPC
   procedure, since the UI won't offer them): add a participant, remove account A, rename
   account A's display name, edit the group's name, delete the group, restore the group,
   promote/demote account A.
4. **Expect**: every one of the 7 rejected with a `403` naming the Admin requirement (FR-005).

## Scenario 5 — Non-Admin keeps full access to the group's primary purpose (US2)

Still signed in as account B:

1. View the group's expenses, balances, stats, activities.
2. Add an expense, edit an expense someone else paid for, delete an expense.
3. Export the group's data (CSV/JSON).
4. Rename your own display name (account B's own row).
5. **Expect**: every one of these succeeds exactly as before this feature (FR-006).

## Scenario 6 — Admin performs all 7 gated actions successfully (US2)

Signed in as account A (Admin): repeat Scenario 4's 7 actions.

**Expect**: every one succeeds.

## Scenario 7 — Admin promotes and demotes another participant (US3)

1. Signed in as account A, promote account B to Admin.
2. Sign in as account B. **Expect**: account B can now perform the 7 Admin-only actions
   (Scenario 6, run as account B).
3. Signed in as account A, demote account B back to plain Participant.
4. Sign in as account B. **Expect**: account B is blocked again, same as Scenario 4.

## Scenario 8 — A group always keeps at least one Admin (US3, Edge Cases, FR-008)

1. In a group with exactly one Admin (account A) and no other Admins, sign in as account A.
2. Attempt to demote yourself (if you are the only other participant, self-demote; otherwise use
   the promote/demote control on your own row).
3. **Expect**: rejected with `409` and a message explaining a group must always have at least
   one Admin.
4. Attempt to remove yourself from the group ("leave") in the same single-Admin state.
5. **Expect**: also rejected with the same `409` (FR-010).
6. Promote a second participant to Admin, then repeat step 4 (leave, as the now-non-sole Admin).
7. **Expect**: succeeds — you are removed from the group.

## Scenario 9 — A plain Participant can leave a group on their own (US2 Edge Cases, FR-010)

1. In a group with two Admins (or one Admin + account B as a plain Participant), sign in as a
   plain Participant.
2. Use the "Leave group" control.
3. **Expect**: succeeds without needing the Admin role, and without any Admin-count rejection
   (plain Participants never hold the last-Admin exception).

## Scenario 10 — Removing a participant with expense history is unaffected (Edge Cases)

1. As an Admin, remove a participant who has expenses paid by or for them.
2. **Expect**: identical behavior to before this feature (out of scope here — this feature only
   gates *who* may call the action, not what it does to expense history).
