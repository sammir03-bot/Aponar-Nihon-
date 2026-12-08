# TRY! N3 Grammar redesign evidence

The implementation starts from sammir03-bot/Aponar-Nihon- main at 1535a39794dc1e6ce112212d4dd60ed9b8a4a034. The baseline records were captured before editing the grammar page. This separate evidence branch has no implementation changes.

- **n3-grammar-quartet-audit.jsonl** contains one entry per affected text node or displayed attribute in the candidate build. Each entry gives the locale, route, section, original text, a CSS path and text-node position, the number of bare kanji, and proposed readings. Proposal readings are contextual UniDic candidates, existing dictionary entries, or sense-specific proposals. Owner approval is pending.
- **n3-grammar-baseline-audit.jsonl** uses the same format for the frozen baseline. A retained selection can appear both in the selected value and its popup option after the redesign. Those display instances share the same source copy.
- **baseline-ruby-summary.json and final-ruby-summary.json** contain the total, structurally covered, and bare Han counts. Parentheses representing known source readings in the native selectors count as already annotated in the baseline. Counts include the shared language menu and localized UI.
- **baseline-zh-mixed-han-review.jsonl and final-zh-mixed-han-review.jsonl** retain mixed Chinese and Japanese nodes where some Han characters could not reliably be attributed to Japanese. The primary Japanese count uses Japanese-marked text and morphological candidates in mixed Chinese prose. Chinese UI characters and unattributed mixed Han are outside that count.
- **baseline-existing-reading-review.tsv and final-existing-reading-review.tsv** compare every unique existing Han base and reading pair with the repository reading dictionary and UniDic. Dictionary matches are corroboration. Unmatched pairs, including suspicious long bases with short readings, need contextual human review.
- **checks/** contains the frozen text and ruby records, navigation observations, computed Quartet measurements, and the repository content guard. The audit scripts preserve how the separate text, annotation association, and language-disambiguation checks were performed.

The release checks use PR head e3f551907f85c16ea04039d61908e86317b8c3f9. See [Japanese-locale count reconciliation](checks/ja-count-reconciliation.md), [median performance and gate results](checks/performance-gates.json), and the raw paired performance and control samples in checks/.

The [GitHub check verdict](checks/github-check-verdict.md) links the exact main, branch-push and PR jobs and explains the local continuation of the timed-out Browser Quality run.
