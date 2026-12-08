# Japanese-locale rendered Han count

The raw HTML body at main 1535a39794dc1e6ce112212d4dd60ed9b8a4a034 and PR head e3f551907f85c16ea04039d61908e86317b8c3f9 separately yielded the same source counts. Both have 17,179 Han characters and 17,122 Han characters inside a ruby base with a nonempty reading. Both have 16,817 Han characters in rule articles, all with source readings.

The Japanese-localized DOM manifests have 14,915 affected nodes and 73,356 bare Han on main, and 14,916 affected nodes and 73,359 bare Han on the PR. Comparing their occurrence inventories by section, item, text and count found the following complete delta.

| Build | Text node | Text | Bare Han |
|---|---|---|---:|
| main | `#partSelect > option:nth-of-type(1)/text()[1]` | 全パート • 113文法 | 3 |
| PR | `#partSelect-value/text()[1]` | 全パート • 113文法 | 3 |
| PR | `#partSelect-options > div:nth-of-type(1) > span:nth-of-type(1)/text()[1]` | 全パート • 113文法 | 3 |

The shared selector uses one node for the selected value and one for the selectable option. The DOM audit includes the option while its listbox is hidden so it can cover the opened state. Chromium verified the list option is hidden when closed, appears alongside the selected value when opened, and survives a change to Part 01 while the trigger switches labels. The full +3 is the second occurrence of 全, 文, and 法 in the existing label. No rule, source string or reading accounts for any of the delta.

The source count walks text nodes under body, excluding style, script, rt and rp content. The covered count includes source text nodes inside a ruby element with a nonempty reading. It uses Unicode Han and the applicable iteration marks.
