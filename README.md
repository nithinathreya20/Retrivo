# Retrivo

A privacy-first campus lost-and-found platform. Students report lost and found items, and owners claim found items by describing details only the real owner would know. The finder checks those details against private information they recorded and approves or rejects the claim.

> **Status:** MVP complete for local use (no deployment). Every Must in the [PRD](docs/PRD.md) is implemented: accounts, listings with search and filters, private claims with atomic approval, activity feeds, and admin moderation (listing removal, user suspension, overview counts). 296 server tests (16 files) and 135 client tests (8 files) pass ([docs/TESTING.md](docs/TESTING.md)). Not in the repo: an automated browser end-to-end test. Trade-offs: [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

## Documentation

- [Product requirements](docs/PRD.md)
- [User flows](docs/USER_FLOWS.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API documentation](docs/API_DOCUMENTATION.md)
- [Database](docs/DATABASE.md)
- [Testing](docs/TESTING.md)
- [Code0 usage](docs/CODE0_USAGE.md): the independent Code0 reviews of this project

## Screenshots

**Browse listings.** Signed-in users search by keyword and location, and filter by type, status and the date the item was lost or found. Cards show only public details, and the reporter stays anonymous. The account menu links to My listings, Claims to review, My claims and My activity.

![Browse listings with search filters and the account menu open](docs/screenshots/browse.png)

**Report an item.** The user chooses "I lost something" or "I found something". Public details (title, category, description) are visible to everyone signed in, so the form warns against including serial numbers, names or unique marks. Those belong in the private details section further down the form.

![Report an item form with the Found option selected](docs/screenshots/report-item.png)

**Reviewing a claim.** The finder's own listing shows their private details, which only they can see. Each claim is shown next to them, so the finder can compare the claimant's description with what they recorded and approve or reject it. Here the claim was approved and the item marked Recovered.

![Finder's listing page with private details beside an approved claim](docs/screenshots/claim-review.png)

**Admin moderation.** Admins see listing and claim counts by status, and can browse all listings, the platform activity log and users (suspend or reinstate). Private details, claim text and handover instructions are never shown to admins.

![Admin page with status counts and the listings tab](docs/screenshots/admin.png)

## Tech stack

React + Vite, Tailwind CSS, React Router · Node.js, Express, MongoDB (local, single-node replica set), Mongoose · JWT in HTTP-only cookies, bcrypt, Zod · Vitest, Supertest, mongodb-memory-server, React Testing Library. Plain JavaScript (ES modules) throughout.

## Project structure

```
client/   React app (Vite). Dev server proxies /api to the API. See docs/ARCHITECTURE.md.
server/   Express API, layered: routes -> controllers -> services -> models
  src/
    config/       environment validation (Zod), reference data
    controllers/  HTTP in/out only
    db/           MongoDB connection, replica-set check, transactions
    middleware/   auth, validation, origin check, rate limits, errors
    models/       Mongoose schemas
    routes/       route modules
    serializers/  explicit response shapes
    services/     business logic
    utils/        shared helpers (errors, auth cookie)
    validators/   Zod request schemas
  scripts/  seed-admin.js (admin account), seed-demo.js (demo data),
            explain-browse.js (Browse query plans, in-memory DB)
  tests/    Vitest + Supertest integration tests
docs/     product and design documentation
```

## Getting started

Prerequisites: Node.js 20.19 or later, and MongoDB 7 or later running locally as a single-node replica set (next section).

```bash
npm install
cp server/.env.example server/.env   # then set JWT_SECRET; the default MONGODB_URI is for local MongoDB
npm run dev                          # API on :5000, client on http://localhost:5173
```

Every variable is described in [server/.env.example](server/.env.example).

The Vite dev server proxies `/api` to `http://localhost:5000`. If you change `PORT` in `server/.env`, point the proxy at it when starting the client, e.g. `VITE_API_PROXY_TARGET=http://localhost:5050 npm run dev`.

### Creating the admin account

Admins can't register through the app. Set `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `server/.env` (the password follows the registration rules), then:

```bash
npm run seed:admin -w server               # creates the admin; refuses if the email exists
npm run seed:admin -w server -- --force    # resets that account as an active admin
```

The script never prints the password. You can remove the three values from `.env` afterwards.

### Demo data

For a quick demo, fill an empty development database with five accounts, seven listings (LOST and FOUND), one pending claim, one approved claim, one removed listing and one suspended user:

```bash
DEMO_PASSWORD='choose-one-8+chars' npm run seed:demo -w server
```

- The accounts are `demo.finder`, `demo.owner`, `demo.student`, `demo.spammer` (suspended) and `demo.moderator` (an admin) at `example.edu`, or at `ALLOWED_EMAIL_DOMAIN` if that is set. All five use `DEMO_PASSWORD`, which the script never prints.
- Log in as **demo.moderator** to see the removed advert and the suspended account in the admin area.
- Log in as **demo.finder** to review the pending claim on "Black phone in a blue case". **demo.student**'s claim on "Blue water bottle" is already approved, so both of them see each other's contact details.
- The data goes through the real services, so it follows every rule and writes activity entries.
- It refuses to run if the demo accounts already exist, and with `NODE_ENV=production`.

### Campus email domain

Set `ALLOWED_EMAIL_DOMAIN=college.edu` to allow only addresses at exactly that domain to register. Leave it empty to accept any email domain; that is the default, so reviewers can sign up with any address.

### Reference data

Item categories and optional campus location suggestions live in [server/src/config/referenceData.js](server/src/config/referenceData.js) and are served by `GET /api/reference`. The location list ships empty: add your campus's real places there if you want suggestions in the report form. Location stays free text either way.

### Local MongoDB

Claim approval, closing and removal run in MongoDB transactions, and transactions only work on a replica set. A plain `mongod` is a standalone server, so Retrivo checks on startup and refuses to run against one (KNOWN_LIMITATIONS L-25). A replica set with one member is enough. Set it up once with either option:

**Option A: Docker**

```bash
docker run -d --name retrivo-mongo -p 27017:27017 -v retrivo-mongo:/data/db mongo:8 --replSet rs0 --bind_ip_all
docker exec retrivo-mongo mongosh --quiet --eval "rs.initiate({_id: 'rs0', members: [{_id: 0, host: '127.0.0.1:27017'}]})"
```

Later sessions only need `docker start retrivo-mongo`.

**Option B: MongoDB installed natively** (Community Server plus `mongosh`)

Add this to `/etc/mongod.conf` and restart the service (`sudo systemctl restart mongod`):

```yaml
replication:
  replSetName: rs0
```

Then run once: `mongosh --eval "rs.initiate({_id: 'rs0', members: [{_id: 0, host: '127.0.0.1:27017'}]})"`.

**Either way**, use this connection string in `server/.env`:

```
MONGODB_URI=mongodb://127.0.0.1:27017/retrivo?directConnection=true
```

`directConnection=true` talks to that one member directly instead of discovering the set through the host names in its config. `/retrivo` is the database name; without it MongoDB uses `test`. If the server prints "MongoDB is running as a standalone server", the replica set step was skipped. Tests don't use this database: they start their own in-memory replica set.

The server checks its environment on startup and exits with a list of problems if anything is missing or invalid.

## API summary

All endpoints are under `/api` and return `{ data }` or `{ error: { code, message } }`. Full request and response details: [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md).

| Method | Path                           | Access              | Purpose                                               |
| ------ | ------------------------------ | ------------------- | ----------------------------------------------------- |
| GET    | `/health`                      | Anyone              | API and database status                               |
| GET    | `/reference`                   | Anyone              | Categories and location suggestions                   |
| POST   | `/auth/register`               | Anyone              | Create a USER account and sign in                     |
| POST   | `/auth/login`                  | Anyone              | Sign in (sets the HTTP-only cookie)                   |
| POST   | `/auth/logout`                 | Anyone              | Clear the cookie                                      |
| GET    | `/auth/me`                     | Signed in           | Current user                                          |
| GET    | `/listings`                    | Signed in           | Browse: search, filters, sort, pages                  |
| POST   | `/listings`                    | USER                | Report a LOST or FOUND item                           |
| GET    | `/listings/mine`               | Signed in           | My listings                                           |
| GET    | `/listings/:id`                | Signed in           | Public listing detail                                 |
| GET    | `/listings/:id/private`        | Creator             | Private identifying details                           |
| PATCH  | `/listings/:id`                | Creator             | Edit (locked once claimed)                            |
| POST   | `/listings/:id/close`          | Creator             | Close; cancels pending claims                         |
| POST   | `/listings/:id/recover`        | Creator             | Mark recovered (LOST: from Open; FOUND: once claimed) |
| GET    | `/listings/:id/activity`       | Creator             | Listing timeline                                      |
| GET    | `/listings/:id/claims`         | Creator             | Claims beside the private details                     |
| POST   | `/listings/:id/claims`         | USER, not creator   | Claim a FOUND listing                                 |
| GET    | `/claims/mine`                 | Signed in           | My claims                                             |
| GET    | `/claims/to-review`            | Signed in           | Pending claims on my listings                         |
| GET    | `/claims/:id`                  | Claimant or creator | One claim                                             |
| POST   | `/claims/:id/approve`          | Creator             | Approve (atomic; rejects the others)                  |
| POST   | `/claims/:id/reject`           | Creator             | Reject with an optional note                          |
| POST   | `/claims/:id/withdraw`         | Claimant            | Withdraw a pending claim                              |
| GET    | `/activity/mine`               | Signed in           | My activity                                           |
| GET    | `/notifications`               | Signed in           | Header badge counts (new items per section)           |
| POST   | `/notifications/:section/seen` | Signed in           | Mark a section as seen                                |
| GET    | `/admin/overview`              | ADMIN               | Listing and claim counts by status                    |
| GET    | `/admin/listings`              | ADMIN               | All listings, any status                              |
| GET    | `/admin/listings/:id`          | ADMIN               | Listing, people involved, claim statuses              |
| POST   | `/admin/listings/:id/remove`   | ADMIN               | Remove with a reason                                  |
| GET    | `/admin/activity`              | ADMIN               | Platform activity                                     |
| GET    | `/admin/users`                 | ADMIN               | Search users                                          |
| POST   | `/admin/users/:id/suspend`     | ADMIN               | Suspend with a reason                                 |
| POST   | `/admin/users/:id/reinstate`   | ADMIN               | Reinstate                                             |

## Scripts (run from the repo root)

| Script                                | What it does                                                     |
| ------------------------------------- | ---------------------------------------------------------------- |
| `npm run dev`                         | Starts the API (with `--watch`) and the Vite dev server together |
| `npm test`                            | Runs the server tests, then the client tests                     |
| `npm run test:server` / `test:client` | Runs one suite                                                   |
| `npm run seed:admin -w server`        | Creates the admin account (see above)                            |
| `npm run seed:demo -w server`         | Adds demo accounts, listings and claims (see above)              |
| `npm run db:explain -w server`        | Shows how MongoDB runs Browse queries (throwaway in-memory DB)   |
| `npm run lint`                        | ESLint across client and server                                  |
| `npm run format` / `format:check`     | Prettier                                                         |
| `npm run build`                       | Production build of the client                                   |

## Limitations

The main trade-offs made to ship a secure MVP in 48 hours. The full list, with impact for each, is in [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

- **Local only.** No deployment has been configured or tested (L-11).
- **Manual ownership checks.** The finder compares a claim with their private details by hand; nothing is matched or scored automatically (L-01). Approvals can't be undone (L-04), and admins can't see private details, so ownership disputes are settled outside the app (L-05).
- **Basic accounts.** No email verification, password reset or token revocation; a JWT stays valid for its full day (L-07, L-08, L-09).
- **Private data is plaintext at rest.** It is protected by API field allowlists, not encryption (L-28).
- **In-memory rate limits.** They reset on restart and aren't shared between instances (L-10).
- **Simple search.** Every word must appear as a substring; there is no relevance ranking or typo tolerance, and pagination is offset-based (L-19, L-20).
- **No images, notifications, messaging or real-time updates** (L-14, L-15, L-16, L-21).
- **No committed browser tests.** Server and client tests are automated; browser checks were run by hand (L-23).

## Future work

- Deploy from a single origin, with `TRUST_PROXY` set and a shared rate-limit store such as Redis.
- Email verification or campus SSO, password reset, and refresh-token rotation or a `tokenVersion` for revocation.
- Field-level AES-256-GCM encryption for private details (NFR-P6).
- Structured verification questions, a "revoke approval" action, and claimant confirmation of handover.
- Email or in-app notifications, and masked messaging between finder and owner.
- Optional photos, blurred by default and shown only to the creator.
- A MongoDB text or Atlas Search index, and cursor-based pagination.
- Auto-expiry of stale listings, and linking a LOST listing to the FOUND listing that resolves it.
- Playwright tests for the main flows, run in CI.
