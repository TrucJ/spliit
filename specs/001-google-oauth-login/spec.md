# Feature Specification: Google Login & Email-Invited Group Access

**Feature Branch**: `001-google-oauth-login`

**Created**: 2026-12-13

**Status**: Draft

**Input**: User description: "Add sign-in/sign-out with Google as the identity provider (Feature 1 of a 3-feature roadmap whose end goal is letting a user block others from viewing expenses that don't involve them — that goal requires real, server-verifiable identity, which requires login first). Scope is authentication only: no group/expense/participant changes, no enforcement, nothing that currently works without login should start requiring login."

**Revised 2026-12-14**: Scope widened per the Clarifications below. Login is now mandatory to
view or act inside any group. A group's participants are identified by email (not a free-text
name) from the moment they're added, and only a signed-in visitor whose email matches one of a
group's participant emails may enter it. This folds the roadmap's former Feature 2 (opt-in group
privacy) into this feature as the default, mandatory behavior for every group — there is no
opt-in toggle. The narrower Feature 3 (hiding individual expenses that don't involve you, within
a group you already have access to) remains a separate, smaller, future enhancement.

## Clarifications

### Session 2026-12-13

- Q: Who is allowed to sign in and get an identity record created? → A: No app-level restriction (Option A) — rely entirely on the Google OAuth consent screen's own allowlist (its "Test users" list while in Testing mode, capped at 100 emails) as the sole gate on who reaches sign-in. Moving the Google app to "In production" later removes that gate; since this feature only requests basic scopes (`email`/`profile`/`openid`), that move needs no paid or manually-reviewed verification from Google and can be self-served — but it is a separate decision to make later, not part of this feature.

### Session 2026-12-14

- Q: Does viewing/acting inside a group require sign-in now, or does login stay purely additive (opt-in), as originally scoped? → A: Mandatory. A visitor must be signed in with Google to view or act inside any group. The landing page and the "create a new group" form stay reachable without signing in; submitting that form does not itself require the submitter to be signed in either — only *entering* a group (including one just created) requires sign-in. This supersedes the original FR-008 and the earlier "opt-in per group" direction.
- Q: How are a group's participants identified now that a free-text name alone can't carry a verifiable identity? → A: By email, not name. Each participant on the create/edit group form is entered as an email address. A participant with no linked identity yet is displayed using that email as a placeholder name.
- Q: Who is allowed to view/act inside a specific group once signed in? → A: Only a signed-in visitor whose Google account email matches (case-insensitively) one of that group's participant emails. A signed-in visitor whose email matches none of them sees "you are not a participant of this group" — not a generic sign-in prompt, since they are already signed in.
- Q: Does a `Participant` ever exist without a linked `User`? → A: Yes, necessarily — a participant is entered by email before that person has necessarily ever signed in anywhere (`Participant.userId` is nullable). The link is established automatically and passively — at group-creation/edit time if a matching User already exists, otherwise the first time a User with that exact email signs in. There is no manual "claim" action.
- Q: What happens to groups that exist today (created before participant emails existed)? → A: They hold no verifiable participant emails and are deleted outright as part of this feature's rollout migration — confirmed to be developer/test data only, no other real groups exist in production.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in and out with Google (Priority: P1)

A visitor signs in with their Google account so Spliit recognizes them across visits and devices, and can sign out again when done.

**Why this priority**: This is the entire visible login mechanism — every other story depends on it existing.

**Independent Test**: Can be fully tested by clicking "Sign in with Google", completing Google's consent screen, and observing the UI reflect a signed-in state; then clicking "Sign out" and observing it reflect signed-out again.

**Acceptance Scenarios**:

1. **Given** a visitor who is not signed in, **When** they click "Sign in with Google" and approve Google's consent screen, **Then** they are redirected back to Spliit and the UI shows their Google name/avatar as signed in.
2. **Given** a user who signed in earlier, **When** they open Spliit in a new browser tab (same browser, session not expired), **Then** they are still shown as signed in without re-authenticating.
3. **Given** a signed-in user, **When** they click "Sign out", **Then** the UI reflects a signed-out state and no page shows them as signed in.

---

### User Story 2 - Only invited participants can enter a group (Priority: P1) 🎯 MVP

A visitor can view or act inside a group only if their signed-in Google account's email matches one of that group's participant emails; anyone else — signed in or not — is kept out.

**Why this priority**: This is the actual point of the whole feature: restricting who can see a group's expenses to the people genuinely invited to it, by verified identity rather than by a shareable link alone.

**Independent Test**: Create a group whose participant emails are A and B. Sign in as A → can view. Sign in as C (not on the list) → blocked with a clear message. Open the group signed out → prompted to sign in first, then evaluated the same way.

**Acceptance Scenarios**:

1. **Given** a group whose participant emails are `alice@example.com` and `bob@example.com`, **When** `alice@example.com` signs in and opens the group's link, **Then** she can view and act inside the group normally.
2. **Given** the same group, **When** someone signed in as `carol@example.com` (not on the list) opens the group's link, **Then** they see a clear "you are not a participant of this group" message instead of the group's content.
3. **Given** the same group, **When** a visitor who is not signed in at all opens the group's link, **Then** they are prompted to sign in with Google first, and are evaluated per Scenarios 1/2 above immediately after.

---

### User Story 3 - A participant's name resolves to their real identity once they sign in (Priority: P2)

When a group is created with participant emails, each participant initially displays a placeholder name (their email) until that person signs in with Google for the first time, after which their real Google name/avatar appears everywhere that participant is shown.

**Why this priority**: Makes the email-based invite model feel natural instead of exposing raw emails indefinitely; builds on US1/US2 but is independently visible and testable.

**Independent Test**: Create a group with a participant email that has never signed in anywhere → see the email shown as a placeholder name. Sign in with Google using that exact email → reload the group → see the real name/avatar in place of the email, with every existing expense still attributed to the same participant.

**Acceptance Scenarios**:

1. **Given** a group participant was added by email and has never signed in, **When** anyone with access views the group, **Then** that participant is displayed using their email as a placeholder name.
2. **Given** that same participant's email, **When** a Google account with that exact email (case-insensitive) signs in for the first time, **Then** the system links the existing `Participant` row to that `User` — no duplicate participant is created — and the group now shows that User's real Google name and avatar for that participant everywhere, with all prior expenses unchanged.

---

### User Story 4 - Identity is recorded once per Google account (Priority: P3)

The system records who signed in exactly once per Google account, so every feature built on top of it (US2, US3) can rely on a single, stable identity per account.

**Why this priority**: Not independently visible beyond data existing correctly, but US2/US3 silently depend on it never duplicating.

**Independent Test**: After signing in, inspect stored data and confirm one identity record exists per distinct Google account, matched by Google's account id — never duplicated on repeat sign-in.

**Acceptance Scenarios**:

1. **Given** a Google account signing in for the first time, **When** sign-in completes, **Then** exactly one identity record is created, populated with the name, email, and avatar from the Google profile.
2. **Given** a Google account that has signed in before, **When** it signs in again, **Then** the existing identity record is reused — no duplicate is created.

---

### Edge Cases

- What happens when the visitor denies or cancels Google's consent screen? System returns them to Spliit signed-out, with no error page and no identity record created.
- What happens when Google's sign-in service is briefly unreachable? System shows a clear "sign-in failed, try again" state instead of a blank crash.
- What happens when two tabs complete first-time sign-in for the same new Google account at nearly the same moment? Exactly one identity record persists; no duplicate-key crash.
- What happens when a signed-in visitor's email matches no participant in the group they're trying to open? They see "you are not a participant of this group," not a sign-in prompt (they are already signed in) and not the group's content.
- What happens when a group is created or edited with a participant email that already belongs to an existing `User` (that person has signed in before, in some other context)? The new `Participant` row links to that existing `User` immediately — it does not wait for a future sign-in.
- What happens when the same email is entered twice in one group's participant list, differing only in letter case (e.g. `A@x.com` and `a@x.com`)? Rejected as a duplicate at validation time — email matching is case-insensitive throughout this feature.
- What happens when the person creating a group doesn't include their own email among the participants? They will not be able to view the group they just created until someone with access edits the group to add their email — this feature does not auto-add the creator's email (see Assumptions).
- What happens if a signed-in participant's Google profile (name/email/photo) changes after they first signed in? Out of scope for this feature — see Assumptions.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST require a visitor to be signed in with Google before viewing or acting inside any group; an unauthenticated visitor who opens a group link is shown a "Sign in with Google" prompt and, after completing sign-in, is returned to that same group.
- **FR-002**: System MUST send the visitor to Google's OAuth consent screen and, on approval, return them to the page they started from, signed in.
- **FR-003**: On the first-ever sign-in from a given Google account, system MUST create exactly one identity record (name, email, avatar image populated from the Google profile) plus one linked external-account record storing `provider="google"` and Google's account id.
- **FR-004**: On a repeat sign-in from the same Google account (same `provider` + Google account id pair), system MUST reuse the existing identity record rather than creating a duplicate.
- **FR-005**: System MUST keep a signed-in user recognized across page reloads and new tabs in the same browser for a session lifetime of 30 days, after which they must sign in again.
- **FR-006**: System MUST show a signed-in user a "Sign out" control; clicking it MUST end their session so no page subsequently shows them as signed in.
- **FR-007**: System MUST make the current session's identity (or signed-out state) readable server-side, and reflect it in the rendered UI (signed-in: name/avatar; signed-out: sign-in control).
- **FR-008**: System MUST only allow a signed-in visitor to view or act inside a group when their Google account's email matches (case-insensitively) one of that group's participant emails; a signed-in visitor whose email matches none of them MUST be shown a clear "you are not a participant of this group" message instead of the group's content.
- **FR-009**: If the visitor cancels or denies Google's consent screen, system MUST return them to Spliit signed-out, with no unhandled error and no identity record created.
- **FR-010**: If Google's OAuth service is unreachable or returns an error during sign-in, system MUST show the visitor a clear sign-in-failed message with a way to retry, instead of crashing the page.
- **FR-011**: System MUST NOT implement any extra app-level restriction on who can sign in and obtain an identity — the only gate on who can reach the sign-in flow at all is Google's own OAuth consent screen configuration (its "Test users" list while in Testing mode). This is distinct from, and does not conflict with, FR-008's per-group participant-email check, which runs only after sign-in already succeeded.
- **FR-012**: When a group is created or edited, each participant MUST be entered and stored as an email address (case-insensitively deduplicated within that group) — not a free-text display name alone.
- **FR-013**: System MUST display a participant who has no linked User using their email as a placeholder name; once a User with that exact email (case-insensitive) exists, system MUST display that User's Google profile name and avatar for that participant instead, without creating a duplicate participant or losing any expense already attributed to them.
- **FR-014**: System MUST link a `Participant` to a `User` automatically and without any manual "claim" action — at group-creation/edit time if a `User` with the matching email already exists, otherwise the first time a matching-email `User` subsequently signs in.
- **FR-015**: Every group that exists at the time this feature ships MUST be deleted as part of its rollout migration (confirmed developer/test data only — no other real groups exist in production).

### Key Entities *(include if feature involves data)*

- **User**: a person who has signed in at least once. Holds name, email, and avatar image, sourced from the Google profile at first sign-in.
- **Account**: the link between a User and an external identity provider; one row per (`provider`, provider account id) pair — always `provider="google"` for this feature.
- **Session**: an active signed-in browser session tied to one User, with an expiry.
- **Participant** *(existing entity, now in scope)*: a named member of exactly one group, identified primarily by email. Optionally linked to a User once a User with that exact email exists — until then it displays as a placeholder (the email itself).

### Write Invariants *(include if the feature writes data)*

| Column / field | Normalized form written | Existing writer to match | Enforced where |
|---|---|---|---|
| `User.email` | exactly as returned by the Google profile, no case-folding | none — first writer of this column in this codebase | apply |
| `Account.provider` | literal string `"google"` | none — first writer | apply |
| `Account.providerAccountId` | exactly as returned by Google (the `sub` claim), treated as an opaque string, never parsed | none — first writer | apply |
| `Session.expires` | sign-in instant + 30 days, UTC | none — first writer | apply |
| `Participant.email` | lowercased and trimmed at write time (visitor-typed, inconsistent casing expected) | `create.procedure.ts` → `createGroup`, `update.procedure.ts` → `updateGroup` — both currently write `{id, name}` only and MUST be updated to write/validate `email` | apply |
| `Participant.userId` | set to the matching `User.id` (case-insensitive email match) if one already exists at write time, else `null` | none — new column | apply |
| `Participant.name` | now an optional per-group display-name override; defaults to the participant's email when absent | `create.procedure.ts`, `update.procedure.ts` — existing writers, `name` changes from required to optional | apply |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A visitor can go from clicking "Sign in with Google" to being shown as signed in within 10 seconds under normal network conditions.
- **SC-002**: 100% of sign-ins from the same Google account resolve to the same single identity record — zero duplicates created across any number of repeat sign-ins.
- **SC-003**: 100% of attempts by a signed-in visitor whose email is not a participant of a given group to view or act inside it are blocked with a clear "not a participant" message — zero instances of a non-participant seeing that group's content.
- **SC-004**: A signed-in user stays recognized across a new tab or reload without re-authenticating for the full 30-day session window.
- **SC-005**: A participant added by email before ever signing in displays correctly as a placeholder and automatically resolves to their real Google name within their first sign-in — zero manual steps, zero duplicate participants created.

## Failure Modes & Load *(include if the feature runs async, writes in bulk, or shares infrastructure)*

| Condition | Behavior | Decision |
|---|---|---|
| Visitor denies Google's consent screen | Return to Spliit signed-out; no identity record created | handled |
| Google's OAuth/token endpoint unreachable or errors mid-flow | Visitor sees a clear "sign-in failed, try again" state; no User/Account/Session row written | handled |
| Two concurrent first-time sign-ins for the same new Google account (e.g. two tabs) | Exactly one User/Account pair persists; no duplicate-key crash | handled — unique constraint on (`provider`, provider account id) |
| Signed-in visitor's email matches no participant of the group they open | Shown "not a participant of this group"; no group content rendered | handled |
| Two participant emails in the same group's form differ only by letter case | Rejected as a duplicate at validation time | handled — case-insensitive comparison |
| Browser loses network right after the redirect back from Google, before the session is established | Visitor lands signed-out and must retry | accepted — same as any other failed request; no special handling needed for a v1 login feature |

## Assumptions

- All groups existing today are developer/test data and are deleted outright as part of this feature's rollout migration — no legacy-data migration path is needed for pre-existing free-text-only participants.
- Email case-insensitive matching, backed by Google's own OAuth identity proof, is sufficient — no additional email-ownership verification step (e.g. a confirmation email) is introduced by this feature.
- From this feature onward, a participant can only be added by email, never by a bare display name alone — a deliberate narrowing of the existing create/edit-group forms' input shape, not purely additive to the app's existing behavior.
- No "remove myself from a group" or "transfer participant to a different email" self-service flow is in scope — editing a group's participant list remains whatever authenticated-editor action already exists today, unchanged beyond the email-vs-name input shape.
- The create-group form does not require the submitter to be signed in, and does not auto-prefill the submitter's own email among the participants, even if they happen to already be signed in — if they omit their own email, they cannot view the group afterward until someone with access adds it (see Edge Cases).
- The 30-day session lifetime is accepted as the standard default for this app; no separate product decision was requested.
- No account-settings/profile-editing UI is in scope — a signed-in user's name/avatar mirror their Google profile at sign-in time, with no in-app editing.
- There is no password and therefore no "forgot password" or account-recovery flow — Google is the sole credential.
- This feature folds the roadmap's former Feature 2 (opt-in group privacy) into itself as the default, mandatory behavior for every group — there is no opt-in toggle. The former Feature 3 (hiding individual expenses that don't involve you, within a group you already have access to) remains a separate, smaller, future enhancement — not addressed here.
- Rate limiting / abuse protection on the sign-in endpoint relies on the platform's and the auth library's own defaults; no custom rate limiting is built in this feature.
- If the Google app is ever moved from Testing to "In production," its Test Users gate disappears and any Google account could then sign in (per FR-011, no replacement app-level gate exists on who can sign in) — accepted as a future decision point outside this feature's scope. FR-008's per-group email check is unaffected either way, since it only governs who may enter a *specific* group, not who may sign in at all.
