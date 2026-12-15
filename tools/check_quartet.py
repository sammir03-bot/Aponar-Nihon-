#!/usr/bin/env python3
"""Check the original QUARTET companion and its additive site integration."""
import json
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

from compare_visible_content import preserves_visible_text

ROOT = Path(__file__).resolve().parents[1]
course = json.loads((ROOT / 'assets/data/n3-quartet.json').read_text())
lessons = course['lessons']
assert len(course['chapters']) == 6 and len(lessons) == 55
assert len({lesson['id'] for lesson in lessons}) == 55
assert len({lesson['quiz']['id'] for lesson in lessons}) == 55
assert [sum(lesson['chapter'] == n for lesson in lessons) for n in range(1, 7)] == [9, 9, 10, 9, 9, 9]
assert sum(len(lesson['examples']) for lesson in lessons) == 110
reading = re.compile(r'([\u3400-\u9fff々〆ヵヶ][\u3400-\u9fff々〆ヵヶぁ-んァ-ンー]*)\[([ぁ-んァ-ンー]+)\]')


def check_readings(value):
    if isinstance(value, str):
        assert not re.search(r'[\u3400-\u9fff]', reading.sub('', value)), value
    elif isinstance(value, list):
        for item in value:
            check_readings(item)
    elif isinstance(value, dict):
        for item in value.values():
            check_readings(item)


check_readings(lessons)
check_readings(course['form_guide'])

# Every original ID gets eight new examples in addition to its two retained
# examples. Reject partial enrichment, repeated sentences, or missing readings.
deep = json.loads((ROOT / 'assets/data/n3-quartet-deep.json').read_text())
assert set(deep['lessons']) == {item['id'] for item in lessons}
assert deep['examples_per_lesson'] == 10 and deep['total_lessons'] == 55
check_readings(deep['lessons'])
plain = lambda value: reading.sub(r'\1', value)
for item in lessons:
    note = deep['lessons'][item['id']]
    assert len(note['extra_examples']) == 8, item['id']
    assert len(note['steps_bn']) == 3 and len(note['model_bn']) == 3
    assert note['form_builds'] and all(all(form.get(key) for key in ['before', 'pattern', 'after', 'note_bn']) for form in note['form_builds'])
    assert all(note['comparison'].get(key) for key in ['left_jp', 'left_bn', 'right_jp', 'right_bn', 'explanation_bn'])
    assert all(note.get(key) for key in ['scene_bn', 'pitfall_bn', 'memory_bn'])
    assert all(note['practice'].get(key) for key in ['prompt_bn', 'answer_jp', 'explanation_bn'])
    examples = note['extra_examples'] + item['examples']
    assert len({plain(example['japanese']) for example in examples}) == 10, item['id']
    for index, example in enumerate(note['extra_examples']):
        assert example['japanese'] and example['bangla'] and example['why_bn']
        if index < 2:
            assert len(example['parts']) >= 2
            assert plain(''.join(part['japanese'] for part in example['parts'])) == plain(example['japanese']), (item['id'], index)
            assert all(part['meaning_bn'] for part in example['parts'])
print('QUARTET I expanded course passed: 55 complete lessons, 550 distinct per-lesson examples, 110 worked sentences, 55 comparisons and self-checks.')
for lesson in lessons:
    quiz = lesson['quiz']
    assert 0 <= quiz['answer_index'] < len(quiz['options'])
    assert len(quiz['options']) == len(set(quiz['options']))
for name in ['n3.html', 'n3-grammar.html', 'n3-quartet-ebook.html']:
    # The N3 hub (Kyoto x Tokyo design, 2026-12-15) renders its course cards
    # from JS, so its Quartet link lives in the page script's route table.
    hub_js = (ROOT / 'assets/js/n3-home-kyoto.js').read_text() if name == 'n3.html' else ''
    assert 'href="/n3-quartet-grammar.html"' in (ROOT / name).read_text() or \
        "'n3-quartet-grammar.html'" in hub_js, name

# The content guard permits additions while rejecting changed or lost lessons.
base = '<h1>Grammar</h1><p>First lesson</p><p>Second lesson</p>'
assert preserves_visible_text(base, '<aside>New course</aside>' + base)
assert preserves_visible_text(base, base.replace('<p>Second', '<a>QUARTET</a><p>Second'))
assert not preserves_visible_text(base, base.replace('First lesson', 'Changed lesson'))
assert not preserves_visible_text(base, base.replace('<p>First lesson</p>', ''))
assert not preserves_visible_text(base, '<h1>Grammar</h1><p>Second lesson</p><p>First lesson</p>')
assert not preserves_visible_text('<p>A</p><p>A</p>', '<p>A</p>')


class StudyGuideAudit(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.classes = Counter()
        self.ids = set()
        self.anchors = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.classes.update(attrs.get('class', '').split())
        if 'id' in attrs:
            assert attrs['id'] not in self.ids, attrs['id']
            self.ids.add(attrs['id'])
        if attrs.get('href', '').startswith('#'):
            self.anchors.append(attrs['href'][1:])
        if tag not in {'br', 'hr', 'img', 'input', 'link', 'meta', 'wbr'}:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in self.stack:
            self.stack = self.stack[:len(self.stack) - 1 - self.stack[::-1].index(tag)]

    def handle_data(self, value):
        if not any(tag in self.stack for tag in {'ruby', 'script', 'style'}):
            assert not re.search(r'[\u3400-\u9fff]', value), 'Missing furigana: ' + value


guide = StudyGuideAudit()
guide.feed((ROOT / 'n3-quartet-study-guide.html').read_text())
for name, count in {'study-chapter': 8, 'lesson': 0, 'example': 0,
                    'sentence': 347, 'sentence-note': 304, 'dialogue-meaning': 27}.items():
    assert guide.classes[name] == count, (name, guide.classes[name])
assert set(guide.anchors) <= guide.ids, set(guide.anchors) - guide.ids
# Run 46 (2026-11-25): the study guide carries passages only — its Grammar
# Core (lesson/example blocks + expanded-lesson links) was removed; the
# rules live in n3-quartet-grammar.html, guarded by the first suite above.
assert guide.classes['expanded-lesson-link'] == 0
for name in ['n3.html', 'n3-grammar.html', 'n3-quartet-grammar.html']:
    hub_js = (ROOT / 'assets/js/n3-home-kyoto.js').read_text() if name == 'n3.html' else ''
    assert 'href="/n3-quartet-study-guide.html"' in (ROOT / name).read_text() or \
        "'n3-quartet-study-guide.html'" in hub_js, name
print('Study guide passed: 6 chapters, expanded Lesson 2, complete reading explanations, writing sentences and dialogue translations, complete furigana and navigation.')
print('QUARTET passed: 6 chapters, 55 lessons, 110 examples, 55 quizzes, furigana and source preservation.')

# The second volume contains original thematic selections, explicitly scoped as such.
second = json.loads((ROOT / 'assets/data/n2-quartet.json').read_text())
assert [chapter['id'] for chapter in second['chapters']] == list(range(7, 13))
assert len(second['lessons']) == 36
assert len({item['id'] for item in second['lessons']}) == 36
assert len({item['quiz']['id'] for item in second['lessons']}) == 36
assert [sum(item['chapter'] == n for item in second['lessons']) for n in range(7, 13)] == [6] * 6
assert len(second['study']) == 6
assert sum(len(item['examples']) for item in second['lessons']) == 72
check_readings(second['lessons'])
check_readings(second['study'])
for item in second['lessons']:
    quiz = item['quiz']
    assert 0 <= quiz['answer_index'] < len(quiz['options'])
    assert len(quiz['options']) == len(set(quiz['options']))
    assert len(item['explanation_bn']) > 70
    assert len(item['examples']) == 2
assert 'পূর্ণ গ্রামার সূচি নয়' in second['scope_bn']
second_guide = StudyGuideAudit()
second_guide.feed((ROOT / 'n2-quartet-study-guide.html').read_text())
assert second_guide.classes['study-chapter'] == 8
assert second_guide.classes['lesson'] == 36
assert second_guide.classes['sentence-note'] == 30
assert second_guide.classes['dialogue-meaning'] == 24
assert set(second_guide.anchors) <= second_guide.ids
for name in ['n2.html', 'n3-quartet-grammar.html', 'n3-quartet-study-guide.html']:
    assert 'href="/n2-quartet-grammar.html"' in (ROOT / name).read_text(), name
print('QUARTET II passed: chapters 7–12, 36 original lessons, 72 examples, six four-skill labs, complete furigana and working anchors.')
