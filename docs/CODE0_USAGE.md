# Retrivo: Code0 Usage Record

This file records review work done with Code0 (Code-Zero, the AI coding agent in VS Code) and the **actual findings** from that work. Like [AI_ASSISTANCE_LOG.md](./AI_ASSISTANCE_LOG.md), it describes only work that has actually happened. "Developer verification" fields stay *Pending* until the developer has done and recorded the check.

---

## Review 1: Requirements and design review of the documentation

| | |
|---|---|
| **Date** | 2026-12-15 |
| **What was asked** | Analyse the repository and documentation, and identify missing workflows, conflicting requirements, missing permissions, security issues, and unnecessary features that could threaten the 48-hour deadline. |
| **Repository state reviewed** | Branch `main`, **no commits**. The only content is the untracked `docs/` folder: `PRD.md`, `USER_FLOWS.md`, `KNOWN_LIMITATIONS.md`, `AI_ASSISTANCE_LOG.md`. **No application code exists**, so every finding below is about the *design as documented*, not about running code. No tests were run, because there is nothing to test. |
| **How the review was done** | All four documents were read in full and cross-checked against each other and against the decisions made earlier in the same Code0 chat session. Code0's organisation index was not used: it covers committed code only, and the repository has no commits. An earlier attempt in the same session to open a Code0 planning work item failed with "could not reach its server", so no plan or work item exists yet. |
| **Developer verification** | *Pending: the developer to decide on each finding (accept, reject, or defer) and record the decision.* |

Severity: **High** means it blocks correct implementation or creates a real exploit path. **Medium** means behaviour is undefined in a way the implementer has to guess. **Low** means a wording or consistency problem.

---

### 1. Conflicting requirements

| ID | Severity | Conflict | Where | Suggested resolution |
|---|---|---|---|---|
| C-1 | **High** | Decisions made in the Code0 chat on 2026-12-15 (*only campus-verified users*, *field-level encryption*, *threaded messages*) contradict the PRD. The PRD accepts any email and has no email verification (A11, FR-08 is only Should). It explicitly excludes "Email or push notifications, email verification" and "In-app chat or messaging" (§10), and does without messaging by revealing contact details by email (A5, L-16). Field-level encryption is not mentioned anywhere in the docs. | PRD A5, A11, FR-08, §10 exclusions; KNOWN_LIMITATIONS L-07, L-16 | Pick one source of truth before Phase 0. Recommendation: keep the PRD scope. Treat "campus-verified" as `ALLOWED_EMAIL_DOMAIN` (FR-08, promoted to Must), and drop email verification and messaging (see section 5). If encryption is kept, add it to the PRD as an NFR. |
| C-2 | **High** | **Admins can create listings and claims "as a user", but A9 blocks them from using those listings and claims.** The permissions matrix gives ADMIN ✅ for "Create a listing" and ✅ for "Submit a claim (as a user)". It also gives ADMIN ❌ for "View private details", ❌ for "Approve or reject a claim" and ❌ for "View handover instructions". So an admin's own FOUND listing can never have its claims reviewed, and an admin whose claim is approved can't read the handover instructions. | PRD §4 matrix; A9; FR-55; USER_FLOWS §1 (`/me/*` routes allow ADMIN) | Either (a) admins cannot create listings or claims (simplest: drop ADMIN from those rows and from the `/listings/new` and `/me/*` routes), or (b) the A9 restrictions apply only to *other users'* data, and an admin acting on their own listing or claim is treated as a USER. Option (a) is cheaper. |
| C-3 | Medium | **"My listings" shows every status, but REMOVED listings are admin-only.** FR-17 says "every status they created". The status table says REMOVED is "visible to admins only", and FR-64 shows a 404 for listings the user can't see. So it's undefined whether a creator sees their own removed listing, or the removal reason. | PRD FR-17, §6 status table, FR-64 | Decide: the creator sees their own REMOVED listing in My listings with a "Removed by moderator" badge (reason optional), but it is never shown in Browse or on the public detail page. |
| C-4 | Medium | **A 403 can mean two things.** A suspended user's next call gets 403 "Account suspended" (FR-09), and the client logs them out (USER_FLOWS §8). But admin routes also return 403 to non-admins (FR-53, NFR-S5). If the client logs out on every 403, a USER who reaches an admin URL is logged out. | PRD FR-09, FR-53; USER_FLOWS §8 | The client should check the error code (e.g. `ACCOUNT_SUSPENDED`) using the NFR-D4 error format, not the HTTP status. |
| C-5 | Low | **Status code for claiming a LOST listing.** US-05 AC2 says "400 or 409", while A1 and USER_FLOWS §8 say 409. | PRD US-05 AC2 vs A1 | Use 409 everywhere. |
| C-6 | Low | **What happens to a forbidden status filter is undefined.** US-07 AC6 says non-admins never see CLOSED or REMOVED "even if they ask for them", but doesn't say whether the request is rejected (400) or the filter is ignored. | PRD FR-22, US-07 AC6 | Zod enum per role: a non-admin sending `status=REMOVED` gets 400. |
| C-7 | Low | **Order of the admin suspension checks.** Suspending an admin gives 403 and suspending yourself gives 400 (US-17 AC3), but you are an admin too, so the order of the checks decides which code you get. | PRD US-17 AC3 | Check "self" first (400), then "target is admin" (403). |
| C-8 | Low | **Matrix wording.** "View listing and claim statuses: USER = own" contradicts Browse, where every user sees the status of every OPEN, CLAIMED or RECOVERED listing. "View identities: after approval only" for the USER column should say "only the finder and the approved claimant". US-04 AC3 mentions "the creation response sent to other users", but only the creator receives that response. | PRD §4, US-04 AC3 | Fix the wording. |

### 2. Missing workflows

| ID | Severity | Gap | Where | Suggested resolution |
|---|---|---|---|---|
| W-1 | **High** | **No way out after a failed handover.** A creator can close only `OPEN` listings (FR-14), and an approval can't be undone (L-04). If the approved claimant never turns up, the finder's only options are to mark the item RECOVERED when it wasn't, or to leave it CLAIMED for ever. Admin removal is the only other exit. This forces bad data into the audit trail. | PRD FR-14, §6 transitions; KNOWN_LIMITATIONS L-04 | Cheap fix: allow `CLAIMED → CLOSED` by the creator, with a required reason, and log it. Reverting to OPEN can stay a limitation. |
| W-2 | Medium | **Where the approved claim ends up when a listing is removed or closed is undefined.** Removal cancels *pending* claims (A7, FR-51), but an admin can also remove a CLAIMED listing. Nothing says whether the APPROVED claim stays APPROVED, or whether the claimant still sees the handover instructions and the finder's email for a removed listing. | PRD A7, FR-51; USER_FLOWS §7.1 (`CLAIMED → REMOVED`) | Decide. Suggested: the APPROVED claim stays as it is, but the claimant's view shows "Listing removed by moderator" and hides the handover instructions and contact details. |
| W-3 | Medium | **Suspended users' content is left stranded.** Suspension doesn't touch the user's listings or claims (FR-57, L-12). Their OPEN FOUND listings stay in Browse and keep collecting claims nobody will review. Their PENDING claims can still be approved by finders, which reveals the finder's email to a suspended account. | PRD FR-57; KNOWN_LIMITATIONS L-12 | Minimum: hide suspended users' OPEN listings from Browse, and block approving a claim whose claimant is suspended (409). Bulk cleanup can stay a limitation. |
| W-4 | Medium | **Finders have no way to find out that claims have arrived.** There are no notifications (L-15), and the "Claims to review" inbox (FR-38) is only Should. Without it, a finder has to open each listing to check for claims, so the core loop barely works. | PRD FR-38, L-15 | Promote FR-38 to Must, or at least show a pending-claim count on each card in My listings (FR-17). |
| W-5 | Medium | **Editing a listing while claims are pending is undefined.** FR-13 allows editing public fields *and private details* while the listing is OPEN, even when claims already exist. That lets a finder rewrite the private details to match a friend's claim. A public description edited after claims arrive can also leak details. | PRD FR-13, A16 | Lock the private details once any claim exists, or allow editing only when there are no claims. |
| W-6 | Low | **A LOST listing and the FOUND listing that resolves it aren't linked.** When an owner's claim on a FOUND listing is approved, their own LOST listing stays OPEN until they remember to mark it Recovered. | PRD A1; USER_FLOWS §4.4 | Accept as a limitation (add it to KNOWN_LIMITATIONS), or prompt the owner on My listings. |
| W-7 | Low | **The project's own deliverables workflow is undefined.** PRD open question 3 (demo video, live URL, README format) is still open, and no phase plan exists in the repository. | PRD §11 Q3 | Settle this before coding, because it affects how the remaining time is split. |

### 3. Missing or unclear permissions

| ID | Severity | Gap | Suggested rule |
|---|---|---|---|
| P-1 | **High** | Admin acting as a user. See C-2. | See C-2. |
| P-2 | Medium | Can a claimant view the listing summary in "My claims" once the listing is CLOSED or REMOVED? FR-32 shows a "listing summary", but FR-64 returns 404 for listings the user can't see. | The claimant always sees a minimal summary (title, type, status) through their claim. Full detail is hidden once the listing is REMOVED. |
| P-3 | Medium | Can rejected or withdrawn claimants still open the listing detail after it becomes CLAIMED? Yes, implicitly, because Browse allows the CLAIMED filter. But the matrix doesn't say. | Make it explicit: the public detail is visible to all USERs in OPEN, CLAIMED or RECOVERED status. |
| P-4 | Medium | Can private details be edited once a claim exists? See W-5. | See W-5. |
| P-5 | Low | Who can see the activity entries for "user suspended" and "user reinstated"? The suspended user can't log in to see them. | Admins only, with the target user listed as a participant for when they are reinstated. |
| P-6 | Low | Can an approved claim's contact details be seen after the listing is REMOVED? See W-2. | See W-2. |

### 4. Security issues in the design

| ID | Severity | Issue | Where | Suggested mitigation |
|---|---|---|---|---|
| S-1 | **High** | **Multiple accounts get around "one claim per listing".** A8 stops one account from guessing repeatedly, but A11 accepts any email without verification. One person can register many throwaway accounts and submit a guess from each. The rate limit on claims (20/hour **per user**, NFR-S7) doesn't help. | PRD A8, A11, NFR-S7 | Make `ALLOWED_EMAIL_DOMAIN` a Must (this also covers the "campus-verified" decision in C-1). Add a per-IP limit on claim creation and a cap on PENDING claims per listing (e.g. 10). Document what's left as a known limitation. |
| S-2 | Medium | **Account enumeration through login timing.** FR-05 gives the same message for a wrong email and a wrong password. But if bcrypt runs only when the user exists, a non-existent email gets a noticeably faster response. (Registration enumeration, L-13, is already acknowledged.) | PRD FR-05, NFR-S1 | When the user isn't found, still compare against a fixed dummy bcrypt hash. |
| S-3 | Medium | **CSRF isn't addressed explicitly.** The design relies on `SameSite=Lax` cookies (NFR-S2), which is safe only if **no state-changing endpoint accepts GET**. Neither the docs nor the tests say so. | PRD NFR-S2 | Add an NFR: every mutation is POST, PATCH or DELETE. Optionally reject mutations whose `Origin` header isn't `CLIENT_ORIGIN`. |
| S-4 | Medium | **Finder can tamper with private details after seeing claims.** See W-5. The finder can read the claims and then edit the private details. | PRD FR-13 | Lock the private details once a claim exists. |
| S-5 | Medium | **Mass assignment** is covered only implicitly. NFR-S3 strips unknown keys, but no acceptance criterion checks that `status`, `createdBy`, `role` or `claimant` in a create or edit body are ignored. Only `role` on register is tested (US-01 AC4). | PRD NFR-S3 | Add API tests that send these fields to the listing create and edit endpoints and the claim create endpoint. |
| S-6 | Medium | **Private data is stored in plaintext.** `privateDetails`, `identifyingDetails`, `additionalInfo` and `handoverInstructions` are protected only at the API layer (`select: false` plus serializers). Anyone with database access (Atlas users, backups, a leaked `MONGO_URI`) can read them. This is the risk field-level encryption (C-1) would address. | PRD NFR-P1, NFR-P2 | Either implement application-level AES-256-GCM for these fields, or record "plaintext at rest, Atlas storage encryption only" in KNOWN_LIMITATIONS. |
| S-7 | Low | **Rate limiting by IP behind a proxy.** Locally, every request comes through the Vite proxy, so all clients share `req.ip`. If deployed behind a proxy without `trust proxy` set correctly, all users share one bucket; with it set too loosely, the `X-Forwarded-For` header can be spoofed. | PRD NFR-S7; KNOWN_LIMITATIONS L-10, L-11 | Leave `trust proxy` off locally and document it. Set it explicitly only once there's a deployment. |
| S-8 | Low | **Admin seed script behaviour** is unspecified. Nothing says whether re-running `seed:admin` overwrites an existing admin's password, or what happens if the env password is weak or missing. | PRD A10, FR-07 | Validate the seed env with the same password rules, refuse to overwrite an existing user unless a `--force` flag is given, and never log the password. |

These are already handled or acknowledged in the docs: regex injection and ReDoS in search (A13, NFR-S8), hiding stack traces (NFR-S10), no token revocation (L-09), and admin reads of identities not being logged (L-12a).

### 5. Features that threaten the deadline

**Context:** the 48-hour window started on about 2026-12-15, and no application code exists yet. Time estimates below are rough judgements, not measurements.

| ID | Feature | Status | Why it's a risk | Recommendation |
|---|---|---|---|---|
| D-1 | **Threaded in-app messaging** | Decided in chat; excluded by the PRD | New models, endpoints, permission rules, a polling UI and tests. It duplicates A5, which already completes the loop by revealing email addresses. Probably the single largest addition. | **Drop.** Keep A5 and L-16. |
| D-2 | **Email verification** | Decided in chat; excluded by the PRD | Needs a mail transport, a token lifecycle, resend and expiry handling, and extra UI. Reviewers would also have to configure SMTP or Ethereal just to register and test the app. | **Drop.** Use `ALLOWED_EMAIL_DOMAIN` (FR-08) as the "campus-only" control (S-1). |
| D-3 | **Field-level encryption** | Decided in chat; not in the PRD | Moderate cost: a crypto utility, key config, encrypt and decrypt in services, tests. It also complicates seeding and debugging. | **Optional.** Do it only after every Must is done; until then, record S-6 as a limitation. |
| D-4 | Images, automated matching, notifications, handover codes, WebSockets, decrypt auditing | Suggested in the earlier Code0 architecture answer, before these docs were read | All excluded by PRD §10. | **Ignore.** The earlier answer was given before these docs were read; the PRD wins. |
| D-5 | Admin user management (FR-56, FR-57, US-17) and the per-request suspension check | PRD Must, added at the developer's request (AI_ASSISTANCE_LOG Activity 3) | A whole admin tab plus extra edge cases (C-4, C-7, W-3, P-5). | Keep it, since the developer asked for it, but build it **last** among the Musts. If time runs short, demote it to Should. |
| D-6 | Activity log written inside every transaction (FR-40) and the "My activity" feed (FR-41) | PRD Must | Touches every mutation, and every transaction test has to account for it. | Keep the log, since the audit story matters. Consider demoting the user-facing feed (FR-41) to Should if behind. |
| D-7 | Should and Could items (FR-23, FR-24, FR-25, FR-43, FR-54) | Should or Could | Low individual cost, but they add up. | Leave them as Should or Could, and don't start them until the Musts and their tests pass. |

---

### Summary of decisions needed before Phase 0

1. **C-1:** Is the PRD the source of truth, so the chat decisions on messaging, email verification and encryption are dropped or deferred?
2. **C-2:** Can admins create listings and claims at all?
3. **W-1:** Allow `CLAIMED → CLOSED` by the creator?
4. **W-5 and S-4:** Lock private details once a claim exists?
5. **S-1:** Promote `ALLOWED_EMAIL_DOMAIN` to Must, and add a per-IP claim limit?
6. **W-4:** Promote "Claims to review" (FR-38) to Must?

Once these are decided, PRD.md, USER_FLOWS.md and KNOWN_LIMITATIONS.md should be updated to match. None of those three files was changed in this review.
