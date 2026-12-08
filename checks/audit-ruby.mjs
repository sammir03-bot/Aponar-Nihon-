import { chromium } from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const locales = ['bn','ja','en','vi','ne','hi','ur','my','zh','si','fil','id','ar','ml'];
const [mode = 'baseline', origin = 'http://localhost:3001', only] = process.argv.slice(2);
const evidence = '/workspace/work/evidence/';
const browser = await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const summaries = {};
try {
 for (const locale of (only ? [only] : locales)) {
  const page = await browser.newPage();
  const route = locale === 'bn' ? '/n3-grammar.html' : '/' + locale + '/n3/grammar/';
  await page.goto(origin + route);
  const audit = await page.evaluate(({locale,route}) => {
    const han = /[\p{Script=Han}々〆〻]/gu;
    const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
    const hanCount = text => [...text.matchAll(han)].length;
    function associateRuby(root) {
      const covered = new Set();
      const pairs = [];
      const addPair = (nodes, reading) => {
        const base = nodes.map(node => node.data).join('');
        if (!base || !reading) return;
        pairs.push([base,reading]);
        nodes.forEach(node => covered.add(node));
      };
      const baseNodes = node => {
        if (node.nodeType === Node.TEXT_NODE) return [node];
        if (node.nodeType !== Node.ELEMENT_NODE || node.matches('rp, rt, ruby, rtc')) return [];
        return [...node.childNodes].flatMap(baseNodes);
      };
      for (const ruby of root.querySelectorAll('ruby')) {
        const annotations = [...ruby.children].filter(el => el.matches('rt'));
        const explicitBases = [...ruby.children].filter(el => el.matches('rb'));
        if (explicitBases.length > 1 && explicitBases.length === annotations.length) {
          explicitBases.forEach((base, index) => addPair(baseNodes(base), annotations[index].textContent.trim()));
          continue;
        }
        let segment = [];
        for (const child of ruby.childNodes) {
          if (child.nodeName === 'RT') {
            addPair(segment, child.textContent.trim());
            segment = [];
          } else segment.push(...baseNodes(child));
        }
      }
      return {covered,pairs};
    }
    const tests = [
      ['<ruby>試験<rt>しけん</rt></ruby>', 2, 2],
      ['<ruby>試<rt>し</rt>験</ruby>', 2, 1],
      ['<ruby>試験<rt></rt></ruby>', 2, 0],
      ['<ruby>試験</ruby>', 2, 0],
      ['<ruby>𠮷野<rt>よしの</rt></ruby>', 2, 2],
      ['<ruby>時々<rt>ときどき</rt></ruby>', 2, 2],
      ['<ruby><rb>字</rb><rb>語</rb><rt>じ</rt><rt></rt></ruby>', 2, 1],
    ];
    for (const [html, total, expected] of tests) {
      const holder = document.createElement('div');
      holder.innerHTML = html;
      const copy = holder.cloneNode(true);
      copy.querySelectorAll('rp,rt').forEach(node => node.remove());
      const actual = [...associateRuby(holder).covered].reduce((sum,node) => sum + hanCount(node.data),0);
      if (hanCount(copy.textContent) !== total || actual !== expected) throw Error('Ruby checker failed: ' + html);
    }
    const {covered,pairs} = associateRuby(document.body);
    const pairsWithHan = pairs.filter(([base]) => hanCount(base) > 0);
    const map = new Map();
    for (const [base,reading] of pairsWithHan) {
      const key = JSON.stringify([base,reading]);
      map.set(key,(map.get(key) || 0)+1);
    }
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const rows = [];
    const totals = {total:0,covered:0,bare:0,bareNodes:0,textNodes:0,nonJapaneseHanExcluded:0,sections:{}};
    function sectionOf(el) {
      const card = el.closest('article[id^="rule-"]');
      if (!card) {
        if (el.closest('#partSelect, #ruleSelect')) return 'Selectors';
        if (el.closest('.part-heading, .part-nav, .grammar-part-directory, .grammar-part-pager')) return 'Part navigation';
        if (el.closest('.factory')) return 'Form guide';
        if (el.closest('.rule-map')) return 'Rule map';
        if (el.closest('.notice, .study-path, header, footer, #emptyState')) return 'Page notes and header';
        return 'Site UI';
      }
      if (el.closest('.ex-explain')) return 'Example breakdowns';
      if (el.closest('.examples10')) return 'Example sentences and meanings';
      if (el.closest('.teacher-story, .teacher-check')) return 'Teacher explanations and answers';
      if (el.closest('.deep-mastery')) return 'Deep mastery';
      if (el.closest('.decision')) return 'Decision panels';
      if (el.closest('.memory-trick, .danger')) return 'Memory and mistake notes';
      return 'Rule headings, formation and use';
    }
    const pathFor = parent => {
      const path = [];
      for (let el = parent; el && el !== document.body; el = el.parentElement) {
        if (el.id) {
          path.unshift('#' + CSS.escape(el.id));
          break;
        }
        const index = [...el.parentElement.children].filter(sibling => sibling.tagName === el.tagName).indexOf(el) + 1;
        path.unshift(el.tagName.toLowerCase() + ':nth-of-type(' + index + ')');
      }
      return path.join(' > ');
    };
    function record(text, parent, node, attribute) {
      const originalText = text;
      const count = hanCount(text);
      if (!count) return;
      if (text.trim() === '中文' || /挑战$/.test(text.trim())) {
        totals.nonJapaneseHanExcluded += text.trim() === '中文' ? 2 : 2;
        if (text.trim() === '中文') return;
        text = text.replace(/挑战\s*$/, '');
        if (!hanCount(text)) return;
      }
      const japanese = parent.closest('[lang="ja"],ruby,.jp,.exjp,.teacher-jp');
      const flatRuby = /[\p{Script=Han}々〆〻\d]+\([\p{Script=Hiragana}\p{Script=Katakana}ー]+\)/gu;
      const flattened = parent.matches('option') ? [...text.matchAll(flatRuby)] : [];
      let annotated = 0;
      let mixedUnmarked = false;
      if (locale === 'zh' && !japanese && text.trim() !== '日本語') {
        // In Chinese prose, separate contiguous Japanese-bearing terms from
        // the surrounding Han-only Chinese translation.
        annotated = flattened.reduce((sum, match) => sum + hanCount(match[0]), 0);
        const unannotated = text.replace(flatRuby, ' ');
        const runs = unannotated.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〆〻ー]+/gu) || [];
        text = runs.filter(run => kana.test(run)).join(' ');
        mixedUnmarked = true;
        totals.nonJapaneseHanExcluded += count - annotated - hanCount(text);
        if (!(hanCount(text) + annotated)) return;
      }
      const section = sectionOf(parent);
      const chapter = parent.closest('.part-section')?.dataset.part;
      const identity = parent.closest('article[id^="rule-"]')?.id || parent.closest('[id]')?.id || null;
      const allHan = hanCount(text) + annotated;
      let bareText = node && covered.has(node) ? '' : text;
      if (parent.matches('option')) {
        bareText = bareText.replace(flatRuby,'');
      }
      const bare = hanCount(bareText);
      const bySection = totals.sections[section] ??= {total:0,covered:0,bare:0,bareNodes:0,textNodes:0};
      for (const target of [totals,bySection]) {
        target.total += allHan;
        target.textNodes += 1;
        target.covered += allHan - bare;
        target.bare += bare;
        if (bare) target.bareNodes += 1;
      }
      if (bare) rows.push({
        page:'n3-grammar.html', locale, route, section, part:chapter || null, item:identity,
        location:pathFor(parent) + (attribute ? '/@' + attribute : '/text()[' + ([...parent.childNodes].filter(child => child.nodeType === Node.TEXT_NODE).indexOf(node)+1) + ']'),
        originalText, bareText, bareKanji:bare, mixedUnmarked,
      });
    }
    while (walk.nextNode()) {
      const node = walk.currentNode;
      const parent = node.parentElement;
      if (!parent.closest('script,style,template,rt,rp,svg')) record(node.data.trim(),parent,node);
    }
    for (const el of document.body.querySelectorAll('[placeholder], [title]')) {
      for (const attribute of ['placeholder','title']) {
        if (el.hasAttribute(attribute)) record(el.getAttribute(attribute).trim(),el,null,attribute);
      }
    }
    return {summary:totals,manifest:rows,pairs:[...map].map(([key,count])=>[...JSON.parse(key),count]),checkerTests:tests.length};
  },{locale,route});
  assert.equal(audit.summary.total-audit.summary.covered,audit.summary.bare);
  await writeFile(evidence + mode + '-ruby-' + locale + '.json',JSON.stringify(audit,null,2)+'\n');
  summaries[locale] = audit.summary;
  console.log(locale, audit.summary.total,audit.summary.covered,audit.summary.bare,audit.summary.bareNodes,'excluded',audit.summary.nonJapaneseHanExcluded,'unique annotated pairs',audit.pairs.length);
  await page.close();
  if (!only) await writeFile(evidence + mode + '-ruby-summary.json',JSON.stringify(summaries,null,2)+'\n');
 }
} finally {await browser.close();}
