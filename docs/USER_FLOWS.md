# Retrivo: User Flows

Status: draft, written before implementation. These flows describe intended behaviour; none of it is built yet. Requirement IDs (FR-xx, US-xx, Ax) refer to [PRD.md](./PRD.md).

Diagrams use Mermaid, which renders on GitHub.

---

## 1. Page and route map

| Route | Page | Access |
|---|---|---|
| `/` | Landing: what Retrivo is, how private verification works, sign-in and register buttons | Public (signed-in users are redirected to `/browse`) |
| `/register` | Register form | Public only |
| `/login` | Login form (returns to the page the user was originally trying to reach) | Public only |
| `/browse` | Search, filters, paginated listing grid | USER, ADMIN |
| `/listings/new` | Report an item (LOST/FOUND toggle) | USER, ADMIN |
| `/listings/:id` | Listing detail; claim form; owner panel with private details, claims and timeline | USER, ADMIN |
| `/listings/:id/edit` | Edit listing (Open only) *(Should)* | Creator |
| `/me/listings` | My listings | USER, ADMIN |
| `/me/claims` | My claims, with status, decision note, handover info | USER, ADMIN |
| `/me/reviews` | Claims to review across my FOUND listings *(Should)* | USER, ADMIN |
| `/me/activity` | My activity feed | USER, ADMIN |
| `/admin` | Admin: Listings tab (remove), Users tab (suspend or reinstate), Activity tab | ADMIN |
| `/admin/listings/:id` | Admin listing detail: public fields, status, creator identity, claim statuses and claimant identities. No verification data. | ADMIN |
| `*` | 404 | Any |

Navigation bar when signed in: **Browse · Report item · My listings · My claims · Activity · (Admin) · Log out**.

---

## 2. Authentication flows

### 2.1 Register (US-01)

```mermaid
flowchart TD
  A[Visitor opens /register] --> B[Enters name, email, password]
  B --> C{Client-side validation passes?}
  C -- No --> B
  C -- Yes --> D[POST /api/auth/register]
  D --> E{Server validation}
  E -- 400 invalid --> F[Show field errors] --> B
  E -- 409 email taken --> G[Show 'Email is already registered'] --> B
  E -- 201 --> H[Cookie set, user stored in AuthContext] --> I[Redirect to /browse]
```

### 2.2 Log in and session restore (US-02)

1. The user opens a protected page while signed out. The app redirects to `/login?next=/that/page`.
2. The user submits email and password and the client calls `POST /api/auth/login`.
3. On 401, the page shows the generic message "Invalid email or password". On 429, it shows "Too many attempts, try again later".
4. On 200, the cookie is set and the user is redirected to `next`, or to `/browse` if there is no `next`.
5. On every app load, the client calls `GET /api/auth/me`. On 200 the user is restored; on 401 the app treats the user as signed out. While this request is pending, protected routes show a loading state instead of redirecting.

### 2.3 Log out (US-03)

The user clicks **Log out**. The client calls `POST /api/auth/logout`, the server clears the cookie, the client clears its auth state, and the user is redirected to `/`.

---

## 3. Finder flow: from report to recovery

This is the core flow of the product.

```mermaid
sequenceDiagram
  actor F as Finder
  actor O as Owner (claimant)
  participant R as Retrivo

  F->>R: Report FOUND item (public fields + private details)
  R-->>F: Listing OPEN (private details visible only to F)
  O->>R: Browse / search, open listing
  R-->>O: Public fields only, no reporter identity
  O->>R: Submit claim with identifying details
  R-->>O: Claim PENDING
  R-->>F: Claim appears on listing (and in "Claims to review")
  F->>R: Compare claim with private details
  alt Details match
    F->>R: Approve + handover instructions
    R-->>F: Listing CLAIMED; claimant's name & email shown
    R-->>O: Claim APPROVED; instructions + finder's name & email shown
    Note over R: Other PENDING claims → REJECTED (A7)
    F->>O: Physical handover (offline)
    F->>R: Mark listing RECOVERED
    R-->>O: Listing shows Recovered
  else Details don't match
    F->>R: Reject (optional note)
    R-->>O: Claim REJECTED + note
  end
```

### 3.1 Report a found item (US-04)

1. The user opens **Report item** and selects **I found something**.
2. The form asks for:
   - **Public section:** title, category, description, location, date found. Helper text: *"Describe it generally. Don't include serial numbers, names, card numbers or unique marks."*
   - **Private section** (lock icon, highlighted): private details. Helper text: *"Only you will see this. Note details only the real owner would know, such as contents, stickers, wallpaper or damage."*
3. On submit, the client calls `POST /api/listings`. Validation errors appear next to the relevant fields.
4. On success, the app redirects to `/listings/:id`, which shows the owner panel with the private details and "No claims yet".

### 3.2 Review claims (US-10)

1. The finder opens their listing, either from **My listings** or from **Claims to review**.
2. The owner panel shows the **private details** card and below it a list of claim cards. Each card shows submission time, status, identifying details and additional info.
3. For each `PENDING` claim the finder can:
   - **Reject**: a modal with an optional note, then confirm. The card changes to Rejected.
   - **Approve**: a modal that requires handover instructions, with the warning *"This will reject all other pending claims."* Then confirm.
     - On success, the listing badge changes to Claimed and the approved card shows the claimant's name and email.
     - On 409 (the listing is no longer Open or the claim has already been decided), the page shows an error and reloads the data.
4. After the handover, the finder clicks **Mark as recovered** and confirms. The listing becomes Recovered.

### 3.3 Close a listing (FR-14)

While a listing is Open, the creator can click **Close listing**. A modal asks for an optional reason, such as "Handed to campus security." On confirm, the listing becomes Closed, any pending claims are cancelled, and the listing disappears from Browse. It stays visible in My listings.

---

## 4. Owner flows

### 4.1 Search for my item (US-07)

```mermaid
flowchart TD
  A[/browse/] --> B[Enter keyword and/or set filters: type, category, status]
  B --> C[GET /api/listings?q=&type=&category=&status=&page=]
  C --> D{Results?}
  D -- Yes --> E[Grid of cards + pagination] --> F[Open listing detail]
  D -- No --> G[Empty state: 'Nothing matches. Report your lost item?'] --> H[/listings/new with type=LOST/]
```

Filters and page number are stored in the URL query string *(Should, FR-25)*.

### 4.2 Claim an item (US-09)

1. On an Open FOUND listing that the user did not create, the page shows a **This is mine. Claim it** button.
2. The claim form asks for:
   - **Identifying details** (required). Helper text: *"Describe things not shown in the listing, such as contents, marks, wallpaper or serial number."*
   - **Additional info** (optional). For example, when and where the user lost it.
3. The form includes a notice: *"Only the finder will see this. You can submit one claim per item."*
4. On submit, the client calls `POST /api/listings/:id/claims`.
   - **201:** the form is replaced by a "Claim submitted (Pending)" panel.
   - **409** (already claimed, or the listing is no longer open): the page shows the error.
5. On later visits, the detail page shows the user's claim status in place of the button.

### 4.3 Track my claims (US-11, US-12)

`/me/claims` lists each claim with its listing title and type, the claim status badge, and the date. Each status leads to a different next step:

| Claim status | What the claimant sees | Action |
|---|---|---|
| Pending | "Waiting for the finder to review" | **Withdraw** *(Should)* |
| Approved | Handover instructions, finder's name and email, listing status (Claimed or Recovered) | Contact the finder by email |
| Rejected | Finder's note, or the system note | None (no resubmission, A8) |
| Withdrawn | "You withdrew this claim" | None |
| Cancelled | "The listing was closed or removed" | None |

### 4.4 Report a lost item (US-05)

This is the same form as section 3.1 with **I lost something** selected. There is no private section, and nobody can claim a LOST listing (A1). A finder who recognises the item creates a **FOUND** listing for it, and the owner then claims that FOUND listing in the usual way (section 4.2). After the item comes back (for example, someone hands it in through a FOUND listing that the user claims, or it turns up some other way), the creator clicks **Mark as recovered** on their LOST listing.

---

## 5. Activity history (US-14)

`/me/activity` shows a paginated feed, newest first. Example entries:

- "You reported a found item: 'Black backpack'"
- "Someone submitted a claim on your listing 'Black backpack'"
- "Your claim on 'Black backpack' was approved"
- "You marked 'Black backpack' as recovered"

Each entry links to the related listing if the user can still see it. Entries never quote private details or claim text.

---

## 6. Admin flows (US-15, US-16)

1. The admin logs in with the seeded credentials. The **Admin** link appears in the navigation bar.
2. **Listings tab:** the same search and filters as Browse, plus the Closed and Removed statuses. Each row opens the admin listing detail.
3. **Admin listing detail:** shows public fields, status, the creator's name and email, and a claims table with status, dates, and claimant name and email. Private details, claim verification text, handover instructions and rejection notes are **never sent to the browser** (A9).
4. **Remove:** a modal with a required reason, then confirm. In one transaction, the listing becomes Removed, its pending claims are cancelled, and an activity entry is logged.
5. **Users tab:** a searchable, paginated list of users showing name, email, role, status and join date.
   - **Suspend** (USER accounts only): a modal with a required reason. The user's next request fails and they are logged out (US-17).
   - **Reinstate:** restores a suspended user.
   - Admin accounts and the admin's own row have no actions.
6. **Activity tab:** the platform-wide activity log, paginated.
7. Admins cannot approve or reject claims.

```mermaid
flowchart LR
  A[Admin sees abusive listing] --> B[Open admin listing detail]
  B --> C[See creator identity + claim statuses]
  C --> D{Action}
  D -- Content problem --> E[Remove listing with reason]
  D -- Account problem --> F[Users tab → Suspend creator with reason]
  E --> G[Pending claims cancelled, activity logged]
  F --> H[User blocked on next request, activity logged]
```

---

## 7. State diagrams

### 7.1 Listing

```mermaid
stateDiagram-v2
  [*] --> OPEN: created
  OPEN --> CLAIMED: creator approves a claim (FOUND only)
  CLAIMED --> RECOVERED: creator confirms handover
  OPEN --> RECOVERED: creator marks recovered (LOST only)
  OPEN --> CLOSED: creator closes
  OPEN --> REMOVED: admin removes
  CLAIMED --> REMOVED: admin removes
  RECOVERED --> REMOVED: admin removes
  CLOSED --> REMOVED: admin removes
  RECOVERED --> [*]
  CLOSED --> [*]
  REMOVED --> [*]
```

### 7.2 Claim

```mermaid
stateDiagram-v2
  [*] --> PENDING: claimant submits
  PENDING --> APPROVED: listing creator approves
  PENDING --> REJECTED: creator rejects / another claim approved
  PENDING --> WITHDRAWN: claimant withdraws
  PENDING --> CANCELLED: listing closed or removed
  APPROVED --> [*]
  REJECTED --> [*]
  WITHDRAWN --> [*]
  CANCELLED --> [*]
```

---

## 8. Error and edge-case behaviour

| Situation | Behaviour |
|---|---|
| Session expires while the user is on a page | The next API call returns 401. The client clears its auth state and redirects to `/login?next=…`. |
| Listing is closed or approved while someone is writing a claim | Submitting returns 409 "This listing is no longer accepting claims". The UI shows the message and reloads the listing. |
| Two browser tabs approve different claims on the same listing | The approvals run as transactions that both write to the listing document, so only one can commit. The other is rolled back and gets 409, and the UI reloads. Nothing is ever half-applied. |
| User is suspended while signed in | Their next API call returns 403 "Account suspended". The client clears its auth state and shows that message on `/login`. |
| User tries to claim a LOST listing (e.g., by calling the API directly) | 409. LOST listings are notices, not claimable items (A1). |
| User opens another user's claim URL or a removed listing | 404 page. |
| Malformed ID in the URL | 404 page (the server answers 400 or 404, and the client shows the 404 page). |
| Server or network error | A toast or inline error with a retry option. Form input is kept. |
