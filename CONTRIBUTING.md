# Contributing to Agents Quarter

Describe what someone should be able to see or do after the change. Give reviewers a short way to reproduce it with synthetic data. For a bug, include the observed and expected behaviour.

## What to include

| Change | Evidence for review |
| --- | --- |
| Documentation | Check links, examples and instructions. |
| Logic or integration | Report the relevant tests, affected contracts and any unverified live behaviour. |
| Static visual change | Include matched before and after screenshots of the affected states. |
| Movement, timing or multi-step interaction | Include the screenshots and a continuous video of the journey. |
| New scene or major visual feature | Agree on the brief and checkpoints below, then provide the full visual review package. |

Use the rows that apply. A small fix can go straight to a PR. For a new visual feature, start with the [feature proposal](.github/ISSUE_TEMPLATE/visual-feature.yml). Record the approved direction, acceptance criteria and any later changes in the issue or a linked brief.

## Checkpoints for major visual work

| Stage | What the maintainer reviews |
| --- | --- |
| M0 · Brief | A user journey, reference links, measurable constraints, acceptance checks and a synthetic scenario. |
| M1 · Art direction | Two treatments of the same scene with the same camera and pose. Explain the trade-offs and agree on one. |
| M2 · Playable slice | One polished end-to-end interaction in the running app, including its hardest visual state. |
| M3 · Extension | The approved treatment applied across scenes, transitions and larger layouts. |
| M4 · Integration | Data sources, privacy, permissions, persistence, failures and recovery. |
| M5 · Release candidate | The complete scenario on the proposed revision, evidence for each check and unresolved limitations. |

Get a maintainer's recorded approval of the brief and treatment before polishing the slice. **Wait for maintainer approval of M2 before expanding the feature.** A comment on the issue or draft PR with the revision and evidence link is sufficient. Revisit the relevant checkpoint if the direction changes.

## Review and merge

1. **Engineering.** For code changes, use the Node version in the [README](README.md), run `npm ci`, `npm test` and `npm run build`, then any relevant checks in [Verification](docs/VERIFICATION.md). Record failures, baseline comparisons and skipped checks. Use temporary data and synthetic sessions for verification.
2. **Product.** The contributor maps each acceptance criterion to an observed result and evidence. A reviewer replays the main journey and checks the failure cases. Mark each item pass, fail, unverified or deferred. Record who agreed to a deferral and where it is tracked.
3. **Visual.** An independent reviewer or maintainer inspects the running feature and media against the [visual rubric](docs/design/visual-review.md). Record scores, reasons and the reviewed revision in the PR.

Merge when each applicable review passes. Explain any inapplicable review. A failing required criterion blocks acceptance until corrected or explicitly rescoped by the maintainer. Refresh affected evidence after changes.

For an example of a feature-specific contract, see [Tower acceptance](docs/features/tower/acceptance.md).
