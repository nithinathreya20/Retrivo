# Retrivo: Progress Checklist

Status as of 2026-12-16. A box is ticked only when the code exists **and** its automated tests pass. Items marked "manual check" were also checked with scripted HTTP requests through the Vite proxy against a local MongoDB replica set. The QA pass also drove the real UI in headless Chrome (TESTING.md §4); no check with a screen reader or on a real phone has been done. Requirement IDs refer to [PRD.md](./PRD.md).

## Phase 0: scaffold

- [x] npm workspaces (`client/`, `server/`), lint, format, test and build scripts
- [x] Environment validation at startup (NFR-M2)
- [x] Security middleware: helmet, CORS allowlist, 10 kB body limit, central error handler
- [x] Local MongoDB replica-set check at startup (NFR-D1)

## Phase 1: accounts and reference data

- [x] Register, login, logout, current user (FR-01 to FR-06), manual check
- [x] JWT in an HTTP-only cookie; user reloaded on every request; suspension blocks access (FR-09)
- [x] Optional campus email domain (FR-08)
- [x] Admin seed script, no public admin creation (FR-07, NFR-S13), manual check
- [x] Origin check, separate login/register rate limits (NFR-S7, NFR-S11)
- [x] Reference data endpoint (A19)
- [x] Client: auth context, session restore, protected and role-restricted routes, login/register pages, logout
- [x] Code0 review fixes AU-1 to AU-3

## Phase 2: listings

- [x] Listing model with private details kept out of every default query (FR-11, NFR-P1)
- [x] Create LOST and FOUND listings; admins refused (FR-10, FR-11, R-2), manual check
- [x] Browse with keyword, type, category, location and status filters, sort, pagination (FR-20 to FR-23), manual check
- [x] Public detail without private details or reporter (FR-26, A4), manual check
- [x] Creator-only private details endpoint (FR-12), manual check
- [x] My listings in every status (FR-17; pending-claim counts added with claims)
- [x] Edit while Open (FR-13; the "no claims" condition added with claims)
- [x] Close (OPEN, or CLAIMED with a reason) and recover (LOST from OPEN, FOUND from CLAIMED) (FR-14 to FR-16)
- [x] Activity entries written in the same transaction as each change (FR-40, listing events only)
- [x] Mass-assignment protection on create and edit (R-16)
- [x] Client: Browse with filters in the URL, report form (lost/found), detail with owner panel, edit, My listings, close and recover
- [x] Code0 review fixes IM-1 to IM-5: 4xx body-parser errors no longer become 500; editing a listing with an old date; past-the-end and invalid page numbers; per-user limit on creating listings
- [x] Pending-claim counts on My listings (FR-17, R-6): done with claims
- [x] Edit lock once any claim exists (R-4): done with claims
- [x] Cancel pending claims when a listing is closed (FR-14): done with claims

## Search and discovery (requested as "Phase 3"; the PRD's claims phase is still next)

- [x] Keyword search on title, description and location; case-insensitive, partial, regex-escaped; never matches private details (FR-21, A13), manual check
- [x] Filters combined with AND: type, category, location, status, event-date range `from`/`to` (FR-22, FR-24), manual check
- [x] Newest/oldest sort with an `_id` tie-break; page metadata `hasNextPage`/`hasPreviousPage` (FR-23)
- [x] Every invalid query parameter answers 400 on its own field; reversed date range rejected
- [x] Browse indexes replaced after measuring query plans (`npm run db:explain -w server`, DATABASE.md §2.1)
- [x] Client: debounced keyword and location (one request per word), date range inputs, page reset on every filter change, inputs follow the URL, outdated responses ignored, server field messages for bad bookmarked filters
- [x] `server/tests/search.test.js`: real queries against a fixed data set

## Claims (requested as "Phase 4"; the PRD's claims phase)

- [x] Claim model with private claim text kept out of every default query; unique (listing, claimant) index (FR-31, NFR-D2)
- [x] Submit on someone else's Open FOUND listing; LOST, not-open, own listing, admins and duplicates refused; 10-pending cap; 20/user and 30/IP per hour (FR-30, R-5, NFR-S7), manual check
- [x] Review panel: every claim next to the private details, creator only (FR-34), manual check
- [x] Approve in one transaction: listing CLAIMED, claim APPROVED, competitors REJECTED, audit entries (FR-36, A7), manual check including two simultaneous approvals
- [x] Reject with an optional note (FR-35); withdraw (FR-33), manual check
- [x] Contact reveal between finder and approved claimant only, ending if the listing is closed (FR-37, R-10), manual check
- [x] My claims with a listing summary that survives closing and removal (FR-32, R-7)
- [x] Claims to review (FR-38)
- [x] Suspended claimant can't be approved (R-11)
- [x] Activity entries for submit, approve, reject, withdraw and cancel, without claim text; model refuses updates and deletes (FR-40, FR-42)
- [x] Mass-assignment protection on claim requests (R-16)
- [x] Client: claim form, own-claim panel with withdraw, review panel with confirmed approve/reject and disabled buttons while sending, My claims, Claims to review, pending counts, edit lock
- [x] `server/tests/claims.test.js`: authorization, privacy, business rules, simultaneous requests, rollback, append-only log

## Integration, QA and UI polish (requested as "Phase 5")

- [x] Every client API call checked against the server routes: URL, method, body, response shape, cookies (`credentials: 'include'`)
- [x] Whole workflow as one server test over HTTP with real cookies (`workflow.test.js`): register, log out and in, report, search, two claims, compare, approve, everyone's view, late claim and second approval refused, recover; LOST create, edit, close
- [x] Same workflow in a real browser (headless Chrome, real API and database): 45 checks, no console errors, no horizontal scrolling at 390 px, manual check
- [x] Fixed: Browse could drop a filter when two changed before a re-render (found in the browser run; `useSearchParamsUpdater`, test added)
- [x] Fixed: "Review" in Claims to review didn't reach the claims section (`#claims`)
- [x] Fixed: a database outage returned 500 with the driver's host and port in development; now 503 `SERVICE_UNAVAILABLE` with a plain message (`outage.test.js` stops a real database)
- [x] Fixed: health check returned 200 with the database down (Code0 AR-2); now 503
- [x] Fixed: keyboard focus was lost when a button opened a confirmation or the claim form; no consistent focus style; no skip link; Lost/Found choice had no arrow keys
- [x] Fixed: empty name on register said "at least 2 characters" instead of "Full name is required"
- [x] Polish: nav wraps on phones; Browse uses two filters per row on phones
- [x] Production settings tested (`production.test.js`): `Secure` cookie, origin allowlist, hidden 500 messages, helmet headers
- [x] Client tests for session expiry mid-use, network failure, 503, and double submit on Report and Log in
- [x] docs/TESTING.md

## Fixes from Code0's final review (2026-12-16)

- [x] SD-1: keyword search matches every word in any order, across fields ("blue bottle" finds "Blue water bottle")
- [x] CL-1: duplicate-claim check repeated inside the transaction; startup waits for every index and refuses to run if one fails (`ensureIndexes`)
- [x] SD-2 / SD-3: `creatorSuspended` added to the Browse indexes (default count reads 0 documents instead of 3,413 at 5,000 listings); `_id` added to the My listings index (no in-memory sort)
- [x] CL-2: the edit page says a claimed listing is locked instead of failing on save
- [x] SD-4: Clear filters during the search debounce no longer brings the keyword back
- [x] AR-8: error handler passes on errors after the response has started; AR-10: shutdown waits for requests to finish and ignores a second signal
- [x] AU-7: a network error or 503 on the startup session check offers a retry instead of signing the user out
- [x] DOC-1: README links CODE0_USAGE.md, lists every script, and documents the new demo data script (`npm run seed:demo -w server`)
- [x] Tests: multi-word search, double claim without the unique index, the edit-page lock, Clear during the debounce, the three races from Code0 Activity 6, startup index failure, demo seed

## Admin listing moderation (2026-12-16)

- [x] `/api/admin` router behind `requireAuth` and `requireRole(ADMIN)`: 401 signed out, 403 for USERs on every route (FR-53)
- [x] All listings in every status, including CLOSED and REMOVED, with Browse's search, filters and paging; suspended creators included (FR-50)
- [x] Admin listing detail: public fields, status, creator name and email, each claim's status, times and claimant (FR-55)
- [x] Remove with a required reason in one transaction: listing REMOVED, pending claims CANCELLED (cause LISTING_REMOVED), activity entry for the creator; 409 if already removed (FR-51, US-15)
- [x] Platform activity feed, newest first, paginated, with the actor's name and role (FR-52, US-16)
- [x] ActivityLog: LISTING_REMOVED, USER_SUSPENDED, USER_REINSTATED, cause LISTING_REMOVED, optional `targetUser`, `{ createdAt: -1 }` index; still append-only
- [x] Admin serializer is an allowlist; a recursive test checks no admin response contains any of the five private field names, as a key or as text (A9)
- [x] `server/tests/admin.test.js` (17): access, every status, privacy, removal effects, APPROVED kept, 409, rollback, removal racing approval (5 rounds)
- [x] Client: Admin area with Listings and Activity tabs, `/admin/listings/:id` with a confirmed removal and required reason; `client/src/pages/admin.test.jsx` (11)

## Activity feeds (2026-12-16)

- [x] `GET /api/activity/mine`: entries the user performed or took part in, newest first, paginated (FR-41); indexes on `{ actor, createdAt }` and `{ listing, createdAt }`
- [x] `GET /api/listings/:id/activity`: the creator's timeline; 404 for everyone else (FR-43)
- [x] One serializer for both: action, time, listing, cause, changed fields as words, `isMine`; no other person's id, name or email (A4); no private text (FR-42)
- [x] `server/tests/activity.test.js` (7): involvement only, no claimant identity, no private names or text, paging and order, creator-only timeline
- [x] Client: My activity page (`/me/activity`, USER nav link), Timeline on the owner panel, labels from the viewer's side; `client/src/pages/activity.test.jsx` (8)

## Admin user management (2026-12-16)

- [x] `GET /api/admin/users`: search by name or email (plain text, at most 100 characters), paged; name, email, role, status and join date only (FR-56)
- [x] Suspend (required reason) and reinstate: self → 400, admin → 403, then a conditional status change or 409 (R-9); one transaction that also syncs `creatorSuspended` on the user's listings and writes USER_SUSPENDED / USER_REINSTATED with the user as participant (FR-57, R-11, R-13). Listing and claim statuses unchanged
- [x] `server/tests/admin.test.js` (+11): route access, search, check order, 409s, session and login blocked then restored, Browse hiding and return, approval blocked, activity entries, no password hash, rollback
- [x] Client: Users tab with search, status badges, suspend with a reason and reinstate, both confirmed; `client/src/pages/admin.test.jsx` (+4)
- [x] Demo seed: a moderator account, a suspended user and a removed listing

## Admin overview (2026-12-16)

- [x] `GET /api/admin/overview`: listing and claim counts by status via `$group`, zeros filled in (FR-54, a Could)
- [x] Stat row at the top of the admin area; tests in `admin.test.js` (+1 counts, +1 access row) and `admin.test.jsx` (+1)

## Final documentation pass (2026-12-16)

- [x] README status and API summary table
- [x] ARCHITECTURE endpoint map and activity/admin sections; API_DOCUMENTATION covers every route
- [x] KNOWN_LIMITATIONS matched to the code (L-37 resolved, L-33 extended, L-53 added)
- [x] TESTING counts from a real run

## Not done (by decision)

- Committed browser end-to-end tests: the headless-Chrome run in TESTING.md §4 is not in the repo (L-23).
