# Feature Specification: Group Admin / Participant Roles

**Feature Branch**: `002-group-admin-roles`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "Introduce a role concept for group members — Admin and Participant. Admin and Participant are the two role names (confirmed, no rename). Guarantee the group creator is always a participant of their own group (fixing the current bug where a creator who omits their own email is permanently locked out). Gate the following actions to Admin only: adding a participant, removing a participant, renaming another participant's display name, editing group settings (name/currency/info), deleting the group, restoring the group, and promoting/demoting another participant's role. Everything else — viewing the group, adding/editing/deleting any expense, exporting data, renaming your own display name — stays open to every participant, unchanged from today."

**Revised 2026-12-14**: Dropped the legacy-group backfill requirement (former User Story 4) — the only groups in the database today are throwaway test data from manually verifying Feature 1, so there is nothing real to migrate. See Assumptions.

## Clarifications

### Session 2026-12-14

- Q: Role naming — "Admin" vs a friendlier alternative (e.g. "Organizer")? → A: Keep **Admin** / **Participant**, as originally proposed. No rename.
- Q: Per-action Admin-only vs. open-to-all split? → A: As proposed and confirmed — see the Action Permission Table under Requirements. Notably, all expense CRUD (add/edit/delete, by anyone on any expense) stays open to every participant; only group- and membership-level actions become Admin-gated.
- Q: What happens to the first participant row that is also the person who creates a group? → A: They are always written to the database as a participant of the group they just created, and their row is always marked Admin — this is the fix for the group-creator-lockout bug found during manual UI review of Feature 1.
- Q: What happens to participants of groups that already exist? → A: Out of scope — there is no real pre-existing group data to migrate (confirmed: only throwaway test groups exist today). See Assumptions.
- Q: FR-009 said Admin-only controls must be "hidden or disabled" for a non-admin — which one? → A: Hidden entirely (not rendered at all), matching the existing pattern of fully hiding gated content rather than showing a disabled control.
- Q: Can a plain Participant remove themselves from a group ("leave"), or does that also require an Admin? → A: Yes — any participant, Admin or not, can remove themselves at any time, subject to the same zero-Admin protection as FR-008 (an Admin who is the group's only Admin still cannot remove themselves).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A group creator can never lock themselves out of their own group (Priority: P1) 🎯 MVP

A visitor who creates a new group is always able to open it afterward — their own email is always a participant of the group they just created, and they always start as that group's Admin.

**Why this priority**: This is a standalone bug fix for a real access-loss defect found during manual UI review: today, a signed-in creator who fills in only other people's emails and forgets their own is redirected straight to "you are not a participant of this group" with no way back in. This alone is worth shipping even before any other part of this feature exists.

**Independent Test**: Sign in, go to "Create group", fill in only two other people's emails (not your own), submit. Open the group you just created. You see the group's content, not an access-denied message, and you are marked as its Admin.

**Acceptance Scenarios**:

1. **Given** a signed-in visitor on the "Create group" form who enters only other people's emails, **When** they submit the form, **Then** the created group's participant list additionally contains their own email, and opening the group immediately afterward succeeds.
2. **Given** a signed-in visitor who does include their own email among the participants they type in, **When** they submit the form, **Then** their email is not duplicated — their typed row and the auto-added row are the same single participant.
3. **Given** a signed-out visitor, **When** they try to reach the "Create group" form, **Then** they are prompted to sign in first (creating a group now requires sign-in, since the fix depends on knowing the creator's email).

---

### User Story 2 - Sensitive group actions require Admin (Priority: P1)

A non-admin participant can keep using a group fully for its primary purpose (viewing, adding, editing, deleting expenses, exporting data, renaming their own display name) but cannot change who else has access to it or settings that affect everyone, and cannot delete or restore the group.

**Why this priority**: This is the actual point of the role system — without this enforcement, "Admin" is just a label with no effect, and the group-access model from Feature 1 remains exploitable by any single participant (e.g. silently adding or removing other people's access).

**Independent Test**: In a group with one Admin and one plain Participant, sign in as the Participant. Confirm: can view/add/edit/delete expenses and export data; cannot add or remove a participant, cannot rename another participant's display name, cannot edit the group's name/currency/info, cannot delete or restore the group. Sign in as the Admin and confirm all of the above succeed.

**Acceptance Scenarios**:

1. **Given** a non-admin participant viewing their group, **When** they attempt to add a new participant, remove a participant other than themselves, or rename another participant's display name, **Then** the action is rejected and they see a message explaining it requires the Admin role.
2. **Given** a non-admin participant, **When** they attempt to edit the group's name, currency, or description, **Then** the action is rejected the same way.
3. **Given** a non-admin participant, **When** they attempt to delete or restore the group, **Then** the action is rejected the same way.
4. **Given** a non-admin participant, **When** they add, edit, or delete any expense (including one someone else paid for), or export the group's data, or rename their own display name, **Then** the action succeeds exactly as it does today — unchanged.
5. **Given** an Admin, **When** they perform any of the actions in scenarios 1-3, **Then** the action succeeds.

---

### User Story 3 - An Admin can promote or demote another participant (Priority: P2)

An Admin can grant the Admin role to another participant, or revoke it from one, so the set of Admins can grow or shrink as a group's needs change.

**Why this priority**: Without this, the first Admin (the creator) is the group's Admin forever with no way to add a co-Admin or hand off responsibility — a real limitation for long-lived shared groups, but not blocking for a group that only ever needs its creator as Admin.

**Independent Test**: As an Admin in a group with at least one other participant, promote them to Admin; confirm they can now perform Admin-only actions. Demote them back; confirm they can no longer perform Admin-only actions.

**Acceptance Scenarios**:

1. **Given** an Admin viewing the group's participant list, **When** they promote a plain Participant to Admin, **Then** that participant can immediately perform Admin-only actions.
2. **Given** an Admin viewing the group's participant list, **When** they demote another Admin to plain Participant, **Then** that participant immediately loses access to Admin-only actions.
3. **Given** a group with exactly one Admin, **When** that Admin attempts to demote themselves, **Then** the action is rejected with a message explaining a group must always have at least one Admin.
4. **Given** a non-admin participant, **When** they attempt to promote or demote anyone (including themselves), **Then** the action is rejected the same way as any other Admin-only action.

---

### Edge Cases

- What happens when the group's only Admin tries to remove themselves as a participant (leave)? → Rejected, same "must always have at least one Admin" rule as demotion (Story 3, Scenario 3; FR-008/FR-010) — removing a participant who is the last Admin is blocked exactly like demoting them would be. Any other participant (Admin with a co-Admin present, or any plain Participant) can leave freely at any time.
- What happens when an Admin tries to remove a participant who has existing expenses tied to them (as payer or payee)? → Unchanged from today's existing behavior; this feature only gates *who* may call that action, not what the action itself does with expense history.
- What happens when a participant who was never a real signed-in `User` (email-only placeholder, per Feature 1) is promoted to Admin? → Allowed — the Admin flag lives on the participant record itself, independent of whether a matching `User` has signed in yet. If they later sign in, they are an Admin from that first sign-in.
- What happens to a demoted Admin's access to the group itself (viewing, expenses)? → Unaffected — demotion only removes the Admin-only actions in the Action Permission Table; they remain a full participant for everything else.

## Requirements *(mandatory)*

### Action Permission Table

| Action | Participant | Admin |
|---|:---:|:---:|
| View group (expenses, balances, stats, activities) | ✅ | ✅ |
| Add / edit / delete an expense (any expense, regardless of payer) | ✅ | ✅ |
| Export group data (CSV/JSON) | ✅ | ✅ |
| Rename own display name | ✅ | ✅ |
| Leave the group (remove yourself) | ✅* | ✅* |
| Add a participant | ❌ | ✅ |
| Remove another participant | ❌ | ✅ |
| Rename another participant's display name | ❌ | ✅ |
| Edit group settings (name, currency, description) | ❌ | ✅ |
| Delete the group | ❌ | ✅ |
| Restore a deleted group | ❌ | ✅ |
| Promote / demote another participant's role | ❌ | ✅ |

\* Except an Admin who is the group's only remaining Admin — see FR-008/FR-010.

### Functional Requirements

> **Every MUST must be assertable.** "MUST be rejected as unauthenticated" without naming
> the status code, or "MUST store the date" without naming the stored value, degrades
> silently during implementation — and a test generated from that wording inherits the same
> ambiguity and passes anyway. Write the concrete value: `401`, `00:00:00+07`,
> `code=INVALID_ARGUMENT`.

- **FR-001**: System MUST record, for every participant of every group, whether they hold the Admin role or not (every participant is exactly one of `Admin` or `Participant` — there is no third state).
- **FR-002**: Creating a group MUST require the submitter to be signed in (superseding Feature 1's FR, which allowed the create-group form to be reached and submitted while signed out).
- **FR-003**: When a group is created, the signed-in creator's email MUST be included among that group's participants — added automatically if the creator did not type it themselves, and not duplicated if they did.
- **FR-004**: The participant row matching the creator's email MUST be marked Admin at creation time. No other participant created in that same submission starts as Admin.
- **FR-005**: The following actions MUST be rejected with `403 FORBIDDEN` and a message naming the Admin requirement, when attempted by a participant who is not an Admin of that group: adding a participant, removing a participant other than themselves, renaming a participant other than themselves, editing the group's name/currency/description, deleting the group, restoring a deleted group, and promoting or demoting another participant's role.
- **FR-006**: The following actions MUST remain available to every participant regardless of role, unchanged from Feature 1's behavior: viewing the group (expenses, balances, stats, activities), adding/editing/deleting any expense regardless of who paid or is owed, exporting the group's data (CSV/JSON), and renaming their own display name.
- **FR-007**: An Admin MUST be able to promote any other participant of the same group to Admin, and demote any other Admin of the same group to plain Participant, in one action.
- **FR-008**: A demotion or removal that would leave a group with zero Admins MUST be rejected with `409 CONFLICT` and a message explaining a group must always have at least one Admin — this includes an Admin attempting to demote or remove themselves when they are the group's only Admin.
- **FR-009**: The UI MUST visibly distinguish Admin participants from plain Participants wherever a group's participant list is shown, and MUST NOT render the Admin-only controls (FR-005's actions) at all for a signed-in participant who is not an Admin of that group.
- **FR-010**: Any participant, Admin or not, MUST be able to remove themselves from a group ("leave") without requiring the Admin role, subject to the same `409 CONFLICT` zero-Admin protection as FR-008 when they are the group's only Admin.

### Key Entities *(include if feature involves data)*

- **Participant** (existing entity from Feature 1): gains one new attribute, `isAdmin` (boolean, default `false`) — whether this participant holds the Admin role within their group. Unchanged: `email`, `userId`, `name`, group membership.

### Write Invariants *(include if the feature writes data)*

| Column / field | Normalized form written | Existing writer to match | Enforced where |
|---|---|---|---|
| `Participant.isAdmin` | `true` for the creator's own participant row at group-creation time; `false` for every other participant created afterward unless explicitly promoted | New field — no prior writer to match | Applied at group-creation (`createGroup`); checked at every Admin-only mutation (FR-005) and at every demotion/removal (FR-008) |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of newly created groups can be opened by their creator immediately afterward, with no manual recovery step — eliminating the lockout bug entirely.
- **SC-002**: A non-admin participant is blocked, with a clear explanation, on every one of the seven Admin-only actions (FR-005) — verified with zero exceptions across automated access-control tests.
- **SC-003**: An Admin can change another participant's role in a single action, with the effect visible (new permissions enabled/disabled) on that participant's very next request.

## Assumptions

- Expense creation/editing/deletion stays a fully shared, trust-based action among all participants regardless of role — this feature does not introduce any "only the payer can edit their own expense" restriction; that would be a separate, future decision.
- There is no cap on how many Admins a single group may have.
- No email or other notification is sent when a participant's role changes; the only signal is the UI itself reflecting the new role next time the affected participant loads the group.
- Removing a participant who has expense history tied to them keeps whatever behavior `updateGroup` already has today (this feature only changes *who* may call it, not what it does) — out of scope to change here.
- This feature builds directly on Feature 1 (`specs/001-google-oauth-login`) and assumes it is already live: mandatory sign-in to act inside a group, and participants identified by email.
- No pre-existing group needs an `isAdmin` backfill: the only groups in the database today are throwaway test data created while manually verifying Feature 1, confirmed safe to ignore. A future rollout onto a database that already holds real groups would need to revisit this (a migration step, out of scope here).
- If someone leaves (or is removed from) a group and is later re-added with the same email, this creates a brand-new `Participant` row (the old one is gone), so it starts at the default `isAdmin: false` like any newly added participant — their earlier Admin status, if any, is not restored automatically.
