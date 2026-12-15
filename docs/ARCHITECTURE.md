# Retrivo: Architecture

Status: describes the code as implemented through **Phase 2** (scaffold, authentication, reference data, listings). Collections and indexes are in [DATABASE.md](./DATABASE.md). Planned parts are marked as planned. Requirement IDs refer to [PRD.md](./PRD.md); endpoint details are in [API_DOCUMENTATION.md](./API_DOCUMENTATION.md).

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
| Routes | `src/routes/` | URL + method → middleware chain → controller | `auth.routes.js`, `listing.routes.js` |
| Middleware | `src/middleware/` | Cross-cutting checks: auth, validation, origin, rate limits, errors | `auth.js`, `validate.js` |
| Validators | `src/validators/` | Zod schemas for request bodies and query strings | `auth.schemas.js`, `listing.schemas.js` |
| Controllers | `src/controllers/` | Read validated input, call a service, set cookies, send `{ data }` | `auth.controller.js` |
| Services | `src/services/` | Business rules and all database access; no `req`/`res` | `auth.service.js`, `listing.service.js`, `activity.service.js` |
| Models | `src/models/` | Mongoose schemas and indexes | `User.js`, `Listing.js`, `ActivityLog.js` |
| Serializers | `src/serializers/` | Explicit allowlists of fields that may leave the API | `user.serializer.js`, `listing.serializer.js` |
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
6. Routers: `/api/health`, `/api/reference`, `/api/auth`, `/api/listings` (every listing route behind `requireAuth`).
7. `/api` 404 handler, then the **central error handler**.

Express 5 forwards rejected promises from async handlers to the error handler, so controllers have no `try/catch`.

### 2.3 Response format

- Success: `{ "data": ... }`. `204 No Content` (logout) has no body.
- Error: `{ "error": { "code", "message", "details"? } }`. Validation errors put per-field messages in `details.fields`.
- Expected errors are `AppError`s with a status and a stable `code`. Malformed JSON → 400, oversized body → 413. Other client errors that Express or its body parser marks as safe to show (`err.expose` with a 4xx status, e.g. an unsupported charset → 415) keep their status. Anything else → 500 `INTERNAL_ERROR`, with a generic message in production (NFR-S10).
- The client branches on `code`, not just the status (FR-65).

### 2.4 Configuration

`src/config/env.js` validates `process.env` with Zod at startup and exits with one message listing every problem. Values are normalized (e.g. `ALLOWED_EMAIL_DOMAIN` lowercased and stripped of a leading `@`), and `JWT_EXPIRES_IN` is converted once into `JWT_EXPIRES_MS` so the token and cookie lifetimes always match. All variables are documented in `server/.env.example`.

### 2.5 Database

- **MongoDB as a single-node replica set** locally. Later phases use transactions (claim approval, closing, removal), which MongoDB only allows on a replica set. `connectDB` runs `hello` after connecting and refuses to start against a standalone server (`assertReplicaSet`).
- `strictQuery` is on: filter keys that aren't in the schema are dropped (NFR-S8).
- **User** (implemented): `name`, `email` (trimmed, lowercase, unique index), `passwordHash` (`select: false`), `role` (`USER` | `ADMIN`), `status` (`ACTIVE` | `SUSPENDED`), `suspendedReason`, timestamps.
- Listing, Claim and ActivityLog: planned (PRD §6).

### 2.6 Reference data

`src/config/referenceData.js` holds the 10 item categories (PRD §6) and an optional list of campus location suggestions, which ships **empty** so no institution's places are invented. `GET /api/reference` serves both. Location remains free text. There are no CRUD endpoints for reference data: edit the file and restart.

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

Create, edit, close and recover each run in one transaction with their activity entry. Status changes are conditional updates on the expected current status, so of two simultaneous requests one succeeds and the other gets 409. Allowed transitions follow PRD §6: LOST `OPEN → RECOVERED`, FOUND `CLAIMED → RECOVERED`, `OPEN → CLOSED`, `CLAIMED → CLOSED` (reason required). Edits are allowed only while `OPEN`; R-4's "and no claims yet" is added with claims in Phase 3.

### 4.4 Query validation

`validateQuery` parses `req.query` with Zod and stores the result on `req.validatedQuery` (Express 5's `req.query` is read-only). Every parameter must be a single string: a repeated key arrives as an array and fails. Express 5's simple query parser doesn't build nested objects, so `type[$ne]=x` arrives as a literal key, which is stripped. Search text is regex-escaped before use.

## 5. Client

### 5.1 Structure

| Path | Purpose |
|---|---|
| `src/lib/api.js` | `fetch` wrapper: `credentials: 'include'`, unwraps `{ data }`, throws `ApiError` with `code`, `details.fields`; notifies one listener on `UNAUTHORIZED` / `ACCOUNT_SUSPENDED` |
| `src/lib/validation.js` | Client-side auth form checks mirroring the server rules; `safeNextPath` |
| `src/lib/listings.js` | Listing labels, client-side listing checks, payload building, changed-field diff for edits |
| `src/lib/useApiQuery.js` | GET with loading/ready/error state; `useListing`, `usePrivateDetails` and `useReference` build on it |
| `src/auth/AuthContext.js`, `AuthProvider.jsx` | Session state and `login`, `register`, `logout` |
| `src/auth/guards.jsx` | `RequireAuth` (optionally with `roles`) and `PublicOnly` route guards |
| `src/routes.jsx` | Route table, shared by the browser router and tests |
| `src/components/` | `Layout` (role-aware nav), `TextField` (input/textarea/select), `Alert`, `Spinner`, `AuthCard`, `ListingForm`, `ListingCard`, `Badges`, `Pagination`, `ErrorState` |
| `src/pages/` | Landing, Login, Register, Browse, Report (`/listings/new`), Listing detail, Edit listing, My listings, Admin (placeholder), 404 |

### 5.2 Session lifecycle

1. On startup `AuthProvider` calls `GET /api/auth/me`. The browser attaches the cookie automatically. Status is `loading` until it answers: 200 → `authenticated`, 401 → `anonymous`. This is how login survives a page refresh without any token in JavaScript.
2. While `loading`, protected routes show a spinner instead of redirecting, so a refresh doesn't bounce a signed-in user to `/login`.
3. Signed-out visitors to a protected page go to `/login?next=<page>`. After login or register, `PublicOnly` redirects to `next`, but only if it's a same-site path (`safeNextPath` rejects `//host`, `/\host`, absolute URLs), so the login page can't be used as an open redirect.
4. If any API call returns `UNAUTHORIZED` or `ACCOUNT_SUSPENDED`, the session is cleared and the login page explains why. A plain 403 `FORBIDDEN` does **not** log the user out (R-8). The auth calls themselves (`/auth/me`, login, register, logout) are excluded via a `quiet` flag, because their errors are expected answers.
5. Logout calls `POST /api/auth/logout`. Only the server can delete the HTTP-only cookie, so local state is cleared only after `204` (or `401`, meaning there was no session). On any other failure the user stays logged in and the nav shows "Logout failed. You are still logged in."

### 5.3 Listing pages

- **Browse** keeps every filter and the page number in the URL query string (FR-25), so a search can be bookmarked and Back works. The server does all filtering and paging. An invalid `page` in the URL is ignored rather than sent (`parsePage`), and a bookmarked page that is now past the end redirects to the last page. Browse and My listings both do this.
- **Requests on Browse.** One request per URL change. Keyword and location are bound to the URL through `useDebouncedParam`: the URL (and so the request) updates 400 ms after typing stops, replacing the history entry so Back skips keystrokes; Enter applies at once. Selects and dates apply immediately. Every change except paging goes back to page 1. The input follows the URL when it changes elsewhere (Back, Clear filters).
- **No outdated results.** `useApiQuery` aborts the previous request when the URL changes and drops any answer that still arrives for it, so a slow old search can't replace newer results.
- A reversed date range is caught in the page and never sent. An invalid bookmarked parameter shows the server's message for that field (e.g. "type must be LOST or FOUND").
- **Report** (`/listings/new?type=LOST|FOUND`) shows the public fields, and for FOUND a separately styled private section with guidance on what belongs where (FR-11). Switching type remounts the form, so private details typed for FOUND never reach a LOST request.
- **Detail** shows public fields to everyone and "Reported by a Retrivo user" (A4). Only when the server answers `viewer.isOwner: true` does the page request `/private` and show the owner panel (private details, Edit, Close, Mark as recovered). The server still checks ownership on every one of those calls.
- **Edit** sends only the fields that changed (PATCH).
- Every data view has loading, empty and error (with retry) states (FR-61). A 404 from the API shows the 404 page (FR-64).
- Report and My listings are USER-only routes; admins don't see those links (R-2).

Route guards and hidden nav links only shape navigation. Every permission is enforced by the server (NFR-S4).

## 6. Testing

| Suite | Tools | What it covers |
|---|---|---|
| `server/tests/*.test.js` | Vitest, Supertest, `MongoMemoryReplSet` | Env validation, replica-set check, app security headers/CORS/errors, full auth API (register, login, logout, me, tokens, suspension, roles, origin check, rate limit), admin seed, listings (create/validation, mass assignment, privacy of every response, private endpoint access, ownership, filters, pagination, NoSQL-style query input, state transitions, simultaneous closes, create rate limit), search and discovery against a fixed data set (`search.test.js`: title/description/location keyword, case and partial matching, private details never matched, every filter alone and combined, date range, both sorts and the `_id` tie-break, page metadata, every invalid parameter) |
| `client/src/**/*.test.{js,jsx}` | Vitest, jsdom, React Testing Library, mocked `fetch` | Session restore and loading state, protected and role-restricted routes, nav by role, login/register validation and server errors, safe `next`, logout, session-ending error codes, Browse filters in the URL, debounced search (one request per word), page reset, inputs following the URL, date range, outdated responses ignored, server field messages, past-the-end and invalid pages, pagination, error/empty states, report form validation and payload, private details only for the owner, edit diff, close flow, nav by role |

Each server test file starts its own in-memory one-member replica set and clears collections after each test; it never touches the developer's database. `npm test` at the root runs both suites.
