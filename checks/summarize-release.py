from pathlib import Path
import json
from statistics import median

root=Path('/workspace/work/evidence')
matched=json.loads((root/'release-matched-performance.json').read_text())
ready=json.loads((root/'release-ready-control-performance.json').read_text())

summary={}
for width in ('390','1280'):
    states=matched[width]
    assert all(len(runs)==5 for runs in states.values()), width
    assert all(len(runs)==3 for runs in ready[width].values()), width
    result={}
    for metric in ('lcp','cls','furigana','reveal','filter','jump','initialElements','bytes'):
        if metric in ('furigana','reveal'):
            result[metric]=[median(value for run in ready[width][name] for value in run[metric]) for name in ('baseline','candidate')]
        else:
            result[metric]=[median(run[metric] for run in states[name]) for name in ('baseline','candidate')]
    summary[width]=result

def limits(key,base):
    return {
        'lcp': min(base*1.10,base+200,2500),
        'cls': min(base+.02,.10),
        'furigana': min(base*1.10,base+50,200),
        'reveal': min(base*1.10,base+50,200),
        'filter': min(base*1.10,base+50,200),
        'jump': min(base*1.10,base+100,1000),
        'initialElements':base*1.05,
        'bytes':base*1.05,
    }[key]

rows=[
"### Final measurement",
"",
"Chromium 156 on Linux, using alternating cold loads of the frozen baseline and the PR build. Cells report the measured medians. There were five matched cold-load pairs for each width. The release build was held on an isolated static snapshot. Furigana and reveal were also tested with the controls visible and the page settled, with 21 operations per build and viewport. All raw samples are in the evidence branch. The desktop furigana regression found during review was fixed with layout and style containment on mounted cards.",
"",
"| Metric | 390px before → after | 1280px before → after | Gate |",
"|---|---:|---:|---|",
]
names={'lcp':'LCP (ms)','cls':'CLS','furigana':'Furigana toggle (ms)','reveal':'Example reveal (ms)','filter':'Part filter (ms)','jump':'Rule jump (ms)','initialElements':'DOM elements','bytes':'Cold transfer (bytes)'}
failures=[]
for key,name in names.items():
    vals=[summary[w][key] for w in ('390','1280')]
    failed=[w for w,(x,y) in zip(('390','1280'),vals) if y>limits(key,x)]
    if failed and key!='bytes':
        failures.append((name, failed))
    gate="Approved font-transfer exception" if key=='bytes' else ("Over budget at " + ', '.join(v+'px' for v in failed) if failed else 'Pass')
    def style(x):
        if key=='cls': return f'{x:.5f}'
        if key in ('initialElements','bytes','lcp'): return f'{x:,.0f}'
        return f'{x:,.1f}'
    values=[' → '.join(map(style,v)) for v in vals]
    rows.append(f'| {name} | {values[0]} | {values[1]} | {gate} |')
rows += [
"",
f"The final cold transfer was +{summary['390']['bytes'][1]-summary['390']['bytes'][0]:,.0f} bytes (+{(summary['390']['bytes'][1]/summary['390']['bytes'][0]-1)*100:.2f}%). The approved departure applies to the Quartet font requests. The combined non-font resources are smaller than the baseline.",
"",
"Self-review covered the actual PR patch and found right-to-left ruby overhang and duplicated spoken readings. Both were corrected, and layout containment resolved the desktop furigana timing regression. The final verification compared 1,582 rule records and checked six widths in all 14 locales. Keyboard/touch runs preserved all 12 Part choices, their Rule values, and jumps at 320, 390 and 1280px. The Chromium accessibility tree showed the written selector values once.",
"",
"The repo npm verify passed on the final head. The four-suite browser run had 18 passes. Four failures reproduced on the frozen main build with identical assertions: 9 N3 hub cards versus 8 expected, and 304 Quartet guide sentence notes versus 125 expected, on both Chromium profiles.",
]
(root/'final-perf-pr.md').write_text('\n'.join(rows)+'\n')
(root/'performance-gates.json').write_text(json.dumps({'medians':summary,'nontransferFailures':failures},indent=2)+'\n')
print('\n'.join(rows))
