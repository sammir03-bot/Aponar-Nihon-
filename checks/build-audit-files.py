from collections import Counter
from functools import lru_cache
from pathlib import Path
import gzip
import json
import re
import sys
import unicodedata

import fugashi
import unidic_lite

evidence = Path('/workspace/work/evidence')
destination = Path('/workspace/work/evidence-git')
locales = ('bn','ja','en','vi','ne','hi','ur','my','zh','si','fil','id','ar','ml')
tag = fugashi.Tagger('-d ' + unidic_lite.DICDIR)
lookup_path = Path('/workspace/work/Aponar-Nihon-/assets/data/news-readings.tsv.gz')
with gzip.open(lookup_path, 'rt', encoding='utf-8') as stream:
    lookup = dict(line.rstrip('\n').split('\t') for line in stream)

def han_count(text):
    return sum(char in '々〆〻' or unicodedata.name(char, '').startswith(
        ('CJK UNIFIED IDEOGRAPH','CJK COMPATIBILITY IDEOGRAPH','CJK RADICAL','KANGXI RADICAL'))
               for char in text)

def has_han(text):
    return han_count(text) > 0

def kana_found(text):
    return re.search(r'[ぁ-ゖァ-ヶ]', text) is not None

def japanese_in_chinese(text):
    candidates = []
    particles = {'は', 'が', 'を', 'に', 'の', 'へ', 'から', 'まで', 'について', 'より'}
    for run in text.split():
        words = list(tag(run))
        for index, word in enumerate(words):
            if not has_han(word.surface) or not word.feature.kana:
                continue
            previous = words[index - 1].surface if index else ''
            following = words[index + 1].surface if index + 1 < len(words) else ''
            if kana_found(word.surface) or previous in particles or following in particles:
                candidates.append({'text':word.surface, 'reading':hira(word.feature.kana),
                                   'basis':'Japanese morphology in mixed Chinese text'})
    return candidates

def hira(text):
    return ''.join(chr(ord(char)-96) if 'ァ' <= char <= 'ヶ' else char for char in text)

@lru_cache(maxsize=None)
def proposals(text):
    if text == '日本語':
        return [{'text':'日本語','reading':'にほんご','basis':'standard language name'}]
    candidates = []
    for word in tag(text):
        if not has_han(word.surface):
            continue
        reading = word.feature.kana
        basis = 'UniDic contextual candidate'
        if not reading and word.surface in lookup:
            reading = lookup[word.surface]
            basis = 'repository reading dictionary'
        if word.surface == '最中' and re.search(r'ongoing|during|middle', text, re.I):
            reading = 'さいちゅう'
            basis = 'sense in the explanation'
        candidates.append({'text':word.surface,'reading':hira(reading) if reading else None,
                           'basis':basis if reading else 'owner reading review required'})
    return candidates

def normalize_reading(reading):
    reading = unicodedata.normalize('NFKC',hira(reading))
    return re.sub(r'[^\u3041-\u3096ー]', '', reading)

all_pairs = Counter()
sections = {}
count = missing = 0
mode = sys.argv[1] if len(sys.argv) > 1 else 'baseline'
summary = {}
first_samples = []
filename = 'n3-grammar-quartet-audit.jsonl' if mode == 'final' else 'n3-grammar-baseline-audit.jsonl'
with (destination/filename).open('w',encoding='utf-8') as handle, (destination/(mode + '-zh-mixed-han-review.jsonl')).open('w',encoding='utf-8') as ambiguous:
    for locale in locales:
        source=json.loads((evidence/f'{mode}-ruby-{locale}.json').read_text())
        summary[locale]=source['summary']
        all_pairs.update({(base,reading): occurrences for base,reading,occurrences in source['pairs']})
        for entry in source['manifest']:
            bare_text = entry.pop('bareText')
            mixed = entry.pop('mixedUnmarked', False)
            if mixed:
                reading = japanese_in_chinese(bare_text)
                confirmed = sum(han_count(item['text']) for item in reading)
                removed = entry['bareKanji'] - confirmed
                if removed:
                    ambiguous.write(json.dumps({**entry,'candidateSource':bare_text,
                                                'unattributedHan':removed,
                                                'proposedReadings':reading},
                                               ensure_ascii=False,separators=(',',':'))+'\n')
                    for target in [source['summary'], source['summary']['sections'][entry['section']]]:
                        target['bare'] -= removed
                        target['total'] -= removed
                        if confirmed == 0:
                            target['bareNodes'] -= 1
                    source['summary']['mixedHanNeedsLanguageReview'] = source['summary'].get('mixedHanNeedsLanguageReview', 0) + removed
                entry['bareKanji'] = confirmed
                if not confirmed:
                    continue
            else:
                reading = proposals(bare_text)
            entry['proposedReadings'] = reading
            count += 1
            if not reading or any(item['reading'] is None for item in reading):
                missing+=1
            handle.write(json.dumps(entry,ensure_ascii=False,separators=(',',':'))+'\n')
            if len(first_samples)<25 and (locale != 'ja' or len(first_samples)<8):
                first_samples.append(entry)
        for section, counts in source['summary']['sections'].items():
            if section not in sections:
                sections[section]=Counter()
            sections[section].update(counts)

status = Counter()
with (destination/(mode + '-existing-reading-review.tsv')).open('w',encoding='utf-8') as handle:
    handle.write('Base\tExisting reading\tOccurrences across locales\tAssessment\tDictionary candidates\n')
    for (base,reading), occurrences in sorted(all_pairs.items()):
        candidates = set()
        if base in lookup:
            candidates.add(lookup[base])
        words = list(tag(base))
        if words and all(word.feature.kana for word in words):
            candidates.add(''.join(hira(word.feature.kana) for word in words))
        if any(normalize_reading(candidate) == normalize_reading(reading) for candidate in candidates):
            assessment = 'Dictionary match'
        elif not normalize_reading(reading):
            assessment = 'Non-kana reading needs review'
        elif len(base) > 8 and len(normalize_reading(reading)) <= 4:
            assessment = 'Long base with short existing reading needs review'
        else:
            assessment = 'Context or alternate reading needs review'
        status[assessment]+=1
        handle.write('\t'.join((base.replace('\n',' '),reading.replace('\n',' '),str(occurrences),
                                assessment,' / '.join(sorted(candidates)) or '—'))+'\n')

report = {'source':mode,'locales':summary,'sections':sections,'manifestEntries':count,
          'entriesWithUnresolvedProposals':missing,'linguisticCrosscheck':dict(status),'samples':first_samples}
(destination/(mode + '-ruby-summary.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print('Manifest nodes',count,'candidate unresolved',missing,'unique existing ruby pairs',len(all_pairs),'crosscheck',dict(status))
for locale,s in summary.items():
    print(locale,s['total'],s['covered'],s['bare'],s['bareNodes'])
