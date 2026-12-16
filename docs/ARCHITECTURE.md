# Retrivo: Architecture

Status: describes the code as built on 2026-12-16: scaffold, authentication, reference data, listings, search and discovery, claims, activity feeds and admin moderation. Collections and indexes are in [DATABASE.md](./DATABASE.md). Requirement IDs refer to [PRD.md](./PRD.md); request and response details for every endpoint are in [API_DOCUMENTATION.md](./API_DOCUMENTATION.md).

---

## 1. Overview

```
Browser ──► Vite dev server (localhost:5173) ──/api proxy──► Express API (localhost:5000) ──► MongoDB (local replica set rs0)
            serves the React app                              routes → controllers → services → models
```

- **One origin.** The browser only talks to `localhost:5173`; Vite forwards `/api` to Express. Because the app and API share an origin, the session cookie can be `SameSite=Lax` and no cross-site cookie settings are needed (KNOWN_LIMITATIONS L-11). There is no deployment in the current scope.
- **Monorepo** with npm workspaces: `client/` and `server/`, plus shared lint and format config at the root.
- **Plain JavaScript, ES modules** everywhere.

## 2. Server

### 2.1 Layers

| Layer | Folder | Responsibility | Example |
|---|---|---|---|
| Routes | `src/routes/` | URL + method → middleware chain → controller | `auth.routes.js`, `listing.routes.js`, `claim.routes.js`, `activity.routes.js`, `admin.routes.js` |
| Middleware | `src/middleware/` | Cross-cutting checks: auth, validation, origin, rate limits, errors | `auth.js`, `validate.js` |
| Validators | `src/validators/` | Zod schemas for request bodies and query strings | `auth.schemas.js`, `listing.schemas.js`, `claim.schemas.js` |
| Controllers | `src/controllers/` | Read validated input, call a service, set cookies, send `{ data }` | `auth.controller.js` |
| Services | `src/services/` | Business rules and all database access; no `req`/`res` | `auth.service.js`, `listing.service.js`, `claim.service.js`, `activity.service.js`, `admin.service.js`, `demoSeed.service.js` |
| Models | `src/models/` | Mongoose schemas and indexes | `User.js`, `Listing.js`, `Claim.js`, `ActivityLog.js` |
| Serializers | `src/serializers/` | Explicit allowlists of fields that may leave the API | `user.serializer.js`, `listing.serializer.js`, `claim.serializer.js`, `activity.serializer.js`, `admin.serializer.js` |
| Config | `src/config/` | Environment validation; reference data | `env.js`, `referenceData.js` |
| DB | `src/db/` | Connection, replica-set check, `withTransaction` | `transaction.js` |
| Utils | `src/utils/` | `AppError`, auth cookie and JWT helpers, ObjectId check | `authCookie.js`, `objectId.js` |

`src/app.js` builds the Express app from a config object without connecting to the database, so tests drive it with Supertest. `src/server.js` validates the environment, connects to MongoDB, and starts listening.

### 2.2 Request pipeline

Order in `createApp` (each request passes through these in turn):

1. `helmet()`: security headers. `x-powered-by` disabled.
2. `cors({ origin: CLIENT_ORIGIN, credentials: true })`: an allowlist of exactly one origin.
3. `express.json({ limit: '10kb' })`, then `cookie-parser`.
4. `morgan` request logging (method, URL, status, time only; never bodies or cookies; off in tests).
5. **Origin check** on `/api`: POST/PUT/PATCH/DELETE with an `Origin` header other than `CLIENT_ORIGIN` → 403 `BAD_ORIGIN`.
6. Routers: `/api/health`, `/api/reference`, `/api/auth`, `/api/listings`, `/api/claims`, `/api/activity`, `/api/notifications` and `/api/admin`. The listing, claim, activity and notification routers put `requireAuth` on every route; the admin router puts `requireAuth` and `requireRole(ADMIN)` on every route. The full endpoint list is in §2.7.
7. `/api` 404 handler, then the **central error handler**.

Express 5 forwards rejected promises from async handlers to the error handler, so controllers have no `try/catch`.

### 2.3 Response format

- Success: `{ "data": ... }`. `204 No Content` (logout) has no body.
- Error: `{ "error": { "code", "message", "details"? } }`. Validation errors put per-field messages in `details.fields`.
- Expected errors are `AppError`s with a status and a stable `code`. Malformed JSON → 400, oversized body → 413. Other client errors that Express or its body parser marks as safe to show (`err.expose` with a 4xx status, e.g. an unsupported charset → 415) keep their status. A database outage (the driver's `MongoServerSelectionError`, `MongoNetworkError`, `MongoNotConnectedError` or `MongoTopologyClosedError`) → 503 `SERVICE_UNAVAILABLE` with a fixed message, never the driver's text (which names hosts and ports), logged as one line. Anything else → 500 `INTERNAL_ERROR`, with a generic message in production (NFR-S10).
- `GET /api/health` answers 503 `DATABASE_UNAVAILABLE` while Mongoose isn't connected, instead of a 200 that says "disconnected" (Code0 finding AR-2).
- The client branches on `code`, not just the status (FR-65).
- If an error happens after the response has started (`res.headersSent`), the handler passes it on to Express, which closes the connection, instead of trying to write a second response (Code0 AR-8).

### 2.4 Configuration

`src/config/env.js` validates `process.env` with Zod at startup and exits with one message listing every problem. Values are normalized (e.g. `ALLOWED_EMAIL_DOMAIN` lowercased and stripped of a leading `@`), and `JWT_EXPIRES_IN` is converted once into `JWT_EXPIRES_MS` so the token and cookie lifetimes always match. All variables are documented in `server/.env.example`.

### 2.5 Database

- **MongoDB as a single-node replica set** locally. Listing and claim changes use transactions (§5.4), which MongoDB only allows on a replica set. `connectDB` runs `hello` after connecting and refuses to start against a standalone server (`assertReplicaSet`).
- `strictQuery` is on: filter keys that aren't in the schema are dropped (NFR-S8).
- **Startup:** connect, check for a replica set, then `ensureIndexes()` builds every model's indexes and refuses to start if one fails, so the unique indexes the claim and registration rules rely on always exist (Code0 CL-1). Only then does the server listen.
- **Shutdown** (SIGINT/SIGTERM): stop accepting connections, wait for `server.close()` so requests in progress finish, then disconnect from MongoDB. A second signal while that runs is ignored (Code0 AR-10).
- **User** (implemented): `name`, `email` (trimmed, lowercase, unique index), `passwordHash` (`select: false`), `role` (`USER` | `ADMIN`), `status` (`ACTIVE` | `SUSPENDED`), `suspendedReason`, timestamps.
- **Listing**, **Claim** and **ActivityLog**: fields, visibility and indexes in [DATABASE.md](./DATABASE.md).

### 2.6 Reference data

`src/config/referenceData.js` holds the 10 item categories (PRD §6) and an optional list of campus location suggestions, which ships **empty** so no institution's places are invented. `GET /api/reference` serves both. Location remains free text. There are no CRUD endpoints for reference data: edit the file and restart.

### 2.7 Endpoint map

"Signed in" means `requireAuth`: a valid cookie for an existing, non-suspended account, reloaded on every request. Ownership and claim-party checks happen in the service, and answer 404 so outsiders can't tell whether a resource exists.

| Router | Endpoint | Who may call it |
|---|---|---|
| health | `GET /api/health` | Anyone |
| reference | `GET /api/reference` | Anyone |
| auth | `POST /api/auth/register`, `POST /api/auth/login` | Anyone (rate-limited per IP) |
| auth | `POST /api/auth/logout` | Anyone |
| auth | `GET /api/auth/me` | Signed in |
| listings | `GET /api/listings`, `GET /api/listings/mine`, `GET /api/listings/:id` | Signed in |
| listings | `POST /api/listings` | Signed-in USER (admins 403) |
| listings | `GET /api/listings/:id/private`, `PATCH /api/listings/:id`, `POST /api/listings/:id/close`, `POST /api/listings/:id/recover`, `GET /api/listings/:id/activity`, `GET /api/listings/:id/claims` | The listing's creator |
| listings | `POST /api/listings/:id/claims` | Signed-in USER, not the creator |
| claims | `GET /api/claims/mine`, `GET /api/claims/to-review` | Signed in (own data only) |
| claims | `GET /api/claims/:id` | The claimant or the listing's creator |
| claims | `POST /api/claims/:id/approve`, `POST /api/claims/:id/reject` | The listing's creator |
| claims | `POST /api/claims/:id/withdraw` | The claimant |
| activity | `GET /api/activity/mine` | Signed in (entries where the user is actor or participant) |
| notifications | `GET /api/notifications`, `POST /api/notifications/:section/seen` | Signed in (counts only, for the sections of the caller's role; any other section is 404) |
| admin | `GET /api/admin/overview`, `GET /api/admin/listings`, `GET /api/admin/listings/:id`, `POST /api/admin/listings/:id/remove`, `GET /api/admin/activity`, `GET /api/admin/users`, `POST /api/admin/users/:id/suspend`, `POST /api/admin/users/:id/reinstate` | ADMIN |

## 3. Authentication and authorization

### 3.1 Session model

- **Stateless JWT in an HTTP-only cookie** named `retrivo_session`.
- Token: HS256, signed with `JWT_SECRET` (≥ 32 chars), `sub` = user id, `exp` from `JWT_EXPIRES_IN` (default `1d`). It contains **no role or status**.
- Verification pins `algorithms: ['HS256']`, which rejects `alg: none` and algorithm-confusion tokens.
- The token is only ever sent in `Set-Cookie`. It never appears in a response body, and the client never stores it (no `localStorage`).

| Cookie flag | Value | Why |
|---|---|---|
| `HttpOnly` | yes | Page scripts can't read it, so an XSS bug can't steal the session. |
| `SameSite` | `Lax` | Not sent on cross-site POST/PATCH/DELETE: the main CSRF defence. |
| `Secure` | in production | Only sent over HTTPS once deployed. Off locally, which uses plain HTTP. |
| `Path` | `/` | Sent to every `/api` route. |
| `Max-Age` | = token lifetime | Cookie and token expire together. |

Logout clears the cookie with the same flags (browsers ignore a clear with different ones). The token isn't revoked server-side (L-09).

### 3.2 Middleware

- **`requireAuth`** (`createRequireAuth(config)`): reads the cookie → verifies the JWT → checks `sub` is an ObjectId → **loads the user from MongoDB on every request** → attaches `req.user`.
  - No cookie, bad signature, expired, unknown user → 401 `UNAUTHORIZED` (bad cookies are also cleared). An expired token gets a "session has expired" message.
  - `SUSPENDED` user → 403 `ACCOUNT_SUSPENDED` and the cookie is cleared. Because the user is reloaded each time, suspension and role changes apply on the next request, not when the token expires (FR-09; cost noted in L-12b).
- **`requireRole(...roles)`**: after `requireAuth`; other roles get 403 `FORBIDDEN`. The role comes from the database, never from the token or the request.

### 3.3 Registration and login rules

- Request bodies are parsed by Zod and **replaced** with the parsed result, so unknown keys (`role`, `status`, ...) never reach a service. The service also hard-codes `role: 'USER'` (FR-06): two independent guards.
- Email: trimmed, lowercased, valid format, ≤ 254 chars. Uniqueness is checked first for a clear 409 `EMAIL_TAKEN`, and the unique index catches simultaneous registrations.
- Password: ≥ 8 characters, at least one letter and one number, **≤ 72 bytes** (bcrypt ignores anything after 72 bytes, so longer passwords are rejected rather than silently truncated). Hashed with bcrypt, cost 12.
- `ALLOWED_EMAIL_DOMAIN`, when set, must match the email's domain **exactly** (`a@sub.college.edu` and `a@evil-college.edu` are rejected). When unset, any domain can register.
- Login: one generic 401 "Invalid email or password" for both unknown email and wrong password. When the email is unknown the server still runs `bcrypt.compare` against a dummy cost-12 hash, so timing doesn't reveal which emails exist (R-14). A suspended account is only reported after the correct password.
- Rate limits (NFR-S7), in memory (L-10), with separate counters per IP: login allows 10 *failed* attempts per 15 minutes (`skipSuccessfulRequests`), register 10 attempts per 15 minutes. Creating listings is limited per **user** (not IP): 20 successful creations per hour.
- `JWT_SECRET` must be at least 32 characters and can't be the example value once published in `.env.example`; the example now ships it empty, so a copied file refuses to start.

### 3.4 CSRF and CORS

- `SameSite=Lax` keeps the cookie off cross-site state-changing requests.
- All mutations are POST/PATCH/DELETE; no GET changes state.
- The origin check rejects mutations whose `Origin` is present and isn't `CLIENT_ORIGIN` (403 `BAD_ORIGIN`). Requests without an `Origin` header (curl, tests) are allowed: browsers always send `Origin` on cross-origin POSTs, so a forged browser request can't omit it.
- CORS allows exactly `CLIENT_ORIGIN` with credentials. Locally the browser never actually makes a cross-origin call (the proxy keeps it same-origin); the allowlist matters if the client is ever served from another origin.

### 3.5 Admin bootstrap

There is no HTTP route that creates admins. `npm run seed:admin -w server` runs `scripts/seed-admin.js`, which needs shell access and the database URI:

- Reads `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`; validates them with the registration rules (the campus-domain restriction doesn't apply to staff).
- Refuses if the email already exists. With `--force` it resets that account's name and password and makes it an `ACTIVE` `ADMIN`.
- Never prints the password; exits non-zero on failure.

## 4. Listings

### 4.1 Authorization rules

| Action | Who | Everyone else |
|---|---|---|
| Browse, search, view an Open/Claimed/Recovered listing | Any signed-in user | 401 without a session (A3) |
| View a Closed or Removed listing | Its creator | 404 |
| Create | USER | 403 for admins (R-2), 401 without a session |
| View private details | Its creator | 404, admins included (A9) |
| Edit, close, recover | Its creator | 404 |

Ownership is part of the database query (`{ _id, createdBy: req.user._id }`), not a check after loading, so there is no window in which another user's listing is in memory for a write. "Someone else's listing" and "no such listing" give the same 404 (NFR-S5). URL ids are checked by `assertObjectId` before any query; a malformed id is also a 404.

### 4.2 Public/private separation

Private details are kept out of responses by four layers: `select: false` on the schema, one creator-scoped service function that selects them, serializers with no combined public+private shape, and activity entries that store only public values. `createdBy` is never serialized. Why the details are access-controlled plaintext rather than hashed is explained in [DATABASE.md §3](./DATABASE.md#3-public-and-private-data).

### 4.3 State changes

Create, edit, close and recover each run in one transaction with their activity entry. Status changes are conditional updates on the expected current status, so of two simultaneous requests one succeeds and the other gets 409. Allowed transitions follow PRD §6: LOST `OPEN → RECOVERED`, FOUND `CLAIMED → RECOVERED`, `OPEN → CLOSED`, `CLAIMED → CLOSED` (reason required). Edits are allowed only while `OPEN` **and before any claim exists** (R-4). Closing also cancels pending claims (§5).

### 4.4 Query validation

`validateQuery` parses `req.query` with Zod and stores the result on `req.validatedQuery` (Express 5's `req.query` is read-only). Every parameter must be a single string: a repeated key arrives as an array and fails. Express 5's simple query parser doesn't build nested objects, so `type[$ne]=x` arrives as a literal key, which is stripped. Search text is regex-escaped before use.

## 5. Claims

A claim is how an owner gets a FOUND item back without the finder publishing anything identifying. Code: `routes/claim.routes.js` (plus the two claim routes in `listing.routes.js`), `controllers/claim.controller.js`, `services/claim.service.js`, `serializers/claim.serializer.js`, `validators/claim.schemas.js`, `models/Claim.js`.

### 5.1 Lifecycle

```
                 approve (creator)            recover (creator)
OPEN listing ─────────────────────────► CLAIMED ─────────────────► RECOVERED
   │  claims: PENDING ──► APPROVED            │
   │          PENDING ──► REJECTED  (creator, or automatically when another claim is approved)
   │          PENDING ──► WITHDRAWN (claimant)
   │          PENDING ──► CANCELLED (the creator closes the listing)
   └──► CLOSED (creator)                      └──► CLOSED (creator, reason required; the APPROVED claim stays APPROVED)
```

- Only `OPEN` **FOUND** listings accept claims; LOST listings are notices (A1).
- One claim per user per listing, ever (A8): a withdrawn or rejected claim can't be resubmitted, so details can't be guessed by retrying.
- At most 10 `PENDING` claims per listing (R-5), and 20 accepted claims per user and 30 per IP per hour (NFR-S7).
- Every status except `PENDING` is final. Pending claims only ever exist on `OPEN` listings: approving or closing clears them in the same transaction.
- Approval makes the listing **CLAIMED**, not resolved: the finder marks it RECOVERED after the handover (FR-16).

### 5.2 Authorization rules

| Action | Who | Everyone else |
|---|---|---|
| Submit | Any USER, on someone else's `OPEN` FOUND listing | 403 own listing or admin (R-2); 409 LOST or not open; 404 if the listing isn't visible |
| Review panel (claims + private details) | The listing creator | 404, claimants and admins included |
| Read one claim | Its claimant (claimant view) and the listing creator (creator view) | 404, admins included |
| Approve, reject | The listing creator | 403 for the claimant (they can see the claim); 404 for anyone else, admins included |
| Withdraw | The claimant | 404 |
| My claims / Claims to review | The session user's own claims / claims on their own listings | (always scoped by the query) |

Ownership is part of each query (`{ claimant: user }`, `{ listingOwner: user }`, `{ createdBy: user }`), as for listings. Admins are moderators only: they never see claim text and can't decide claims (A9). Their moderation views (§5b) show claim statuses only.

### 5.3 Privacy boundaries

| Data | Claimant | Listing creator | Other users | Admins |
|---|---|---|---|---|
| Listing private details | never | review panel only | never | never |
| Claim text (identifying details, additional info) | own claim | every claim on their listing | never | never |
| Rejection note | own claim | yes | never | never |
| Handover instructions | own **approved** claim while the listing is `CLAIMED`/`RECOVERED` | yes (they wrote them) | never | never |
| Names and emails | the finder's, under the same condition | the **approved** claimant's, under the same condition | never | names and emails of the people involved, for moderation only (§5b) |

Enforced in layers, as for listings: the private claim fields are `select: false`; only claim-scoped service functions select them; the claimant and creator serializers are separate allowlists, and neither includes a user id; contacts are loaded only when `canSeeContacts(listing, claim)` is true; activity entries hold ids, the public title and a fixed cause code, never text. Claim text travels only in POST bodies and JSON responses, never in URLs, so it can't end up in request logs or browser history. Why claim text is access-controlled plaintext rather than hashed: [DATABASE.md §3](./DATABASE.md#3-public-and-private-data).

### 5.4 Atomic approval and MongoDB transactions

Approval is one transaction (`withTransaction` → `mongoose.connection.transaction`), A7:

1. The claimant must not be suspended (R-11).
2. **Listing**: `findOneAndUpdate({ _id, createdBy: you, status: OPEN } → { status: CLAIMED, claimedAt, pendingClaimCount: 0 })`.
3. **Claim**: `findOneAndUpdate({ _id, listing, status: PENDING } → { status: APPROVED, handoverInstructions, decidedBy, decidedAt })`.
4. **Competing claims**: every other `PENDING` claim on the listing → `REJECTED` with the note "Another claim was approved".
5. **Audit**: `CLAIM_APPROVED`, plus a `CLAIM_REJECTED` entry (cause `ANOTHER_CLAIM_APPROVED`) per competitor.

If step 2 or 3 matches nothing, the service throws 409 and MongoDB discards every write in the transaction. Any other failure (e.g. the audit insert) rolls back the same way and returns 500.

**Why two simultaneous approvals can't both succeed.** Both transactions write the same listing document in step 2. MongoDB detects the write conflict and aborts one of them; the driver retries the aborted one from the start. On the retry, step 2's filter `status: OPEN` no longer matches (and its claim was already rejected in step 4 of the winner), so it fails with 409. The listing write works as a row-level lock, with no explicit lock or version field. The same applies to approve against close, approve against reject, and a claim against an edit: each writes the listing document (DATABASE.md §4.1).

**Requirements.** Transactions need a replica set. Development uses a single-node replica set, tests use `MongoMemoryReplSet`, and the server refuses to start on a standalone `mongod`. There is deliberately **no fallback** to sequential writes without a transaction: a missing replica set is a startup error, not a silent downgrade. Retries are only the driver's automatic retry of transient transaction errors; the conditions are re-checked on every attempt, so a retry can never apply a stale decision.

### 5.5 Competing claims

- On approval, all other pending claims are rejected in the same transaction, with the system note "Another claim was approved", which each claimant sees in My claims.
- Approving or rejecting a claim that is no longer `PENDING` (decided, withdrawn, cancelled, or rejected by a competing approval) returns 409.
- Closing a listing cancels its pending claims; an approved claim stays `APPROVED` (R-3), but its claimant no longer sees the handover details or the finder's contact (R-10).
- A suspended claimant's claim can't be approved; it stays pending and the finder can reject it (R-11).

## 5a. Activity feeds

- `recordActivity` writes one append-only `ActivityLog` entry inside the same transaction as the change it describes (create, edit, close, recover, claim submit/approve/reject/withdraw/cancel, removal, suspension, reinstatement). If the entry can't be written, the change rolls back.
- **My activity** (`GET /api/activity/mine`) returns entries where the user is the actor or a participant. **Listing timeline** (`GET /api/listings/:id/activity`) returns a listing's entries to its creator only; everyone else, admins included, gets 404.
- Both use one serializer (`activity.serializer.js`) that sends only `id`, `action`, `createdAt`, `listing {id, title, type}`, `cause`, `changedFields` and `isMine`. No other person's id, name or email leaves it, so a finder can't learn who claimed before approving (A4). A changed-field name such as `privateDetails` is sent as "private details".

## 5b. Admin moderation

- **Separation from verification data (A9).** The admin serializer (`admin.serializer.js`) is an explicit allowlist. Admin responses show listings' public fields and statuses, creators' and claimants' names and emails, and claim statuses, never private details, claim text, handover instructions or rejection notes. A test walks every admin response recursively for those field names.
- **Removal** (`POST /api/admin/listings/:id/remove`, reason required) runs in one transaction: a conditional update to `REMOVED` from any other status (409 if already removed), pending claims cancelled with cause `LISTING_REMOVED`, and an activity entry for the creator. Approved claims stay `APPROVED`; their handover details stop showing.
- **Suspension and reinstatement** check, in order: the admin themselves (400), a missing user (404), another admin (403). Then one transaction makes a conditional `ACTIVE ↔ SUSPENDED` update (409 otherwise), sets `creatorSuspended` on all the user's listings so Browse hides their Open ones, and writes the activity entry. No listing or claim status changes (FR-57). `requireAuth` reloads the user, so a suspended user's next request gets 403 `ACCOUNT_SUSPENDED`.
- **Overview** (`GET /api/admin/overview`) counts listings and claims by status with one `$group` each, filling in zeros.
- Admins never report items or submit claims (R-2): those routes answer 403 to them.

## 6. Client

### 6.1 Structure

| Path | Purpose |
|---|---|
| `src/lib/api.js` | `fetch` wrapper: `credentials: 'include'`, unwraps `{ data }`, throws `ApiError` with `code`, `details.fields`; notifies one listener on `UNAUTHORIZED` / `ACCOUNT_SUSPENDED` |
| `src/lib/validation.js` | Client-side auth form checks mirroring the server rules; `safeNextPath` |
| `src/lib/listings.js` | Listing labels, client-side listing checks, payload building, changed-field diff for edits |
| `src/lib/claims.js` | Claim status labels and client-side checks for the claim, approve and reject forms |
| `src/lib/useSearchParamsUpdater.js` | Browse's single writer for the URL query string: each update builds on the previous one even before a re-render |
| `src/lib/useFocusOnMount.js` | Moves keyboard focus into a confirmation or form that replaces the button that opened it |
| `src/lib/useApiQuery.js` | GET with loading/ready/error state; `useListing` and `usePrivateDetails` build on it |
| `src/lib/useReference.js` | `GET /api/reference`, fetched once per page load and shared by every form |
| `src/lib/useDebouncedParam.js` | A text input bound to one URL query parameter, written to the URL 400 ms after typing stops (Browse and admin search) |
| `src/lib/useNotifications.js` | Header badge counts: refreshed on navigation and every 10 s while the tab is visible; opening a section's page marks it seen |
| `src/auth/AuthContext.js`, `AuthProvider.jsx` | Session state and `login`, `register`, `logout` |
| `src/auth/guards.jsx` | `RequireAuth` (optionally with `roles`) and `PublicOnly` route guards |
| `src/routes.jsx` | Route table, shared by the browser router and tests |
| `src/components/` | `Layout` (role-aware nav), `AccountMenu` (the user's own pages and Log out behind one button), `NewBadge` (red dot for a section with something new), `ApiStatusBadge` (dev-only API status line), `TextField` (input/textarea/select), `Alert`, `Spinner`, `AuthLayout` (full-page login/register, without header and footer), `ListingForm`, `ListingCard`, `Badges` (listing and claim status), `Pagination`, `ErrorState`, `ConfirmPanel`, `ClaimForm`, `MyClaimPanel`, `ClaimReview`, `HandoverDetails`, `ActivityList` |
| `src/lib/activity.js`, `src/lib/admin.js` | Activity labels written from the viewer's side; admin API calls and the removal/suspension reason check |
| `src/pages/` | Login (with what Retrivo is, and the dev-only API status line), Register, Browse, Report (`/listings/new`), Listing detail (with the owner's timeline), Edit listing, My listings, My claims (`/me/claims`), Claims to review (`/me/reviews`), My activity (`/me/activity`), Admin (`/admin`: overview counts and Listings, Activity and Users tabs), Admin listing (`/admin/listings/:id`), 404 |

### 6.2 Session lifecycle

1. On startup `AuthProvider` calls `GET /api/auth/me`. The browser attaches the cookie automatically. Status is `loading` until it answers: 200 → `authenticated`; 401 or `ACCOUNT_SUSPENDED` → `anonymous`. Any other failure (network error, 503, 500) doesn't prove the session is gone, so instead of signing the user out it shows "Could not reach the server" or "temporarily unavailable" with **Try again**, which repeats the check (Code0 AU-7). This is how login survives a page refresh without any token in JavaScript.
2. While `loading`, protected routes show a spinner instead of redirecting, so a refresh doesn't bounce a signed-in user to `/login`.
3. Signed-out visitors to a protected page go to `/login?next=<page>`. After login or register, `PublicOnly` redirects to `next`, but only if it's a same-site path (`safeNextPath` rejects `//host`, `/\host`, absolute URLs), so the login page can't be used as an open redirect.
4. If any API call returns `UNAUTHORIZED` or `ACCOUNT_SUSPENDED`, the session is cleared and the login page explains why. A plain 403 `FORBIDDEN` does **not** log the user out (R-8). The auth calls themselves (`/auth/me`, login, register, logout) are excluded via a `quiet` flag, because their errors are expected answers.
5. Logout calls `POST /api/auth/logout`. Only the server can delete the HTTP-only cookie, so local state is cleared only after `204` (or `401`, meaning there was no session). On any other failure the user stays logged in and the nav shows "Logout failed. You are still logged in."

### 6.3 Listing pages

- **Browse** keeps every filter and the page number in the URL query string (FR-25), so a search can be bookmarked and Back works. The server does all filtering and paging. An invalid `page` in the URL is ignored rather than sent (`parsePage`), and a bookmarked page that is now past the end redirects to the last page. Browse and My listings both do this.
- **Requests on Browse.** One request per URL change. Keyword and location are bound to the URL through `useDebouncedParam`: the URL (and so the request) updates 400 ms after typing stops, replacing the history entry so Back skips keystrokes; Enter applies at once. Selects and dates apply immediately. Every change except paging goes back to page 1. The input follows the URL when it changes elsewhere (Back, Clear filters). Clear filters also empties the inputs directly, so a keyword typed less than 400 ms earlier can't be written back after the clear (Code0 SD-4); it is offered as soon as anything is typed.
- **No lost filters.** Every filter, the debounced keyword and location, Clear filters and paging write through one `useSearchParamsUpdater`. React Router's `setSearchParams(fn)` passes `fn` the params from the last *render*, so two writes before a re-render (two quick changes, or a select change meeting the debounced keyword write) would otherwise drop the first. The updater keeps the last params written until the URL catches up (found by the browser end-to-end run, TESTING.md §4).
- **No outdated results.** `useApiQuery` aborts the previous request when the URL changes and drops any answer that still arrives for it, so a slow old search can't replace newer results.
- **No jumping while searching.** List pages call `useApiQuery(path, { keepPrevious: true })`: while a new search, filter or page loads, the current results stay on screen, dimmed and marked `aria-busy`, instead of being swapped for a spinner. Pages with a search box (Browse, admin Listings and Users) also give the results area a minimum height of 80% of the screen, so fewer results can't shorten the page and scroll the search box away. The first load still shows a spinner.
- A reversed date range is caught in the page and never sent. An invalid bookmarked parameter shows the server's message for that field (e.g. "type must be LOST or FOUND").
- **Report** (`/listings/new?type=LOST|FOUND`) shows the public fields, and for FOUND a separately styled private section with guidance on what belongs where (FR-11). Switching type remounts the form, so private details typed for FOUND never reach a LOST request.
- **Detail** shows public fields to everyone and "Reported by a Retrivo user" (A4). Only when the server answers `viewer.isOwner: true` does the page request `/private` and the claim review panel and show the owner panel (private details, claims, Edit, Close, Mark as recovered). The server still checks ownership on every one of those calls. Edit is hidden once the listing has any claim (R-4).
- **Edit** sends only the fields that changed (PATCH). Opened directly (by URL) on a listing that already has a claim, it shows "This listing can't be edited" and why, instead of a form that would fail with 409 (Code0 CL-2).
- Every data view has loading, empty and error (with retry) states (FR-61). A 404 from the API shows the 404 page (FR-64).
- Report and My listings are USER-only routes; admins don't see those links (R-2).

### 6.4 Claim pages

- **Claiming.** On someone else's `OPEN` FOUND listing a USER sees "This is mine. Claim it", which opens `ClaimForm`. After submitting, or on a later visit (`viewer.myClaim`), the page shows `MyClaimPanel` instead: their own text, the claim status, the rejection note, the handover details once approved, and Withdraw with a confirmation. Admins and LOST listings get no claim button.
- **Reviewing.** The owner panel of a FOUND listing shows `ClaimReview`: one card per claim with the private details and the claimant's description side by side. Approve and Reject open an inline `ConfirmPanel`. Approve requires handover instructions and warns how many other pending claims it will reject. While a decision is being sent, its buttons are disabled, so a double click sends one request. A 409 (someone else changed it first) shows the server's message in place.
- **My claims** lists each claim with the listing summary (linked only if it can still be opened), status, note and handover details. **Claims to review** lists pending claims on the user's listings, without claim text, each linking to the listing's review panel. **My listings** shows a pending-claim count on each card.
- Claim text is sent only in POST bodies and kept in component state; nothing claim-related goes into the URL.

### 6.5 Accessibility and layout

- One visible keyboard focus style: a 2 px brand-blue outline on `:focus-visible` for every link and button (`index.css`); inputs keep their focus ring.
- A "Skip to main content" link is the first Tab stop; `<main id="main">` is its target.
- When a button is replaced by what it opens (claim form, approve/reject/withdraw/close/recover confirmations), focus moves to the new form's heading (`useFocusOnMount`), so keyboard and screen-reader users aren't dropped at the top of the page.
- "Review" in Claims to review links to `/listings/:id#claims`. The section only exists once claims load, so `ClaimReview` scrolls to and focuses its heading itself.
- The Lost/Found choice on Report is a radio group with one Tab stop and arrow keys.
- Status is always written out in badges, never shown by colour alone.
- The nav wraps below the logo on narrow screens; on phones Browse puts two short filters per row. Checked with no horizontal scrolling at 390 px (TESTING.md §4).

Route guards and hidden nav links only shape navigation. Every permission is enforced by the server (NFR-S4).

## 7. Testing

Suites, per-file coverage, the latest results and the checks still done by hand are in [TESTING.md](./TESTING.md). In short: server tests (Vitest, Supertest) drive the real Express app against an in-memory one-member replica set, so transactions behave as in development, and never touch the developer's database; client tests (Vitest, jsdom, React Testing Library) render the real route table with a mocked `fetch`. `npm test` at the root runs both.
