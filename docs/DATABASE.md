# Retrivo: Database

Status: describes the collections **implemented through Phase 2** (users, listings, activity logs), with the Browse indexes revised in the search and discovery work. Claims are not built yet. Requirement IDs refer to [PRD.md](./PRD.md).

MongoDB, accessed through Mongoose 9. Locally it runs as a **single-node replica set** (`rs0`) because multi-document changes use transactions; the server refuses to start against a standalone `mongod` (README "Local MongoDB"). Mongoose `strictQuery` is on, so filter keys that aren't in a schema are ignored (NFR-S8).

---

## 1. Collections

### `users` (`server/src/models/User.js`)

| Field | Type | Notes |
|---|---|---|
| `name` | String, 2–60 | Trimmed |
| `email` | String, ≤ 254 | Trimmed and lowercased before saving; **unique index** |
| `passwordHash` | String | bcrypt, cost 12. `select: false`: never loaded unless a query asks for it |
| `role` | `USER` \| `ADMIN` | Always `USER` from registration; `ADMIN` only via the seed script |
| `status` | `ACTIVE` \| `SUSPENDED` | Checked on every authenticated request |
| `suspendedReason` | String, ≤ 500 | Set by the admin phase |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

### `listings` (`server/src/models/Listing.js`)

| Field | Type | Visibility | Notes |
|---|---|---|---|
| `type` | `LOST` \| `FOUND` | Public | Can't be changed after creation |
| `title` | String, 3–100 | Public | |
| `description` | String, 10–1000 | Public | |
| `category` | One of the 10 categories | Public | From `config/referenceData.js` |
| `location` | String, 2–120 | Public | Free text (A19) |
| `eventDate` | Date | Public | Calendar date of the loss or find, stored as UTC midnight; sent as `YYYY-MM-DD` |
| `privateDetails` | String, 10–1000 | **Creator only** | FOUND only (required there). `select: false` |
| `status` | `OPEN` \| `CLAIMED` \| `RECOVERED` \| `CLOSED` \| `REMOVED` | Public | Default `OPEN`; changed only by conditional updates |
| `createdBy` | ObjectId → users | **Never sent** | Set from the session (A4: reporters stay anonymous) |
| `creatorSuspended` | Boolean | Never sent | Lets Browse hide suspended users' open listings without a join (R-11). Always `false` until the admin phase keeps it in sync |
| `closedReason`, `closedAt` | String ≤ 500, Date | Creator | Set when the creator closes the listing |
| `recoveredAt` | Date | Creator | |
| `removedReason` | String ≤ 500 | Creator | Set by an admin (later phase) |
| `createdAt`, `updatedAt` | Date | `createdAt` public | |

### `activitylogs` (`server/src/models/ActivityLog.js`)

Append-only record of domain events (A15, FR-40). No endpoint reads it yet (the "My activity" feed is a later phase).

| Field | Type | Notes |
|---|---|---|
| `action` | `LISTING_CREATED` \| `LISTING_UPDATED` \| `LISTING_CLOSED` \| `LISTING_RECOVERED` | Claim and admin actions are added later |
| `actor` | ObjectId → users | Who did it |
| `listing` | ObjectId → listings | |
| `participants` | [ObjectId → users] | Who may see the entry in their feed |
| `metadata.listingTitle`, `metadata.listingType` | String | Public values only |
| `metadata.changedFields` | [String] | `LISTING_UPDATED` only: the **names** of edited fields, never their values |
| `createdAt` | Date | No `updatedAt`: entries never change |

## 2. Indexes

| Collection | Index | Used by |
|---|---|---|
| users | `{ email: 1 }` unique | Login, duplicate-registration check |
| listings | `{ status: 1, createdAt: -1, _id: -1 }` | Browse with no type or category filter, newest or oldest first (NFR-D3) |
| listings | `{ status: 1, type: 1, createdAt: -1, _id: -1 }` | Browse filtered by Lost/Found |
| listings | `{ status: 1, category: 1, createdAt: -1, _id: -1 }` | Browse filtered by category (also type + category) |
| listings | `{ createdBy: 1, createdAt: -1 }` | My listings |
| activitylogs | `{ participants: 1, createdAt: -1 }` | The planned activity feed |

### 2.1 How the Browse indexes were chosen

Every Browse query filters on one exact `status` (default `OPEN`) and sorts by `createdAt`, then `_id`. MongoDB can return a page straight from an index, without sorting in memory, only if the index has the **equality** fields first and the **sort** fields next. It then reads entries in page order and stops after one page.

The Phase 2 index `{ status, type, category, createdAt }` didn't meet that rule for most queries: with no `type` filter, `category` and `createdAt` aren't in order after `status`, so MongoDB read every matching entry and sorted them in memory.

Measured with `npm run db:explain -w server` ([server/scripts/explain-browse.js](../server/scripts/explain-browse.js)): 5,000 random listings in a throwaway in-memory MongoDB, about two thirds OPEN, page size 12, the real Browse filter from `buildBrowseQuery`. Numbers are documents read to return one page; random data, so they vary a little between runs.

| Query | No indexes | Phase 2 index | Current indexes |
|---|---|---|---|
| Default (Open, newest) | 5,000, sorted in memory | 3,327, sorted in memory | **12**, no sort |
| `type=FOUND` | 5,000, sorted | 1,706, sorted | **12** |
| `category=Electronics` | 5,000, sorted | 300, sorted | **12** |
| `type` + `category` | 5,000, sorted | 138, sorted | **25** |
| `status=RECOVERED`, oldest | 5,000, sorted | 569, sorted | **12** (index read backwards) |
| `location=library` | 5,000, sorted | 3,327, sorted | **48** |
| `q=bottle` | 5,000, sorted | 3,327, sorted | **118** |
| `from`/`to`, 30 days | 5,000, sorted | 3,327, sorted | 2,168 |
| Page 20 | 5,000, sorted | 3,327, sorted | **240** (skips 228) |

Decisions:

- **Three indexes, not one per filter combination.** `status + createdAt` serves every query without `type`/`category`. Adding one index each for `type` and `category` makes those filters read only matching entries. With both set, MongoDB uses one and checks the other on the documents it reads (25 reads above); a fourth index for that pair isn't worth the extra write cost.
- **`_id` is in each index** because it is the sort tie-breaker, so the index gives the full sort order.
- **No index on `location`, `title` or `description`.** Search is a case-insensitive, unanchored regular expression (A13), which can't use index bounds. With the `createdAt` order from the index, MongoDB still stops once it has a page of matches; the rarer the word, the more it reads (L-19).
- **No `$text` index.** MongoDB text search matches whole words (stemmed) only, so "calc" would not find "Calculator" and partial typing wouldn't work; its relevance sort also conflicts with newest-first. A13 keeps regex.
- **No `eventDate` index.** Tried `{ status, eventDate }`: it read fewer documents (315) for a date range but then had to sort in memory, and the date filter is a Could (FR-24). The range query uses the `createdAt` index and filters as it reads (L-40).
- **`total`** comes from a separate count with the same filter; it has to visit every matching entry, so it costs more than the page itself. Fine at campus scale.
- `explain-browse.js` uses its own in-memory MongoDB and never touches the `.env` database.

An existing development database keeps indexes Mongoose created earlier; Mongoose adds new ones at startup but never drops old ones. To remove the Phase 2 index from a database that has it: `db.listings.dropIndex('status_1_type_1_category_1_createdAt_-1')` in `mongosh`. (The local `retrivo` database had no listings collection when this was written, so it needed nothing.)

## 3. Public and private data

The rule: **private details leave the database only on the creator-only path.** Four independent layers enforce it:

1. **Schema.** `privateDetails` has `select: false`, so every ordinary query (Browse, detail, My listings, updates) loads listings *without* it.
2. **Service.** The only query that adds it back (`.select('+privateDetails')`) is `findOwnListing(..., { withPrivate: true })` in `listing.service.js`, which filters on `{ _id, createdBy: <session user> }`. Anyone else, including admins, gets the same 404 as for a missing listing (NFR-S5, A9).
3. **Serializers.** `listing.serializer.js` has no serializer that combines public fields with private details. `toPublicListing` and `toOwnerListing` are allowlists without it; `toPrivateDetails` returns *only* `{ privateDetails }`, used by `GET /api/listings/:id/private`.
4. **Activity.** Entries store the public title and type, and for edits only the names of changed fields.

`createdBy` is never serialized either, so other users can't tell who reported an item or link two listings to the same person.

The tests check each path: browse, detail (for other users *and* the creator), My listings, search on the private text, the private endpoint for other users and admins, and the stored activity entries (`server/tests/listings.test.js`). Removing `select: false` and spreading the raw document in the serializer makes 36 of those tests fail.

### Why private details are stored as plaintext, not hashed

The brief suggests hashing verification answers where a secure comparison is practical. Here it isn't:

- **The finder has to read them.** Verification is a manual comparison (A2, L-01): the finder reads a claimant's free-text description ("blue case, crack in the top-left corner") and judges whether it matches their own notes. A one-way hash can't be shown to the finder, and two honest free-text descriptions of the same item almost never hash to the same value.
- **An exact-match answer field would be guessable.** Turning this into short exact answers (e.g. "colour of the sticker") would allow automated matching, but the answers would be low-entropy and easy to brute-force, even hashed.

So the protection is **access control** (the four layers above), not hashing. Encryption at rest is a Could (NFR-P6) and is recorded as L-28.

## 4. Writes, transactions and concurrency

- Every listing state change (create, edit, close, recover) runs in a transaction (`db/transaction.js`, `mongoose.connection.transaction`) together with its activity entry: both are saved, or neither is.
- Status changes are **conditional updates**: `findOneAndUpdate({ _id, createdBy, status: <expected> }, ...)`. If another request changed the status first, nothing matches and the API answers 409. A test fires two closes at once and checks that exactly one succeeds and one activity entry is written.
- The driver may retry a transaction after a transient error; because the conditional update re-checks the status, a retry can't apply a stale change.
- Listings are **never hard-deleted** (NFR-D5). The creator closes a listing instead; there is no DELETE route.
- Create and edit write only fields that passed Zod validation. `status`, `createdBy`, `creatorSuspended`, `type` (on edit) and anything else in the request body are stripped before the service sees them (R-16).
