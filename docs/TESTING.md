# Retrivo: Testing

Status as of 2026-12-16, covering the finished MVP: the integration and QA pass, the fixes from Code0's final review, activity feeds, admin moderation and the header notification badges. Every number below comes from an actual run. Requirement IDs refer to [PRD.md](./PRD.md); limitation IDs to [KNOWN_LIMITATIONS.md](./KNOWN_LIMITATIONS.md).

## 1. How to run

```bash
npm test             # server suite, then client suite
npm run test:server  # server only
npm run test:client  # client only
npm run lint         # ESLint, whole repo
npm run format:check # Prettier
npm run build        # client production build
```

The server tests start their own in-memory MongoDB replica set (`mongodb-memory-server`). The first run downloads a MongoDB binary, so it needs internet access (L-24). They never touch your local `retrivo` database.

## 2. Results (2026-12-16)

| Check | Result |
|---|---|
| Server tests | **296 passed**, 16 files |
| Client tests | **135 passed**, 8 files |
| ESLint | clean |
| Prettier | clean |
| Client build | succeeds |
| Browser end-to-end run (§4) | **45 of 45 checks passed**, in three consecutive runs after the last fix (2026-12-15; not repeated since, so it doesn't cover the 2026-12-16 fixes, activity feeds or admin pages) |

## 3. Automated suites

### 3.1 Server (`server/tests/`)

Vitest and Supertest drive the real Express app against a one-member in-memory replica set, so transactions run exactly as in development.

| File | What it covers |
|---|---|
| `env.test.js` | Config validation; the published example secret is refused |
| `connect.test.js` | A standalone MongoDB is refused with setup instructions; a replica set commits a transaction |
| `app.test.js` | Security headers, CORS allowlist, health check (503 without a database), malformed JSON, oversized and unsupported bodies, `trust proxy`, an error after the response started is passed on (AR-8) |
| `auth.test.js` | Register, login, logout, `/me`; password hashing; duplicate and invalid email; missing, invalid, forged and expired tokens; `alg: none`; suspension; roles; origin check; rate limits |
| `adminSeed.test.js` | The admin bootstrap script; it can't be reached over HTTP |
| `listings.test.js` | Create and validation, mass assignment, privacy of every response, the private endpoint, ownership (404 for others), filters, pagination, NoSQL-style query input, state transitions, simultaneous closes, create rate limit |
| `search.test.js` | Real queries against a fixed data set: keyword in title and description, case and partial matches, **several words in any order and across fields** (SD-1), private details never matched, every filter alone and combined, date range, both sorts and the `_id` tie-break, page metadata, every invalid parameter |
| `claims.test.js` | Submit rules, one claim per user, the 10-pending cap, claim rate limits, who may read or decide each claim, privacy of every claim response, contact reveal, approve, reject, withdraw, edit lock, cancel on close, **simultaneous approvals** (5 rounds), approve against close and against reject, **the three races from Code0's claims review** (approve against a new claim, against a withdrawal, and an edit against the first claim; 5 rounds each), **a double claim with the unique index dropped** (CL-1), **rollback** when a step or the audit write fails, append-only activity log |
| `workflow.test.js` | **The whole journey over HTTP with real cookies**: register, logout and log in again, report FOUND, a second user discovers it with search and filters, two users claim, the finder compares, approves one, everyone's view updates, a late claim and a second approval are refused, recover. Also LOST create, edit, close and My listings, and refusal of missing, forged and cross-origin sessions |
| `outage.test.js` | **A real outage**: the database is stopped while the API keeps running. Health answers 503; authenticated reads, Browse and login answer 503 `SERVICE_UNAVAILABLE` with a plain message and no host, port or driver text; each failure is logged as one line |
| `indexes.test.js` | Startup refuses to run when a unique index can't be built (CL-1); My listings and the default Browse are answered from their indexes without an in-memory sort (SD-2, SD-3) |
| `demoSeed.test.js` | The demo data script: five accounts (one admin moderator, one suspended user) with hashed passwords, seven listings including a removed one, a pending and an approved claim; campus domain; refuses to run twice or with a weak password |
| `activity.test.js` | My activity and the listing timeline: only entries the user is involved in, no claimant identity before approval, no private field names or claim text, ordering and paging, timeline for the creator only |
| `admin.test.js` | Every admin route: 401 signed out, 403 for a USER; all statuses listed; a recursive check that no admin response contains private fields; removal cancels pending claims, hides from Browse, keeps approved claims, 409 twice, rolls back, races approval; user search, suspend/reinstate check order, 409s, session and login blocked then restored, Browse hiding, approval blocked, rollback; overview counts with zeros |
| `notifications.test.js` | `/api/notifications`: needs a session; items from before the first check never count; each new claim and decision counts once until its page is opened; a claimant's own withdrawal isn't counted for them but is for the creator; admins get other people's platform activity; sections outside the caller's role are refused |
| `production.test.js` | `NODE_ENV=production`: cookie `HttpOnly`, `SameSite=Lax` and `Secure`, cleared with the same flags; only the configured origin allowed; unexpected errors hidden behind "Something went wrong"; helmet headers (HSTS, CSP, frame options) |

### 3.2 Client (`client/src/**/*.test.*`)

Vitest, jsdom and React Testing Library render the real route table inside the real `AuthProvider`; `fetch` is replaced with a mock that fails the test on any unexpected request.

| File | What it covers |
|---|---|
| `lib/validation.test.js` | Login and register checks, `safeNextPath` |
| `auth/auth.test.jsx` | Session restore and its loading state, **server unreachable or 503 at startup shows a retry instead of signing out** (AU-7), protected and role-only routes, nav by role, login and register errors, safe `next`, logout success and failure, session-ending error codes |
| `pages/listings.test.jsx` | Browse filters in the URL, debounced search, **Clear filters during the debounce** (SD-4), page reset, outdated responses ignored, date range, past-the-end and invalid pages, report form, private details only for the owner, edit diff, **edit page locked once claimed** (CL-2), close |
| `pages/claims.test.jsx` | Claim form validation and body (never the URL), one request per double click, own-claim panel and withdraw, review panel next to the private details, approve and reject confirmations, server 409, edit lock, My claims, Claims to review |
| `pages/activity.test.jsx` | My activity in the nav for USERs only, entries linking to their listing, empty, error with retry, paging; the owner's timeline on the listing page |
| `pages/admin.test.jsx` | Admin tabs; Listings filters in the URL; listing detail with claim statuses and no claim text; removal with a required reason in one request, 409 shown, 404 page; not available to a USER; Activity tab; Users search, suspend with a reason and reinstate; overview counts |
| `components/notifications.test.jsx` | Header red dots only on sections with something new, none when nothing is new; a dot appears when something arrives and clears when its page is opened; admin dot on the Admin link and Activity tab; polling every 10 s while visible, paused while hidden, refresh when shown; account menu opens and closes with mouse and keyboard |
| `pages/integration.test.jsx` | Added in the QA pass: `#claims` deep link focuses the claims; focus moves into each confirmation and the claim form; Lost/Found arrow keys; skip link; double click on Report and Log in sends one request; **session expiring mid-use** goes to login with a notice and `next`; **network failure** shows a message and retry; **503** shows the server's message without logging out; health 503 in the dev check; **two filters changed in the same render both kept** |

### 3.3 Checking that the tests can fail

A test that can't fail proves nothing, so key tests were checked by breaking the code on purpose, running the suite, and restoring it. Each break below made at least one test fail:

- Claims: the listing `OPEN` condition, the claim `PENDING` condition, rejecting competitors, the claimant/creator check, the contact condition, the edit lock, cancelling on close, and the client's double-submit guards and validation.
- Code0 final review (2026-12-16): removing the in-transaction duplicate check failed the CL-1 test; searching `q` as one phrase failed 3 multi-word tests (SD-1); and the 5 new client tests all failed against the previous BrowsePage, EditListingPage and AuthProvider (SD-4, CL-2, AU-7). Code0 had only traced SD-4 in the code; this run reproduced it.
- QA pass: the database-outage 503 mapping (3 failures), the `#claims` jump, focus on open (2), arrow keys, the health 503 in the client, and the disabled Report button.

## 4. Browser end-to-end run

There is no browser test framework in the repository (L-23). For this pass, the real UI was driven in **headless Google Chrome** through the Chrome DevTools Protocol, using a small throwaway Node script (no new dependencies). It ran against:

- the real API on a spare port, with a throwaway database `retrivo_e2e` on the local replica set, dropped afterwards;
- the real Vite dev server and its `/api` proxy, so cookies and the same-origin setup were exercised as in development;
- four separate browser contexts (four users, separate cookie jars).

The script itself is not committed. Every check, all passed:

| Step | Checks |
|---|---|
| 1. A registers | Cookie is `HttpOnly` and `SameSite=Lax`; `document.cookie` can't read it; nothing in `localStorage` or `sessionStorage` |
| 2. A reports a FOUND item | Lands on the new listing with its private details |
| 3–4. B registers and searches | Keyword, type and category together find the item; Browse never shows the private details; empty results and Clear filters work |
| 5. B claims | Required-field error, then Claim pending; focus moves into the claim form; the claimant never sees the private details |
| 6. A reviews | Claims to review lists both claims; "Review" opens the listing at the claims section with focus on it |
| 7. A compares | Every claim card shows the private details next to the claim; no names or emails while pending |
| 8. A approves | Focus moves into the confirmation; it warns that 1 other claim will be rejected |
| 9. Updates | Finder sees Claimed, the approval and the automatic rejection, and no more approve buttons; B sees the handover and finder's email; C sees "Another claim was approved" and no contact; the listing has left the default Browse |
| 10. After resolution | A new user sees "no longer accepting claims" and no claim button |
| LOST and My listings | LOST form has no private section; edit, close with reason; another user's edit URL and the closed listing show 404; My listings shows Closed |
| Sessions | Logout, then a protected page goes to `/login?next=…` and back after login; a session cookie removed mid-use sends the user to login with "Your session has ended" |
| Keyboard | First Tab shows "Skip to main content"; focused links show a 2 px solid outline |
| Errors | A malformed listing id and an unknown route show the 404 page |
| Layout | No horizontal scrolling at 390 px on 10 pages; desktop (1280 px) and mobile screenshots reviewed by eye |
| Console | No JavaScript errors or React warnings for any of the four users |

The API log from the run contained none of the private texts or passwords.

**A bug the browser run found.** One run in four failed at step 4. Repeating step 4 reproduced it 2 times in 20: when two Browse filters changed before the page re-rendered (two quick select changes, or a select change landing at the same moment as the debounced keyword), the second write dropped the first. React Router's `setSearchParams(fn)` hands `fn` the params from the last render rather than the last write. Fixed with `useSearchParamsUpdater` (ARCHITECTURE §6.3). The jsdom test reproduces it in one `act()`, and the browser repeat then passed 40 of 40.

## 5. Manual checks still required

- **Screen reader.** Focus order and ARIA were checked in code and in the browser, but not with NVDA, VoiceOver or Orca.
- **Real mobile devices and other browsers.** Mobile layouts were checked with Chrome's mobile emulation at 390 px. Firefox and Safari, and real phones, were not tested.
- **The admin and activity pages in a browser.** They are covered only by the client tests above; the headless-Chrome run (§4) predates them.
- **Session expiry by time.** Expired tokens are covered by server tests (`auth.test.js`) and the client's reaction to a 401 by client and browser tests; nobody waited out a real `JWT_EXPIRES_IN`.
- **An outage in the browser.** Outage behaviour is covered against a real stopped database in `outage.test.js` and in client tests; the user's local MongoDB was not stopped to watch it in a browser.
