# Retrivo

A privacy-first campus lost-and-found platform. Students report lost and found items, and owners claim found items by describing details only the real owner would know. The finder checks those details against private information they recorded and approves or rejects the claim.

> **Status:** in development. Phase 0 (scaffold), Phase 1 (authentication and reference data), Phase 2 (listings: report, browse, search, detail, edit, close, recover), search and discovery improvements (date range, debounced search, measured indexes) and **claims** (submit, review next to the private details, atomic approval, reject, withdraw, contact reveal, My claims, Claims to review) are implemented, followed by an integration, QA and UI polish pass (see [docs/TESTING.md](docs/TESTING.md)). Activity feeds (My activity, listing timelines) and admin moderation (all listings, removal, platform activity, user suspension and reinstatement) are implemented. See [docs/PROGRESS.md](docs/PROGRESS.md) for the checklist and [docs/PRD.md](docs/PRD.md) for the planned scope.

## Documentation

- [Product requirements](docs/PRD.md)
- [User flows](docs/USER_FLOWS.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API documentation](docs/API_DOCUMENTATION.md)
- [Database](docs/DATABASE.md)
- [Progress checklist](docs/PROGRESS.md)
- [Testing](docs/TESTING.md)
- [Code0 usage](docs/CODE0_USAGE.md): the independent Code0 reviews of this project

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
