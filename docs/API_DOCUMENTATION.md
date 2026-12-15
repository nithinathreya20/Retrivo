# Retrivo: API Documentation

Status: documents the endpoints **implemented through Phase 1**. Listing, claim, activity and admin endpoints are planned (PRD §7) and will be added here as they're built. Design background is in [ARCHITECTURE.md](./ARCHITECTURE.md).

Base path: `/api`. Locally the browser uses `http://localhost:5173/api` (Vite proxy); the API itself listens on `http://localhost:5000/api`.

---

## Conventions

### Requests

- Bodies are JSON (`Content-Type: application/json`), at most **10 kB**.
- Unknown body fields are **ignored** (stripped before any handler runs).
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
| 400 | `VALIDATION_ERROR` | A body field is missing or invalid (`details.fields`) |
| 400 | `BAD_REQUEST` | Malformed JSON |
| 401 | `UNAUTHORIZED` | No session, invalid or expired session, or wrong login credentials |
| 403 | `ACCOUNT_SUSPENDED` | The account is suspended. The client should end the session. |
| 403 | `FORBIDDEN` | Signed in, but the role isn't allowed. The client should **not** end the session. |
| 403 | `BAD_ORIGIN` | A state-changing request came from another origin |
| 404 | `NOT_FOUND` | Unknown route |
| 409 | `EMAIL_TAKEN` | Registration with an email that already exists (`details.fields.email`) |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 10 kB |
| 429 | `RATE_LIMITED` | Too many login/register attempts |
| 500 | `INTERNAL_ERROR` | Unexpected error (generic message in production) |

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

Public. Reports whether the API is up and connected to MongoDB.

`200`:

```json
{ "data": { "status": "ok", "database": "connected" } }
```

`database` is `connected` or `disconnected`.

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

---

## Try it with curl

With the API running (`npm run dev`) and no `ALLOWED_EMAIL_DOMAIN` set:

```bash
B=http://localhost:5173/api
curl -s -c jar.txt -H 'Content-Type: application/json' \
  -d '{"name":"Alice Student","email":"alice@example.edu","password":"correct-horse-1"}' $B/auth/register
curl -s -b jar.txt $B/auth/me                                   # 200 with the user
curl -s -b jar.txt -H 'Origin: http://evil.example' -X POST $B/auth/logout   # 403 BAD_ORIGIN
curl -s -b jar.txt -c jar.txt -X POST $B/auth/logout -o /dev/null -w '%{http_code}\n'   # 204
curl -s -b jar.txt $B/auth/me                                   # 401
rm jar.txt
```
