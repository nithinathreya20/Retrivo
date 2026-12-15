# Retrivo: Code0 Usage

This file records development activities done with **Code0** (the Code-Zero agent in the VS Code extension). It includes only work actually done in Code0 sessions. "Developer verification" stays *Pending* until the developer fills it in.

| # | Date | Activity | Area | Outcome |
|---|---|---|---|---|
| 1 | 2026-12-15 | Requirements and design review of the docs | Requirements / design | 36 findings. The developer's decisions are recorded in PRD §5.1 (R-1 to R-18). |
| 2 | 2026-12-15 | Phase 0 architecture review | Architecture / code review | 0 high, 6 medium, 9 low. Ready for Phase 1 once 2 small fixes are made and 3 more items are done first in Phase 1. |
| 3 | 2026-12-15 | Phase 1 authentication security review | Security / code review | 1 high, 3 medium, 4 low. Fix AU-1 before Phase 2. |

---

## Activity 1: Requirements and design review

**Asked:** find missing workflows, conflicting requirements, missing permissions, security issues, and features that threaten the 48-hour deadline.

**What Code0 did:** read `PRD.md`, `USER_FLOWS.md`, `KNOWN_LIMITATIONS.md` and the AI log, and cross-checked them against each other. No code existed yet, so nothing was run.

**Findings.** The IDs are the ones PRD §5.1 refers to. **Bold** = high severity.

- **Conflicts:**
  - **C-1:** chat decisions (messaging, email verification, encryption) contradicted the PRD.
  - **C-2:** admins could create listings and claims but weren't allowed to use them.
  - C-3: REMOVED listings shown in "My listings"?
  - C-4: 403 meant both "suspended" and "not admin".
  - C-5: wrong status code for a claim on a LOST listing.
  - C-6: forbidden status filter.
  - C-7: order of the suspension checks.
  - C-8: matrix wording.
- **Missing workflows:**
  - **W-1:** no exit from CLAIMED after a failed handover.
  - W-2: approved claim when its listing is removed.
  - W-3: suspended users' content.
  - W-4: finders not told about new claims.
  - W-5: edits while claims are pending.
  - W-6: LOST and FOUND listings not linked.
  - W-7: deliverables undefined.
- **Permissions:**
  - **P-1:** admin acting as a user.
  - P-2: claimant's view of a closed or removed listing.
  - P-3: detail visibility for CLAIMED listings.
  - P-4: editing private details.
  - P-5: who sees suspension entries.
  - P-6: contact details after removal.
- **Security:**
  - **S-1:** throwaway accounts get around "one claim per listing".
  - S-2: login timing reveals registered emails.
  - S-3: CSRF not specified.
  - S-4: finder can edit private details after seeing claims.
  - S-5: mass-assignment tests missing.
  - S-6: private data in plaintext.
  - S-7: `trust proxy`.
  - S-8: seed script behaviour.
- **Deadline risks:**
  - D-1: drop messaging.
  - D-2: drop email verification.
  - D-3: encryption becomes a Could.
  - D-4: ignore earlier out-of-scope suggestions.
  - D-5: build admin user management last.
  - D-6: the "My activity" feed can drop to Should.
  - D-7: Shoulds and Coulds wait.

**Developer verification:** *Pending.*

---

## Activity 2: Phase 0 architecture review

**Asked:** an independent review of the Phase 0 scaffold before starting authentication. Report only, with no automatic changes.

**What Code0 did:**
- Read all of the server source, tests and config, the client scaffold, the root tooling config, the README and the docs, at commit `3257c68`.
- Ran these checks. The results below are real output.

| Command | Result |
|---|---|
| `npm test` | 3 test files, **18 tests passed** |
| `npm run lint` | No problems reported |
| `npm run format:check` | All matched files use Prettier code style |

No source files were changed. Only this document was updated.

**What is already solid:**
- The app factory (`createApp`) is separate from startup, so tests run without a database.
- Config is validated with Zod and frozen, and every problem is listed at once.
- The server refuses to start without a replica set, which transactions need.
- There's one error format, and 500s don't leak details in production.
- `helmet`, a 10 kB body limit, `x-powered-by` disabled, and `trust proxy` off by default.
- Express 5 passes errors from async handlers on automatically, so no wrapper is needed.

### Findings

| ID | Severity | File(s) | Issue | Fix |
|---|---|---|---|---|
| AR-1 | Medium | `server/.env.example:13`, `server/src/config/env.js:9` | The placeholder `JWT_SECRET` is 42 characters long, so it **passes** validation. A copied `.env` runs with a publicly known secret. | Leave the value empty in `.env.example`, or reject the placeholder in the schema. |
| AR-2 | Medium | `server/src/routes/health.routes.js`, `server/tests/app.test.js:9` | The health check returns **200** even when the database is disconnected. | Return 503 when `readyState !== 1`, and update the test. |
| AR-3 | Medium | `server/src/middleware/errorHandler.js` | Only `AppError` and two body-parser errors are mapped. A duplicate key (E11000), Mongoose `CastError` and `ValidationError`, and other 4xx body-parser errors (e.g. 415) all become **500**. Registration needs 409 on a duplicate email. | Map E11000 → 409, CastError → 400 or 404, ValidationError → 400, and pass through any error with `err.expose` and a 4xx `status`. |
| AR-4 | Medium | `server/src/middleware/` (missing) | There's no Zod request-validation middleware, so NFR-S3 has no foundation yet. | Add a `validate({ body, query, params })` middleware that turns Zod issues into `AppError.badRequest(details)`. |
| AR-5 | Medium | `server/src/app.js:23` | NFR-S11's Origin check isn't implemented. `cors()` only sets headers and doesn't block requests. Locally, other `localhost` ports count as *same-site*, so `SameSite=Lax` doesn't protect against them. | Add Origin-check middleware for POST, PATCH and DELETE before the first cookie-authenticated route. |
| AR-6 | Medium | `CLAUDE.md`, `docs/` | `CLAUDE.md` says to follow `ARCHITECTURE.md` and `API_DOCUMENTATION.md`, but neither file exists. The **success** response shape isn't defined anywhere; NFR-D4 covers only errors. | Decide the success shape (e.g. lists as `{ items, page, limit, total, totalPages }`) and create the two docs, or remove the references. |
| AR-7 | Low | `docs/PRD.md` NFR-D4 | The code returns 413, which isn't in the documented list of status codes. | Add 413 to NFR-D4. |
| AR-8 | Low | `server/src/middleware/errorHandler.js` | There's no `res.headersSent` check. | If headers were already sent, call `next(err)`. |
| AR-9 | Low | `server/src/config/env.js` | `CLIENT_ORIGIN` with a trailing slash won't match the browser's Origin header. `JWT_EXPIRES_IN` isn't format-checked, so a bad value fails at login time. `ALLOWED_EMAIL_DOMAIN` isn't lowercased. | Normalise with `new URL(v).origin`, check the expiry format with a regex, and lowercase and trim the domain. |
| AR-10 | Low | `server/src/server.js:23` | Shutdown doesn't wait for `server.close()`, and a second signal runs shutdown again. | Await the close (promisified), then disconnect. Guard against running twice. |
| AR-11 | Low | `server/src/app.js` | API responses have no `Cache-Control`. Private details and claims will pass through them from Phase 2 on. | Set `Cache-Control: no-store` on `/api`. |
| AR-12 | Low | `server/src/` | Only `routes/` exists. NFR-M1 and `CLAUDE.md` require a layered layout; the earlier Code0 chat suggested `modules/`. | Keep the layered layout (`controllers/`, `services/`, `models/`, `validators/`) with feature-named files, and add `routes/index.js`. Don't mix the two styles. |
| AR-13 | Low | `server/tests/` | `connectDB`'s cleanup on failure isn't tested. `mongodb-memory-server` isn't used yet, and its first run downloads a MongoDB binary (L-24). | Add a global setup with `MongoMemoryReplSet` in Phase 1. |
| AR-14 | Low | `client/src/lib/api.js:47` | There's no `delete` helper, although NFR-S11 allows DELETE. | Add it when the first DELETE endpoint exists. |
| AR-15 | Low | `README.md` | The documentation list doesn't link `CODE0_USAGE.md`. | Add the link. |

**Dependencies:** nothing is unnecessary. `bcrypt`, `jsonwebtoken` and `express-rate-limit` are installed but not used yet; that's expected, since Phase 1 uses them. `cors` does nothing behind the Vite proxy but is required by NFR-S6.

### Verdict

**Ready for Phase 1, on conditions:**
1. Fix **AR-1** and **AR-2** first. Both are small.
2. Make **AR-3, AR-4 and AR-5** the first tasks of Phase 1, because the auth endpoints depend on them.
3. Decide the success response shape (**AR-6**) before writing the auth endpoints.

The low findings can be fixed along the way.

**Developer verification:** *Pending.*

---

## Activity 3: Phase 1 authentication security review

**Asked:** trace the auth flows and look for:
- privilege escalation
- password or JWT leakage
- insecure cookies
- CORS or CSRF weaknesses
- authentication bypass
- incorrect middleware ordering
- inconsistent errors
- registration races

Report only, with no automatic changes.

**What Code0 did:**
- Reviewed the **uncommitted** Phase 1 working tree on top of `3257c68`.
- Traced each flow through the code from end to end: register, login and JWT creation, cookie, `requireAuth`, `requireRole`, logout, `/me`, and the client's session restore.
- Ran these checks. The results below are real output.

| Command | Result |
|---|---|
| `npm test -w server` | 5 test files, **73 tests passed** |
| `npm test -w client` | 2 test files, **32 tests passed** |
| `npm run lint` | No problems reported |
| Script: load config with the `.env.example` secret | Accepted (42 characters), which **confirms AU-1** |
| Script: `POST /api/auth/login` with `charset=latin1` | **500** `INTERNAL_ERROR`, which **confirms AU-4** |

No source files were changed.

**Checked and found correct:**
- **Role:** never taken from input. Zod strips it, and the service hard-codes `USER`.
- **Password hash:** never loaded unless asked for (`select: false`), and never serialized (allowlist serializer).
- **JWT:**
  - The token travels only in `Set-Cookie`.
  - HS256 is pinned, so `alg: none` is rejected.
  - Bearer headers are ignored.
- **Cookie:** `HttpOnly`, `SameSite=Lax`, `Secure` in production, a lifetime tied to the JWT expiry, and identical flags when it's cleared.
- **CORS and CSRF:** CORS allows a single origin. The Origin check covers every mutation, and there are no state-changing GETs.
- **Session checks:** `requireAuth` re-reads the user on every request, so suspension and role changes apply at once. `requireRole` uses the role from the database.
- **Login errors:**
  - One generic 401.
  - Equal bcrypt work whether or not the email exists.
  - A suspended status is revealed only after the correct password.
- **Middleware order:** correct.
- **Client:** no token in JavaScript or `localStorage`, the guards wait for the session check, and the `next` redirect is safe.

### Findings

| ID | Severity | File(s) | Issue | Fix |
|---|---|---|---|---|
| AU-1 | **High** | `server/.env.example:16`, `server/src/config/env.js:18` | **AR-1 is still open, and it now matters.** The published placeholder secret passes validation, and anyone who copies `.env.example` signs sessions with it. Anyone who knows it can forge a cookie for any user id. Ids are visible (`/me` returns `id`), and users created by the same server process have near-sequential ObjectIds. That's an **authentication bypass**. | Leave `JWT_SECRET=` empty in the example, and reject the placeholder (or any value containing `replace`) in the schema. Add an env test. |
| AU-2 | Medium | `client/src/auth/AuthProvider.jsx:55-62`, `client/src/components/Layout.jsx:34-42` | If `POST /auth/logout` fails, the UI still shows the user as logged out, but the HttpOnly cookie survives and a reload signs them back in. On a shared computer (US-03), that leaves the session open. The rejected promise from `handleLogout` is also never caught. | Clear local state only after a 204 (or a 401). Otherwise show "Couldn't log out, try again". Add a `catch` in `Layout`. |
| AU-3 | Medium | `server/src/routes/auth.routes.js:10-18`, `server/src/middleware/rateLimit.js` | Register and login share **one** limiter, so it's 10 requests combined per 15 minutes, and successful logins count. Behind the Vite proxy every local client has the same IP, so a normal demo hits 429 for everyone. | Use separate limiters, set `skipSuccessfulRequests: true` on login, and document that the limit is shared locally. |
| AU-4 | Medium | `server/src/middleware/errorHandler.js:25-43` | **AR-3 is partly open.** Body-parser 4xx errors (e.g. 415 for an unsupported charset) become 500 `INTERNAL_ERROR`, with the raw message outside production. | If `err.expose` is set and `err.status` is 4xx, return that status with a generic code. Map `CastError` and `ValidationError` before Phase 2. |
| AU-5 | Low | `server/src/server.js:15-18`, `server/src/services/auth.service.js:32-45` | The registration race relies on the unique email index (catching E11000), but startup never waits for that index to be built. Tests do wait (`tests/support/db.js:17`), so they don't reflect production. On a fresh database, simultaneous first sign-ups could create duplicates, after which the index build fails silently. There's no concurrency test. | Run `await User.init()` after `connectDB` and fail startup if it errors. Add a test that sends two registrations in parallel and expects one 201 and one 409. |
| AU-6 | Low | `server/src/services/adminSeed.service.js:40-44` | `seed:admin --force` on an existing **USER** makes it an ADMIN. Because the role is re-read on every request, every live session of that account becomes an admin session, even though the password was reset. Needs shell access. | With `--force`, only reset accounts that are already ADMIN; refuse to promote a USER. |
| AU-7 | Low | `client/src/auth/AuthProvider.jsx:16-25` | Any failure of the startup `/auth/me` call (server down, 500) is treated as "signed out" and redirects to `/login`. | Treat only 401 as signed out; otherwise show "Can't reach the server" with a Retry button. |
| AU-8 | Low | `server/src/utils/authCookie.js:3` | Once deployed with HTTPS, the cookie could carry the `__Host-` prefix, which stops subdomains from overwriting it. | Use the `__Host-` name in production only. |

**Still open from Activity 2:** AR-2 (health returns 200 with the database down). Accepted limitations, already documented: no token revocation on logout (L-09) and registration email enumeration (L-13).

### Verdict

The auth design is sound, and the tests cover the important boundaries. **Fix AU-1 before Phase 2.** Fix AU-2 to AU-4 during Phase 2. The low items can wait.

**Developer verification:** *Pending.*
