# Retrivo: User Flows

Status: final. Every flow in this document is implemented: authentication (§2), reporting and managing listings (§3.1, §3.3, §4.4), Browse with search and filters (§4.1), claiming, reviewing and tracking claims (§3.2, §4.2, §4.3), activity (§5) and admin (§6). The navigation bar is described in §1. Requirement IDs (FR-xx, US-xx, Ax) refer to [PRD.md](./PRD.md).

Diagrams use Mermaid, which renders on GitHub.

---

## 1. Page and route map

| Route | Page | Access |
|---|---|---|
| `/` | No page of its own: opens `/login`, which sends a signed-in user on to `/browse` | Public |
| `/register` | Register form | Public only |
| `/login` | What Retrivo is and how private verification works (left), login form (right). Returns to the page the user was originally trying to reach | Public only |
| `/browse` | Search, filters, paginated listing grid | USER, ADMIN |
| `/listings/new` | Report an item (LOST/FOUND toggle) | USER only (admins are moderators, R-2) |
| `/listings/:id` | Listing detail; claim form; owner panel with private details, claims and timeline | USER, ADMIN |
| `/listings/:id/edit` | Edit listing (Open and no claims yet, R-4) *(Should)* | Creator |
| `/me/listings` | My listings (with pending-claim counts and a Removed badge) | USER |
| `/me/claims` | My claims, with status, decision note, handover info | USER |
| `/me/reviews` | Claims to review across my FOUND listings (Must, R-6) | USER |
| `/me/activity` | My activity feed | USER |
| `/admin` | Admin: Listings tab (remove), Users tab (suspend or reinstate), Activity tab | ADMIN |
| `/admin/listings/:id` | Admin listing detail: public fields, status, creator identity, claim statuses and claimant identities. No verification data. | ADMIN |
| `*` | 404 | Any |

Navigation bar for a visitor: **Log in · Register**. `/login` and `/register` are full-page, without the header and footer, and exactly one screen tall (the page never scrolls): what Retrivo does on the left, the form on the right. Phones and tablets show only the logo and the form. If the form can't fit (very small screen, zoom), only the form area scrolls. Each links to the other.
Navigation bar for a USER: **Browse · Report item · account menu**. The account menu (the user's initial, plus their name from the `sm` breakpoint) holds **My listings · Claims to review · My claims · My activity · Log out**. On phones, Report item shows as a "+" icon.
Navigation bar for an ADMIN: **Browse · Admin · account menu** (Log out only). Admins don't report or claim items (R-2).
New items show as a red dot (no number) on Claims to review, My claims, My activity and Admin (and on the admin Activity tab). The account menu button shows a red dot on the avatar when any section inside has something new (see API_DOCUMENTATION.md, Notifications).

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
2. The login page is split in two on wide screens: what Retrivo does on the left, the form on the right. On phones and tablets the form comes first. The user submits email and password and the client calls `POST /api/auth/login`.
3. On 401, the page shows the generic message "Invalid email or password". On 429, it shows "Too many attempts, try again later".
4. On 200, the cookie is set and the user is redirected to `next`, or to `/browse` if there is no `next`.
5. On every app load, the client calls `GET /api/auth/me`. On 200 the user is restored; on 401 the app treats the user as signed out. While this request is pending, protected routes show a loading state instead of redirecting.

### 2.3 Log out (US-03)

The user clicks **Log out**. The client calls `POST /api/auth/logout`, the server clears the cookie, the client clears its auth state, and the user is redirected to `/login`.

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
2. The owner panel shows the **private details** card and below it a list of claim cards. Each card shows submission time, status, and the private details **side by side** with the claimant's identifying details and additional info. Pending claims show no name or email.
3. For each `PENDING` claim the finder can:
   - **Reject**: an inline confirmation with an optional note. The card changes to Rejected.
   - **Approve**: an inline confirmation that requires handover instructions and warns *"This will reject the other N pending claims."* The buttons are disabled while the request runs.
     - On success, the listing badge changes to Claimed and the approved card shows the claimant's name and email.
     - On 409 (the listing is no longer Open or the claim has already been decided), the confirmation shows the server's message, which asks the finder to reload.
4. After the handover, the finder clicks **Mark as recovered** and confirms. The listing becomes Recovered.

### 3.3 Close a listing (FR-14)

While a listing is Open, the creator can click **Close listing**. A modal asks for an optional reason, such as "Handed to campus security." On confirm, the listing becomes Closed, any pending claims are cancelled, and the listing disappears from Browse. It stays visible in My listings.

**After a failed handover (R-3):** while a FOUND listing is Claimed, the creator can also click **Close listing**. Here the reason is **required**, for example "Claimant never collected." The listing becomes Closed, the approved claim stays Approved for the record, and the claimant stops seeing the handover instructions and the finder's contact details (R-10).

**Editing (R-4):** the **Edit** button appears only while the listing is Open and has no claims at all. Once any claim arrives, the private details are locked, so the finder can't rewrite them to match a claim.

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
3. The form includes a notice that only the finder will see this and that each user can submit one claim per item.
4. On submit, the client calls `POST /api/listings/:id/claims`. The text is sent in the request body, never in the URL.
   - **201:** the form is replaced by the "Your claim" panel with the status "Claim pending" and a **Withdraw claim** button (with a confirmation).
   - **409** (already claimed, or the listing is no longer open): the page shows the error.
5. On later visits, the detail page shows the user's claim status in place of the button.

### 4.3 Track my claims (US-11, US-12)

`/me/claims` lists each claim with its listing title and type, the claim status badge, and the date. Each status leads to a different next step:

| Claim status | What the claimant sees | Action |
|---|---|---|
| Pending | The claim status and listing status | **Withdraw**, on the listing page |
| Approved (listing Claimed or Recovered) | Handover instructions, finder's name and email, listing status | Contact the finder by email |
| Approved (listing later Closed or Removed) | "Approved. This listing is no longer active." and the listing status. No handover details or contact (R-10). The close reason isn't shown. | None |
| Rejected | Finder's note, or the system note "Another claim was approved" | None (no resubmission, A8) |
| Withdrawn | "You withdrew this claim" | None |
| Cancelled | "The finder closed the listing" | None |

The listing title links to the listing only while it can still be opened (Open, Claimed or Recovered); otherwise the title is shown without a link (R-7).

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
7. Admins cannot approve or reject claims, and cannot report or claim items (R-2).
8. Suspending a user hides their Open listings from Browse and blocks approval of their pending claims (R-11). Reinstating them reverses this.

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
  CLAIMED --> CLOSED: creator closes after failed handover (reason required)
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
| Session expires while the user is on a page | The next API call returns 401 `UNAUTHORIZED`. The client clears its auth state and redirects to `/login?next=…`. |
| A USER gets a 403 that isn't `ACCOUNT_SUSPENDED` (e.g., they opened an admin URL) | An inline error or the 404 page. The user **stays logged in** (R-8). |
| Listing is closed or approved while someone is writing a claim | Submitting returns 409 "This listing is no longer accepting claims". The UI shows the message and reloads the listing. |
| Two browser tabs approve different claims on the same listing | The approvals run as transactions that both write to the listing document, so only one can commit. The other is rolled back and gets 409, and the UI reloads. Nothing is ever half-applied. |
| User is suspended while signed in | Their next API call returns 403 "Account suspended". The client clears its auth state and shows that message on `/login`. |
| User tries to claim a LOST listing (e.g., by calling the API directly) | 409. LOST listings are notices, not claimable items (A1). |
| User opens another user's claim URL or a removed listing | 404 page. Exception: the creator of a Removed listing sees it in My listings with a badge, and a claimant sees its minimal summary in My claims (R-7). |
| A listing already has 10 pending claims | Submitting a claim returns 409 "This item has too many pending claims, try again later" (R-5). |
| The finder approves a claim from a user who has just been suspended | 409. The claim stays Pending, and the finder can reject it (R-11). |
| Malformed ID in the URL | 404 page (the server answers 400 or 404, and the client shows the 404 page). |
| Server or network error | A toast or inline error with a retry option. Form input is kept. |
