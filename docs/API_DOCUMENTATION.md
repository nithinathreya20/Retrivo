# Retrivo: API Documentation

Base path `/api`. Locally the browser uses `http://localhost:5173/api` (Vite proxy); the API listens on `:5000`.

## Conventions

- JSON bodies, max **10 kB**. Unknown fields are ignored. Each query parameter may appear once.
- Auth is the `retrivo_session` HTTP-only cookie set by register and login. `Authorization` headers are not accepted.
- A POST, PATCH or DELETE whose `Origin` isn't the app's origin gets `403 BAD_ORIGIN`.
- Success: `{ "data": ... }` (`204` has no body). Error: `{ "error": { "code", "message", "details"? } }`. Field errors are in `details.fields`.
- Lists take `page` (1–10 000, default 1) and `limit` (default 12, max 50) and return:

```json
{ "items": [], "page": 1, "limit": 12, "total": 13, "totalPages": 2, "hasNextPage": true, "hasPreviousPage": false }
```

### Error codes

| HTTP | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid field or parameter (`details.fields`) |
| 400 | `BAD_REQUEST` | Malformed JSON |
| 401 | `UNAUTHORIZED` | No, invalid or expired session; wrong login |
| 403 | `ACCOUNT_SUSPENDED` | Account suspended. The client ends the session. |
| 403 | `FORBIDDEN` | Role not allowed. The client stays logged in. |
| 403 | `BAD_ORIGIN` | Mutation from another origin |
| 404 | `NOT_FOUND` | Missing, malformed id, or not visible to you |
| 409 | `EMAIL_TAKEN` | Email already registered |
| 409 | `CONFLICT` | Wrong state (e.g. editing a closed listing, deciding a claim twice) or another request changed it first |
| 413 / 415 | `PAYLOAD_TOO_LARGE` / `UNSUPPORTED_MEDIA_TYPE` | Body too big, or unsupported charset |
| 429 | `RATE_LIMITED` | Too many attempts |
| 500 | `INTERNAL_ERROR` | Unexpected (generic message in production) |
| 503 | `SERVICE_UNAVAILABLE` | Database down |

Someone else's private resource answers **404, not 403**, so the API never reveals that it exists.

## Health and reference

| Endpoint | Access | Returns |
|---|---|---|
| `GET /health` | Anyone | `200 { status: "ok", database: "connected" }`, or `503 DATABASE_UNAVAILABLE` |
| `GET /reference` | Anyone | `{ categories: [...10], locationSuggestions: [] }` |

## Authentication

| Endpoint | Body | Success | Errors |
|---|---|---|---|
| `POST /auth/register` | `name` (2–60), `email` (≤ 254; must match `ALLOWED_EMAIL_DOMAIN` if set), `password` (8+, a letter and a number, ≤ 72 bytes) | `201 { user }` + cookie | 400, 409 `EMAIL_TAKEN`, 429 |
| `POST /auth/login` | `email`, `password` | `200 { user }` + cookie | 401 (same message for any mistake), 403 `ACCOUNT_SUSPENDED` (only with the right password), 429 |
| `POST /auth/logout` | — | `204`, cookie cleared | — |
| `GET /auth/me` | — | `200 { user }` | 401, 403 `ACCOUNT_SUSPENDED` |

`role` in the register body is ignored: new accounts are always `USER`. Rate limits are per IP: 10 failed logins and 10 registrations per 15 minutes.

The user object (never includes the password hash, status or token):

```json
{ "id": "6b20…", "name": "Alice Student", "email": "alice@college.edu", "role": "USER", "createdAt": "2026-12-15T08:45:23.021Z" }
```

## Listings

All listing routes need a session. There is no DELETE: creators close listings instead.

**Shapes.** *Public:* `id, type, title, description, category, location, eventDate (YYYY-MM-DD), status, createdAt`. *Owner* (creator only): public plus `updatedAt, claimCount, pendingClaimCount, claimedAt, closedReason, closedAt, recoveredAt, removedReason`. No response ever includes who created a listing.

**Fields:** `type` LOST/FOUND (create only); `title` 3–100; `description` 10–1000; `category` from `/reference`; `location` 2–120; `eventDate` within the last 365 days and not in the future; `privateDetails` 10–1000, FOUND only.

| Endpoint | Access | Notes |
|---|---|---|
| `POST /listings` | USER (admins 403) | Creates an `OPEN` listing. `201 { listing }`. 20 per user per hour. |
| `GET /listings` | Signed in | Browse; parameters below |
| `GET /listings/mine` | Signed in | Own listings, every status |
| `GET /listings/:id` | Signed in | `{ listing, viewer: { isOwner, myClaim } }`. Closed and Removed listings are visible to the creator only. |
| `GET /listings/:id/private` | Creator | `{ privateDetails }`. Everyone else, admins included, gets 404. |
| `PATCH /listings/:id` | Creator | Any editable field. `409` unless `OPEN` with no claims. |
| `POST /listings/:id/close` | Creator | `{ reason }`, required if `CLAIMED`. Cancels pending claims. |
| `POST /listings/:id/recover` | Creator | LOST: `OPEN → RECOVERED`. FOUND: `CLAIMED → RECOVERED`. |
| `GET /listings/:id/activity` | Creator | The listing's timeline |

**Browse parameters** (all optional, combined with AND):

| Parameter | Values |
|---|---|
| `q` | ≤ 100 characters. Every word must appear (partial, case-insensitive) in title, description or location, in any order. Never searches private details. |
| `type` | `LOST`, `FOUND` |
| `category` | A category |
| `location` | Partial match, ≤ 120 |
| `status` | `OPEN` (default), `CLAIMED`, `RECOVERED`. `CLOSED`/`REMOVED` → 400 |
| `from`, `to` | Event date `YYYY-MM-DD`, inclusive |
| `sort` | `newest` (default), `oldest` |

Example: `GET /api/listings?q=blue bottle&type=FOUND&category=Water Bottles`

## Claims

**Who sees what.** The claimant sees their own claim, and the handover details once it's approved. The listing creator sees every claim next to the private details. Everyone else, admins included, gets 404. No claim response contains a user id.

| Endpoint | Access | Body / notes |
|---|---|---|
| `POST /listings/:id/claims` | USER, not the creator | `identifyingDetails` (20–1000), `additionalInfo` (≤ 500). `201 { claim }`. Own listing or admin → 403; LOST, not Open, already claimed or 10 pending → 409. 20/hour per user, 30/hour per IP. |
| `GET /listings/:id/claims` | Creator | `{ listing, privateDetails, claims: [...] }`, the review panel |
| `GET /claims/mine` | Signed in | Own claims (paged) |
| `GET /claims/to-review` | Signed in | Pending claims on own listings (paged). No claim text. |
| `GET /claims/:id` | Claimant or creator | `{ claim, viewer: { role } }` |
| `POST /claims/:id/approve` | Creator | `handoverInstructions` (10–500). One transaction: listing `CLAIMED`, claim `APPROVED`, others `REJECTED`. 409 if anything changed first, or if the claimant is suspended. |
| `POST /claims/:id/reject` | Creator | `note` (optional, ≤ 500), shown to the claimant |
| `POST /claims/:id/withdraw` | Claimant | Pending claims only. A withdrawn claim can't be resubmitted. |

Approve and reject return 403 to the claimant and 404 to anyone else.

Claimant view of a claim:

```json
{
  "id": "6b21…", "status": "APPROVED",
  "identifyingDetails": "Blue case, crack in the top-left corner", "additionalInfo": null,
  "rejectionNote": null, "createdAt": "…", "decidedAt": "…",
  "listing": { "id": "6b21…", "title": "Black phone", "type": "FOUND", "status": "CLAIMED", "viewable": true },
  "handover": { "instructions": "Library front desk, Mon–Fri 10–5", "finder": { "name": "Fran Finder", "email": "fran@example.edu" } }
}
```

`handover` is `null` unless the claim is approved **and** the listing is Claimed or Recovered. The creator's view has `handoverInstructions` and `claimant` (`{ name, email }`, approved claim only) instead.

## Activity and notifications

| Endpoint | Access | Returns |
|---|---|---|
| `GET /activity/mine` | Signed in | Paged entries: `{ id, action, createdAt, listing: { id, title, type }, cause, changedFields, isMine }`. Never names another person. |
| `GET /notifications` | Signed in | Counts of new items: `reviews`, `claims`, `activity` for USERs; `admin` for ADMINs |
| `POST /notifications/:section/seen` | Signed in | `204`. A section outside your role → 404. |

## Admin

Every `/admin` route needs the ADMIN role (401 signed out, 403 for a USER). **No admin response contains `privateDetails`, `identifyingDetails`, `additionalInfo`, `handoverInstructions` or `rejectionNote`.** A test checks every admin response for them.

| Endpoint | Notes |
|---|---|
| `GET /admin/overview` | Listing and claim counts by status |
| `GET /admin/listings` | All listings; Browse parameters plus `status` (any of the five; none = all) |
| `GET /admin/listings/:id` | Listing, creator `{ id, name, email }`, and claims with status, times and claimant, never their text |
| `POST /admin/listings/:id/remove` | `reason` (3–500). One transaction: `REMOVED`, pending claims cancelled, logged. 409 if already removed. |
| `GET /admin/activity` | All entries, with actor, listing and target user |
| `GET /admin/users` | `q` (name or email), paged. `{ id, name, email, role, status, createdAt }` |
| `POST /admin/users/:id/suspend` | `reason` (3–500). Yourself → 400, an admin → 403, missing → 404, not active → 409. Hides their Open listings from Browse; their next request gets `ACCOUNT_SUSPENDED`. |
| `POST /admin/users/:id/reinstate` | Same checks; 409 if not suspended. Reverses the suspension. |
