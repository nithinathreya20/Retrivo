# Retrivo: Database

Status: describes the collections **as built**: users, listings, claims and activity logs, with the Browse indexes revised in the search and discovery work. Requirement IDs refer to [PRD.md](./PRD.md).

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
| `suspendedReason` | String, ≤ 500 | Set by an admin when suspending; cleared on reinstatement |
| `seenAt.reviews`, `.claims`, `.activity`, `.admin` | Date | When the user last opened that page; newer items count toward the header badges. Missing = never checked: set to the time of the first check, so older items never count. Only moved forward (`$max`) |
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
| `creatorSuspended` | Boolean | Never sent | Lets Browse hide suspended users' open listings without a join (R-11). Kept in sync by the admin suspend and reinstate transactions |
| `claimCount` | Number, default 0 | Creator | Claims of any status ever made. Editing requires 0 (R-4). Changed only inside claim transactions (§4.1) |
| `pendingClaimCount` | Number, default 0 | Creator | Claims still `PENDING`. Capped at 10 (R-5); shown on My listings (FR-17); set to 0 on approve and close |
| `claimedAt` | Date | Creator | Set when a claim is approved |
| `closedReason`, `closedAt` | String ≤ 500, Date | Creator | Set when the creator closes the listing |
| `recoveredAt` | Date | Creator | |
| `removedReason` | String ≤ 500 | Creator | Set by an admin when removing the listing |
| `createdAt`, `updatedAt` | Date | `createdAt` public | |

### `claims` (`server/src/models/Claim.js`)

One owner's request to get a FOUND item back (FR-30 to FR-39). Never hard-deleted (NFR-D5).

| Field | Type | Visibility | Notes |
|---|---|---|---|
| `listing` | ObjectId → listings | Summary to the claimant | |
| `listingOwner` | ObjectId → users | Never sent | The listing's creator, copied when the claim is made, so "Claims to review" and the reviewer check need no join. A listing's creator never changes |
| `claimant` | ObjectId → users | Never sent | Set from the session (R-16) |
| `identifyingDetails` | String, 20–1000 | **Claimant and creator** | `select: false` |
| `additionalInfo` | String ≤ 500, optional | **Claimant and creator** | `select: false` |
| `handoverInstructions` | String ≤ 500 | **Creator; approved claimant** while the listing is `CLAIMED`/`RECOVERED` | Written on approval. `select: false` |
| `rejectionNote` | String ≤ 500 | **Claimant and creator** | The finder's note, or `"Another claim was approved"`. `select: false` |
| `status` | `PENDING` \| `APPROVED` \| `REJECTED` \| `WITHDRAWN` \| `CANCELLED` | Claimant and creator | Default `PENDING`; changed only by conditional updates; every other status is final |
| `decidedBy` | ObjectId → users | Never sent | The creator (approve, reject, and the automatic rejections and cancellations their action caused) or the claimant (withdraw) |
| `decidedAt` | Date | Claimant and creator | |
| `createdAt`, `updatedAt` | Date | `createdAt` to both | |

Admins see none of the private fields (A9). There is no admin claim serializer with them.

### `activitylogs` (`server/src/models/ActivityLog.js`)

Append-only record of domain events (A15, FR-40). Read by My activity (`GET /api/activity/mine`), the creator's listing timeline (`GET /api/listings/:id/activity`), the admin activity feed (`GET /api/admin/activity`) and the header badges (`/api/notifications`).

| Field | Type | Notes |
|---|---|---|
| `action` | `LISTING_CREATED` \| `LISTING_UPDATED` \| `LISTING_CLOSED` \| `LISTING_RECOVERED` \| `CLAIM_SUBMITTED` \| `CLAIM_APPROVED` \| `CLAIM_REJECTED` \| `CLAIM_WITHDRAWN` \| `CLAIM_CANCELLED` \| `LISTING_REMOVED` \| `USER_SUSPENDED` \| `USER_REINSTATED` | The last three are admin moderation actions |
| `actor` | ObjectId → users | Who did it |
| `listing` | ObjectId → listings | |
| `claim` | ObjectId → claims | Claim events only |
| `targetUser` | ObjectId → users | `USER_SUSPENDED` and `USER_REINSTATED` only: the account the admin acted on. An entry is about either a listing or a user |
| `participants` | [ObjectId → users] | Who may see the entry in their feed |
| `metadata.listingTitle`, `metadata.listingType` | String | Public values only |
| `metadata.changedFields` | [String] | `LISTING_UPDATED` only: the **names** of edited fields, never their values |
| `metadata.cause` | `ANOTHER_CLAIM_APPROVED` \| `LISTING_CLOSED` \| `LISTING_REMOVED` | Automatic rejections and cancellations only |
| `createdAt` | Date | No `updatedAt`: entries never change |

**Append-only.** The app only inserts entries, and there is no HTTP route that changes or deletes them. The model also refuses every Mongoose update, replace and delete (query middleware), and re-saving an existing entry, so a future endpoint or bug can't rewrite history by accident. Someone with direct database access still can (L-42). Claim entries never contain claim text, handover instructions, notes or private details (FR-42); a test checks the stored entries for each.

## 2. Indexes

| Collection | Index | Used by |
|---|---|---|
| users | `{ email: 1 }` unique | Login, duplicate-registration check |
| listings | `{ status: 1, createdAt: -1, _id: -1, creatorSuspended: 1 }` | Browse with no type or category filter, newest or oldest first (NFR-D3) |
| listings | `{ status: 1, type: 1, createdAt: -1, _id: -1, creatorSuspended: 1 }` | Browse filtered by Lost/Found |
| listings | `{ status: 1, category: 1, createdAt: -1, _id: -1, creatorSuspended: 1 }` | Browse filtered by category (also type + category) |
| listings | `{ createdBy: 1, createdAt: -1, _id: -1 }` | My listings, newest first, without an in-memory sort (Code0 SD-3) |
| claims | `{ listing: 1, claimant: 1 }` **unique** | One claim per user per listing, ever (A8, NFR-D2). Its `listing` prefix also serves "every claim on this listing" for the review panel |
| claims | `{ listing: 1, status: 1 }` | A listing's pending claims: rejected on approval, cancelled on close (NFR-D3) |
| claims | `{ claimant: 1, createdAt: -1, _id: -1 }` | My claims, newest first, without an in-memory sort |
| claims | `{ listingOwner: 1, status: 1, createdAt: -1, _id: -1 }` | Claims to review: one creator's pending claims, newest first |
| activitylogs | `{ participants: 1, createdAt: -1 }` | My activity: entries the user takes part in (NFR-D3) |
| activitylogs | `{ actor: 1, createdAt: -1 }` | My activity: entries the user performed (FR-41) |
| activitylogs | `{ listing: 1, createdAt: -1 }` | A listing's timeline (FR-43) |
| activitylogs | `{ createdAt: -1 }` | The admin's platform-wide feed (FR-52) |

The claim indexes follow the same equality-then-sort rule as Browse (§2.1). They weren't measured with `explain`: claim lists are per user or per listing and small (a listing has at most 10 pending claims).

### 2.1 How the Browse indexes were chosen

Every Browse query filters on one exact `status` (default `OPEN`) and sorts by `createdAt`, then `_id`. MongoDB can return a page straight from an index, without sorting in memory, only if the index has the **equality** fields first and the **sort** fields next. It then reads entries in page order and stops after one page.

The earlier index `{ status, type, category, createdAt }` didn't meet that rule for most queries: with no `type` filter, `category` and `createdAt` aren't in order after `status`, so MongoDB read every matching entry and sorted them in memory.

**Startup waits for indexes.** `ensureIndexes()` in [server/src/db/connect.js](../server/src/db/connect.js) builds every model's indexes before the server listens, and the server refuses to start if one fails (for example a unique index over data that already has duplicates). Before this, Mongoose built them in the background and a failure was silent (Code0 CL-1).

Measured with `npm run db:explain -w server` ([server/scripts/explain-browse.js](../server/scripts/explain-browse.js)): 5,000 random listings in a throwaway in-memory MongoDB, about two thirds OPEN, page size 12, the real Browse filter from `buildBrowseQuery`. Numbers are documents read to return one page; random data, so they vary a little between runs.

| Query | No indexes | Earlier index | Current indexes |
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
- **`creatorSuspended` is the last field of each status index** (Code0 SD-2). The default Open filter also checks it (R-11). Without it in the index, the `total` count had to fetch every open listing to read that one field. In the 5,000-listing run, the count for the default Browse read **3,413 documents before and 0 after**, and page 20 read 240 documents before and 12 after: both are now answered from index keys. It sits last so it doesn't change the sort order, and non-Open queries, which don't filter on it, use the same indexes. The script's `countDocsRead` column measures the count's own pipeline.
- **`total`** comes from a separate count with the same filter. With no keyword, location or date it is answered from the index alone; with them it still reads each matching document (3,352 for `q=bottle` in the same run). Fine at campus scale.
- `explain-browse.js` uses its own in-memory MongoDB and never touches the `.env` database.

An existing development database keeps indexes Mongoose created earlier; Mongoose adds new ones at startup but never drops old ones. The old indexes are harmless but redundant (extra work on every write). To remove them in `mongosh`, after the server has started once with the new schema:

```js
db.listings.dropIndex('status_1_type_1_category_1_createdAt_-1')   // earlier index, if present
db.listings.dropIndex('status_1_createdAt_-1__id_-1')              // previous indexes,
db.listings.dropIndex('status_1_type_1_createdAt_-1__id_-1')       // replaced by the ones
db.listings.dropIndex('status_1_category_1_createdAt_-1__id_-1')   // ending in creatorSuspended
db.listings.dropIndex('createdBy_1_createdAt_-1')                  // replaced by ..._id_-1
```

## 3. Public and private data

The rule: **private details leave the database only on the creator-only paths** (`GET /api/listings/:id/private` and the claim review endpoint `GET /api/listings/:id/claims`). Four independent layers enforce it:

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

**Claim text follows the same reasoning** (the claim prompt again asked for hashing or encryption where practical). `identifyingDetails` and `additionalInfo` exist only to be read by the finder next to their private details, so a hash would make them useless. They are protected the same way: `select: false` on the model, loaded only by claim-scoped service functions that check the reader is the claimant or the listing creator, and serialized only by the claimant and creator serializers. Admin, public and activity responses have no claim text (tests in `server/tests/claims.test.js`). The limitation is the same as L-28: plaintext at rest until NFR-P6.

## 4. Writes, transactions and concurrency

Multi-document changes need a **replica set**: MongoDB only supports transactions there. Locally that is the single-node replica set `rs0`; tests use `MongoMemoryReplSet`; the server refuses to start against a standalone `mongod`. There is **no fallback** to unsafe sequential writes.

- Every listing state change (create, edit, close, recover) runs in a transaction (`db/transaction.js`, `mongoose.connection.transaction`) together with its activity entry: both are saved, or neither is.
- Status changes are **conditional updates**: `findOneAndUpdate({ _id, createdBy, status: <expected> }, ...)`. If another request changed the status first, nothing matches and the API answers 409. A test fires two closes at once and checks that exactly one succeeds and one activity entry is written.
- The driver may retry a transaction after a transient error; because the conditional update re-checks the status, a retry can't apply a stale change.
- Listings are **never hard-deleted** (NFR-D5). The creator closes a listing instead; there is no DELETE route.
- Create and edit write only fields that passed Zod validation. `status`, `createdBy`, `creatorSuspended`, `type` (on edit) and anything else in the request body are stripped before the service sees them (R-16). The same goes for claims: `status`, `claimant`, `listing`, `decidedBy` and timestamps are set by the server only.

### 4.1 Claim transactions

The listing document is the **lock** for its claims: every claim transaction writes it with a conditional update. MongoDB lets only one of two transactions that write the same document commit; the other gets a write conflict, and the driver retries it. On the retry the condition is checked again against the committed data, so it fails with 409 instead of applying a stale decision.

| Operation | Conditional writes, in order, in one transaction |
|---|---|
| Submit | Listing `{ status: OPEN, type: FOUND, createdBy ≠ you, pendingClaimCount < 10 }` → `$inc claimCount, pendingClaimCount`; insert the claim (the unique index refuses a second claim by the same user); activity entry |
| Approve | Claimant not suspended; listing `{ createdBy: you, status: OPEN }` → `CLAIMED`, `pendingClaimCount: 0`; claim `{ status: PENDING }` → `APPROVED`; every other `PENDING` claim → `REJECTED` with the system note; activity entries |
| Reject / withdraw | Claim `{ status: PENDING }` → `REJECTED`/`WITHDRAWN`; listing `{ status: OPEN, pendingClaimCount > 0 }` → `$inc pendingClaimCount: -1`; activity entry |
| Close | Listing `{ status: <current> }` → `CLOSED`, `pendingClaimCount: 0`; every `PENDING` claim → `CANCELLED`; activity entries |
| Edit | Listing `{ status: OPEN, claimCount: 0 }` → the changes; activity entry |

Because each of these writes the listing, any two of them on the same listing are serialized: two approvals, an approval and a close, a rejection and an approval, a claim and an edit. If any step matches nothing, the service throws and the whole transaction rolls back. Tests check this with real simultaneous requests and with a forced failure partway through (`server/tests/claims.test.js`, "concurrency" and "transaction rollback").
