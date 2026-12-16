# Retrivo: Product Requirements Document

Retrivo is a privacy-first lost-and-found platform for one campus, built as a MERN-stack intern assessment for Frigga Cloud in 48 hours. Every Must requirement below is implemented.

**Stack:** React + Vite, Tailwind CSS, React Router · Node.js, Express, MongoDB (local single-node replica set), Mongoose · JWT in HTTP-only cookies, bcrypt, Zod.

**Priorities:** **M** = Must (MVP), **S** = Should (if time allows), **C** = Could (only if everything else is done).

---

## 1. Problem

Students lose ID cards, phones, keys and bags all the time. Today they rely on WhatsApp groups, notice boards and the security desk, which have three problems:

1. **Hard to find.** Posts get buried, can't be searched and have no status.
2. **Unsafe verification.** Finders post full photos and descriptions, so anyone can copy the details and falsely claim the item.
3. **No record** of who claimed what or whether the item was handed over.

Retrivo gives the campus one searchable place. A finder publishes only a generic description and keeps the identifying details private. A claimant must describe those details on their own, and the finder compares the two before approving a handover.

## 2. Objectives

| # | Objective | Measure |
|---|---|---|
| O1 | Easy to report and find items | Reporting takes under 2 minutes; items are findable by search and filters |
| O2 | Verify ownership without exposing details | Private details are never in a public or listing response (tested) |
| O3 | Clear, auditable claim review | Every claim has a status; every state change is logged |
| O4 | Track recovery | Every listing shows Open, Claimed, Recovered or Closed |
| O5 | Complete, secure MVP in 48 hours | All Musts built, documented and covered by API tests |

## 3. Users

| Persona | Needs |
|---|---|
| **Owner** (lost something) | Find the item, prove ownership, know where to collect it |
| **Finder** (found something) | Post safely, filter out false claims, hand over to the right person |
| **Admin** (campus staff) | Remove bad listings, suspend abusive accounts, see activity, without seeing private verification data |

Owner and Finder are not roles: every registered user is a **USER** and can be either. The only other role is **ADMIN**. Admins are created by a seed script and are moderators only: they don't report or claim items (R-2).

## 4. Roles and permissions

| Capability | Signed out | USER | Listing creator | ADMIN |
|---|---|---|---|---|
| Browse and search | ❌ (A3) | ✅ | ✅ | ✅ all statuses |
| View public details | ❌ | Open, Claimed, Recovered | own, any status | ✅ any status |
| View **private details** | ❌ | ❌ | ✅ own FOUND listings | ❌ (A9) |
| Create a listing | ❌ | ✅ | n/a | ❌ (R-2) |
| Edit a listing | ❌ | ❌ | while Open and no claim exists (R-4) | ❌ |
| Close a listing | ❌ | ❌ | while Open or Claimed (R-3) | ❌ |
| Submit a claim | ❌ | others' Open FOUND listings | ❌ | ❌ (R-2) |
| Read claim text | ❌ | own claims | claims on own listings | ❌ (A9) |
| See handover instructions | ❌ | own approved claim, while Claimed or Recovered | own listing | ❌ |
| See other people's identities | ❌ | finder and approved claimant see each other (A5) | same | ✅ in admin views |
| Approve or reject a claim | ❌ | ❌ | ✅ | ❌ |
| Mark Recovered | ❌ | ❌ | ✅ | ❌ |
| Remove a listing | ❌ | ❌ | ❌ | ✅ |
| Suspend or reinstate a user | ❌ | ❌ | ❌ | ✅ USER accounts only |
| Activity history | ❌ | own | own | all |

## 5. Assumptions

The brief left these points open. Each line is the decision the MVP follows.

| # | Question | Decision |
|---|---|---|
| A1 | LOST vs FOUND | Separate workflows. A LOST listing is a notice and **can't be claimed** (409). Only FOUND listings accept claims. If a finder recognises a lost item, they post a FOUND listing and the owner claims that. |
| A2 | What is "private identifying information"? | A required **private details** field on FOUND listings (e.g. "cat sticker on the back, crack top-left"). Only the creator sees it. The claimant writes their own description, and the finder compares them by hand. |
| A3 | Can signed-out visitors browse? | **No.** Listings describe students' belongings and locations, so they stay behind login. `/` opens the login page. |
| A4 | Is the reporter shown? | **No.** Listings say "Reported by a Retrivo user". |
| A5 | How are items handed over? | On approval the finder writes **handover instructions**. The finder and the approved claimant then see each other's name and email. No chat. |
| A6 | Who marks Recovered? | The listing creator. |
| A7 | Approving one claim | One **MongoDB transaction**: listing `OPEN → CLAIMED`, claim `PENDING → APPROVED`, every other pending claim → `REJECTED` ("Another claim was approved"). Each step is a conditional update; if one matches nothing, or another transaction wrote the listing first, everything rolls back and the request gets 409. The listing write acts as a lock, so only one of two simultaneous approvals can commit. Closing or removing a listing cancels pending claims the same way. |
| A8 | Claim twice? | **No.** One claim per user per listing, ever (unique index). Withdrawn or rejected claims can't be resubmitted. |
| A9 | What can admins see? | Statuses of every listing and claim, and the names and emails of the people involved. **Never** private details, claim text, handover instructions or rejection notes. Enforced by admin serializers that leave those fields out, not just by the UI. Admins can't decide claims. |
| A10 | How are admins created? | Only by `npm run seed:admin`. Registration always creates USERs. |
| A11 | Campus email only? | Set by `ALLOWED_EMAIL_DOMAIN` (R-5). Empty locally so reviewers can use any email. Emails are not verified (R-1). |
| A12 | Images? | **No.** Photos often show exactly the details we keep private. |
| A13 | Search method | Case-insensitive partial match on title, description and location; input regex-escaped, max 100 characters. Works on partial words, which `$text` doesn't. |
| A14 | Pagination | `page` and `limit`: 12 by default, 50 max; response includes `total` and `totalPages`. |
| A15 | Activity history | An append-only log of listing and claim events. Users see events they took part in; admins see all. Never contains private details or claim text. |
| A16 | Edit or delete listings? | Edit only while Open and before any claim exists (R-4). Never hard-deleted: the creator **closes** (while Open, or Claimed with a reason, R-3), an admin **removes**. |
| A17 | Session length | JWT expires after 1 day; no refresh token. |
| A18 | Date lost or found | Required, not in the future, within the last 365 days. |
| A19 | Campus locations | Free text. `server/src/config/referenceData.js` holds the categories and an optional list of location suggestions, which ships empty. Served by `GET /api/reference`. |
| A20 | Response format | Success `{ data }`; errors `{ error: { code, message, details? } }`. |
| A21 | Account field limits | Name 2–60 characters, email ≤ 254, password ≤ 72 bytes (bcrypt's limit). The domain must match exactly. Login and register have separate per-IP rate limits; only failed logins count. |
| A22 | Listing API details | The listings prompt asked for `/api/items`, a DELETE route, images and hashed answers. Where these conflicted with this PRD, the PRD won: `/api/listings`, no hard delete, no images, `eventDate`. Private details are **access-controlled plaintext**, because the finder has to read them (see ARCHITECTURE.md). Added from the prompt: a `location` filter and `GET /api/listings/:id/private`. |
| A23 | Search details | Kept the PRD's names (`/api/listings`, `from`/`to`, `total`/`totalPages`). Added from the prompt: `hasNextPage`/`hasPreviousPage`, debounced inputs, measured indexes, and the date filter (FR-24). |
| A24 | Claim API details | Kept the PRD's design: claims under `/api/listings/:id/claims`, `POST /api/claims/:id/approve`, `/reject` and `/withdraw`, five statuses, one claim per user ever. Added: `GET /api/claims/:id` and `decidedBy`. Claiming your own listing is 403. The listing keeps `claimCount` and `pendingClaimCount`, so each rule is one conditional update. Pending claims show no claimant identity, even to the finder. |

### 5.1 Decisions from the Code0 design review (2026-12-15)

The developer accepted these changes after the Code0 review described in [CODE0_USAGE.md](./CODE0_USAGE.md).

| # | Decision |
|---|---|
| R-1 | This PRD is the source of truth. Messaging and email verification are **dropped**; field encryption is a **Could**. |
| R-2 | Admins can't create listings or submit claims (403). |
| R-3 | The creator can close a **Claimed** listing with a required reason (failed handover). The approved claim stays Approved. |
| R-4 | A listing can be edited only while Open **and with no claims of any status**, so a finder can't rewrite private details after reading claims. |
| R-5 | `ALLOWED_EMAIL_DOMAIN` is a Must. Claims are rate-limited per IP, and a listing accepts at most **10 pending claims**. |
| R-6 | "Claims to review" is a Must; FOUND cards show a pending-claim count. |
| R-7 | Creators see their Removed listings with a badge. A claimant always sees a minimal summary of the listing they claimed. |
| R-8 | The client acts on the error **code**, not the HTTP status. A plain 403 never logs the user out. |
| R-9 | Claiming a LOST listing is 409. Non-admins asking for `CLOSED` or `REMOVED` get 400. Suspension checks "self" (400) before "target is admin" (403). |
| R-10 | Handover instructions and contacts show only while the listing is Claimed or Recovered. |
| R-11 | Suspended users' Open listings are hidden from Browse; their pending claims can't be approved (409). |
| R-12 | LOST and FOUND listings for the same item aren't linked (a known limitation). |
| R-13 | Suspend and reinstate entries are visible to admins, with the target user as participant. |
| R-14 | Login always runs a bcrypt comparison (a dummy hash for unknown emails), so timing doesn't reveal registered emails. |
| R-15 | No GET changes state. Mutations from a foreign `Origin` get 403. |
| R-16 | Tests confirm `status`, `createdBy`, `role` and `claimant` in request bodies are ignored. |
| R-17 | `trust proxy` is off unless `TRUST_PROXY` is set. The admin seed validates its password, needs `--force` to overwrite, and never prints the password. |
| R-18 | Build order: admin user management last among the Musts. Shoulds and Coulds only after all Musts pass. |

## 6. Domain model

- **User:** name, email (unique, lowercase), passwordHash (never returned), role (`USER` / `ADMIN`), status (`ACTIVE` / `SUSPENDED`), suspendedReason.
- **Listing:** type (`LOST` / `FOUND`), title, description, category, location, eventDate, privateDetails (FOUND only, hidden by default), status, createdBy, creatorSuspended, close/remove reasons.
- **Claim:** listing, claimant, identifyingDetails, additionalInfo, status, handoverInstructions, rejectionNote, decidedAt. Unique on (listing, claimant).
- **ActivityLog:** action, actor, listing, claim, participants, safe metadata, createdAt.

**Categories:** Electronics, ID & Cards, Keys, Wallets & Purses, Bags, Clothing, Books & Stationery, Accessories, Water Bottles, Other.

### Listing statuses

```mermaid
stateDiagram-v2
  [*] --> OPEN: created
  OPEN --> CLAIMED: creator approves a claim (FOUND)
  CLAIMED --> RECOVERED: creator confirms handover
  OPEN --> RECOVERED: creator marks recovered (LOST)
  OPEN --> CLOSED: creator closes
  CLAIMED --> CLOSED: failed handover (reason required)
  OPEN --> REMOVED: admin
  CLAIMED --> REMOVED: admin
  RECOVERED --> REMOVED: admin
  CLOSED --> REMOVED: admin
```

### Claim statuses

`PENDING` → `APPROVED`, `REJECTED` (by the finder, or automatically when another claim is approved), `WITHDRAWN` (by the claimant) or `CANCELLED` (listing closed or removed). Every status except `PENDING` is final.

## 7. Functional requirements

### 7.1 Accounts

| ID | Requirement | P |
|---|---|---|
| FR-01 | Register with name, email and password (8+ characters, a letter and a number). Email unique, stored lowercase. | M |
| FR-02 | Log in; the server sets an HTTP-only, SameSite cookie with a signed JWT (`Secure` in production). | M |
| FR-03 | Log out clears the cookie. | M |
| FR-04 | `GET /api/auth/me` restores the session on page reload. | M |
| FR-05 | One generic login error for wrong email or password; a bcrypt comparison always runs (R-14). | M |
| FR-06 | Registration always creates a `USER`; any `role` field is ignored. | M |
| FR-07 | Admins are created only by the seed script. | M |
| FR-08 | If `ALLOWED_EMAIL_DOMAIN` is set, only that exact domain can register. | M |
| FR-09 | A suspended user can't log in (403 `ACCOUNT_SUSPENDED`), and an existing session stops on its next request. | M |

### 7.2 Listings

| ID | Requirement | P |
|---|---|---|
| FR-10 | A USER reports a LOST or FOUND item: title (3–100), category, description (10–1000), location (2–120), event date (A18). Admins get 403. | M |
| FR-11 | FOUND listings require private details (10–1000). The form explains what is public and what is private. | M |
| FR-12 | Private details are returned only to the creator, through creator-only endpoints. Never in lists, search, public detail or admin responses. | M |
| FR-13 | The creator can edit while Open and before any claim exists; otherwise 409 (R-4). | S |
| FR-14 | The creator can close an Open listing (reason optional) or a Claimed one (reason required). Pending claims are cancelled in the same transaction. | M |
| FR-15 | The creator of a LOST listing can mark it Recovered while Open. | M |
| FR-16 | The creator of a FOUND listing can mark it Recovered while Claimed. | M |
| FR-17 | "My listings" shows all own listings in every status, with a Removed badge and pending-claim counts. | M |

### 7.3 Discovery

| ID | Requirement | P |
|---|---|---|
| FR-20 | Paginated Browse grid, 12 per page, newest first. | M |
| FR-21 | Keyword search across title, description and location; case-insensitive, partial, regex-escaped. | M |
| FR-22 | Filter by type, category and status. Non-admins may use Open, Claimed or Recovered only (others 400); default Open. Suspended users' Open listings are hidden (R-11). | M |
| FR-23 | Sort newest or oldest. | S |
| FR-24 | Filter by event-date range (`from`, `to`). | C |
| FR-25 | Filters, search and page live in the URL. | S |
| FR-26 | The detail page shows public fields, status and report date; not the reporter (A4). | M |
| FR-27 | The detail page shows the right action: "Claim this item", the user's claim status, or owner controls. | M |

### 7.4 Claims

| ID | Requirement | P |
|---|---|---|
| FR-30 | A USER claims someone else's Open FOUND listing with identifying details (20–1000) and optional additional info (≤ 500). Admins 403. At most 10 pending claims per listing (409). | M |
| FR-31 | One claim per user per listing, enforced by the database. | M |
| FR-32 | "My claims" shows each claim's status, decision note and a listing summary that stays visible even if the listing is closed or removed. | M |
| FR-33 | The claimant can withdraw a pending claim. | S |
| FR-34 | The creator sees all claims on their listing, each next to the private details. | M |
| FR-35 | The creator can reject a pending claim with an optional note the claimant sees. | M |
| FR-36 | The creator can approve a pending claim with handover instructions (10–500). One transaction (A7): listing Claimed, claim Approved, others Rejected. Of two simultaneous approvals exactly one succeeds. A suspended claimant can't be approved (409). | M |
| FR-37 | While the listing is Claimed or Recovered, the approved claimant sees the handover instructions and the finder's contact, and the finder sees the claimant's. No one else does. | M |
| FR-38 | "Claims to review" lists pending claims across the user's FOUND listings. | M |
| FR-39 | Claim text is visible only to the claimant and the listing creator. | M |

### 7.5 Activity

| ID | Requirement | P |
|---|---|---|
| FR-40 | Every listing, claim and suspension event is logged inside the same transaction as the change. | M |
| FR-41 | "My activity": a paginated feed of entries the user did or took part in. | M |
| FR-42 | Entries hold only safe summaries, never private details or claim text. | M |
| FR-43 | The creator sees a timeline of the listing on its detail page. | S |

### 7.6 Administration

| ID | Requirement | P |
|---|---|---|
| FR-50 | Admins see all listings in every status, with the same search and filters. | M |
| FR-51 | Admins remove a listing with a required reason; pending claims are cancelled in the same transaction. | M |
| FR-52 | Admins see the platform-wide activity log. | M |
| FR-53 | Admin endpoints return 403 to non-admins; the admin UI is hidden from them. | M |
| FR-54 | Admin overview counts of listings and claims by status. | C |
| FR-55 | Admin listing detail shows public fields, creator and claimant names and emails, and claim statuses, but never private details, claim text, handover instructions or notes (A9). | M |
| FR-56 | Admins list and search users (name, email, role, status, join date). | M |
| FR-57 | Admins suspend a USER with a reason and reinstate them. Self → 400, another admin → 403. Both are logged. The user's listings and claims keep their statuses. | M |

### 7.7 Interface

| ID | Requirement | P |
|---|---|---|
| FR-60 | Protected pages redirect to `/login` and return there after login. | M |
| FR-61 | Every data view has loading, empty and error states. | M |
| FR-62 | Forms validate on the client (same rules as the server) and show the server's field errors. | M |
| FR-63 | Consistent status badges everywhere. | M |
| FR-64 | A 404 page for unknown routes and listings the user can't see. | M |
| FR-65 | The client reacts to error codes: `UNAUTHORIZED` and `ACCOUNT_SUSPENDED` end the session; other 403s don't (R-8). | M |

## 8. Non-functional requirements

### 8.1 Security

| ID | Requirement |
|---|---|
| NFR-S1 | bcrypt, cost 12. Password hashes are never serialized. |
| NFR-S2 | HS256 JWT with a `JWT_SECRET` of 32+ characters, 1-day expiry. Cookie `httpOnly`, `SameSite=Lax`, `Secure` in production. The token is never in a response body or `localStorage`. |
| NFR-S3 | Every body, query and URL parameter is validated with Zod; unknown keys stripped; ObjectIds checked. |
| NFR-S4 | Authorization and ownership are checked on the server for every protected endpoint. |
| NFR-S5 | Resources the user may not see return 404, not 403. Admin-only routes return 403. |
| NFR-S6 | `helmet`, CORS for `CLIENT_ORIGIN` only, 10 kB body limit. |
| NFR-S7 | Rate limits per IP: 10 failed logins and 10 registrations per 15 minutes. Claims: 20/hour per user, 30/hour per IP. |
| NFR-S8 | NoSQL injection blocked: Zod types, Mongoose `strictQuery`, escaped search input. |
| NFR-S9 | Secrets only in a git-ignored `.env`; `.env.example` documents every variable. |
| NFR-S10 | No stack traces or internal messages in production errors. |
| NFR-S11 | No GET changes state. Mutations with a foreign `Origin` get 403 `BAD_ORIGIN`. |
| NFR-S12 | `trust proxy` off unless `TRUST_PROXY` is set. |
| NFR-S13 | The admin seed validates its input, needs `--force` to overwrite, and never prints the password. |

### 8.2 Privacy

| ID | Requirement |
|---|---|
| NFR-P1 | `privateDetails` is `select: false` and read only by creator-scoped service functions. |
| NFR-P2 | Every response goes through an allowlist serializer; raw documents are never returned. |
| NFR-P3 | Identities are shown only as A4 and A5 allow. |
| NFR-P4 | Logs never contain passwords, tokens, private details or claim text. |
| NFR-P5 | Tests check that private details and claim text are absent from listing, search, admin and activity responses. |
| NFR-P6 | *(Could)* AES-256-GCM encryption of private fields. **Not built**; the fields are plaintext at rest. |

### 8.3 Data integrity

| ID | Requirement |
|---|---|
| NFR-D1 | Status changes are conditional updates. Changes to several documents run in one transaction; a stale or conflicting change gets 409. Needs a replica set: the server refuses to start without one. |
| NFR-D2 | Unique indexes on `User.email` and `Claim (listing, claimant)`. |
| NFR-D3 | Indexes for Browse, claims by listing and claimant, and activity by participant. |
| NFR-D4 | One error format with correct HTTP status codes. |
| NFR-D5 | Listings and claims are never hard-deleted. |

### 8.4 Usability

| ID | Requirement |
|---|---|
| NFR-U1 | Responsive from 360 px wide. |
| NFR-U2 | Semantic HTML, labelled controls, visible focus, keyboard support; status never shown by colour alone. |
| NFR-U3 | Lists are paginated, max 50 per page. |
| NFR-U4 | Target (not measured): list and search under 500 ms p95 with about 1,000 listings. |

### 8.5 Maintainability

| ID | Requirement |
|---|---|
| NFR-M1 | Monorepo (`client/`, `server/`); server layered routes → controllers → services → models, Zod schemas in `validators/`. |
| NFR-M2 | Environment config validated at startup; invalid config stops the server. |
| NFR-M3 | API tests (Vitest, Supertest, mongodb-memory-server) cover auth, the permission matrix, the claim lifecycle, privacy and ignored body fields. |
| NFR-M4 | Seed scripts for an admin and demo data. |
| NFR-M5 | README covers setup, environment, scripts, API and tests. |

## 9. User stories and acceptance criteria

**US-01 Register.** AC1 valid input creates a USER, logs in and opens Browse. AC2 existing email → 409. AC3 weak password → 400. AC4 `"role": "ADMIN"` is ignored. AC5 no hash or token in the response. AC6 with a domain set, only that exact domain registers.

**US-02 Log in.** AC1 sets the cookie and returns the profile. AC2 wrong email or password → the same 401. AC3 `/auth/me` restores the session; 401 without a cookie. AC4 more than 10 failed attempts in 15 minutes → 429.

**US-03 Log out.** AC1 clears the cookie; protected calls then get 401.

**US-04 Report a found item.** AC1 all fields required, with field errors. AC2 the listing is Open and appears in Browse. AC3 private details appear only in the creator's view. AC4 "Listing created" is logged. AC5 `status`, `createdBy` and `creatorSuspended` in the body are ignored. AC6 admins get 403.

**US-05 Report a lost item.** AC1 no private details asked. AC2 nobody can claim it (409; no button).

**US-06 Manage my listings.** AC1 My listings shows every status, with badges and pending counts. AC2 edit only while Open with no claims, otherwise 409. AC3 closing cancels pending claims. AC3a closing a Claimed listing needs a reason; the claim stays Approved and the handover details disappear. AC4 LOST listings can be marked Recovered. AC5 other users get 404.

**US-07 Search and filter.** AC1 default: Open, newest, 12 per page. AC2 `q=bott` finds "Blue Water Bottle". AC3 filters combine with each other and with `q`. AC4 special characters are plain text. AC5 `limit` capped at 50; a bad `page` → 400. AC6 `CLOSED`/`REMOVED` → 400 for non-admins. AC6a suspended users' listings hidden. AC7 signed out → 401.

**US-08 View details.** AC1 shows public fields, not the reporter. AC2 the action depends on context. AC3 unknown or malformed id → 404 page.

**US-09 Submit a claim.** AC1 Open FOUND listings of others only; identifying details 20–1000. AC2 starts Pending and shows in My claims. AC3 a second claim → 409, even after withdrawal or rejection. AC4 own, LOST or non-Open listing → refused. AC5 the claimant never sees the private details. AC6 10 pending claims → 409. AC7 admins → 403. AC8 `status` and `claimant` in the body are ignored.

**US-10 Review claims.** AC1 every claim next to the private details. AC2 others get 404. AC3 reject with an optional note. AC4 approve with handover instructions; the others are rejected. AC5 two simultaneous approvals: exactly one succeeds. AC6 deciding a non-pending claim → 409. AC7 a failed step changes nothing. AC8 a suspended claimant can't be approved. AC9 "Claims to review" lists all pending claims.

**US-11 Get my item back.** AC1 the approved claimant sees instructions and the finder's contact. AC2 the finder sees the claimant's contact. AC3 nobody else sees either. AC4 after close or removal, the claim stays Approved but the details are hidden.

**US-12 Withdraw.** AC1 own pending claim → Withdrawn. AC2 not pending → 409; someone else's → 404.

**US-13 Mark recovered.** AC1 a Claimed FOUND listing can be marked Recovered. AC2 any other status → 409. AC3 the claimant sees Recovered.

**US-14 Activity.** AC1 My activity lists the user's events, newest first. AC2 never other people's events. AC3 no private details or claim text.

**US-15 Moderate listings.** AC1 admins see all statuses. AC2 removal needs a reason and cancels pending claims. AC3 no admin response contains private fields (tested). AC4 non-admins get 403 on `/api/admin/*`.

**US-16 Audit activity.** AC1 admins see all entries, newest first.

**US-17 Suspend a user.** AC1 suspend an active USER with a reason; logged. AC2 login and existing sessions get `ACCOUNT_SUSPENDED`; other 403s don't log users out. AC3 self → 400, another admin → 403. AC4 reinstating restores login and Browse visibility.

## 10. Scope

**In (Must):** accounts with cookie sessions and an optional campus domain; USER and ADMIN roles; LOST and FOUND reporting with private details; Browse with search, filters and paging; private claims with atomic approval, rejection and a review inbox; contact reveal only to the matched pair; activity feeds; admin moderation kept apart from verification data; API tests; README, `.env.example` and seed scripts.

**Should (built):** withdraw claim, edit listing, filters in the URL, sort, listing timeline.

**Could:** date-range filter and admin overview counts (both built); field encryption (not built).

**Out of scope:** images; email or push notifications, email verification, password reset; chat; linking LOST and FOUND listings; automatic matching; maps; real-time updates; SSO or multiple campuses; role changes, account deletion, disputes; auto-expiry of listings; mobile apps, offline support, translations; analytics.

## 11. Open questions

- **Deployment:** decided not to deploy. The app runs locally, with Vite proxying `/api` to Express so both share one origin.
- **Deliverables:** whether the assessment expects anything beyond the code and these docs (a demo video or live URL) is still open.
