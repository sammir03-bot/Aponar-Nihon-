import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';

// This VM exercises translation helpers, not the unrelated public-data routes.
const worker = fs.readFileSync('workers/api/src/index.ts', 'utf8')
  .replace(/^import \{[^}]*\} from "\.\/tutor-semantic";\s*/m, '')
  .replace(/^import \{ handleSensei \} from "\.?\/sensei-room";\s*/m, '')
  .replace(/^export \{ SenseiRoom \} from "\.?\/sensei-room";\s*/m, '')
  .replace(/^import \{ handleSenseiAi \} from "\.\/sensei-ai";\s*/m, '')
  .replace(/^import \{ handlePublicData \} from "\.\/public-data";\s*/m, '')
  .replace(/^import \{ newsFeed \} from "\.\/daily-news";\s*/m, '')
  .replace(/^export \{ DailyNewsFeed \} from "\.\/daily-news";\s*/m, '');
const context = vm.createContext({ Request, Response, TextDecoder, TextEncoder, URL, console });
vm.runInContext(stripTypeScriptTypes(worker.slice(0, worker.indexOf('export default {')))
  + ';this.check={parseTranslationRequest,parseTranslationModelOutput};', context);
const items = Array.from({ length: 4 }, (_, id) => ({ id: String(id), text: 'বাংলায় শিখুন। '.repeat(330) }));
const payload = { page: 'lesson', targetLanguage: 'vi', items };
assert.ok(Buffer.byteLength(JSON.stringify(payload)) > 32768, 'Regression must cross the former UTF-8 limit');
const parsed = await context.check.parseTranslationRequest(new Request('https://example.test/api/i18n/translate', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload)
}));
assert.equal(parsed.items.length, 4);

function valid(targetLanguage, source, translated) {
  return context.check.parseTranslationModelOutput(JSON.stringify({ translations: [{ id: '0', text: translated }] }), {
    page: 'jobs', targetLanguage, items: [{ id: '0', text: source }]
  });
}
assert.ok(valid('ja', 'TownWork খুলুন', 'TownWorkを開く'));
assert.ok(valid('vi', 'অ্যাপ খুলুন', 'Mở app'));
assert.ok(valid('fil', 'অনুশীলন শুরু করুন', 'Simulan ang practice'));
assert.equal(valid('ja', 'Student dashboard', 'Student dashboard'), null);
assert.equal(valid('vi', 'অ্যাপ খুলুন', 'অ্যাপ খুলুন'), null);
assert.equal(valid('ja', '৯ সেপ ২০২৬', '২০২৬年৯月৯日')[0].text, '2026年9月9日');
assert.ok(valid('ja', 'CH-47 হেলিকপ্টার', 'CH-47ヘリコプター'));
const ui = vm.createContext({ window: {}, Map });
vm.runInContext(fs.readFileSync('assets/js/i18n-ui.js', 'utf8'), ui);
for (const row of ui.window.AponarUIStrings.rows) {
  assert.equal(row.length, 14);
  assert.ok(row.every(value => typeof value === 'string' && value.trim()));
}
console.log('Translation audit passed: large Bangla UTF-8 requests, proper names, native loanwords, residue rejection, and 14-language UI coverage.');
