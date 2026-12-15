# Retrivo: Product Requirements Document

| Field | Value |
|---|---|
| Product | Retrivo, a privacy-first campus lost-and-found platform |
| Document status | Draft v0.4. Code0 review decisions applied (§5.1); Phase 1 decisions added (A19–A21); Phase 2 decisions added (A22); search and discovery decisions added (A23); claims decisions added (A24). **Implemented:** Phase 0 scaffold, Phase 1 accounts (FR-01 to FR-09, US-01 to US-03), Phase 2 listings (FR-10 to FR-17, FR-20 to FR-27) including the FR-24 date filter, and claims (FR-30 to FR-39, US-09 to US-12). See [PROGRESS.md](./PROGRESS.md). Activity feeds and administration are not built yet. |
| Context | MERN-stack Software Developer Intern assessment (Frigga Cloud), 48-hour delivery window |
| Stack | React + Vite, Tailwind CSS, React Router, Node.js, Express, MongoDB (local, single-node replica set), Mongoose, JavaScript, JWT in HTTP-only cookies, bcrypt, Zod |
| Related docs | [USER_FLOWS.md](./USER_FLOWS.md), [KNOWN_LIMITATIONS.md](./KNOWN_LIMITATIONS.md), [ARCHITECTURE.md](./ARCHITECTURE.md), [API_DOCUMENTATION.md](./API_DOCUMENTATION.md), [DATABASE.md](./DATABASE.md), [PROGRESS.md](./PROGRESS.md) |

Requirement priority uses MoSCoW: **M** = Must (MVP), **S** = Should (build if time allows, in the order listed), **C** = Could (only if everything else is done).

---

## 1. Problem statement

Students lose items on campus all the time: ID cards, phones, keys, bottles, laptops, bags. Recovery today depends on scattered channels such as WhatsApp groups, notice boards and the security desk. Those channels have three problems:

1. **Poor discoverability.** Posts get buried, can't be searched, and have no status. People can't tell whether an item has already been returned.
2. **Unsafe ownership verification.** To help the owner, finders often post full photos and descriptions, including serial numbers, ID card details and wallpaper images. Anyone can then copy those details and falsely claim the item.
3. **No accountability.** There is no record of who claimed what, who approved it, or whether the item was actually handed over.

Retrivo gives the campus one searchable place to report items. A finder publishes only a generic description and keeps the identifying details private. A claimant must independently describe those details, and the finder compares the two before approving a handover.

## 2. Objectives

| # | Objective | How we will know (MVP) |
|---|---|---|
| O1 | Make lost and found items easy to report and discover | A signed-in student can report an item in under 2 minutes and find it again through search and filters |
| O2 | Verify ownership without exposing identifying details | Private details are never returned by any public or listing API. This is covered by automated tests. |
| O3 | Give finders a clear, auditable claim review process | Each claim has an explicit status, and every state change creates an activity entry |
| O4 | Track recovery through to completion | Each listing shows its status (Open, Claimed, Recovered, Closed) |
| O5 | Deliver a complete, secure, testable MVP within 48 hours | All Must requirements are implemented, documented, and covered by API tests for the core flows |

## 3. Target users

| Persona | Description | Primary needs |
|---|---|---|
| **Owner** (student who lost something) | Any registered student | Find their item quickly, prove ownership, know when to collect it |
| **Finder** (student who found something) | Any registered student. The same person can be an Owner on another day. | Post the item safely, filter out false claims, hand over to the right person |
| **Admin** (campus staff or moderator) | A small number of trusted accounts, created by seed script and not self-registered | Remove inappropriate listings, suspend abusive accounts, see platform activity, all without access to private verification data |

"Owner" and "Finder" are not separate roles. Every registered user has the role **USER** and can act as either. The only other role is **ADMIN**. Admins are moderators only: they **do not report or claim items** (decision R-2), so the verification restrictions in A9 never get in the way of an admin's own listing or claim.

## 4. Roles and permissions

| Capability | Visitor (signed out) | USER | Listing creator (USER) | ADMIN |
|---|---|---|---|---|
| Register / log in | ✅ | n/a | n/a | log in only |
| Browse, search and filter listings | ❌ (see A3) | ✅ | ✅ | ✅ (all statuses) |
| View a listing's public details | ❌ | ✅ when Open, Claimed or Recovered | ✅ own listings in any status (Removed shown with a badge) | ✅ any status |
| View a listing's **private details** | ❌ | ❌ | ✅ (own FOUND listings) | ❌ (see A9) |
| Create a listing | ❌ | ✅ | n/a | ❌ (R-2) |
| Edit a listing | ❌ | ❌ | ✅ while Open **and no claim exists** (R-4) | ❌ |
| Close a listing | ❌ | ❌ | ✅ while Open or Claimed (R-3) | ❌ |
| Submit a claim | ❌ | ✅ on others' Open FOUND listings | ❌ on own listing | ❌ (R-2) |
| View a claim's verification text | ❌ | own claims only | claims on own listings | ❌ (see A9) |
| View handover instructions | ❌ | own approved claim, while the listing is Claimed or Recovered | own listing | ❌ |
| View listing statuses | ❌ | listings visible in Browse, plus a minimal summary of any listing they claimed | own listings | ✅ all |
| View claim statuses | ❌ | own claims | claims on own listings | ✅ all |
| View identities of involved users (creator, claimants) | ❌ | only the finder and the approved claimant see each other, while the listing is Claimed or Recovered (A5) | same as USER | ✅ in admin detail views |
| Approve or reject a claim | ❌ | ❌ | ✅ | ❌ |
| Mark a listing Recovered | ❌ | ❌ | ✅ | ❌ |
| Remove a listing (moderation) | ❌ | ❌ | ❌ | ✅ |
| Suspend or reinstate a user | ❌ | ❌ | ❌ | ✅ (USER accounts only) |
| View activity history | ❌ | own activity | own activity | all activity |

## 5. Ambiguities and documented assumptions

The brief leaves the following points open. These assumptions are the working decisions for the MVP and can be changed during review.

| # | Ambiguity | Assumption | Rationale |
|---|---|---|---|
| A1 | How do the LOST and FOUND workflows differ? | They are separate workflows. A **LOST** listing is an owner reporting something missing. It is a notice and **cannot be claimed**. A **FOUND** listing is a finder reporting something they physically have. **Only FOUND listings accept claims.** A finder who recognises an item from a LOST listing creates a FOUND listing for it, and the owner then claims that FOUND listing. The server rejects claims on LOST listings (409) and the UI hides the claim button. The creator of a LOST listing can mark it Recovered or Closed themselves. | Nobody can claim something that hasn't actually been found. Verification always runs one way: the finder, who holds the item, checks the claimant's details. |
| A2 | What is "private identifying information"? | When creating a FOUND listing, the finder fills in a required **private details** field, for example: "Sticker of a cat on the back, lock screen shows a dog, small crack top-left." Only the listing creator ever sees it. A claimant writes their own **identifying details** without seeing it. The finder compares the two manually. | Manual comparison is reliable and explainable. Automated matching is out of scope. |
| A3 | Are listings visible to signed-out visitors? | **No.** Discovery requires an account. The landing page explains the product and asks users to sign in. | Privacy-first: listings describe students' belongings and campus locations, so they should not be indexable on the open web. |
| A4 | Is the reporter's identity shown on listings? | **No.** Public listing views show "Reported by a Retrivo user". Names and emails are revealed only between the finder and the approved claimant. | Prevents harassment and social engineering. |
| A5 | How are items handed over? | When approving a claim, the finder must write **handover instructions** (e.g., "Collect from Library front desk, Mon–Fri 10–5"). After approval, the finder and the approved claimant can each see the other's name and email. There is no in-app chat. | This gives a complete recovery loop without building messaging. |
| A6 | Who marks an item Recovered? | The **listing creator** marks the listing Recovered after the handover. | The finder is the one who physically has the item. Two-party confirmation is a known limitation. |
| A7 | What happens to other claims when one is approved, or when a listing is closed or removed? How are simultaneous approvals handled? | Approval is **one atomic MongoDB transaction**. Steps: (1) confirm the listing is still `OPEN`, (2) confirm the selected claim is still `PENDING`, (3) approve that claim, (4) reject every other pending claim on the listing with the system note "Another claim was approved", (5) set the listing to `CLAIMED`. Steps 1 and 5 are one conditional update (`{_id, status: 'OPEN'} → CLAIMED`), and steps 2 and 3 are another (`{_id, listing, status: 'PENDING'} → APPROVED`). If any step matches no document, or MongoDB reports a write conflict because another transaction touched the same listing, the whole transaction rolls back and the request gets 409. The listing update works as a row-level lock: two simultaneous approvals both write to the same listing document, so only one can commit. Closing or removing a listing **cancels** all pending claims in the same transactional way. | Only one claim can ever be approved per listing. No half-applied state can exist, and each claimant always sees a final outcome. |
| A8 | Can a user claim the same listing more than once? | **No.** A user gets one claim per listing, enforced by a unique index. A withdrawn or rejected claim cannot be resubmitted. | Prevents someone from guessing the private details through repeated attempts. |
| A9 | What can admins see and do? | Moderation is kept separate from private verification. **Admins can:** remove inappropriate listings; suspend and reinstate USER accounts; view the status of every listing and claim; and see the name and email of the users involved (listing creator, claimants) in admin detail views, for moderation. **Admins cannot:** read a listing's private details; read a claim's verification text (identifying details, additional info); read handover instructions or rejection notes; or approve or reject claims. The server enforces this with admin-specific serializers whose field allowlists leave those fields out. It is not just hidden in the UI. | Admin access does not mean unrestricted database access. Moderators get what they need to act on abuse, and verification secrets stay between the finder and the claimant. |
| A10 | How are admins created? | They are not created through the UI. A seed script (`npm run seed:admin`) reads the admin credentials from environment variables. Self-registration always creates USER accounts. | Prevents privilege escalation through the registration API. |
| A11 | Must users have a campus email domain? | "Campus-only" is enforced by the `ALLOWED_EMAIL_DOMAIN` environment variable (FR-08, now a Must, R-5). When it is set, only that domain can register. It is left empty in local development so reviewers can use any email. Emails are not verified (R-1). | Cheap, testable, and limits throwaway accounts (S-1) without needing a mail server. |
| A12 | Images? | **No image uploads in the MVP.** Items are described by title, category, description and location. | Photos often reveal exactly the identifying details we want to keep private, and file storage adds setup and moderation work. |
| A13 | Search method | Case-insensitive partial matching on title, description and location. The input is regex-escaped and limited to 100 characters. | Works with partial words, which MongoDB `$text` does not. Fast enough at campus scale (see KNOWN_LIMITATIONS). |
| A14 | Pagination style | Page-based (`page`, `limit`): default 12 per page, maximum 50. The response includes `total` and `totalPages`. | Simple to implement and test, and the UI can show page numbers. |
| A15 | What counts as "activity history"? | An append-only activity log of domain events: listing created, updated, closed, recovered or removed; claim submitted, approved, rejected, withdrawn or cancelled. Users see the events they took part in. Admins see all events. Entries never contain private details or claim text. | Gives an audit trail that is safe to display. |
| A16 | Can listings be edited or deleted? | The creator can **edit** a listing only while it is Open **and no claim of any status exists on it** (R-4). Listings are never hard-deleted. The creator can **close** a listing while it is Open (e.g., handed to campus security) or Claimed (e.g., the approved claimant never collected it; a reason is required, R-3). An admin can **remove** one. | Stops a finder from rewriting the private details to match a friend's claim after reading the claims. Keeps the audit trail intact. Gives the finder a way out after a failed handover. |
| A17 | Session lifetime | The JWT expires after 1 day and there is no refresh token. Logging out clears the cookie. | Simple and safe enough for an MVP. Token revocation is a known limitation. |
| A18 | Date of loss or find | Required, must not be in the future, and must be within the last 365 days. | Keeps data clean and prevents obvious mistakes. |
| A19 | Campus locations (Phase 1) | Location stays **free text**. `server/src/config/referenceData.js` can hold optional location *suggestions* for the report form; the list ships **empty**. Categories (§6) live in the same file. Both are served by `GET /api/reference`; there is no reference-data CRUD. | We don't know the institution, so no place names are invented. Suggestions can reduce spelling variants (L-17) once a real campus fills them in. |
| A20 | Response format (Phase 1) | Success responses are `{ data }`; `204` has no body. Errors are `{ error: { code, message, details? } }`, with field errors in `details.fields`. Codes are listed in API_DOCUMENTATION.md. | One shape for every endpoint, so the client handles them uniformly and branches on `code` (FR-65). |
| A21 | Account field rules not fixed above (Phase 1) | Name: 2–60 characters. Email: at most 254 characters. Password: at most 72 bytes (bcrypt ignores the rest, so longer ones are rejected rather than silently truncated). `ALLOWED_EMAIL_DOMAIN` matches the domain exactly (subdomains rejected) and doesn't apply to the admin seed. `JWT_EXPIRES_IN` takes forms like `15m`, `12h`, `1d` and also sets the cookie lifetime. Login and register have separate rate-limit counters per IP; only failed logins count toward the login limit. | Concrete, testable rules where FR-01 to FR-09 were silent. |
| A22 | Listing details not fixed above (Phase 2) | The developer's Phase 2 prompt asked for `/api/items`, statuses `ACTIVE`/`RESOLVED`, a `DELETE` endpoint, image URLs, a `dateLostOrFound` field and hashed verification answers. Where these conflicted with this PRD, the developer chose to follow the PRD: endpoints are `/api/listings`; statuses follow §6; there is no hard delete (creators close, NFR-D5); no images (A12); the date field is `eventDate`. **Private details are stored as access-controlled plaintext, not hashed**, because the finder must read them to compare claims by hand (A2); see DATABASE.md §3. Added from the prompt: a `location` filter (partial match) and a creator-only `GET /api/listings/:id/private` endpoint, which is how FR-12's "creator-only endpoints" is implemented. A malformed listing id answers 404, like a missing one. Event dates allow one day past today in UTC, for users in time zones ahead of UTC. A listing's `type` can't be changed by editing. | One consistent API following the agreed design, with the prompt's additions where they don't conflict. |
| A23 | Search and discovery details (requested as "Phase 3") | The developer's search prompt asked for `GET /api/items`, statuses `ACTIVE`/`RESOLVED`, `q` on title and description only, `dateFrom`/`dateTo`, and page fields `totalItems`/`currentPage`. Where these conflicted with this PRD, the developer chose to follow the PRD: the endpoint stays `/api/listings`; statuses follow §6; `q` also matches location (A13, FR-21); the date filter uses FR-24's names `from`/`to` (inclusive, on `eventDate`); the page keeps `page`/`total`/`totalPages`. Added from the prompt: `hasNextPage`/`hasPreviousPage`, debounced keyword and location input, and indexes chosen by measurement (DATABASE.md §2.1). Search stays regex, not `$text` (A13). The FR-24 Could was built now because the prompt asked for it. | The agreed API stays stable for the client; the prompt's additions don't break it. |
| A24 | Claim details not fixed above (requested as "Phase 4") | The developer's claims prompt asked for `POST /api/items/:itemId/claims`, `GET /api/items/:itemId/claims`, `PATCH /api/claims/:claimId/review` with a decision, claim statuses `PENDING`/`APPROVED`/`REJECTED`, an `answers` field, approval marking the item `RESOLVED`, blocking only duplicate *active* claims, and hashed or encrypted answers where practical. Where these conflicted with this PRD, the developer chose to follow the PRD: claims live under `/api/listings/:id/claims`; decisions are `POST /api/claims/:id/approve` and `/reject` (plus `/withdraw`, FR-33); statuses are §6's five; the fields are `identifyingDetails` and `additionalInfo`; approval makes the listing `CLAIMED` and the finder marks it `RECOVERED` (FR-16); one claim per user per listing **ever** (A8); claim text is access-controlled plaintext, because the finder must read it (DATABASE.md §3; encryption stays NFR-P6). Added from the prompt: `GET /api/claims/:id` (claimant or creator view, others 404), a `decidedBy` field (the prompt's `reviewedBy`), and an append-only guard on the activity model. Also decided here: claiming your own listing is 403 (the creator can see it, so 404 would mislead); a claimant trying to decide their own claim gets 403, anyone else 404; "Claims to review" is `GET /api/claims/to-review` and carries no claim text; the listing keeps `claimCount` and `pendingClaimCount` so each rule is one conditional update on the listing document (DATABASE.md §4.1); pending claims show no claimant identity, even to the finder (A4/A5). | One API that matches the agreed design, with the prompt's additions where they don't conflict, and every claim rule enforced atomically. |

### 5.1 Decisions from the Code0 design review (2026-12-15)

The developer accepted the resolutions recommended in [CODE0_USAGE.md](./CODE0_USAGE.md), Review 1. Where Code0 offered two options, the simpler one was chosen. The finding IDs (C-, W-, P-, S-, D-) refer to that file.

| # | Finding(s) | Decision | Applied in |
|---|---|---|---|
| R-1 | C-1, D-1, D-2, D-3 | **This PRD is the source of truth.** Threaded messaging and email verification are **dropped**. Field-level encryption is a **Could**: built only after every Must is done, and recorded as a limitation until then. | §10, NFR-P6, L-28 |
| R-2 | C-2, P-1 | **Admins cannot create listings or submit claims.** They are moderators only (403). | §3, §4, FR-10, FR-30 |
| R-3 | W-1 | The creator can close a **CLAIMED** listing with a required reason (`CLAIMED → CLOSED`). The approved claim stays `APPROVED` for the record. | §6, FR-14, US-06 |
| R-4 | W-5, S-4, P-4 | A listing can be edited only while it is Open **and has no claims of any status**. | A16, FR-13 |
| R-5 | S-1 | `ALLOWED_EMAIL_DOMAIN` (FR-08) becomes a **Must**. Claims are also limited per IP, and each listing accepts at most **10 PENDING claims**. | A11, FR-08, FR-30, NFR-S7 |
| R-6 | W-4 | "Claims to review" (FR-38) becomes a **Must**, and FOUND cards in My listings show a pending-claim count. | FR-17, FR-38 |
| R-7 | C-3, P-2 | The creator sees their own REMOVED listings in My listings with a "Removed by moderator" badge. A claimant always sees a minimal summary (title, type, status) of a listing they claimed. Full detail is hidden once a listing is REMOVED. | FR-17, FR-32 |
| R-8 | C-4 | The client decides what to do from the error **code** (e.g., `ACCOUNT_SUSPENDED`), not the HTTP status. A 403 alone never logs the user out. | FR-09, FR-65 |
| R-9 | C-5, C-6, C-7 | Claiming a LOST listing returns 409. A non-admin asking for a status they can't see (`CLOSED`, `REMOVED`) gets 400. Suspension checks "self" first (400), then "target is admin" (403). | US-05, FR-22, US-17 |
| R-10 | W-2, P-6 | Handover instructions and contact details are visible only while the listing is **Claimed or Recovered**. If the listing is later closed or removed, the approved claim stays `APPROVED` but its claimant sees the listing's status and no handover details. | FR-37 |
| R-11 | W-3 | Suspended users' OPEN listings are hidden from Browse. Approving a claim from a suspended claimant returns 409. | FR-22, FR-36 |
| R-12 | W-6 | The link between a LOST listing and the FOUND listing that resolves it is not built. Recorded as a limitation. | L-29 |
| R-13 | P-3, P-5, C-8 | Matrix wording fixed. Suspend and reinstate entries are visible to admins, with the target user as a participant. | §4, FR-57 |
| R-14 | S-2 | Login always runs a bcrypt comparison, using a fixed dummy hash when the email is unknown, so response times don't reveal which emails are registered. | FR-05 |
| R-15 | S-3 | Every state-changing endpoint is POST, PATCH or DELETE, never GET. Mutations whose `Origin` header is present but isn't `CLIENT_ORIGIN` get 403. | NFR-S11 |
| R-16 | S-5 | Add API tests confirming that `status`, `createdBy`, `role` and `claimant` in request bodies are ignored. | NFR-M3 |
| R-17 | S-7, S-8 | `trust proxy` is **off** unless the `TRUST_PROXY` variable is set. The admin seed script validates its password with the registration rules, refuses to overwrite an existing user without `--force`, and never logs the password. | NFR-S12, NFR-S13 |
| R-18 | D-5, D-6, D-7, W-7 | Build order: admin user management is built **last** among the Musts, and becomes a Should if time runs short. "My activity" (FR-41) can drop to Should if behind schedule. Shoulds and Coulds wait until all Musts pass their tests. The deliverables question stays open (§11). | §10 |

## 6. Domain model (summary)

**User**: name, email (unique, lowercase), passwordHash (never returned), role (`USER` | `ADMIN`), status (`ACTIVE` | `SUSPENDED`), suspendedReason, timestamps.

**Listing**: type (`LOST` | `FOUND`), title, description (public), category, location (free text; optional configured suggestions, A19), eventDate, privateDetails (FOUND only; excluded from queries by default), status, createdBy, creatorSuspended (boolean, kept in sync inside the suspend and reinstate transaction so Browse can filter without a join, R-11), closedReason or removedReason, timestamps.

**Claim**: listing, claimant, identifyingDetails (private), additionalInfo (optional, private), status, handoverInstructions (private, set on approval), rejectionNote (private, set on rejection), decidedAt, timestamps. Unique on (listing, claimant). Handover instructions and rejection notes are separate fields so each can be excluded on its own (A9).

**ActivityLog**: action, actor, listing, claim (optional), participants (user IDs allowed to see the entry), a safe metadata summary, createdAt.

**Categories:** Electronics, ID & Cards, Keys, Wallets & Purses, Bags, Clothing, Books & Stationery, Accessories, Water Bottles, Other.

### Listing status lifecycle

| Status | Meaning | Applies to |
|---|---|---|
| `OPEN` | Active and discoverable. FOUND listings accept claims. | LOST, FOUND |
| `CLAIMED` | A claim was approved and the handover is pending | FOUND |
| `RECOVERED` | The item is back with its owner | LOST, FOUND |
| `CLOSED` | Withdrawn by its creator, or closed after a failed handover (R-3) | LOST, FOUND |
| `REMOVED` | Removed by an admin. Hidden from Browse. The creator sees it in My listings with a badge (R-7). | LOST, FOUND |

Allowed transitions:

- FOUND listings: `OPEN → CLAIMED → RECOVERED`, `OPEN → CLOSED`, and `CLAIMED → CLOSED` (reason required, R-3).
- LOST listings: `OPEN → RECOVERED` and `OPEN → CLOSED`.
- Any status except `REMOVED` can go to `REMOVED` (admin only).

### Claim status lifecycle

- Allowed transitions: `PENDING → APPROVED`, `PENDING → REJECTED`, `PENDING → WITHDRAWN` (by the claimant), `PENDING → CANCELLED` (by the system, when the listing is closed or removed).
- Every status other than `PENDING` is final.

Diagrams are in [USER_FLOWS.md](./USER_FLOWS.md#state-diagrams).

## 7. Functional requirements

### 7.1 Authentication and accounts

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | A visitor can register with name, email and password. The password must be at least 8 characters and contain at least one letter and one number. Email is unique and stored lowercase. | M |
| FR-02 | A registered user can log in with email and password. On success the server sets an HTTP-only, `SameSite` cookie containing a signed JWT, with `Secure` enabled in production. | M |
| FR-03 | A logged-in user can log out, which clears the auth cookie. | M |
| FR-04 | The client can fetch the current session (`GET /api/auth/me`) to restore login state when the page reloads. | M |
| FR-05 | Failed logins return the same generic error ("Invalid email or password") whether the email or the password was wrong. When the email is unknown, the server still runs a bcrypt comparison against a fixed dummy hash, so response time doesn't reveal whether an account exists (R-14). | M |
| FR-06 | Registration always creates the `USER` role. Any `role` field in the request is ignored. | M |
| FR-07 | Admin accounts are created only by a seed script that reads credentials from environment variables. | M |
| FR-08 | If `ALLOWED_EMAIL_DOMAIN` is set, registration is limited to that email domain (exact match, case-insensitive). Other domains get 400 with a field error (R-5). | M |
| FR-09 | A `SUSPENDED` user cannot log in (403, code `ACCOUNT_SUSPENDED`). The auth middleware loads the user on every request, so an existing session stops working on the user's next request after suspension. | M |

### 7.2 Listings: reporting and management

| ID | Requirement | Priority |
|---|---|---|
| FR-10 | A USER can report a LOST or FOUND item with title (3–100 characters), category, public description (10–1000), location (2–120) and event date (A18). Admins get 403 (R-2). | M |
| FR-11 | FOUND listings require **private details** (10–1000 characters). The form explains what belongs in the public fields and what belongs in the private field. LOST listings have no private details. | M |
| FR-12 | Private details are returned **only** to the listing creator, through creator-only endpoints. They never appear in list, search or public detail responses, or in admin responses. | M |
| FR-13 | The creator can edit a listing's public fields and private details while it is `OPEN` **and no claim of any status exists on it**. Otherwise the server returns 409 (R-4). | S |
| FR-14 | The creator can close an `OPEN` listing (reason optional) or a `CLAIMED` listing (reason required, e.g., "Claimant never collected"). In one transaction, the listing is closed and any pending claims are cancelled. An approved claim stays `APPROVED` (R-3). | M |
| FR-15 | The creator of a LOST listing can mark it `RECOVERED` while it is `OPEN`. | M |
| FR-16 | The creator of a FOUND listing can mark it `RECOVERED` while it is `CLAIMED`. | M |
| FR-17 | A user can see "My listings" with all of their listings in every status. Removed listings show a "Removed by moderator" badge. FOUND cards show the number of pending claims (R-6, R-7). | M |

### 7.3 Discovery

| ID | Requirement | Priority |
|---|---|---|
| FR-20 | A signed-in user can browse listings in a paginated grid. Default: 12 per page, newest first. | M |
| FR-21 | Search with a keyword (`q`) across title, description and location. The match is case-insensitive and partial, and the input is regex-escaped. | M |
| FR-22 | Filter by type (LOST/FOUND), category and status. Non-admins can filter by `OPEN`, `CLAIMED` or `RECOVERED`. Any other status returns 400 (R-9). The default is `OPEN`. Browse hides OPEN listings created by suspended users (R-11). | M |
| FR-23 | Sort by newest or oldest (by `createdAt`). | S |
| FR-24 | Filter by event-date range (`from`, `to`). | C |
| FR-25 | Filters, search and page number are stored in the URL query string, so results can be bookmarked and the back button works. | S |
| FR-26 | The listing detail page shows public fields, status, and when the item was reported. It does not show the reporter's identity (A4). | M |
| FR-27 | The detail page shows a context-aware action: "Claim this item" for other users' Open FOUND listings; "You have already claimed this" plus the claim's status; and owner controls for the creator. | M |

### 7.4 Claims

| ID | Requirement | Priority |
|---|---|---|
| FR-30 | A USER can submit a claim on an `OPEN` FOUND listing they did not create. The claim has identifying details (20–1000 characters, required) and additional info (optional, up to 500), for example when and where they lost it. Admins get 403 (R-2). A listing that already has **10 PENDING claims** refuses new ones with 409 (R-5). | M |
| FR-31 | Each user can make one claim per listing, enforced in the database (A8). | M |
| FR-32 | The claimant can view "My claims" with each claim's status and decision note, and a minimal listing summary (title, type, status) that is always visible, even for Closed or Removed listings (R-7). | M |
| FR-33 | The claimant can withdraw a `PENDING` claim. | S |
| FR-34 | The listing creator can view all claims on their listing. Each claim is shown next to the listing's private details for comparison. | M |
| FR-35 | The creator can **reject** a `PENDING` claim with an optional note. The claimant sees the note. | M |
| FR-36 | The creator can **approve** a `PENDING` claim on an `OPEN` listing by giving handover instructions (10–500 characters, required). The approval runs as one transaction with conditional updates (A7). The listing becomes `CLAIMED`, the claim becomes `APPROVED`, and the other pending claims become `REJECTED`. Either all of these changes are applied or none are. When approvals run concurrently, exactly one succeeds and the others get 409. Approving a claim whose claimant is suspended returns 409 (R-11). | M |
| FR-37 | After approval, while the listing is `CLAIMED` or `RECOVERED`, the approved claimant sees the handover instructions and the finder's name and email, and the finder sees the claimant's name and email. No one else sees either. If the listing is later closed or removed, the claimant sees only the listing's status (R-10). | M |
| FR-38 | A "Claims to review" view lists pending claims across all of the user's FOUND listings (R-6). | M |
| FR-39 | Claim content (identifying details, additional info) is visible only to the claimant and the listing creator. | M |

### 7.5 Activity history

| ID | Requirement | Priority |
|---|---|---|
| FR-40 | The system records an activity entry for: listing created, updated, closed, recovered or removed; claim submitted, approved, rejected, withdrawn or cancelled; user suspended or reinstated. Entries for state changes are written inside the same transaction as the change. | M |
| FR-41 | A user can view a paginated "My activity" feed of entries where they are the actor or a participant. Newest first. | M |
| FR-42 | Activity entries hold only safe summaries (e.g., "Claim approved on 'Black backpack'"). They never contain private details or claim text. | M |
| FR-43 | The listing creator sees a timeline of the listing's activity on its detail page. | S |

### 7.6 Administration

| ID | Requirement | Priority |
|---|---|---|
| FR-50 | An admin can see all listings in every status, including `CLOSED` and `REMOVED`, with the same search and filters. | M |
| FR-51 | An admin can remove a listing with a required reason. In one transaction, the listing is removed, its pending claims are cancelled, and the action is logged. | M |
| FR-52 | An admin can view the activity log for the whole platform, paginated. | M |
| FR-53 | Admin endpoints return 403 to non-admin users. The admin UI is hidden from non-admins. | M |
| FR-54 | Admin overview with counts: listings by status, and claims by status. | C |
| FR-55 | The admin listing detail shows the listing's public fields and status, the creator's name and email, and each claim's status, timestamps, and claimant name and email. It **never** includes private details, verification text, handover instructions or rejection notes (A9). | M |
| FR-56 | An admin can list users (name, email, role, status, join date) with search by name or email, paginated. | M |
| FR-57 | An admin can **suspend** a USER account with a required reason, and can **reinstate** it. The checks run in this order: suspending yourself returns 400, then suspending another admin returns 403 (R-9). Both actions are logged. Activity entries are visible to admins, and the target user is listed as a participant (R-13). The suspended user's listings and claims keep their statuses. Their listings are hidden from Browse (FR-22), and their pending claims cannot be approved (FR-36). Removing listings is a separate admin decision. Build order: admin user management (FR-56, FR-57, US-17) is built **last** among the Musts and becomes a Should if time runs short (R-18). | M |

### 7.7 Cross-cutting UI

| ID | Requirement | Priority |
|---|---|---|
| FR-60 | Protected routes redirect signed-out users to `/login` and return them to their original page after login. | M |
| FR-61 | Every data view handles loading, empty and error states. | M |
| FR-62 | Forms validate on the client (matching the server rules) and show the server's field-level errors. | M |
| FR-63 | Status badges are consistent everywhere (Open, Claimed, Recovered, Closed, Removed, and the claim statuses). | M |
| FR-64 | A 404 page appears for unknown routes and for listings the user is not allowed to see. | M |
| FR-65 | The client reacts to API errors by their `code`, not just the HTTP status. `UNAUTHORIZED` (401) and `ACCOUNT_SUSPENDED` (403) clear the session and redirect to `/login` with a message. Any other 403 shows an inline error and **does not** log the user out (R-8). | M |

## 8. Non-functional requirements

### 8.1 Security

| ID | Requirement |
|---|---|
| NFR-S1 | Passwords are hashed with bcrypt at cost factor 12. Password hashes are never serialized (`select: false` plus explicit response shapes). |
| NFR-S2 | The JWT is signed with HS256 using `JWT_SECRET` (at least 32 characters, checked at startup) and expires after 1 day. The cookie is `httpOnly` and `SameSite=Lax`, with `Secure` in production. The token is never sent in a response body and never stored in `localStorage`. |
| NFR-S3 | Every request body, query and URL parameter is validated with Zod. Unknown keys are stripped. ObjectIds are validated before queries run. |
| NFR-S4 | Authorization and ownership checks run on the server for every protected endpoint. The client never trusts its own role state. |
| NFR-S5 | When a user requests a resource they may not see (e.g., someone else's claim), the server returns 404 rather than 403, so the resource's existence is not revealed. Admin-only routes return 403. |
| NFR-S6 | `helmet` security headers. CORS allows only the configured `CLIENT_ORIGIN`, with credentials. JSON body limit of 10 kB. |
| NFR-S7 | Rate limiting: per IP, login allows 10 failed attempts per 15 minutes and register 10 attempts per 15 minutes, on separate counters. Claim creation allows 20 per hour **per user** and 30 per hour **per IP** (R-5). Locally, every request reaches Express through the Vite proxy, so all clients share one IP (see NFR-S12). |
| NFR-S8 | Protection against NoSQL injection: Zod enforces types (no objects where strings are expected) and Mongoose `strictQuery` is enabled. User search input is regex-escaped. |
| NFR-S9 | Secrets live only in `.env`, which is git-ignored. A `.env.example` file documents every variable. |
| NFR-S10 | The production error handler never leaks stack traces or internal messages. |
| NFR-S11 | CSRF: no state-changing endpoint accepts GET. Every mutation is POST, PATCH or DELETE, which is what makes `SameSite=Lax` cookies safe. Also, a mutation whose `Origin` header is present but isn't `CLIENT_ORIGIN` gets 403 `BAD_ORIGIN`. Requests with no `Origin` header (e.g., API tests, curl) are allowed (R-15). |
| NFR-S12 | Express `trust proxy` is **off** by default. It is enabled only when the `TRUST_PROXY` environment variable is set (e.g., to a hop count once deployed behind a known proxy), so `X-Forwarded-For` cannot be spoofed to get around rate limits (R-17). |
| NFR-S13 | The admin seed script validates `ADMIN_EMAIL` and `ADMIN_PASSWORD` with the same rules as registration. It refuses to overwrite an existing user unless run with `--force`, and never prints the password (R-17). |

### 8.2 Privacy

| ID | Requirement |
|---|---|
| NFR-P1 | `Listing.privateDetails` uses `select: false` and is read only by creator-scoped service functions. |
| NFR-P2 | Every API response goes through an explicit serializer (an allowlist of fields). Raw Mongoose documents are never returned. |
| NFR-P3 | Reporter and claimant identities are shown only under A4 and A5. |
| NFR-P4 | Logs never include passwords, tokens, private details or claim content. |
| NFR-P5 | Automated tests check that private details and claim content are absent from listing, search, admin and activity responses. |
| NFR-P6 | *(Could, R-1)* Application-level AES-256-GCM encryption of `privateDetails`, `identifyingDetails`, `additionalInfo` and `handoverInstructions`, with the key in an environment variable. Start only after every Must is done and tested. Until then these fields are plaintext at rest, with no encryption at rest on a default local MongoDB (L-28). |

### 8.3 Data integrity and reliability

| ID | Requirement |
|---|---|
| NFR-D1 | Every status change is a conditional update (`findOneAndUpdate` filtered on the expected current status). Any operation that changes more than one document runs in a MongoDB transaction (`session.withTransaction`): approving a claim; closing a listing; an admin removing a listing; and the activity entries for each. If a conditional update matches nothing, the server aborts the transaction and returns 409. A write conflict aborts the transaction; the MongoDB driver retries it, and because every retry re-checks the conditional updates, the request that lost the race gets 409. A stale decision is never applied silently. Transactions need a replica set: local development runs MongoDB as a single-node replica set, the server refuses to start against a standalone `mongod`, and tests use `MongoMemoryReplSet`. |
| NFR-D2 | Unique indexes on `User.email` and on `Claim (listing, claimant)`. |
| NFR-D3 | Indexes on `Listing (status, type, category, createdAt)`, `Claim (listing, status)`, `Claim (claimant)` and `ActivityLog (participants, createdAt)`. |
| NFR-D4 | All errors use one format: `{ "error": { "code", "message", "details?" } }`, with correct HTTP status codes (400, 401, 403, 404, 409, 429, 500). |
| NFR-D5 | Listings and claims are never hard-deleted. |

### 8.4 Performance, usability and accessibility

| ID | Requirement |
|---|---|
| NFR-U1 | Responsive, mobile-first layout that works from 360 px wide up to desktop. |
| NFR-U2 | Semantic HTML, labelled form controls, visible focus states, keyboard-operable controls. Status is never shown by colour alone. |
| NFR-U3 | Lists are always paginated, with a server-side maximum of 50 items per page. |
| NFR-U4 | Performance target (not yet measured): list and search responses under 500 ms p95 on a local single-node MongoDB with up to about 1,000 listings. |

### 8.5 Maintainability and testability

| ID | Requirement |
|---|---|
| NFR-M1 | Monorepo with `client/` and `server/`. The server is layered as routes → controllers → services → models, with Zod schemas in `validators/`. |
| NFR-M2 | Environment config is validated with Zod at startup. The server refuses to start if config is invalid. |
| NFR-M3 | API integration tests (Vitest + Supertest + mongodb-memory-server) cover auth, the authorization matrix (section 4), the claim lifecycle, and the privacy checks in NFR-P5. They also check that `status`, `createdBy`, `role` and `claimant` in request bodies to register, listing create, listing edit and claim create are ignored (R-16). |
| NFR-M4 | A seed script creates an admin account and optional demo data so reviewers can test by hand. |
| NFR-M5 | The README covers setup, environment variables, scripts, the API reference, and test instructions. |

## 9. User stories and acceptance criteria

Acceptance criteria are written so they can be tested. Each "AC" should map to at least one API test or manual check.

### Epic 1: Accounts

**US-01 Register.** *As a student, I want to create an account so that I can report and claim items.*

- AC1: When I submit a valid name, email and password, my account is created with role `USER`, I am logged in (auth cookie set), and I am redirected to Browse.
- AC2: If the email already exists, I see "Email is already registered" (409).
- AC3: A weak password (under 8 characters, or missing a letter or a number) is rejected with a field-level error (400).
- AC4: If the request includes `"role": "ADMIN"`, the account is still created with role `USER`.
- AC5: The response body never includes the password hash or the token.
- AC6: When `ALLOWED_EMAIL_DOMAIN=college.edu` is set, `a@college.edu` and `a@COLLEGE.EDU` can register, and `a@gmail.com` or `a@evil-college.edu` get 400 with a field error on `email`.

**US-02 Log in and stay logged in.** *As a student, I want to log in and stay logged in across page reloads.*

- AC1: Correct credentials set an HTTP-only cookie and return my profile (id, name, email, role).
- AC2: A wrong email or a wrong password both return 401 with the same message. The server runs a bcrypt comparison in both cases (checked by a unit test on the login service, not by measuring timing).
- AC3: After a reload, `GET /api/auth/me` restores my session. Without a valid cookie it returns 401.
- AC4: More than 10 login attempts within 15 minutes from one IP return 429.

**US-03 Log out.** *As a student, I want to log out on a shared computer.*

- AC1: Logging out clears the cookie. After that, protected API calls return 401 and protected pages redirect to `/login`.

### Epic 2: Reporting

**US-04 Report a found item privately.** *As a finder, I want to post a found item without revealing the details that prove ownership, so that only the real owner can claim it.*

- AC1: A FOUND listing requires title, category, description, location, event date and private details. A missing or invalid field gives a field-level error.
- AC2: After creation the listing is `OPEN` and appears in Browse.
- AC3: The private details are absent from the creation response sent to other users, from browse and search results, from the public detail endpoint, and from admin listing responses. As the creator, I can see them on my owner view.
- AC4: An activity entry "Listing created" is recorded.
- AC5: `status`, `createdBy` or `creatorSuspended` in the request body are ignored. The listing is `OPEN`, belongs to me, and is not marked suspended.
- AC6: An admin who tries to create a listing gets 403.

**US-05 Report a lost item.** *As an owner, I want to post a lost item so that finders on campus know to look for it.*

- AC1: A LOST listing requires the same public fields and does not ask for private details.
- AC2: No one can submit a claim on a LOST listing (409, and the claim button is hidden).

**US-06 Manage my listings.** *As a listing creator, I want to see and manage everything I posted.*

- AC1: "My listings" shows all of my listings in every status, newest first, paginated. Removed listings show a "Removed by moderator" badge, and FOUND listings show their pending-claim count.
- AC2: I can edit an `OPEN` listing that has no claims. Editing a non-Open listing, or one with any claim (even withdrawn or rejected), returns 409.
- AC3: I can close an `OPEN` listing. Pending claims become `CANCELLED`, and the listing no longer appears in default Browse.
- AC3a: I can close a `CLAIMED` listing only by giving a reason. The listing becomes `CLOSED`, the approved claim stays `APPROVED`, and the claimant no longer sees the handover instructions or my contact details.
- AC4: I can mark my LOST listing `RECOVERED` while it is `OPEN`.
- AC5: Another user who tries to edit, close or recover my listing gets 404.

### Epic 3: Discovery

**US-07 Search and filter.** *As a student, I want to search and filter listings so I can quickly check whether my item has been found.*

- AC1: With no filters, Browse shows `OPEN` listings, newest first, 12 per page, with total count and page controls.
- AC2: `q=bott` matches a listing titled "Blue Water Bottle" (case-insensitive, partial match).
- AC3: Filters for type, category and status can be combined with each other and with `q`.
- AC4: Special characters in `q` (e.g., `.*(`) are treated as plain text and do not cause errors.
- AC5: `limit` above 50 is capped at 50. An invalid `page` returns 400.
- AC6: Non-admins never see `CLOSED` or `REMOVED` listings in Browse. Asking for `status=CLOSED` or `status=REMOVED` returns 400.
- AC6a: OPEN listings created by a suspended user do not appear in Browse.
- AC7: Signed-out requests to the listings API return 401.

**US-08 View item details.** *As a student, I want to see an item's details and what I can do with it.*

- AC1: The detail page shows title, type, category, description, location, event date, status and when it was reported. It does not show the reporter's name or email.
- AC2: The available action depends on the context (FR-27).
- AC3: An unknown or malformed listing ID shows the 404 page.

### Epic 4: Claims

**US-09 Submit a claim.** *As an owner, I want to claim a found item by describing details only the owner would know.*

- AC1: I can submit a claim on another user's `OPEN` FOUND listing. Identifying details are required (20–1000 characters).
- AC2: My claim starts as `PENDING` and appears in "My claims".
- AC3: Submitting a second claim on the same listing returns 409, even if my first claim was withdrawn or rejected.
- AC4: Claiming my own listing, a LOST listing, or a listing that is not `OPEN` is rejected.
- AC5: At no point am I shown the listing's private details.
- AC6: If the listing already has 10 `PENDING` claims, my claim is refused with 409.
- AC7: An admin who tries to submit a claim gets 403.
- AC8: `status` or `claimant` in the request body are ignored. The claim is `PENDING` and belongs to me.

**US-10 Review claims.** *As a finder, I want to compare each claim with my private details so I can tell who the real owner is.*

- AC1: On my FOUND listing I can see every claim, with identifying details and additional info, next to my private details.
- AC2: Claims on my listing are hidden from everyone except me and the claimant who made each one. Other users get 404.
- AC3: I can reject a `PENDING` claim with an optional note. It becomes `REJECTED` and the claimant sees the note.
- AC4: I can approve a `PENDING` claim by entering handover instructions. The claim becomes `APPROVED`, the listing becomes `CLAIMED`, and every other `PENDING` claim becomes `REJECTED` with a system note.
- AC5: If two approvals for different claims on one listing are sent at the same time, exactly one succeeds and the other gets 409. Afterwards the listing has exactly one `APPROVED` claim and no `PENDING` claims.
- AC6: Deciding on a claim that is not `PENDING` returns 409.
- AC7: If any step of the approval fails, nothing changes. The listing stays `OPEN` and every claim keeps its previous status.
- AC8: Approving a claim whose claimant has been suspended returns 409.
- AC9: "Claims to review" lists every `PENDING` claim across my FOUND listings, newest first.

**US-11 Get my item back.** *As an approved claimant, I want to know how and where to collect my item.*

- AC1: My approved claim shows the handover instructions and the finder's name and email.
- AC2: The finder sees my name and email on the approved claim.
- AC3: Rejected and other users never see either party's contact details.
- AC4: If the listing is later closed or removed, my claim still shows `APPROVED` and the listing's status, but no longer shows the handover instructions or the finder's contact details.

**US-12 Withdraw a claim.** *As a claimant, I want to withdraw a claim I made by mistake.*

- AC1: I can withdraw my own `PENDING` claim, and it becomes `WITHDRAWN`.
- AC2: Withdrawing a claim that is not `PENDING`, or someone else's claim, returns 409 or 404 respectively.

### Epic 5: Recovery and history

**US-13 Mark as recovered.** *As a finder, I want to confirm that the item was handed over so that the case is closed.*

- AC1: When my FOUND listing is `CLAIMED`, I can mark it `RECOVERED`.
- AC2: Marking it `RECOVERED` from any other status returns 409.
- AC3: The approved claimant sees the listing as Recovered in "My claims".

**US-14 Activity history.** *As a user, I want a history of what happened to my listings and claims.*

- AC1: "My activity" lists events I performed or took part in (e.g., the claimant sees "Your claim on 'Black backpack' was approved"), newest first, paginated.
- AC2: I never see activity entries for listings or claims I am not involved in.
- AC3: No activity entry contains private details or claim text.

### Epic 6: Administration

**US-15 Moderate listings.** *As an admin, I want to remove inappropriate listings.*

- AC1: The admin listings view shows all statuses, including `CLOSED` and `REMOVED`.
- AC2: Removing a listing requires a reason. The listing becomes `REMOVED`, its pending claims become `CANCELLED`, and it disappears from user Browse.
- AC3: The admin listing detail shows the creator's identity and each claim's status and claimant identity. No admin response contains `privateDetails`, `identifyingDetails`, `additionalInfo`, `handoverInstructions` or `rejectionNote`. An automated test checks this.
- AC4: A non-admin who calls any `/api/admin/*` endpoint gets 403.

**US-16 Audit activity.** *As an admin, I want to review platform activity.*

- AC1: The admin activity view lists all entries, paginated, newest first.

**US-17 Suspend a user.** *As an admin, I want to suspend an abusive account so that it can no longer use Retrivo.*

- AC1: I can suspend an `ACTIVE` USER with a required reason. Their status becomes `SUSPENDED` and an activity entry is logged.
- AC2: A suspended user who tries to log in gets 403 with code `ACCOUNT_SUSPENDED`. If they already have a session, their next API call gets the same error and the UI logs them out with a message. A USER who gets any other 403 (e.g., from an admin URL) stays logged in.
- AC3: Suspending myself returns 400. Suspending another admin returns 403. The self check runs first.
- AC4: I can reinstate a suspended user. They can log in again, and their OPEN listings reappear in Browse.

## 10. Scope

### In scope (MVP: Must)

- Registration, login, logout and session restore with JWT in HTTP-only cookies
- Optional campus email domain restriction (`ALLOWED_EMAIL_DOMAIN`)
- USER and ADMIN roles; admin created by seed script; admins are moderators only
- LOST and FOUND reporting; private details for FOUND items
- Browse with keyword search, type/category/status filters and pagination
- Listing detail; My listings; close a listing; mark Recovered
- Private claim submission, approve with handover instructions, reject with a note, "Claims to review" inbox
- Contact reveal between finder and approved claimant only
- Activity log with a "My activity" feed and an admin view
- Transactional claim approval and listing close or removal
- Admin view of all listings, listing removal, user list, user suspension and reinstatement, kept separate from verification data
- API integration tests for the core flows and the privacy checks
- README, `.env.example`, seed script

### Should (after the Musts are done, in this order)

FR-33 withdraw claim → FR-13 edit listing → FR-25 filters stored in URL → FR-23 sort → FR-43 listing timeline.

**Build order among the Musts (R-18):** admin user management (FR-56, FR-57, US-17) comes last and becomes a Should if time runs short. The "My activity" feed (FR-41) can drop to Should if behind schedule, but activity *logging* (FR-40) stays a Must. No Should or Could work starts until every Must passes its tests.

### Could

FR-24 event-date range filter, FR-54 admin stats, NFR-P6 field-level encryption (R-1).

### Explicit exclusions (out of scope for this assessment)

- Image or file uploads
- Email or push notifications, email verification, password reset (R-1)
- In-app chat or threaded messaging (R-1; handover uses A5)
- Linking a LOST listing to the FOUND listing that resolves it (R-12)
- Automated or AI matching between lost and found items, or automatic checking of claims
- Maps or geolocation; a *required* fixed list of campus locations (optional suggestions are configurable, A19)
- Real-time updates (WebSockets)
- SSO or campus identity provider integration; multi-campus or multi-tenant support
- Changing user roles, deleting users, admin claim decisions, appeals or disputes
- Automatic expiry or archiving of old listings
- Native mobile apps, PWA or offline support, i18n
- Analytics, reporting exports, production-grade observability

## 11. Open questions for review

1. ~~**Deployment:**~~ **Decided:** no deployment for now. The MVP runs locally, and the Vite dev server proxies `/api` to Express so the client and API share one origin (see KNOWN_LIMITATIONS L-11).
2. ~~**Campus email domain:**~~ **Decided (R-5):** FR-08 is a Must. Which domain to use is a configuration value, left empty for local review.
3. **Assessment deliverables (still open, W-7):** Beyond source code and these docs, what does the assessment expect (demo video, live URL, a specific README format)?
