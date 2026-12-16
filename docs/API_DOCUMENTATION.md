# Retrivo: API Documentation

Status: documents the endpoints **implemented so far**: health, reference data, authentication, listings (with search and discovery), claims, activity feeds, admin listing moderation and admin user management. Every MVP endpoint in the PRD is built. Design background is in [ARCHITECTURE.md](./ARCHITECTURE.md).

Base path: `/api`. Locally the browser uses `http://localhost:5173/api` (Vite proxy); the API itself listens on `http://localhost:5000/api`.

---

## Conventions

### Requests

- Bodies are JSON (`Content-Type: application/json`), at most **10 kB**.
- Unknown body fields are **ignored** (stripped before any handler runs).
- Query parameters are validated the same way; each must appear at most once.
- Authentication is the `retrivo_session` HTTP-only cookie, set by register/login. Browsers send it automatically; `Authorization: Bearer` headers are **not** accepted.
- State-changing requests (POST, PUT, PATCH, DELETE) that carry an `Origin` header must come from `CLIENT_ORIGIN`, or they get `403 BAD_ORIGIN`.

### Responses

Success:

```json
{ "data": { "...": "..." } }
```

`204 No Content` responses have no body.

Error:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please correct the highlighted fields",
    "details": { "fields": { "email": "Enter a valid email address" } }
  }
}
```

`details` appears only when there is something to add. For field errors, `details.fields` maps each field name to its first error message.

### Error codes

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | A body field or query parameter is missing or invalid (`details.fields`) |
| 400 | `BAD_REQUEST` | Malformed JSON |
| 401 | `UNAUTHORIZED` | No session, invalid or expired session, or wrong login credentials |
| 403 | `ACCOUNT_SUSPENDED` | The account is suspended. The client should end the session. |
| 403 | `FORBIDDEN` | Signed in, but the role isn't allowed. The client should **not** end the session. |
| 403 | `BAD_ORIGIN` | A state-changing request came from another origin |
| 404 | `NOT_FOUND` | Unknown route; a resource that doesn't exist, has a malformed id, or isn't visible to you |
| 409 | `EMAIL_TAKEN` | Registration with an email that already exists (`details.fields.email`) |
| 409 | `CONFLICT` | The resource isn't in a state that allows this (e.g. editing a closed listing, claiming a LOST listing, deciding on a claim twice), or another request changed it first |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 10 kB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Body in an unsupported charset or content encoding (e.g. `charset=latin1`) |
| 429 | `RATE_LIMITED` | Too many login/register attempts, too many listings created, or too many claims submitted |
| 500 | `INTERNAL_ERROR` | Unexpected error (generic message in production) |
| 503 | `SERVICE_UNAVAILABLE` | The database is down or unreachable. Retry later. The message is always "Retrivo is temporarily unavailable. Please try again in a moment.", never the driver's error. |
| 503 | `DATABASE_UNAVAILABLE` | Only from `GET /api/health`: the API is running but not connected to MongoDB |

### The user object

Every endpoint that returns a user returns exactly this shape. The password hash, status, suspension reason and token are never included.

```json
{
  "id": "6b20fe233353868af6df4121",
  "name": "Alice Student",
  "email": "alice@college.edu",
  "role": "USER",
  "createdAt": "2026-12-15T08:45:23.021Z"
}
```

`role` is `USER` or `ADMIN`.

---

## Health and reference data

### `GET /api/health`

Public. Reports whether the API is up and connected to MongoDB, so a process monitor or load balancer can tell an outage from a healthy server.

`200` (connected):

```json
{ "data": { "status": "ok", "database": "connected" } }
```

`503` (not connected):

```json
{ "error": { "code": "DATABASE_UNAVAILABLE", "message": "The database is not connected" } }
```

### `GET /api/reference`

Public. Values for form dropdowns. Configured in `server/src/config/referenceData.js`; there are no endpoints to change them.

`200`:

```json
{
  "data": {
    "categories": ["Electronics", "ID & Cards", "Keys", "Wallets & Purses", "Bags", "Clothing", "Books & Stationery", "Accessories", "Water Bottles", "Other"],
    "locationSuggestions": []
  }
}
```

`locationSuggestions` is empty unless a campus list has been configured. Location is free text either way.

---

## Authentication

Rate limits (per IP, separate counters): `login` allows **10 failed attempts per 15 minutes** (successful logins are not counted); `register` allows **10 attempts per 15 minutes**. Going over gets `429 RATE_LIMITED`. Responses include `RateLimit` and `RateLimit-Policy` headers.

### `POST /api/auth/register`

Public. Creates a `USER` account and logs it in.

Body:

| Field | Rules |
|---|---|
| `name` | String, 2–60 characters after trimming |
| `email` | Valid email, ≤ 254 characters; trimmed and lowercased. If `ALLOWED_EMAIL_DOMAIN` is set, the domain must match it exactly. |
| `password` | 8+ characters, at least one letter and one number, at most 72 bytes |

Any other field, including `role`, is ignored. New accounts are always `USER`.

`201` with `Set-Cookie: retrivo_session=...; Max-Age=86400; Path=/; HttpOnly; SameSite=Lax` (plus `Secure` in production):

```json
{ "data": { "user": { "id": "...", "name": "Alice Student", "email": "alice@college.edu", "role": "USER", "createdAt": "..." } } }
```

Errors: `400 VALIDATION_ERROR` (e.g. `fields.password: "Password must contain a number"`, `fields.email: "Use your @college.edu email address"`), `409 EMAIL_TAKEN` ("Email is already registered"), `403 BAD_ORIGIN`, `429 RATE_LIMITED`.

### `POST /api/auth/login`

Public.

Body: `email` (required; trimmed and lowercased), `password` (required).

`200` with the same `Set-Cookie` as register:

```json
{ "data": { "user": { "...": "..." } } }
```

Errors:

- `401 UNAUTHORIZED` with message `Invalid email or password`, the same for an unknown email and a wrong password.
- `403 ACCOUNT_SUSPENDED`, only when the password is correct.
- `400 VALIDATION_ERROR` for a missing field, `403 BAD_ORIGIN`, `429 RATE_LIMITED`.

### `POST /api/auth/logout`

Public; works with or without a valid session.

`204 No Content`, with a `Set-Cookie` that clears `retrivo_session` (expired, same `Path`, `HttpOnly`, `SameSite`). The token itself is not revoked on the server (KNOWN_LIMITATIONS L-09).

Errors: `403 BAD_ORIGIN`.

### `GET /api/auth/me`

Requires a session. Returns the current user; the client calls it on startup to restore the session.

`200`:

```json
{ "data": { "user": { "...": "..." } } }
```

Errors:

- `401 UNAUTHORIZED`: no cookie; invalid, tampered or expired token (message "Your session has expired. Please log in again." when expired); or the user no longer exists. Invalid cookies are cleared.
- `403 ACCOUNT_SUSPENDED`: the user was suspended after logging in. The cookie is cleared.

## Listings

Every listing endpoint requires a session (A3: no anonymous browsing); without one the answer is `401 UNAUTHORIZED`. Someone else's listing, or a malformed id, answers `404 NOT_FOUND`, the same as a missing one, so the API never reveals that a listing exists (NFR-S5). Listings are never deleted (NFR-D5): there is **no `DELETE` route**; the creator closes a listing instead.

### Public and private data

| Shape | Returned by | Fields |
|---|---|---|
| Public listing | browse, detail (non-creator) | `id`, `type`, `title`, `description`, `category`, `location`, `eventDate` (`YYYY-MM-DD`), `status`, `createdAt` |
| Owner listing | create, detail (creator), mine, edit, close, recover, approve, reject | public fields + `updatedAt`, `claimCount`, `pendingClaimCount`, `claimedAt`, `closedReason`, `closedAt`, `recoveredAt`, `removedReason` |
| Private details | `GET /api/listings/:id/private` only | `privateDetails` |

No response ever contains `createdBy`, the reporter's name or email, or `creatorSuspended`. `privateDetails` appears **only** in the responses of the private endpoint and the claim review endpoint (`GET /api/listings/:id/claims`), and only for the creator. Claim counts are in the owner shape only. Design notes: [DATABASE.md §3](./DATABASE.md#3-public-and-private-data).

```json
{
  "id": "6b21070e3357f2f92b8eb115",
  "type": "FOUND",
  "title": "Black backpack",
  "description": "Black backpack with a laptop sleeve",
  "category": "Bags",
  "location": "Main library",
  "eventDate": "2026-12-14",
  "status": "OPEN",
  "createdAt": "2026-12-15T09:23:26.009Z"
}
```

### Field rules

| Field | Rule |
|---|---|
| `type` | `LOST` or `FOUND`. Set on create only |
| `title` | 3–100 characters |
| `description` | 10–1000 characters |
| `category` | One of the categories from `GET /api/reference` |
| `location` | 2–120 characters, free text |
| `eventDate` | `YYYY-MM-DD`, not in the future (one day of leeway for time zones ahead of UTC), not more than 365 days ago |
| `privateDetails` | FOUND: required, 10–1000 characters. LOST: dropped on create, `400` on edit |

Strings are trimmed. `status`, `createdBy`, `creatorSuspended` and any other field are ignored (R-16).

### `POST /api/listings`

USER only: admins get `403 FORBIDDEN` (R-2). Creates an `OPEN` listing owned by the session user and records a `LISTING_CREATED` activity entry in the same transaction.

Request:

```json
{
  "type": "FOUND",
  "title": "Black backpack",
  "description": "Black backpack with a laptop sleeve",
  "category": "Bags",
  "location": "Main library",
  "eventDate": "2026-12-14",
  "privateDetails": "Cat sticker on the back, blue pen in the front pocket"
}
```

`201` → `{ "data": { "listing": <owner listing> } }`. Errors: `400 VALIDATION_ERROR` with every failing field in `details.fields`; `429 RATE_LIMITED` after **20 listings created per user per hour** (keyed by user id, in memory; rejected requests don't count).

### `GET /api/listings`

Browse and search. Query parameters, all optional:

| Parameter | Values | Default |
|---|---|---|
| `q` | Keywords, ≤ 100 characters. Split into words; **every** word must appear (case-insensitive, part of a word is enough) in the title, description or location, in any order. Special characters are matched literally | none |
| `type` | `LOST`, `FOUND` | both |
| `category` | A category | all |
| `location` | ≤ 120 characters, partial match on location | none |
| `status` | `OPEN`, `CLAIMED`, `RECOVERED` (`CLOSED`/`REMOVED` → `400`, R-9) | `OPEN` |
| `from` | Event date `YYYY-MM-DD`, inclusive (FR-24) | none |
| `to` | Event date `YYYY-MM-DD`, inclusive; must not be before `from` | none |
| `sort` | `newest`, `oldest` (by `createdAt`, then `_id` so equal times never reorder between pages) | `newest` |
| `page` | Whole number from 1 to 10 000 (otherwise `400`). A page past the end returns `items: []` with the real `total` and `totalPages`. | `1` |
| `limit` | Whole number ≥ 1; values above 50 are capped at 50 | `12` |

Each parameter must appear once; a repeated key is `400`. Open listings of suspended users are left out (R-11). Every given parameter narrows the results (they are combined with AND); Each word of `q` matches if **any** of title, description or location contains it, and all words must match: `blue bottle` finds "Blue water bottle", and different words may match different fields (`calculator library` finds a calculator found at the library). `q` never searches private details. An empty or whitespace-only `q` or `location` is ignored.

`200`:

```json
{
  "data": {
    "items": [<public listing>],
    "page": 1,
    "limit": 12,
    "total": 13,
    "totalPages": 2,
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

`400 VALIDATION_ERROR`, with the offending parameter in `details.fields`, for: a `page` that isn't a whole number from 1 to 10 000; a `limit` below 1 or not a number; `sort` other than `newest`/`oldest`; a `type` other than `LOST`/`FOUND` (case-sensitive); a `status` outside the three above; an unknown `category`; a `from`/`to` that isn't a real `YYYY-MM-DD` date; `from` after `to` (reported on `to`); `q` over 100 or `location` over 120 characters. Keys with brackets such as `type[$ne]` are not MongoDB operators here: they are unknown keys and ignored.

Examples:

```
GET /api/listings?q=bottle                           keyword in title, description or location
GET /api/listings?type=FOUND&category=Electronics    found electronics, newest first
GET /api/listings?location=library&sort=oldest       partial location, oldest first
GET /api/listings?status=RECOVERED&q=keys            recovered listings mentioning keys
GET /api/listings?from=2026-11-01&to=2026-11-30      lost or found during November
GET /api/listings?page=2&limit=24                    second page of 24
```

### `GET /api/listings/mine`

The session user's own listings in **every** status, newest first. Query: `page`, `limit` as above. `200` → the same page shape, with owner listings.

### `GET /api/listings/:id`

`OPEN`, `CLAIMED` and `RECOVERED` listings are visible to every signed-in user; `CLOSED` and `REMOVED` ones only to their creator (others get `404`).

`200`:

```json
{ "data": { "listing": <public or owner listing>, "viewer": { "isOwner": false, "myClaim": null } } }
```

The creator gets the owner shape and `isOwner: true`. Private details are **not** included, even for the creator. `myClaim` is the viewer's own claim on this listing, `{ "id", "status" }`, or `null` (FR-27); always `null` for the creator.

### `GET /api/listings/:id/private`

Creator only. Everyone else, admins included, gets `404` (FR-12, A9).

`200` → `{ "data": { "privateDetails": "Cat sticker on the back, ..." } }` (`null` for LOST listings).

### `PATCH /api/listings/:id`

Creator only (others `404`). Body: any of `title`, `description`, `category`, `location`, `eventDate`, `privateDetails` (FOUND only). At least one editable field is required (`400` otherwise). `type`, `status` and the owner can't be changed and are ignored.

- `200` → `{ "data": { "listing": <owner listing> } }`, plus a `LISTING_UPDATED` activity entry recording the names of the changed fields.
- `409 CONFLICT` if the listing isn't `OPEN`, or once **any** claim of any status exists on it (R-4), so a finder can't rewrite the private details to match a claim they've read. A claim submitted at the same moment as an edit can't slip past this: both write the listing document, so only one commits.

### `POST /api/listings/:id/close`

Creator only (others `404`). Body: `{ "reason": "Handed to campus security" }`, at most 500 characters.

- `OPEN` → `CLOSED`; the reason is optional.
- `CLAIMED` → `CLOSED`; the reason is required (`400` with `details.fields.reason`, R-3).
- In the same transaction every `PENDING` claim becomes `CANCELLED`, with a `CLAIM_CANCELLED` activity entry for each claimant (FR-14). An `APPROVED` claim stays `APPROVED` (R-3).
- `200` → `{ "data": { "listing": <owner listing> } }`. Any other status, or a second simultaneous close → `409 CONFLICT`.

### `POST /api/listings/:id/recover`

Creator only (others `404`). No body.

- LOST: `OPEN` → `RECOVERED` (FR-15).
- FOUND: `CLAIMED` → `RECOVERED` (FR-16). An `OPEN` FOUND listing gets `409`: it must be claimed first.
- `200` → `{ "data": { "listing": <owner listing> } }`.

---

## Claims

A claim is how an owner asks for a FOUND item back. They describe details only the owner would know; the finder compares that with the listing's private details and approves or rejects. Every claim endpoint requires a session. Lifecycle, transactions and concurrency: [ARCHITECTURE.md §5](./ARCHITECTURE.md#5-claims).

**Who sees what (FR-39, A9):**

| Reader | Sees |
|---|---|
| The claimant | Their own claim text, its status and decision, a minimal listing summary, and, once approved while the listing is `CLAIMED` or `RECOVERED`, the handover instructions and the finder's name and email. Never the listing's private details. |
| The listing creator | Every claim's text and status, next to the listing's private details (review endpoint only), and the approved claimant's name and email while the listing is `CLAIMED` or `RECOVERED`. No names or emails of other claimants. |
| Anyone else, **admins included** | Nothing: `404`, the same as a missing claim. |

No claim response contains a user id.

### Claim shapes

Claimant view (`toClaimantClaim`):

```json
{
  "id": "6b21682606fb884fa56ba901",
  "status": "APPROVED",
  "identifyingDetails": "Blue case, crack in the top-left corner",
  "additionalInfo": null,
  "rejectionNote": null,
  "createdAt": "2026-12-15T16:10:00.000Z",
  "decidedAt": "2026-12-15T16:20:00.000Z",
  "listing": { "id": "6b2168…", "title": "Black phone", "type": "FOUND", "status": "CLAIMED", "viewable": true },
  "handover": {
    "instructions": "Collect from the library front desk, Mon–Fri 10–5",
    "finder": { "name": "Fran Finder", "email": "fran@example.edu" }
  }
}
```

- `rejectionNote` is set only for `REJECTED` claims: the finder's note, or `"Another claim was approved"` for automatic rejections.
- `listing` is always present, even after the listing is closed or removed (R-7); `viewable` says whether its detail page will open.
- `handover` is `null` unless the claim is `APPROVED` **and** the listing is `CLAIMED` or `RECOVERED` (FR-37, R-10).

Creator view (`toOwnerClaim`): the same claim fields without `listing` and `handover`, plus `handoverInstructions` (what the creator wrote on approval) and `claimant` (`{ name, email }` for the approved claim while the listing is `CLAIMED` or `RECOVERED`, otherwise `null`).

Statuses: `PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`, `CANCELLED`. Every status except `PENDING` is final.

### `POST /api/listings/:id/claims`

Submit a claim (FR-30, US-09). USER only. Body:

| Field | Rule |
|---|---|
| `identifyingDetails` | Required, 20–1000 characters after trimming |
| `additionalInfo` | Optional, up to 500 characters (e.g. when and where it was lost) |

Anything else (`status`, `claimant`, `listing`, `handoverInstructions`, …) is ignored: the claim always starts `PENDING` and belongs to the session user (R-16).

- `201` → `{ "data": { "claim": <claimant view> } }`, plus a `CLAIM_SUBMITTED` activity entry.
- `400 VALIDATION_ERROR` for invalid fields.
- `403 FORBIDDEN`: the listing is your own, or you are an admin (R-2).
- `404 NOT_FOUND`: unknown or malformed id, or a `CLOSED`/`REMOVED` listing you didn't create.
- `409 CONFLICT`: a LOST listing (A1); a listing that isn't `OPEN`; you already claimed it, even if that claim was withdrawn or rejected (A8); or it already has **10** pending claims (R-5).
- `429 RATE_LIMITED`: more than **20 accepted claims per hour per user** or **30 per hour per IP** (NFR-S7). Requests that fail don't count.

### `GET /api/listings/:id/claims`

The review panel (FR-34). Creator only; everyone else, admins included, gets `404`. `200`:

```json
{
  "data": {
    "listing": { "id": "6b2168…", "status": "OPEN", "type": "FOUND" },
    "privateDetails": "Cat sticker on the back, lock screen shows a dog",
    "claims": [<creator view>, ...]
  }
}
```

Every claim on the listing, oldest first. Not paginated: a listing has at most 10 pending claims at a time (L-43).

### `GET /api/claims/mine`

The session user's claims, newest first (FR-32). Query: `page`, `limit` (as for listings). `200` → the page shape (`items`, `page`, `limit`, `total`, `totalPages`, `hasNextPage`, `hasPreviousPage`) with claimant views.

### `GET /api/claims/to-review`

Pending claims on the session user's listings, newest first (FR-38, US-10 AC9). Query: `page`, `limit`. Items carry **no claim text**; the comparison happens on the review endpoint:

```json
{ "id": "6b2168…", "status": "PENDING", "createdAt": "2026-12-15T16:10:00.000Z",
  "listing": { "id": "6b2168…", "title": "Black phone", "type": "FOUND", "status": "OPEN", "viewable": true } }
```

### `GET /api/claims/:id`

One claim. `200` → `{ "data": { "claim": <view>, "viewer": { "role": "claimant" | "owner" } } }`: the claimant gets the claimant view, the listing creator the creator view (without the listing's private details). Anyone else, admins included: `404`.

### `POST /api/claims/:id/approve`

Approve a claim (FR-36, A7). Listing creator only. Body: `{ "handoverInstructions": "…" }`, required, 10–500 characters. Anything else is ignored.

In **one MongoDB transaction**: the listing goes `OPEN` → `CLAIMED`, this claim `PENDING` → `APPROVED`, every other pending claim → `REJECTED` with the note `"Another claim was approved"`, and an activity entry is written for each. If any step fails, none of it is applied.

- `200` → `{ "data": { "claim": <creator view, with the claimant's name and email>, "listing": <owner listing> } }`.
- `400 VALIDATION_ERROR`: missing or invalid `handoverInstructions`.
- `403 FORBIDDEN`: you are the claimant (you can see the claim, but not decide on it).
- `404 NOT_FOUND`: anyone else, admins included, or an unknown or malformed id.
- `409 CONFLICT`: the claim isn't `PENDING`; the listing isn't `OPEN`; another approval for this listing committed first; or the claimant is suspended (R-11). Of two simultaneous approvals on one listing, exactly one gets `200`.

### `POST /api/claims/:id/reject`

Reject a claim (FR-35). Listing creator only. Body: `{ "note": "…" }`, optional, up to 500 characters; the claimant sees it. `200` → `{ "data": { "claim": <creator view>, "listing": <owner listing> } }`. The listing stays `OPEN`. Errors as for approve.

### `POST /api/claims/:id/withdraw`

Withdraw your own claim (FR-33, US-12). Claimant only; anyone else gets `404`. No body. `200` → `{ "data": { "claim": <claimant view> } }`. `409` if it isn't `PENDING`. A withdrawn claim can't be resubmitted (A8).

---

## Activity

A user's view of the activity log (FR-41 to FR-43, US-14). Each entry is:

```json
{
  "id": "…", "action": "CLAIM_APPROVED", "createdAt": "…",
  "listing": { "id": "…", "title": "Black backpack", "type": "FOUND" },
  "cause": null, "changedFields": null, "isMine": false
}
```

- `isMine`: whether the viewer performed the action. There is **no other person** in an entry: no actor, claimant or participant id, name or email, so a finder can't learn who claimed before approving (A4).
- `cause` and `changedFields` are as in the admin feed: changed fields are words (`private details`, never the field name), and no entry holds private details or claim text (FR-42).
- `listing` is `null` for account entries (suspend, reinstate).
- Both endpoints take `page` and `limit` (as for My listings) and return the usual page shape, newest first.

### `GET /api/activity/mine`

Entries the session user performed or took part in (FR-41). Never another user's listings or claims they weren't part of (US-14 AC2). `401` without a session.

### `GET /api/listings/:id/activity`

The listing's timeline (FR-43). **Creator only**: anyone else, admins included, and unknown or malformed ids get `404`.

## Notifications (header badges)

Counts of things **other people** did since the user last opened the matching page. The user's own actions never count. Both routes need a session (`401` without one). The client polls every 10 s while the tab is visible (hidden tabs pause), on every navigation and as soon as the tab is shown again or regains focus, and shows a red dot (not the number) only when a count is above 0.

### `GET /api/notifications`

`200 { data: counts }`. The keys depend on the role:

| Role | Key | Counts | Cleared by opening |
| --- | --- | --- | --- |
| USER | `reviews` | New `PENDING` claims on my listings | `/me/reviews` |
| USER | `claims` | My claims decided by someone else (approved, rejected, cancelled) | `/me/claims` |
| USER | `activity` | New "My activity" entries by someone else, except claim submissions and decisions (already counted above) | `/me/activity` |
| ADMIN | `admin` | New platform activity entries by anyone else | `/admin/activity` |

Each event raises one badge only. A section the user has never checked starts at their first `GET`, so items from before that never count. Counts only: no ids, names or claim text.

### `POST /api/notifications/:section/seen`

Marks `section` as seen now: `204`. A section not in the caller's role list above (or any other name) is `404`.

## Admin moderation

Every route under `/api/admin` needs a session (`401 UNAUTHORIZED` without one) and the `ADMIN` role (`403 FORBIDDEN` for a USER, FR-53). Admins see statuses and the people involved, never verification data (A9): **no admin response contains `privateDetails`, `identifyingDetails`, `additionalInfo`, `handoverInstructions` or `rejectionNote`**, as a field or as text. The admin serializers are explicit allowlists, and a test walks every admin response to check it.

### `GET /api/admin/overview`

Listing and claim counts by status (FR-54), from one `$group` aggregation per collection. Every status is present; a status with no documents is `0`. Numbers only, nothing about any person. `200` →

```json
{
  "data": {
    "listings": { "OPEN": 4, "CLAIMED": 1, "RECOVERED": 0, "CLOSED": 0, "REMOVED": 2 },
    "claims": { "PENDING": 3, "APPROVED": 1, "REJECTED": 0, "WITHDRAWN": 0, "CANCELLED": 5 }
  }
}
```

### `GET /api/admin/listings`

Every listing in every status, including `CLOSED` and `REMOVED` (FR-50). The same query parameters and rules as `GET /api/listings` (`q`, `type`, `category`, `location`, `from`, `to`, `sort`, `page`, `limit`), except `status`:

| Parameter | Values | Default |
|---|---|---|
| `status` | `OPEN`, `CLAIMED`, `RECOVERED`, `CLOSED`, `REMOVED` | none: every status |

Open listings of suspended creators are included (Browse hides them, R-11). Invalid parameters → `400 VALIDATION_ERROR` as for Browse. `200` → a page (same paging fields as Browse) of:

```json
{
  "id": "…", "type": "FOUND", "title": "Black phone", "category": "Electronics",
  "location": "Cafeteria", "eventDate": "2026-12-10", "status": "OPEN",
  "pendingClaimCount": 2, "createdAt": "…"
}
```

### `GET /api/admin/listings/:id`

The admin detail (FR-55). Any status. `404` for an unknown or malformed id. `200`:

```json
{
  "data": {
    "listing": {
      "id": "…", "type": "FOUND", "title": "…", "description": "…", "category": "…",
      "location": "…", "eventDate": "2026-12-10", "status": "OPEN",
      "createdAt": "…", "updatedAt": "…", "claimCount": 3, "pendingClaimCount": 2,
      "closedReason": null, "closedAt": null, "removedReason": null, "removedAt": null,
      "creator": { "id": "…", "name": "Finn Finder", "email": "finn@example.edu" }
    },
    "claims": [
      {
        "id": "…", "status": "PENDING", "createdAt": "…", "updatedAt": "…", "decidedAt": null,
        "claimant": { "id": "…", "name": "Cara Claimant", "email": "cara@example.edu" }
      }
    ]
  }
}
```

Claims are oldest first. Each claim has exactly these fields: status and times, and who made it, never what they wrote.

### `POST /api/admin/listings/:id/remove`

Removes a listing (FR-51, US-15). Body: `{ "reason": string }`, required, 3–500 characters after trimming. In **one transaction**:

1. The listing goes from any status except `REMOVED` to `REMOVED`, with `removedReason` and `removedAt`. `pendingClaimCount` is reset to 0. This is a conditional update, so a removal and a simultaneous creator action or approval can't both apply.
2. Every `PENDING` claim becomes `CANCELLED`, with a `CLAIM_CANCELLED` entry (cause `LISTING_REMOVED`) for the creator and that claimant. Decided claims keep their status: an `APPROVED` claim stays `APPROVED`, but contact details and handover instructions stop showing because the listing is no longer `CLAIMED` or `RECOVERED` (R-10).
3. A `LISTING_REMOVED` entry, with the admin as actor and the creator as participant.

If any step fails, nothing changes. Afterwards the listing is gone from Browse and from other users (`404`); its creator still sees it in My listings with status `REMOVED` and the reason.

- `200` → the admin detail, as from `GET /api/admin/listings/:id`.
- `400 VALIDATION_ERROR`: missing, too short or too long `reason` (`details.fields.reason`).
- `404 NOT_FOUND`: unknown or malformed id.
- `409 CONFLICT`: the listing is already `REMOVED`.

### `GET /api/admin/activity`

Every activity entry on the platform, newest first (FR-52, US-16). Query: `page`, `limit` (as for My listings). `200` → a page of:

```json
{
  "id": "…", "action": "LISTING_REMOVED", "createdAt": "…",
  "actor": { "id": "…", "name": "Ada Admin", "role": "ADMIN" },
  "listingId": "…", "claimId": null, "targetUser": null,
  "listingTitle": "Black phone", "listingType": "FOUND",
  "changedFields": null, "cause": null
}
```

- `action`: `LISTING_CREATED`, `LISTING_UPDATED`, `LISTING_CLOSED`, `LISTING_RECOVERED`, `LISTING_REMOVED`, `CLAIM_SUBMITTED`, `CLAIM_APPROVED`, `CLAIM_REJECTED`, `CLAIM_WITHDRAWN`, `CLAIM_CANCELLED`, `USER_SUSPENDED`, `USER_REINSTATED`.
- `cause` (automatic claim changes): `ANOTHER_CLAIM_APPROVED`, `LISTING_CLOSED`, `LISTING_REMOVED`.
- `changedFields` (edits): field names as words (`title`, `description`, `category`, `location`, `date`, `private details`). It says *that* the private details were edited, never what they say.
- `targetUser` (`{ id, name }`) is set on suspend and reinstate entries, which have no listing.

### `GET /api/admin/users`

Users, newest first (FR-56). Query: `q` (matches name or email, case-insensitive, plain text, at most 100 characters), `page`, `limit`. `200` → a page of:

```json
{ "id": "…", "name": "Sam Student", "email": "sam@example.edu", "role": "USER", "status": "ACTIVE", "createdAt": "…" }
```

Nothing else: never the password hash or the suspension reason.

### `POST /api/admin/users/:id/suspend`

Body `{ "reason": "Posting adverts" }` (required, 3–500 characters, trimmed). Checks run in this order (R-9):

| Case | Response |
|---|---|
| `:id` is the admin making the request | `400 BAD_REQUEST` |
| The target is an admin | `403 FORBIDDEN` |
| No such user, or a malformed id | `404 NOT_FOUND` |
| Missing or invalid reason | `400 VALIDATION_ERROR` (checked before the above) |
| The user isn't `ACTIVE` | `409 CONFLICT` |

On success, one transaction (FR-57):
- the user becomes `SUSPENDED`, with the reason stored;
- every listing they created gets `creatorSuspended: true`, so their Open listings leave Browse (R-11);
- a `USER_SUSPENDED` activity entry is written, with the admin as actor and the user as `targetUser` and participant (R-13).

No listing or claim status changes. The user's existing session gets `403 ACCOUNT_SUSPENDED` on its next request, their login gets the same, and their pending claims can't be approved (`409`, FR-36). `200` → `{ "data": { "user": { …as in the list… } } }`.

### `POST /api/admin/users/:id/reinstate`

No body. The same 400/403/404 checks; `409` if the user isn't `SUSPENDED`. The reverse in one transaction: `ACTIVE`, reason cleared, `creatorSuspended: false` on their listings, a `USER_REINSTATED` entry. `200` → `{ "data": { "user": … } }`.

## Try it with curl

With the API running (`npm run dev`) and no `ALLOWED_EMAIL_DOMAIN` set:

```bash
B=http://localhost:5173/api
curl -s -c jar.txt -H 'Content-Type: application/json' \
  -d '{"name":"Alice Student","email":"alice@example.edu","password":"correct-horse-1"}' $B/auth/register
curl -s -b jar.txt $B/auth/me                                   # 200 with the user
curl -s -b jar.txt -H 'Content-Type: application/json' \
  -d "{\"type\":\"FOUND\",\"title\":\"Black backpack\",\"description\":\"Black backpack with a laptop sleeve\",\"category\":\"Bags\",\"location\":\"Main library\",\"eventDate\":\"$(date +%F)\",\"privateDetails\":\"Cat sticker on the back\"}" \
  $B/listings                                                   # 201; note the listing id
curl -s -b jar.txt "$B/listings?q=back&type=FOUND"              # browse: no privateDetails
curl -s -b jar.txt $B/listings/<id>/private                     # 200 for the creator only
# Claims need a second account: register Bob in another jar, then
#   curl -s -b bob.txt -H 'Content-Type: application/json' \
#     -d '{"identifyingDetails":"Cat sticker on the front pocket, blue lining"}' $B/listings/<id>/claims   # 201
#   curl -s -b jar.txt $B/listings/<id>/claims                  # Alice: private details next to Bob's claim
#   curl -s -b jar.txt -H 'Content-Type: application/json' \
#     -d '{"handoverInstructions":"Library front desk, Mon-Fri 10-5"}' $B/claims/<claimId>/approve      # 200
#   curl -s -b bob.txt $B/claims/mine                           # Bob: handover instructions and Alice's email
curl -s -b jar.txt -H 'Origin: http://evil.example' -X POST $B/auth/logout   # 403 BAD_ORIGIN
curl -s -b jar.txt -c jar.txt -X POST $B/auth/logout -o /dev/null -w '%{http_code}\n'   # 204
curl -s -b jar.txt $B/auth/me                                   # 401
rm jar.txt
```
