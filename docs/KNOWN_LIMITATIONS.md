# Retrivo: Known Limitations

Trade-offs made to deliver a secure MVP in 48 hours, with what could come next.

## Verification and trust

| Limitation | Impact | Next step |
|---|---|---|
| The finder checks ownership **by hand**; nothing is matched automatically. | A finder can make a mistake or approve a friend. | Structured questions, escalation to an admin. |
| An approval can't be undone. After a failed handover the finder can only close the listing. | A real owner rejected in favour of a false claim has no way back. | A "revoke approval" action that reopens the listing. |
| One claim per user per listing, with no retry. | An owner whose first claim was too vague can't try again. | Allow one resubmission or a follow-up question. |
| Only the finder marks an item Recovered. | A dishonest finder could mark it without handing it over. | The claimant confirms receipt. |
| Admins can't see private details, by design. | Ownership disputes are settled outside the app. | A dispute flow where both parties agree to share details. |
| Several accounts can get around "one claim per listing". The domain rule, per-IP limits and the 10-pending cap slow this down but can't stop it. | A determined attacker gets several guesses. The finder's review is the last line of defence. | Email verification or campus SSO. |

## Accounts and security

| Limitation | Impact | Next step |
|---|---|---|
| No email verification, password reset or password change. | Anyone can register an address in the allowed domain; a forgotten password means a new account. | Email verification, a reset flow, SSO. |
| Sessions are stateless 1-day JWTs with no server-side revocation. | Logout only clears that browser's cookie; a stolen token works until it expires. | A `tokenVersion` field or refresh-token rotation. |
| Registration reveals whether an email exists (409). | Emails can be enumerated, slowly, because of rate limiting. | Same response for both cases, with details sent by email. |
| Rate limits live in memory. Locally all browsers share one IP through the Vite proxy. | They reset on restart, aren't shared between servers, and testers can lock each other out. | A shared store such as Redis; set `TRUST_PROXY` when deployed. |
| **Private data is plaintext at rest**, protected by API allowlists, not encryption. | Anyone with database or backup access can read it. | AES-256-GCM field encryption (planned as a Could, not built). |
| The activity log is append-only only in the app. | Someone with direct database access could still edit it. | A database user without update or delete rights. |
| `seed:admin --force` turns any existing account with that email into an admin. | Whoever runs it must be sure of the email (shell access only). | Refuse to promote a normal user without an extra flag. |

## Product

| Limitation | Impact | Next step |
|---|---|---|
| **Local only, no deployment.** | Reviewers run it locally. | Deploy from one origin (Express serving the built client). |
| No images. | Items can be harder to recognise. | Optional photos, blurred by default. |
| No email or push notifications; header dots refresh every 10 s while the app is open. | Users away from the app don't hear about new claims. | Email notifications, WebSockets. |
| No in-app messaging; the matched pair see each other's email. | Coordination happens outside the app, and emails are shared. | Masked relay messages. |
| Search is a regular expression: every word must appear; no ranking, typo tolerance or synonyms. | Results are newest first, not best match, and rare words get slower as data grows. Fine for one campus. | A text-search index or a search engine. |
| Offset pagination. | Pages can shift while new listings arrive. | Cursor pagination. |
| Location is free text; the suggestion list ships empty. | The same place can be spelled several ways. | Fill in real campus places. |
| A LOST listing isn't linked to the FOUND listing that resolves it. | The owner must mark their LOST listing Recovered by hand. | Link them, or prompt the owner. |
| Old listings never expire. | Stale Open listings pile up. | Auto-close after N days. |

## Engineering

| Limitation | Impact | Next step |
|---|---|---|
| No browser test framework in the repo. A headless-Chrome check was run by hand but isn't committed. | Layout and timing bugs are caught only when someone runs it. Screen readers, Firefox, Safari and real phones are untested. | Playwright tests in CI. |
| MongoDB must run as a replica set (transactions). Tests download a MongoDB binary on first run. | A plain `mongod` won't work; the first test run needs internet. | None needed for the MVP. |
| During a database outage each request waits up to 10 s before the 503. | A slow failure, but nothing is half-written. | Fail fast while the connection is known to be down. |
| No production monitoring; basic request logging only. | Production problems are harder to diagnose. | Structured logs and error tracking. |
