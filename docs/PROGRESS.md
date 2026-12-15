# Retrivo: Progress Checklist

Status as of 2026-12-15. A box is ticked only when the code exists **and** its automated tests pass. Items marked "manual check" were also checked by hand with curl through the Vite proxy against a local MongoDB replica set; no browser-based manual check has been done yet. Requirement IDs refer to [PRD.md](./PRD.md).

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
- [x] My listings in every status (FR-17, without the pending-claim counts)
- [x] Edit while Open (FR-13, without the "no claims" condition, which needs claims)
- [x] Close (OPEN, or CLAIMED with a reason) and recover (LOST from OPEN, FOUND from CLAIMED) (FR-14 to FR-16)
- [x] Activity entries written in the same transaction as each change (FR-40, listing events only)
- [x] Mass-assignment protection on create and edit (R-16)
- [x] Client: Browse with filters in the URL, report form (lost/found), detail with owner panel, edit, My listings, close and recover
- [x] Code0 review fixes IM-1 to IM-5: 4xx body-parser errors no longer become 500; editing a listing with an old date; past-the-end and invalid page numbers; per-user limit on creating listings
- [ ] Pending-claim counts on My listings (FR-17, R-6): needs claims (Phase 3)
- [ ] Edit lock once any claim exists (R-4): needs claims (Phase 3)
- [ ] Cancel pending claims when a listing is closed (FR-14): needs claims (Phase 3)

## Search and discovery (requested as "Phase 3"; the PRD's claims phase is still next)

- [x] Keyword search on title, description and location; case-insensitive, partial, regex-escaped; never matches private details (FR-21, A13), manual check
- [x] Filters combined with AND: type, category, location, status, event-date range `from`/`to` (FR-22, FR-24), manual check
- [x] Newest/oldest sort with an `_id` tie-break; page metadata `hasNextPage`/`hasPreviousPage` (FR-23)
- [x] Every invalid query parameter answers 400 on its own field; reversed date range rejected
- [x] Browse indexes replaced after measuring query plans (`npm run db:explain -w server`, DATABASE.md §2.1)
- [x] Client: debounced keyword and location (one request per word), date range inputs, page reset on every filter change, inputs follow the URL, outdated responses ignored, server field messages for bad bookmarked filters
- [x] `server/tests/search.test.js`: real queries against a fixed data set

## Not started

- [ ] Phase 3: claims (submit, review, approve/reject atomically, withdraw, contact reveal, claims to review)
- [ ] Phase 4: activity feed endpoints and page; admin listings, removal, users and suspension
- [ ] Phase 5+: demo seed data, README API summary, end-to-end browser checks
