# Retrivo: Code0 Usage

This file records development activities done with **Code0** (the Code-Zero agent in the VS Code extension). It includes only work actually done in Code0 sessions. "Developer verification" stays *Pending* until the developer fills it in.

| # | Date | Activity | Area | Outcome |
|---|---|---|---|---|
| 1 | 2026-12-15 | Requirements and design review of the docs | Requirements / design | 36 findings. The developer's decisions are recorded in PRD §5.1 (R-1 to R-18). |
| 2 | 2026-12-15 | Phase 0 architecture review | Architecture / code review | 0 high, 6 medium, 9 low. Ready for Phase 1 once 2 small fixes are made and 3 more items are done first in Phase 1. |
| 3 | 2026-12-15 | Phase 1 authentication security review | Security / code review | 1 high, 3 medium, 4 low. Fix AU-1 before Phase 2. |
| 4 | 2026-12-15 | Phase 2 listing management review | Security / code review | 0 critical, 0 high, 1 medium (carried over), 4 low. No private-data leak or ownership bypass found. |
| 5 | 2026-12-15 | Phase 3 search and discovery review | Code / performance review | 0 security issues, 1 medium, 3 low. Fix SD-1 before the claims phase. |
| 6 | 2026-12-15 | Phase 4 claims and ownership verification review | Security / concurrency review | 0 critical, 0 high, 0 medium, 2 low. Race-condition probe consistent; fix CL-1 before the admin phase. |
| 7 | 2026-12-16 | Final pre-submission review | Full review | 0 critical, 0 security vulnerabilities, 2 blockers (uncommitted work; admin Musts not built or descoped), 1 medium, 9 low. Core MVP strong. |
| 8 | 2026-12-16 | Remaining-feature analysis, implementation plan and phase prompts | Planning | 9 remaining items found; plan for 6 phases (A–F) written; developer chose phase prompts for Claude Code instead. Code0 wrote no application code. |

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

---

## Activity 4: Phase 2 listing management review

**Asked:** an independent review of Phase 2, covering:
- private-detail exposure
- owner-only access
- where ownership comes from
- changes to other users' reports
- mass assignment
- whether frontend and backend validation match
- pagination and filter safety
- separation of queries from serializers
- edge cases
- whether Phase 1 auth still works

Report only. Mark as confirmed only what there is evidence for.

**What Code0 did:**
- Reviewed the **uncommitted** Phase 2 working tree on top of `792732d`: the listing model, routes, controller, service, validators, serializers, activity log, transaction helper, the client pages and hooks, and `server/tests/listings.test.js`.
- Ran these checks. The results below are real output.

| Command | Result |
|---|---|
| `npm test -w server` | 6 test files, **129 tests passed** (Phase 1 auth tests included) |
| `npm test -w client` | 3 test files, **54 tests passed** |
| `npm run lint` / `npm run build` | No problems reported / build succeeded |
| Script: `validateListing` with an unchanged event date that is 370 days old | Returns an `eventDate` error, which **confirms IM-2** |
| Script: `POST /api/listings` with `charset=latin1` | **500** `INTERNAL_ERROR`, before authentication runs, which **confirms IM-1** |

No source files were changed.

**Checked and found correct.** Each item was read in the code, and most are also covered by existing tests.
- **Private details:**
  - `privateDetails` is `select: false`.
  - No public or owner serializer includes it.
  - The only read path is `GET /:id/private`, which looks the listing up by `{ _id, createdBy: req.user._id }`, so other users and admins get 404.
  - Browse, detail, "My listings" and activity entries never contain it, and searching for the private text doesn't match it (tests at `listings.test.js:202-275`).
- **Ownership:**
  - `createdBy` and `status` are set by the server.
  - Edit, close and recover look up the listing with `createdBy: user._id`, and the conditional update repeats that filter.
  - Another user gets 404.
  - There is no DELETE endpoint.
- **Mass assignment:** Zod strips `createdBy`, `status`, `type` and `creatorSuspended` on create and on edit, and only the parsed fields are written (`$set`).
- **Filters and pagination:**
  - Search text is regex-escaped and length-capped.
  - Every query value must be a single string, and query keys never become MongoDB operators.
  - CLOSED and REMOVED get 400.
  - `limit` is capped at 50, `page` at 10,000, and sorting has a stable `_id` tiebreak.
- **Layering:** services query and enforce the rules, controllers serialize, and serializers are field allowlists.
- **State changes:** status changes are conditional updates inside transactions, and two simultaneous closes are tested.
- **Phase 1:** AU-1, AU-2 and AU-3 from Activity 3 are fixed in the code, and all auth tests still pass.

### Findings

| ID | Severity | File(s) | Problem and realistic scenario | Fix |
|---|---|---|---|---|
| IM-1 | Medium | `server/src/middleware/errorHandler.js:25-43` | **AU-4 is still open, and now covers every listing mutation.** The global `express.json()` rejects an unsupported charset or encoding with a 4xx error, which becomes 500 `INTERNAL_ERROR` with the raw message outside production. This happens before authentication, so any client (a misconfigured script, a scanner) can trigger 500s and error logs on purpose. | Before the 500 fallback: if `err.expose` is set and `err.status` is 4xx, return that status with a generic `BAD_REQUEST` code. Add a test. |
| IM-2 | Low | `client/src/lib/listings.js:78-83`, `client/src/components/ListingForm.jsx:33,112` | The edit form re-validates the **unchanged** event date against "within the last 365 days". *Scenario:* a LOST notice reported 300 days after the loss is still open 70 days later. The owner can't fix even a typo in the title, although the server would accept the change, since `changedFields` doesn't send the date. | In edit mode, validate `eventDate` only if it changed. Don't set `min` on the date input when the stored date is older. |
| IM-3 | Low | `client/src/pages/BrowsePage.jsx:199-213`, `client/src/pages/MyListingsPage.jsx:52-62`, `client/src/components/Pagination.jsx` | A `page` beyond the last page returns `total > 0` with no items. The page then shows "N listings", an empty grid and "Page 3 of 2". *Scenario:* a bookmarked `?page=3` after listings were closed. (Seen in the code; not run.) | When `items` is empty and `page > totalPages`, go to the last page (client side), or clamp on the server. |
| IM-4 | Low | `client/src/pages/BrowsePage.jsx:23-26`, `client/src/pages/MyListingsPage.jsx:11-12` | A hand-edited `?page=abc` is passed to the server as is. The 400 `VALIDATION_ERROR` then shows on Browse as "Please correct the highlighted fields", with no field to correct. (Server behaviour is covered by `listings.test.js:340`.) | Accept only a positive integer for `page` on the client; otherwise drop it. |
| IM-5 | Low (hardening) | `server/src/routes/listing.routes.js:25` | Listing creation isn't rate-limited. *Scenario:* one account scripts thousands of junk listings and floods Browse. The PRD doesn't require a limit here, so this is optional hardening rather than a broken requirement. | Add a per-user limit on `POST /api/listings` (e.g. 20 per hour) using the existing `createRateLimiter`. |

**Must land in Phase 3, not bugs yet:** R-4 (no edits once a claim exists) and FR-14 (closing a listing cancels its pending claims). For now these exist only as comments in `listing.service.js:132` and `:162`. They need code and tests once claims exist. **Still open:** AR-2 (health check returns 200 with the database down).

### Verdict

No critical or high issue was found. The privacy and ownership boundaries hold in code and in tests. Fix IM-1 and IM-2 before Phase 3. The rest are low-priority polish.

**Developer verification:** *Pending.*

---

## Activity 5: Phase 3 search and discovery review

**Asked:** an independent review of search and discovery, covering:
- search correctness and safe handling of input
- combining search with filters
- query validation
- pagination and stable sorting
- index usefulness
- debounce and outdated-response races
- URL syncing
- private-data exclusion
- whether Phases 1 and 2 still work

Report only. Mark as confirmed only what there is evidence for.

**What Code0 did:**
- Reviewed commit `f9ad55c`: the browse query builder and validators, the listing indexes, `explain-browse.js`, `useDebouncedParam`, `useApiQuery`, `BrowsePage`, and the server and client tests.
- Ran these checks. The results below are real output.

| Command | Result |
|---|---|
| `npm test -w server` | 7 test files, **174 tests passed** (Phase 1 and 2 tests included) |
| `npm test -w client` | 3 test files, **66 tests passed** |
| `npm run lint` / `npm run build` | No problems reported / build succeeded |
| Script on an in-memory MongoDB with 5,000 listings (real `buildBrowseQuery`, `explain`) | Confirms **SD-1**, **SD-2** and **SD-3** (numbers below) |

No source files were changed.

**Checked and found correct:**
- **Search input:** regex-escaped and capped at 100 characters. Query keys can't become MongoDB operators, and repeated keys get 400.
- **Filters:** search and all filters are combined with AND (tested). The date range includes both ends, and `from > to` is rejected on both client and server.
- **Pagination:** `limit` is capped at 50 and `page` at 10,000, and `hasNextPage`/`hasPreviousPage` are correct.
- **Sorting:** `createdAt` with an `_id` tiebreak, tested.
- **Outdated responses:** an older answer can never replace newer results (tested).
- **Private data:** public responses still use the allowlist serializer, and private text never matches a search (tested).

### Findings

| ID | Severity | File(s) | Problem and how to reproduce | Fix |
|---|---|---|---|---|
| SD-1 | **Medium** (confirmed) | `server/src/services/listing.service.js:96-99` | `q` is matched as one substring, so its words must appear together and in the same order. With a listing titled "Blue water bottle", `q=water bottle` finds 1, but `q=blue bottle` and `q=bottle blue` find **0**. | Split `q` on whitespace, escape each word, and require every word to match title, description or location. Add tests for words out of order and not next to each other. |
| SD-2 | Low (confirmed) | `server/src/models/Listing.js:56-60`, `server/src/services/listing.service.js:115-123` | The default Browse filter includes `creatorSuspended: false`, which no index covers. So the total count fetches **every** open listing: with 5,000 listings it read 4,166 index entries **and 4,166 full documents**, on every Browse request. `explain-browse.js` measures only the page query, not the count. | Add `creatorSuspended` to the status indexes (e.g. `{ status: 1, creatorSuspended: 1, createdAt: -1, _id: -1 }`), and add the count to `explain-browse.js`. |
| SD-3 | Low (confirmed) | `server/src/models/Listing.js:64` | The My listings index lacks `_id`, so the plan is `SORT <- FETCH <- IXSCAN`, which means MongoDB sorts in memory. Harmless at one user's volume. | Change the index to `{ createdBy: 1, createdAt: -1, _id: -1 }`. |
| SD-4 | Low (traced in code, not run) | `client/src/lib/useDebouncedParam.js:35-51` | Clicking Clear filters while a typed keyword is still waiting (within 400 ms) doesn't cancel it, so the keyword is written back to the URL. *Reproduce:* with `?category=Keys`, type "bottle" and click Clear filters within 400 ms, and the URL becomes `?q=bottle`. The existing test (`listings.test.jsx:477`) clears only after the debounce. | When the URL key is removed from outside, reset the input and its synced value together. Add a test for clicking Clear during the debounce. |

**Missing tests:** multi-word search (SD-1); Clear filters during the debounce (SD-4); an explain-based check that the default Browse count doesn't read full documents (SD-2); My listings order when two listings share a `createdAt`. **Already documented, not counted:** offset pagination shifting when listings are added (L-20), and the leftover Phase 2 index on existing databases (`DATABASE.md:97`).

### Verdict

No security issues; Phases 1 and 2 are unaffected. Fix **SD-1** before the claims phase. SD-2 to SD-4 are small.

**Developer verification:** *Pending.*

---

## Activity 6: Phase 4 claims and ownership verification review

**Asked:** an independent security and correctness review of claims, covering:
- who may submit, and blocking self-claims and claims on LOST or no-longer-open items
- preventing duplicate claims
- keeping claim answers private, with verification info for the owner only
- who may approve or reject
- transaction atomicity and competing approvals
- state changes of competing claims
- the audit log
- frontend assumptions versus backend enforcement
- regressions

Pay special attention to races that sequential tests miss. Report only; mark as confirmed only what there is evidence for.

**What Code0 did:**
- Reviewed the **uncommitted** Phase 4 working tree on top of `f9ad55c`: the claim model, service, controller, routes, validators and serializers, the listing service changes, the activity log, the rate limits, the client claim components, and `server/tests/claims.test.js`.
- Ran a race-condition probe with the real service functions on an in-memory replica set, 15 rounds per scenario, checking afterwards that each listing and its claims were still consistent.
- The results below are real output.

| Command | Result |
|---|---|
| `npm test -w server` | 8 test files, **224 tests passed** (auth, listing and search tests included) |
| `npm test -w client` | 4 test files, **82 tests passed** |
| `npm run lint` / `npm run build` | No problems reported / build succeeded |
| Probe: approve claim A ∥ another user submits | Consistent in 15/15 (13: submit 409; 2: submit committed first, then auto-rejected) |
| Probe: approve claim A ∥ claimant B withdraws | Consistent in 15/15 (withdraw 409) |
| Probe: edit private details ∥ first claim submitted | 15/15 both succeed, always edit first, then claim. The edit lock is never bypassed. |
| Probe: same user submits twice at once, **with** the unique index | 15/15: one 201, one 409, one claim |
| Probe: the same, **without** the unique index | **15/15: two claims created**, which **confirms CL-1** |

No source files were changed.

**Checked and found correct:**
- **Submission:**
  - USER role only; admins get 403.
  - The listing must be FOUND, OPEN and not the claimant's own. This is enforced *inside* the conditional listing update, not only by the earlier checks.
  - At most 10 pending claims per listing, enforced on the listing document.
  - Rate limits per user and per IP.
- **Privacy:**
  - Claim text, handover instructions and notes are never loaded by default.
  - Each reader (claimant, owner) has an allowlist serializer; there is no admin claim serializer.
  - The review panel loads by `{ _id, createdBy: user }`; other users and admins get 404.
  - Contacts and handover details appear only for an APPROVED claim while the listing is CLAIMED or RECOVERED.
- **Decisions:**
  - Only the listing owner may decide; the claimant gets 403, anyone else 404.
  - Approval is one transaction: listing `OPEN → CLAIMED` (the write lock), the conditional claim update, the competing claims rejected, and the audit entries. Rollback is tested.
  - Approve, reject, withdraw and close all write the listing document, so they can't half-apply.
- **Audit log:** stores ids, the public title and type, and a cause code only. Updates and deletes through Mongoose are refused.
- **Client:** shows handover details and contacts only when the server sends them. Hiding buttons is convenience only; the server enforces every rule.

### Findings

| ID | Severity | File(s) | Problem, scenario and why the code isn't enough | Fix | Test? |
|---|---|---|---|---|---|
| CL-1 | Low (confirmed) | `server/src/services/claim.service.js:80, 84-135`, `server/src/server.js` | The "already claimed" check runs **before** the transaction. Inside it, only the unique `(listing, claimant)` index stops a duplicate. Concurrent submissions take turns on the listing write, but the retried one doesn't check again. Startup never awaits index creation (`Model.init()`), and a failed index build is silent. *Scenario:* the index is missing (an early race, or a build that failed on existing data), so one user submits twice at once and gets two claims, i.e. two guesses at the private details (A8). | Repeat `Claim.exists({ listing, claimant })` inside the transaction, after the listing update. After connecting, await `User.init()`, `Listing.init()` and `Claim.init()`, and refuse to start on failure (also fixes AU-5). | Partly: `claims.test.js:247` runs only with the index built |
| CL-2 | Low (seen in the code) | `client/src/pages/EditListingPage.jsx:28` | The edit page checks only `status !== 'OPEN'`, not `claimCount`. *Scenario:* the finder opens `/listings/:id/edit` directly after a claim arrives, edits, and saving fails with 409. The server enforces the lock correctly; the screen is misleading. | Show the "can't be edited" panel when `claimCount > 0`, as `ListingDetailPage.jsx:156` does. | No |

**Race tests worth adding:** approve vs. a new submission; approve vs. a withdrawal of another claim; edit vs. the first submission; double submit with the index dropped. The probe shows the first three behave correctly today; tests would keep them that way.

**Notes for later phases, not bugs now:**
- A future activity feed must not show the claimant's identity (`actor`) to the finder before approval (A4).
- An admin "remove listing" must cancel pending claims and reset `pendingClaimCount` in the same transaction, as closing a listing does.

### Verdict

No critical, high or medium issue was found. The transaction design holds under concurrent requests. Fix **CL-1** before the admin phase. CL-2 is UI polish.

**Developer verification:** *Pending.*

---

## Activity 7: Final pre-submission review

**Asked:** a final independent review of the whole repository before submission (architecture, auth, item CRUD, data separation, search, claims, concurrency, API/client integration, errors, UI/accessibility, configuration and docs), with findings by severity, blockers, fixes and a readiness verdict. Report only; don't invent findings or test runs.

**What Code0 did:**
- Reviewed the working tree on top of `f9ad55c`, including the **uncommitted** Phase 4 claims and Phase 5 QA work.
- Re-checked every open finding from Activities 2–6 against the current code.
- Compared the PRD's Must requirements with what is built.
- No source files were changed. The results below are real output.

| Command | Result |
|---|---|
| `npm test -w server` | 11 test files, **236 tests passed** |
| `npm test -w client` | 5 test files, **96 tests passed** |
| `npm run lint` / `npm run format:check` | No problems / all files formatted |
| `npm run build` | Succeeded (JS 377.81 kB, 113.96 kB gzip) |
| `git ls-files` for `.env` | No `.env` tracked |

Not run: `npm audit`, a browser or screen-reader pass. SD-1 and CL-1 rely on the earlier probes (Activities 5 and 6); that code is unchanged.

**Checked and found correct:** private fields never reach public or admin responses; ownership always comes from the session; state changes are conditional and transactional; production cookie flags and 500 masking are tested; a database outage returns 503 (AR-2 fixed); body-parser errors keep their 4xx status (IM-1 fixed); placeholder secrets are rejected (AU-1 fixed).

### Findings

| ID | Severity | File(s) | Problem and reproduction | Fix |
|---|---|---|---|---|
| FR-1 | **Blocker** | whole repo | All claims (Phase 4) and QA (Phase 5) work is uncommitted; `HEAD` is `f9ad55c`. A clone today has no claims, no claim tests and outdated docs. | Commit the work. |
| FR-2 | **Blocker** (incomplete requirements) | `client/src/pages/AdminPage.jsx`, `docs/PRD.md`, `docs/PROGRESS.md` | Admin moderation (FR-50 to FR-57) and the activity feed (FR-41, FR-43) are not built, but the PRD still marks them **Must**. R-18 allows only FR-56/57 and FR-41 to drop. *Repro:* `npm run seed:admin -w server`, log in as admin, open `/admin` → "Moderation tools are not available yet."; any `/api/admin/...` → 404. | Build a minimal admin (list all listings, remove with reason in a transaction that cancels pending claims), **or** formally descope in PRD §10, KNOWN_LIMITATIONS and the README. |
| SD-1 | Medium (carried) | `server/src/services/listing.service.js:99-101` | The whole query is one regex. *Repro:* a listing titled "Blue water bottle"; search `blue bottle` → 0 results. | Split into words; each must match one of the fields. Add a test. |
| CL-1 | Low (carried) | `server/src/services/claim.service.js:80`, `server/src/server.js` | No duplicate check inside the transaction, no `Model.init()` at startup. | As in Activity 6. |
| CL-2 | Low (carried) | `client/src/pages/EditListingPage.jsx:28` | Edit page ignores `claimCount`; save fails with 409. | As in Activity 6. |
| SD-2 / SD-3 | Low (carried) | `server/src/models/Listing.js:40, 73` | Browse count reads full documents; My listings sorts in memory. | As in Activity 5. |
| SD-4 | Low (carried, traced) | `client/src/lib/useDebouncedParam.js:35-51` | Clear filters during the 400 ms debounce brings the keyword back. | As in Activity 5. |
| AR-8 / AR-10 | Low (carried) | `server/src/middleware/errorHandler.js`, `server/src/server.js` | No `headersSent` guard; shutdown doesn't wait for `server.close()`. | As in Activity 2. |
| AU-7 | Low (carried) | `client/src/auth/AuthProvider.jsx` | A network error on the session check signs the user out. | As in Activity 3. |
| DOC-1 | Low | `README.md` | Doesn't link `docs/CODE0_USAGE.md`; the structure lists only `seed-admin.js` (no `explain-browse.js`); no demo seed data. | Link the file and correct the structure. |

**Missing tests:** multi-word search; double submit with the unique index dropped; the edit-page lock; Clear during the debounce; the three race scenarios from Activity 6; a committed browser end-to-end test (L-23). Manual screen-reader and Firefox/Safari checks are still pending in `docs/TESTING.md`.

### Verdict

- **Blockers:** FR-1 (commit) and FR-2 (build a minimal admin or descope it in the docs).
- **Recommended:** SD-1, CL-1, DOC-1.
- **Non-blocking:** CL-2, SD-2 to SD-4, AR-8, AR-10, AU-7, the missing tests.
- **Readiness:** the core MVP (auth, listings, search, claims with atomic approval) is secure, well tested and well documented, which is strong for a practical MERN assessment. It is ready to submit once the two blockers are resolved.

**Developer verification:** *Pending.*

---

## Activity 8: Remaining-feature analysis, implementation plan and phase prompts

**Asked:** with one day left, analyse the repository and list which features are still missing compared with the original plan. Then plan all of them ("All"), and finally write phase-by-phase prompts for Claude Code instead of building in Code0.

**What Code0 did:**
- Compared `docs/PROGRESS.md`, the PRD requirement tables (§8, §10) and the server routes and services in the working tree.
- Found that the claims work had been committed (`8663170`), which resolves blocker FR-1 from Activity 7.
- **Excluded** features from the original architecture guidance that the PRD now rules out (§10, R-1): photos, messaging, notifications, email verification. Building them would break the agreed MVP scope.
- Listed what was left, in priority order:

| # | Item | PRD | Priority |
|---|---|---|---|
| 1 | Admin listings, detail and removal | FR-50, 51, 53, 55 | Must |
| 2 | Platform activity log for admins | FR-52 | Must |
| 3 | "My activity" feed | FR-41 | Must (may drop to Should, R-18) |
| 4 | Admin users, suspend and reinstate | FR-56, 57 | Must (built last, R-18) |
| 5 | Listing timeline for the owner | FR-43 | Should |
| 6 | Demo data and README API summary | — | Demo |
| 7 | Review fixes CL-1, CL-2, SD-4, AU-7, DOC-1 | — | Recommended |
| 8 | Admin overview counts | FR-54 | Could |
| 9 | Field-level encryption | NFR-P6 | Could |

- Wrote and submitted a Code0 plan for all nine items, in six phases (A–F) with ten tasks. Each phase had its verification commands and named its privacy rules (no private fields in admin responses, no claimant identity in feeds, A4/A9). The developer then asked for prompts instead, so the plan was **not approved or executed**.
- Wrote seven self-contained prompts for Claude Code: 0 (verify the uncommitted fixes), A (admin moderation), B (activity feeds), C (admin users), D (overview counts), E (field encryption), F (final docs). Each prompt names the PRD requirements, the transaction and privacy rules, the tests to write, and asks for real check results with no commit.

**What Code0 did not do:** no application code, tests or docs other than this file. The features built from these prompts were implemented by **Claude Code**, not Code0, so their results are not recorded here (CLAUDE.md).

**Developer verification:** *Pending.*
