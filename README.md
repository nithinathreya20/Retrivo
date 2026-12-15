# Retrivo

A privacy-first campus lost-and-found platform. Students report lost and found items, and owners claim found items by describing details only the real owner would know. The finder checks those details against private information they recorded and approves or rejects the claim.

> **Status:** in development. Phase 0 (project scaffold) is complete. Auth, listings, claims and admin features are **not implemented yet**. See [docs/PRD.md](docs/PRD.md) for the planned scope.

## Documentation

- [Product requirements](docs/PRD.md)
- [User flows](docs/USER_FLOWS.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)

## Tech stack

React + Vite, Tailwind CSS, React Router · Node.js, Express, MongoDB (local, single-node replica set), Mongoose · JWT in HTTP-only cookies, bcrypt, Zod · Vitest + Supertest. Plain JavaScript (ES modules) throughout.

## Project structure

```
client/   React app (Vite). Dev server proxies /api to the API.
server/   Express API
  src/
    config/       environment validation (Zod)
    db/           MongoDB connection
    middleware/   error handling
    routes/       route modules
    utils/        shared helpers
  tests/    Vitest + Supertest API tests
docs/     product and design documentation
```

## Getting started

Prerequisites: Node.js 20.19 or later, and MongoDB 7 or later running locally as a single-node replica set (next section).

```bash
npm install
cp server/.env.example server/.env   # then set JWT_SECRET; the default MONGODB_URI is for local MongoDB
npm run dev                          # API on :5000, client on http://localhost:5173
```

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

| Script                            | What it does                                                     |
| --------------------------------- | ---------------------------------------------------------------- |
| `npm run dev`                     | Starts the API (with `--watch`) and the Vite dev server together |
| `npm test`                        | Runs the server test suite                                       |
| `npm run lint`                    | ESLint across client and server                                  |
| `npm run format` / `format:check` | Prettier                                                         |
| `npm run build`                   | Production build of the client                                   |
