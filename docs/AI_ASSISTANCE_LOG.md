# Retrivo: AI-Assisted Development Log

This log records development activities where an AI coding assistant helped. Entries are added **only after the activity has actually happened**. Each entry separates what the assistant produced from what the developer checked independently. A "Developer verification" field stays marked *Pending* until the developer has done and recorded the check.

- **Assistant used:** Claude Code (in VS Code)
- **Developer:** project author
- **Rule:** no entry may describe code, tests or results that do not exist in this repository.

---

## Activity 1: Repository inspection and requirements analysis

| | |
|---|---|
| **Area** | Application understanding / requirements |
| **Date** | 2026-12-15 |
| **What was asked** | Inspect the repository, then write a PRD that covers problem, objectives, users, functional and non-functional requirements, user stories, acceptance criteria and scope. Find ambiguous requirements and document assumptions for them. No application code. |
| **How the assistant helped** | It checked the repository state (no commits, no files, only an `origin` remote) and the toolchain (Node 24.3, npm 11, no local MongoDB). It wrote [PRD.md](./PRD.md) with MoSCoW-prioritised requirements (FR/NFR IDs), a roles and permissions matrix, 18 documented assumptions (A1–A18), and 16 user stories whose acceptance criteria can each be tested. |
| **Assistant's own checks** | It confirmed the repository was empty before writing, so no existing work was overwritten or contradicted. |
| **Developer verification** | *Pending: the developer to record what they reviewed, e.g., whether each assumption fits the assessment brief and whether the scope is realistic for 48 hours.* |
| **Outcome** | `docs/PRD.md` created (draft v0.1, clearly marked pre-implementation). |

## Activity 2: User flows and state-machine design

| | |
|---|---|
| **Area** | Application understanding / workflow design |
| **Date** | 2026-12-15 |
| **What was asked** | Document user flows and the known limitations that follow from scope decisions. |
| **How the assistant helped** | It wrote [USER_FLOWS.md](./USER_FLOWS.md): route map, Mermaid flowcharts and sequence diagrams for auth, finder, owner and admin journeys, state diagrams for Listing and Claim, and a table of edge cases. It also wrote [KNOWN_LIMITATIONS.md](./KNOWN_LIMITATIONS.md) with planned trade-offs, each listing its impact and possible future work. |
| **Assistant's own checks** | It cross-checked that the transitions in the state diagrams match PRD section 6, and that the requirement IDs cited in the flows exist in the PRD. |
| **Developer verification** | *Pending: e.g., whether the Mermaid diagrams render on GitHub, and whether every Must requirement has a flow.* |
| **Outcome** | `docs/USER_FLOWS.md` and `docs/KNOWN_LIMITATIONS.md` created. |

## Activity 3: Design review: LOST/FOUND split, atomic approval, admin separation

| | |
|---|---|
| **Area** | Design refinement (feeds into API, database and security design) |
| **Date** | 2026-12-15 |
| **What was asked** | The developer reviewed the first draft and asked for three changes: (1) make LOST and FOUND clearly separate workflows; (2) make claim approval atomic so that two claims cannot both be approved; (3) separate admin moderation from private verification data, and add user suspension. |
| **How the assistant helped** | It updated A1, A7 and A9 in the PRD. It specified approval as one MongoDB transaction built from conditional updates, with the listing document's `OPEN → CLAIMED` update acting as the write lock. It added FR-09, FR-55 to FR-57 and US-17 (suspension), split `decisionNote` into `handoverInstructions` and `rejectionNote` so each can be excluded from admin responses, and added acceptance criteria for rollback and for keeping verification data out of admin responses. It updated USER_FLOWS and KNOWN_LIMITATIONS to match, including the requirement for a replica set (L-24, L-25) and the fact that admin reads of identities are not audited (L-12a). |
| **Assistant's own checks** | It re-checked that every place in the docs mentioning admin access, approval or `decisionNote` was updated consistently. |
| **Developer verification** | *Pending. Planned: once Phase 3 exists, run the concurrent-approval test (PRD US-10 AC5/AC7) and the admin-serializer privacy test (US-15 AC3) and record the actual results here.* |
| **Outcome** | Docs updated. The transactional approval and admin separation are **specified, not yet implemented**. |

---

<!--
Template for future entries (implementation phases). Add only after the work exists.

## Activity N: <title>
| | |
|---|---|
| **Area** | Component development / API creation / Database integration / Debugging / Refactoring / Testing |
| **Date** | |
| **What was asked** | |
| **How the assistant helped** | |
| **Assistant's own checks** | commands run and their real output, e.g. test pass/fail counts |
| **Developer verification** | what the developer checked by hand, and how |
| **Outcome** | commit hash / files / what remains |
-->
