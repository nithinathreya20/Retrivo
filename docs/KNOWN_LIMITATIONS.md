# Retrivo: Known Limitations

Status: draft. Updated 2026-12-15 with the Code0 review decisions (PRD §5.1); feature implementation has not started. Every item below is a planned scope or design trade-off made to deliver a secure, complete MVP within 48 hours. None of them is a test finding, because no tests have been run yet. This file will be updated during implementation as real limitations, bugs or skipped requirements come up.

Requirement IDs refer to [PRD.md](./PRD.md).

---

## Verification and trust

| ID | Limitation | Impact | Possible future work |
|---|---|---|---|
| L-01 | Ownership is checked **manually** by the finder, who compares the claim with their private details. The system does not score or match anything automatically. | The finder can make a mistake, or approve a friend in bad faith. | Structured verification questions, a confidence score, an option to escalate to an admin. |
| L-02 | The quality of private details depends on the finder. The UI asks for distinguishing details but cannot force them, and a finder may still put identifying details in the public description. | Weak private details make claims harder to check, and leaked public details make false claims easier. | Warnings that detect patterns such as serial numbers or card numbers in public text; moderation. |
| L-03 | Only the listing creator marks a listing Recovered. The claimant does not confirm. | A dishonest finder could mark an item Recovered without handing it over. | Two-party confirmation (the claimant confirms receipt). |
| L-04 | Once a claim is approved it cannot be undone. If the handover fails, the finder can close the Claimed listing with a reason (R-3), but cannot reopen it for other claimants. | A genuine owner whose claim was rejected because a fraudulent claim was approved has no route back. The finder would have to post a new listing. | A "revoke approval" action that reopens the listing to new claims. |
| L-05 | By design, admins cannot read private details, claim verification text or handover instructions (A9). They can see who is involved and what the statuses are, but cannot settle a "who really owns this" dispute in the app. | Ownership disputes are handled outside Retrivo. | A dispute workflow where the parties choose to share details with a moderator, with audit logging. |
| L-06 | One claim per user per listing, with no resubmission (A8). | A real owner whose first claim was too vague cannot try again. | Allow one resubmission, or let the finder ask a follow-up question. |

## Accounts and security

| ID | Limitation | Impact | Possible future work |
|---|---|---|---|
| L-07 | No email verification (R-1). Only the email domain is checked, and only when `ALLOWED_EMAIL_DOMAIN` is set (A11). It is left empty for local review. | Someone can register an address in the allowed domain that they don't own. With no domain set, anyone can register. | Email verification, campus SSO. |
| L-08 | No password reset or password change. | A user who forgets their password needs a new account. | A reset flow using a time-limited emailed token. |
| L-09 | The JWT is stateless and lasts 1 day, with no refresh token and no server-side revocation (A17). | Logging out clears the cookie in that browser only. A stolen token stays valid until it expires. | A `tokenVersion` field on the user, refresh-token rotation, a session store. |
| L-10 | Rate limits are stored in process memory. | Limits reset when the server restarts and are not shared between instances. | A shared rate-limit store such as Redis. |
| L-11 | **No deployment in the current scope.** The app runs locally only. The Vite dev server proxies `/api` to Express, so the client and API share one origin and the cookie can be `SameSite=Lax`. A production setup hasn't been configured or tested. If the client and API are later hosted on different sites, the cookie would need `SameSite=None; Secure`, which weakens CSRF protection. | Reviewers must run the app locally. | Deploy from a single origin (Express serving the built client, or a host proxy for `/api`). |
| L-12 | Admin accounts are created only through the seed script. Admins can suspend and reinstate users, but cannot change roles or delete accounts. Suspension hides the user's Open listings and blocks approval of their pending claims (R-11), but doesn't close, remove or cancel anything. | Adding an admin means running a script. Permanent cleanup after a suspension means removing listings one by one. | Role management, bulk actions on a suspended user's content. |
| L-12a | Admin views of user identities (names and emails of creators and claimants) are not themselves logged. Only admin *actions* (remove, suspend, reinstate) create activity entries. | Admin browsing of personal data cannot be audited. | Log read access to admin detail views. |
| L-12b | Checking suspension means one extra user lookup per authenticated request. | A small added delay on each request. Acceptable at MVP scale. | Cache the user's status briefly. |
| L-13 | Registration tells users when an email is already registered (409). | An attacker can find out which emails are registered, slowed down by rate limiting. | Return the same response for new and existing emails, and send the details by email (needs email delivery). |

## Product scope

| ID | Limitation | Impact | Possible future work |
|---|---|---|---|
| L-14 | No image uploads (A12). | Listings can be harder to recognise. | Optional photos that are blurred or cropped by default, shown only to the creator. |
| L-15 | No notifications. Users must open the app to see new claims or decisions. "Claims to review" and the pending counts on My listings (R-6) help, but only when the user visits. | Responses are slower. | Email or in-app notifications. |
| L-16 | No in-app messaging. After approval, the two parties coordinate by email (A5). | Coordination happens outside the app, and email addresses are exchanged. | Masked relay messaging. |
| L-17 | Location is free text with no campus map or fixed list of locations. | The same place may be spelled in different ways, which weakens search. | A configurable list of campus locations. |
| L-18 | No automatic expiry of old listings. | Stale Open listings build up. | Auto-close after N days with a reminder. |
| L-19 | Search uses escaped, case-insensitive regex (A13). This cannot use an index efficiently and has no relevance ranking or fuzzy or synonym matching. | Search slows down with large data and results are not ranked by relevance. Acceptable at campus scale. | A MongoDB text index, or a dedicated search engine. |
| L-20 | Pagination is offset-based (A14). | Results can shift between pages while new listings are added, and deep pages get slower. | Cursor-based pagination. |
| L-21 | No real-time updates. | Users must refresh to see changes made by other people. | Polling or WebSockets. |
| L-22 | Single campus, English only, web only. | n/a | Multi-tenant support, i18n, PWA. |

## Engineering

| ID | Limitation | Impact | Possible future work |
|---|---|---|---|
| L-23 | Planned automated tests focus on **server API integration**: auth, authorization, claim lifecycle and privacy checks. Frontend testing will be mostly manual. | UI regressions will not be caught automatically. | Component tests and end-to-end tests with Playwright. |
| L-24 | Tests use `mongodb-memory-server` as a replica set (`MongoMemoryReplSet`), because transactions need one. It downloads a MongoDB binary the first time it runs. | The first test run needs internet access, and tests start more slowly. | Cache the binary in CI. |
| L-25 | Multi-document state changes run in MongoDB transactions (A7, NFR-D1). These need a replica set, so a standalone local `mongod` will not work; the server checks this on startup and exits with setup instructions. If a transaction hits a write conflict, the server returns 409 and does not retry. | Local MongoDB must run as a single-node replica set (`--replSet rs0` plus a one-time `rs.initiate()`; see README). A single member has no redundancy, which is fine for development. In a rare race, the user sees a "please retry" message instead of an automatic retry. | Automatic retry for transient errors, applied only to operations that can safely run again. |
| L-26 | No production observability: logging is basic request logging only, with no metrics or error tracking. | Diagnosing production problems is harder. | Structured logging and error tracking. |
| L-27 | **Multiple accounts can get around "one claim per listing"** (A8). The domain restriction, per-IP claim limit and cap of 10 pending claims per listing (R-5) make guessing slower but cannot stop someone who controls several allowed-domain addresses and IPs. | A determined attacker gets up to 10 guesses at a time per listing. The finder's manual review is the final defence. | Email verification or SSO (one person, one account), flagging similar claims. |
| L-28 | **Private data is plaintext at rest** (R-1). `privateDetails`, `identifyingDetails`, `additionalInfo` and `handoverInstructions` are protected by the API's field allowlists, not by encryption. A default local MongoDB has no encryption at rest and, by default, no authentication on `127.0.0.1`. | Anyone with access to the machine, the database files, a backup or a leaked `MONGODB_URI` can read them. | NFR-P6: application-level AES-256-GCM (Could). |
| L-29 | A LOST listing isn't linked to the FOUND listing that resolves it (R-12). | After their claim is approved, the owner has to mark their own LOST listing Recovered by hand, or it stays Open. | Link them, or prompt the owner in My listings. |
| L-30 | Locally, every request reaches Express through the Vite proxy, so all browsers share one IP for rate limiting, and `trust proxy` is off (NFR-S12). | Testing by hand with many logins can hit the 10-per-15-minutes auth limit for everyone. | Set `TRUST_PROXY` correctly on a real deployment. |
