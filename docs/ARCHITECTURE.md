# Retrivo: Architecture

How the code is built. Requirement IDs (FR, NFR, A, R) refer to [PRD.md](./PRD.md); endpoint details are in [API_DOCUMENTATION.md](./API_DOCUMENTATION.md).

## 1. Overview

```
Browser ──► Vite dev server (:5173) ──/api proxy──► Express API (:5000) ──► MongoDB (replica set rs0)
            React app                                routes → controllers → services → models
```

- **One origin.** The browser only talks to `:5173`, and Vite forwards `/api`. So the session cookie can be `SameSite=Lax`. No deployment is in scope.
- **Monorepo** with npm workspaces (`client/`, `server/`). Plain JavaScript with ES modules.

## 2. Server

### 2.1 Layers

| Folder | Job |
|---|---|
| `routes/` | URL → middleware chain → controller |
| `middleware/` | auth, validation, origin check, rate limits, central error handler |
| `validators/` | Zod schemas for bodies and query strings |
| `controllers/` | read validated input, call a service, send `{ data }` |
| `services/` | business rules and all database access; no `req`/`res` |
| `models/` | Mongoose schemas and indexes |
| `serializers/` | allowlists of fields that may leave the API |
| `config/` | environment validation (Zod), reference data |
| `db/` | connection, replica-set check, `withTransaction` |

`app.js` builds the Express app without connecting to a database, so tests can drive it with Supertest. `server.js` validates the environment, connects, builds indexes, then listens.

### 2.2 Request pipeline

1. `helmet()`; `x-powered-by` off.
2. CORS for exactly `CLIENT_ORIGIN`, with credentials.
3. `express.json({ limit: '10kb' })`, `cookie-parser`.
4. `morgan` (method, URL, status, time only).
5. **Origin check**: a mutation whose `Origin` isn't `CLIENT_ORIGIN` → 403 `BAD_ORIGIN`.
6. Routers. Everything except health, reference and login/register needs `requireAuth`. `/api/admin` also needs `requireRole(ADMIN)`.
7. 404 handler, then the **central error handler**.

Express 5 forwards errors from async handlers, so controllers have no `try/catch`.

### 2.3 Errors

- Success is `{ data }`; errors are `{ error: { code, message, details? } }`.
- Expected errors are `AppError`s with a stable `code`. Malformed JSON → 400, too large → 413, a body-parser 4xx keeps its status.
- A database outage → 503 `SERVICE_UNAVAILABLE`, with a fixed message that never leaks host names.
- Anything else → 500 with a generic message in production.
- `GET /api/health` answers 503 while MongoDB is disconnected.

### 2.4 Configuration

`config/env.js` validates `process.env` at startup and lists every problem at once. `JWT_SECRET` must be 32+ characters and can't be the published example value. Every variable is documented in `server/.env.example`.

## 3. Authentication

- **Stateless JWT in an HTTP-only cookie** (`retrivo_session`): HS256 pinned (so `alg: none` is rejected), `sub` = user id, no role inside. It is sent only in `Set-Cookie` and is never visible to JavaScript.
- Cookie: `HttpOnly`, `SameSite=Lax`, `Secure` in production, lifetime equal to the token's.
- **`requireAuth` reloads the user from MongoDB on every request.** So suspension and role changes apply on the next request, not when the token expires. Suspended → 403 `ACCOUNT_SUSPENDED` and the cookie is cleared.
- **`requireRole`** uses the role from the database, never from the token or the request.
- **Registration:** Zod replaces the body with the parsed result, so `role` can't sneak in, and the service also hard-codes `USER`. Passwords: 8+ characters, a letter and a number, ≤ 72 bytes, bcrypt cost 12.
- **Login:** one generic 401. Unknown emails are still compared against a dummy hash, so timing reveals nothing. Suspension is reported only after the correct password.
- **Rate limits** (in memory): separate per-IP counters for login (failures only) and register; listing creation 20/hour per user; claims 20/hour per user and 30/hour per IP.
- **CSRF:** `SameSite=Lax`, no GET that changes state, and the origin check.
- **Admins** come only from `npm run seed:admin -w server`. It needs shell access and `--force` to overwrite, and never prints the password.

## 4. Database

MongoDB through Mongoose, run locally as a **single-node replica set**, because transactions need one. The server refuses to start against a standalone `mongod`. `strictQuery` is on. At startup `ensureIndexes()` builds every index and refuses to start if one fails, so the unique indexes that the rules depend on always exist.

### 4.1 Collections

| Collection | Key fields |
|---|---|
| `users` | `name`, `email` (unique, lowercase), `passwordHash` (`select: false`), `role`, `status`, `suspendedReason`, `seenAt.*` (for the header badges) |
| `listings` | `type`, `title`, `description`, `category`, `location`, `eventDate`, **`privateDetails`** (`select: false`, creator only), `status`, `createdBy` (never sent), `creatorSuspended`, `claimCount`, `pendingClaimCount`, close/recover/remove fields |
| `claims` | `listing`, `listingOwner`, `claimant` (never sent), **`identifyingDetails`**, **`additionalInfo`**, **`handoverInstructions`**, **`rejectionNote`** (all `select: false`), `status`, `decidedBy`, `decidedAt` |
| `activitylogs` | `action`, `actor`, `listing`, `claim`, `targetUser`, `participants`, `metadata` (public title and type, names of changed fields, cause code), `createdAt`. **Append-only**: the model refuses updates and deletes. |

### 4.2 Indexes

| Collection | Index | For |
|---|---|---|
| users | `{ email }` unique | login, duplicate check |
| listings | `{ status, createdAt, _id, creatorSuspended }`, plus the same with `type` and with `category` after `status` | Browse |
| listings | `{ createdBy, createdAt, _id }` | My listings |
| claims | `{ listing, claimant }` **unique** | one claim per user per listing |
| claims | `{ listing, status }`, `{ claimant, createdAt, _id }`, `{ listingOwner, status, createdAt, _id }` | approval, My claims, Claims to review |
| activitylogs | `{ participants, createdAt }`, `{ actor, createdAt }`, `{ listing, createdAt }`, `{ createdAt }` | the feeds |

**How the Browse indexes were chosen.** Equality fields come first, then the sort fields, so MongoDB reads a page in order and stops, with no in-memory sort. Measured with `npm run db:explain -w server` on 5,000 listings: the default Browse page went from 3,327 documents read (and an in-memory sort) to **12**. A keyword search reads about 120. There is no `$text` index, because it only matches whole words and "calc" wouldn't find "Calculator".

### 4.3 Private data stays private

Private details leave the database only through two creator-only endpoints. Four layers enforce this:

1. **Schema:** `select: false`, so ordinary queries never load them.
2. **Service:** the only query that selects them also filters on `createdBy: <session user>`. Anyone else, admins included, gets 404.
3. **Serializers:** allowlists. No public, owner or admin shape includes private fields.
4. **Activity:** entries store only the public title and the *names* of changed fields.

**Why plaintext, not hashed:** the finder has to *read* the private details and the claim text to compare free-text descriptions, and a hash can't be read. So the protection is access control. Encryption at rest is a Could that wasn't built.

### 4.4 Transactions and concurrency

Every state change is a **conditional update** on the expected current status, made inside a transaction together with its activity entry. **Each claim operation writes the listing document**, so the listing acts as a lock. If two transactions touch the same listing, MongoDB lets only one commit. The other is retried, its condition no longer matches, and it gets 409.

| Operation | Writes, in one transaction |
|---|---|
| Submit claim | listing `{ OPEN, FOUND, not yours, pendingClaimCount < 10 }` → increment counts; insert claim (unique index blocks duplicates); log |
| Approve | listing `{ yours, OPEN }` → `CLAIMED`; claim `{ PENDING }` → `APPROVED`; other pending → `REJECTED`; log |
| Reject / withdraw | claim `{ PENDING }` → `REJECTED`/`WITHDRAWN`; listing count −1; log |
| Close / remove | listing → `CLOSED`/`REMOVED`; pending claims → `CANCELLED`; log |
| Edit | listing `{ OPEN, claimCount: 0 }` → changes; log |
| Suspend / reinstate | user `ACTIVE ↔ SUSPENDED`; `creatorSuspended` on all their listings; log |

There is no fallback without transactions. Tests fire real simultaneous requests and force failures partway through to prove that nothing ends up half-applied.

## 5. Features

- **Listings:** ownership is part of every query (`{ _id, createdBy: user }`), so "not yours" and "doesn't exist" both give 404. Search text is regex-escaped. Every query parameter must be a single string; bracket keys like `type[$ne]` are just ignored.
- **Claims:** only Open FOUND listings accept claims; one claim per user ever; at most 10 pending. Contacts appear only when `canSeeContacts(listing, claim)` is true. Claim text travels only in POST bodies, never in URLs or logs.
- **Activity:** one serializer for user feeds that names no other person, so a finder can't learn who claimed before approving.
- **Admin:** a separate allowlist serializer; a test walks every admin response looking for private field names. Removal and suspension are transactions (see 4.4).
- **Notifications:** `/api/notifications` returns counts of new items per section, measured from `seenAt`. The header polls it every 10 s while the tab is visible.

## 6. Client

### 6.1 Routes

| Route | Page | Access |
|---|---|---|
| `/login`, `/register` | Full-page forms (`/` opens login) | Signed out |
| `/browse` | Search, filters, paginated grid | USER, ADMIN |
| `/listings/new` | Report an item | USER |
| `/listings/:id` | Detail; claim form; owner panel with private details, claims and timeline | USER, ADMIN |
| `/listings/:id/edit` | Edit (Open and no claims) | Creator |
| `/me/listings`, `/me/claims`, `/me/reviews`, `/me/activity` | My listings, My claims, Claims to review, My activity | USER |
| `/admin`, `/admin/listings/:id` | Overview counts; Listings, Activity and Users tabs; listing detail | ADMIN |
| `*` | 404 | Any |

### 6.2 Key parts

| Path | Purpose |
|---|---|
| `lib/api.js` | `fetch` wrapper: sends cookies, unwraps `{ data }`, throws `ApiError` with `code`; ends the session on `UNAUTHORIZED` or `ACCOUNT_SUSPENDED` only |
| `auth/AuthProvider.jsx`, `auth/guards.jsx` | Session state; `RequireAuth` (optionally role-only) and `PublicOnly` |
| `lib/useApiQuery.js` | GET with loading, ready and error states; aborts outdated requests |
| `lib/useSearchParamsUpdater.js`, `lib/useDebouncedParam.js` | Browse filters in the URL; search written 400 ms after typing stops |
| `lib/useNotifications.js` | Header red dots |
| `routes.jsx` | Route table, shared by the browser and the tests |

### 6.3 Behaviour worth knowing

- **Session restore:** on load, `GET /api/auth/me`. Protected routes show a spinner until it answers, so a refresh never bounces a signed-in user. A network error or 503 shows "Try again" instead of signing the user out.
- **Safe redirects:** `?next=` accepts only same-site paths, so the login page can't be used for open redirects.
- **Logout** clears local state only after the server confirms, because only the server can delete an HTTP-only cookie.
- **Browse** keeps every filter in the URL. All writes go through one updater, so two quick filter changes can't overwrite each other (a bug found in browser testing). Outdated responses are dropped.
- **Owner panels** load only when the server says `viewer.isOwner`. The server still checks ownership on every call.
- **Accessibility:** a visible focus outline, a skip link, focus moved into forms that replace a button, a radio group with arrow keys for Lost/Found, and statuses always written out.

Route guards only shape navigation; the server enforces every permission.
