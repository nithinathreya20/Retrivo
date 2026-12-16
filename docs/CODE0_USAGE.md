# How I used Code0 on Retrivo

Retrivo is a lost-and-found website for a college campus. Students post things they lost or found. If you think a found item is yours, you claim it by answering a private question only the real owner could answer, and the finder decides whether to hand it over.

I built it in 48 hours. Most of the code was written with Claude Code. I used **Code0**, inside VS Code, for a different job: as a second pair of eyes. When I finished a stage of the project, I asked Code0 to check it the way a strict senior developer or tester would. It read the code, ran the tests and looked for problems. Then I decided what to fix.

So Code0 mostly acted as a **reviewer and planner, not the builder**. It didn't change the application code in these sessions. Where a problem it found was fixed, I made the fix afterwards, outside Code0.

Below are the six sessions that mattered most. There were two smaller check-ins as well (a review of the starting project skeleton and a review of the listing pages). I left them out to keep this short.

| # | Date | What I asked Code0 to do | In one line |
|---|---|---|---|
| 1 | 15 Dec 2026 | Read my plan before any code was written | Found 36 gaps and contradictions in the plan |
| 2 | 15 Dec 2026 | Try to break the login system | Found a way someone could log in as anyone |
| 3 | 15 Dec 2026 | Check the search feature | Found that normal searches were missing results |
| 4 | 15 Dec 2026 | Stress-test claiming an item | Ran a test of many requests at once, which confirmed one small gap |
| 5 | 16 Dec 2026 | Do a final review before submission | Said two things had to be done before I could submit |
| 6 | 16 Dec 2026 | Plan the remaining work for the last day | Gave me a prioritised list and step-by-step instructions |

---

## 1. Reviewing the plan before writing code

**Why:** A mistake in the plan costs much more to fix once it's in the code. Before starting, I wanted someone to read my requirements documents (the PRD, the user flows and the known limitations) and tell me what didn't add up.

**What Code0 did:** It read the three documents side by side and listed 36 problems in five groups: places where the documents contradicted each other, situations the plan never covered, unclear permissions, security risks, and features that put the 48-hour deadline at risk.

**Examples, in plain words:**
- **A dead end.** Once a finder approved a claim, the item was locked as "claimed". If the handover then fell through (the person never showed up), there was no way to undo it, and the item was stuck forever.
- **A loophole.** The rule was "one claim per person per item". But someone could make a second account and guess the answer again.
- **Too much for 48 hours.** In-app chat, email verification and encrypting stored data were all in the plan. Code0 said to drop or postpone them so the core features would actually be finished.

**What I did with it:** I went through every point and recorded my decision in the PRD. I dropped chat and email verification and moved encryption to "nice to have". For the stuck item, the finder can now close it with a short reason.

**Screenshots from Code0:**

Before this review, I had asked Code0 to suggest an architecture for the app. It ended with a few decisions for me to make, and I chose campus-verified users only, encrypting private details, and threaded messages:

![Code0's architecture suggestion, ending with the decisions I had to make](images/code0/architecture-chat.png)

In the review, Code0 pointed out that those three choices contradicted my own PRD. It also listed the gaps it found by category:

![Code0's requirements review, with findings grouped by category](images/code0/requirements-review.png)

---

## 2. Trying to break the login system

**Why:** Login is where security problems hurt most. I asked Code0 to act like an attacker. Could someone make themselves an admin, steal a session, skip the login, or learn something they shouldn't?

**What Code0 did:** It followed every step of signing up, logging in, staying logged in and logging out through the code. It ran all the tests (73 server tests and 32 website tests, all passing). Then it wrote small scripts to prove the problems it suspected were real.

**What it found:**
- **One serious problem.** The example settings file in the project had a sample "secret key", and the app accepted it. Anyone running the app with that sample key would be signing logins with a key the whole internet can read. Someone who knew it could forge a login for any user. Code0 proved the app accepted the sample key.
- **A logout that didn't really log you out.** If the logout request failed, the screen said you were logged out, but you weren't. On a shared library computer, the next person could reload the page and be inside your account.
- **Login limits that were too strict.** Sign-ups and logins shared one counter. In a demo, everyone would get "too many attempts" after just ten tries in total.

It also listed what was already right. For example, passwords are never sent back to the browser, and nobody can make themselves an admin by changing a form.

**What I did with it:** I fixed all three before moving on. The app now refuses to start with the sample secret. Logout only shows as done once the server confirms it. Sign-up and login have separate limits, and successful logins no longer count towards the limit.

---

## 3. Checking the search feature

**Why:** Search is the first thing a student uses: "has anyone found my blue bottle?" I wanted to know whether it returned the right results, stayed fast with lots of posts, and never showed private information.

**What Code0 did:** It ran the tests (174 server and 66 website tests, all passing). Then it filled a test database with 5,000 fake listings and measured how the database answered each search.

**What it found:**
- **Searches missed obvious matches.** The search only found your words if they appeared next to each other, in the same order. For an item called "Blue water bottle", searching "water bottle" worked, but "blue bottle" found nothing. That's how real people search, so it was the most important finding.
- **The browse page did more work than it needed to.** Counting the results meant reading thousands of full listings on every visit. That's fine for a small campus, but it would slow down as the site grew.
- **A small glitch.** If you clicked "Clear filters" while still typing, your search word came back a moment later.

It also confirmed that private details on a listing can never be found through search.

**What I did with it:** I changed the search so every word is matched on its own, in any order (commit `f975a8d`), and added tests for it. The other two items were lower priority.

---

## 4. Stress-testing claims with many requests at once

**Why:** Claiming is the riskiest part of the app. If two people's claims on the same wallet are approved at the same moment, two people get told to come and collect it. Normal tests send requests one after another, so they miss this kind of timing problem. I asked Code0 to look for it.

**What Code0 did:** Besides the usual tests (224 server and 82 website, all passing), it wrote a stress test that sent competing requests at exactly the same time and repeated each situation 15 times. Examples: approving one claim while someone else submits a new one, or the same person pressing "submit" twice at once.

**What it found:**
- In every situation the app stayed consistent. Each item ended up with exactly one approved claim, and nothing was left half-saved. This works because approval happens as one all-or-nothing step in the database.
- **One small gap.** Two simultaneous submits by the same person were blocked by only one safety net, a database rule. Code0 removed that rule in a test copy and showed two claims got through. Normally the rule is there, but if it were ever missing, a person would get two guesses at the private question.
- **A confusing screen.** The edit page let a finder start editing an item that already had claims, then failed on save.

**What I did with it:** I added a second check inside the all-or-nothing step. I also made the server confirm its database rules are in place before it starts. And the edit page now says up front that an item with claims can't be edited.

---

## 5. Final review before submission

**Why:** With one day left, I wanted an honest answer to "is this ready to hand in, and if not, what's missing?"

**What Code0 did:** It reviewed the whole project and re-checked everything it had raised in earlier sessions. It compared the finished features with what the PRD promised and ran every check: 236 server tests and 96 website tests passing, code style clean, the build working, and no secret files saved in the project.

**What it found:** No security holes, and it called the core of the app (accounts, posting, search, claims) strong and well tested. But there were **two blockers**:
1. A large part of my work hadn't been saved to git yet, so anyone downloading the project wouldn't get the claims feature.
2. The admin tools (removing bad posts, suspending users) and the activity history were marked as "must have" in my plan but weren't built. I had to either build them or officially remove them from the plan.

It also listed nine smaller items, mostly the leftovers from the earlier reviews.

**What I did with it:** I committed the work and chose to build the missing features rather than cut them (see session 6). Most of the smaller items were fixed too. One example: the app used to log you out whenever the server couldn't be reached; it now shows a "try again" message instead.

---

## 6. Planning the last day

**Why:** I had a list of unfinished things and very little time. I needed to know what to do first, and I wanted clear instructions I could hand to Claude Code, the tool I used to write the code.

**What Code0 did:** It compared my plan with what was actually built and listed nine remaining items, most important first. It deliberately left out features the PRD had already ruled out (photos, chat, notifications, email verification), because building them would go beyond the agreed scope. The list:

1. Admin: see all listings and remove one (must have)
2. Admin: activity log of the whole site (must have)
3. "My activity" page for users (must have)
4. Admin: suspend and reinstate users (must have)
5. A history timeline on each listing (should have)
6. Demo data and a short API summary in the README
7. Fixes left over from the earlier reviews
8. Summary numbers on the admin page (could have)
9. Encrypting private details in the database (could have)

It first wrote a full plan for these in six phases. I then asked for something more practical: seven ready-to-use prompts, one per phase. Each one said which requirements it covered, which privacy rules must not be broken (for example, admins must never see claim answers), which tests to write, and that real test results must be reported.

**What I did with it:** I used these prompts with Claude Code to build items 1 to 8 (commits `9c783fb`, `dc4dd40`, `4f2dbbe`). **That code was written by Claude Code, not Code0.** Code0's part was the analysis and the prompts. Item 9, encryption, was not built and is listed in KNOWN_LIMITATIONS.md.

---

## What I learned from using Code0 this way

- **A separate reviewer catches what the builder misses.** The serious login problem in session 2 and the search problem in session 3 both passed every existing test. A different tool reading the code with fresh eyes found them.
- **Asking for proof matters.** I told Code0 to mark something as confirmed only if it could show it. So most findings came with a small script or a measurement, not a guess, and I could check them myself before fixing.
- **Reviews kept the scope honest.** Sessions 1, 5 and 6 each stopped me from either quietly dropping a promised feature or adding one nobody asked for.

