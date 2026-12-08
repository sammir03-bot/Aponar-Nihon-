## GitHub check verdict

**Site Quality passed on the exact PR head.** The successful build and verification run includes the final anchor-offset fix. [Site Quality check](https://github.com/sammir03-bot/Aponar-Nihon-/actions/runs/48022342843/job/147326288986)

**Both QUARTET Content Quality checks reproduce main exactly.** The same browser step failed on main, the branch push and the PR. Each run had 18 passes and the same four failures. I compared the test names and normalized assertion messages in the GitHub job logs, then reran the failing test cases against both builds.

| Assertion | Main | PR and branch-push runs |
|---|---|---|
| N3 library card count | Expected 8, received 9 on mobile and desktop | Same |
| QUARTET I study-guide sentence-note count | Expected 125, received 304 on mobile and desktop | Same |

[Main baseline job](https://github.com/sammir03-bot/Aponar-Nihon-/actions/runs/48008386159/job/147280055307) · [PR job](https://github.com/sammir03-bot/Aponar-Nihon-/actions/runs/48022342811/job/147326288241) · [Branch-push job](https://github.com/sammir03-bot/Aponar-Nihon-/actions/runs/48022334103/job/147326257192) · [Matched assertion signatures](https://github.com/sammir03-bot/Aponar-Nihon-/blob/evidence/n3-grammar-quartet-style/checks/github-workflow-comparison.json)

The broader Browser Quality GitHub job stopped at its 20-minute timeout during Playwright. The completed GitHub portion also exercised the grammar page on mobile. The navigation failures with differing retry messages occurred in the home, About, N5 or privacy-policy i18n tests. Their served pages, affected locale routes and shared i18n scripts had matching SHA-256 digests on both builds. [Timed-out PR job](https://github.com/sammir03-bot/Aponar-Nihon-/actions/runs/48022342751/job/147326415135) · [Main Browser Quality run](https://github.com/sammir03-bot/Aponar-Nihon-/actions/runs/48008386238/job/147280056397) · [Matching i18n route digests](https://github.com/sammir03-bot/Aponar-Nihon-/blob/evidence/n3-grammar-quartet-style/checks/unchanged-i18n-route-sha256.json)

The 102 pending or interrupted desktop tests were continued locally. After isolated rechecks, 95 passed, 3 were skipped by their test definitions, and 4 retained main's assertions on the home scanner, N3 hub card count, Quartet study-guide sentence-note count and admin drawer. The N3 Grammar smoke test passed its retry and its separate serial rerun. The no-JavaScript case passed on its required port 4173. The 55-lesson case passed serially on both builds in 7.2s and 6.9s with tracing disabled. The two additional i18n navigation tests remained timing-sensitive on the untouched pages. Eight probes per build produced 2 errors on main and 4 on the PR. The canonical-route abort reproduced on both. The paired digest evidence and the grammar-page checks distinguish those results from changes to the PR scope.

[Local Browser Quality continuation and rechecks](https://github.com/sammir03-bot/Aponar-Nihon-/blob/evidence/n3-grammar-quartet-style/checks/browser-continuation-summary.json)
