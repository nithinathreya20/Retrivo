# Retrivo: Testing

## How to run

```bash
npm test             # server, then client
npm run lint         # ESLint
npm run format:check # Prettier
npm run build        # client production build
```

Server tests start their own in-memory MongoDB replica set and never touch your database. The first run downloads a MongoDB binary.

## Latest results (2026-12-16)

| Check | Result |
|---|---|
| Server tests | **296 passed** (16 files) |
| Client tests | **136 passed** (8 files) |
| Lint, format, build | clean |

## What is tested

**Server** (Vitest + Supertest against the real Express app and a replica set, so transactions behave as in development):

- **Auth:** register, login, logout, session restore; forged, expired and `alg: none` tokens; suspension; origin check; rate limits; production cookie flags.
- **Privacy:** every listing, search, claim, activity and admin response is checked for private fields. Admin responses are searched recursively.
- **Ownership and mass assignment:** other users get 404; `status`, `createdBy`, `role` and `claimant` in bodies are ignored.
- **Search:** keyword, multi-word in any order, every filter alone and combined, paging, invalid input, NoSQL-style keys.
- **Claims:** every rule, plus **real concurrency** (simultaneous approvals, approve vs. close, vs. reject, vs. a new claim, edit vs. first claim) and **rollback** when a step fails.
- **Whole journey over HTTP:** register → report → search → two claims → compare → approve → recover.
- **Database outage:** MongoDB is stopped mid-run, and the API answers 503 without leaking details.
- **Startup:** refuses a standalone MongoDB, a missing index, or the published example secret.

**Client** (Vitest + React Testing Library with a mocked `fetch`): session restore and guards, Browse filters in the URL and debounced search, report and edit forms, claim and review panels, admin tabs, header dots, focus handling, double-click protection, and session expiry mid-use.

**The tests can fail.** Key rules were broken on purpose (the Open check, the Pending check, rejecting competitors, the edit lock, the in-transaction duplicate check, multi-word search), and each break made tests fail.

## Browser check

The real UI was driven once in headless Chrome with four users, against the real API and database: **45 of 45 checks passed**, three runs in a row (2026-12-15). It confirmed that the cookie is unreadable by scripts, private details never appear to other users, the full claim flow works, keyboard focus works, and there's no horizontal scroll at 390 px. It also found one real bug (two quick filter changes lost one of them), which was fixed and now has a test. The script isn't committed, and the run predates the admin and activity pages.

## Not yet checked by hand

Screen readers, Firefox and Safari, real phones, a session expiring by time, and the admin and activity pages in a real browser.
