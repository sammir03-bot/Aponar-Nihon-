import { chromium } from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import { writeFile } from 'node:fs/promises';

const [repeats = '7'] = process.argv.slice(2);
const origins = {baseline:'http://localhost:3001',candidate:'http://localhost:3003'};
const label = 'matched';

const browser = await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const results = {};
try {
  for (const viewport of [{width:1280,height:900},{width:390,height:844}]) {
    const samples = results[viewport.width] = {baseline:[],candidate:[]};
    for (let run = 0; run < Number(repeats) * 2; run++) {
      const name = ['baseline','candidate'][(run + Math.floor(run / 2)) % 2];
      const baseline = name === 'baseline';
      const origin = origins[name];
      const context = await browser.newContext({viewport, deviceScaleFactor:1, hasTouch:viewport.width < 500});
      const page = await context.newPage();
      await page.addInitScript(() => {
        window.navigationMetrics = {lcp:0,cls:0};
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) window.navigationMetrics.lcp = entry.startTime;
        }).observe({type:'largest-contentful-paint',buffered:true});
        let first = 0, last = 0, sum = 0;
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (entry.hadRecentInput) continue;
            if (entry.startTime - last > 1000 || entry.startTime - first > 5000) {
              first = entry.startTime;
              sum = 0;
            }
            last = entry.startTime;
            sum += entry.value;
            window.navigationMetrics.cls = Math.max(window.navigationMetrics.cls,sum);
          }
        }).observe({type:'layout-shift',buffered:true});
      });
      await page.goto(origin + '/n3-grammar.html');
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => window.navigationMetrics.lcp > 0);
      const metrics = await page.evaluate(() => ({
        lcp: window.navigationMetrics.lcp,
        cls: window.navigationMetrics.cls,
        initialElements: document.querySelectorAll('*').length,
        bytes: [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
          .reduce((total, entry) => total + entry.transferSize, 0),
        fonts: performance.getEntriesByType('resource').filter(entry => entry.name.endsWith('.woff2')).map(entry => [new URL(entry.name).pathname,entry.transferSize]),
      }));
      const operations = await page.evaluate(async isBaseline => {
        const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const warmStart = performance.now();
        document.getElementById('furiganaToggle').click();
        await paint();
        const furigana = performance.now() - warmStart;
        document.getElementById('furiganaToggle').click();
        await paint();
        const detailsStart = performance.now();
        document.querySelector('#rule-1 .examples10 summary').click();
        await paint();
        const reveal = performance.now() - detailsStart;
        document.querySelector('#rule-1 .examples10 summary').click();
        await paint();
        const part = document.getElementById('partSelect');
        const rule = document.getElementById('ruleSelect');
        const choose = (control, value) => {
          if (isBaseline) {
            control.value = value;
            control.dispatchEvent(new Event('change',{bubbles:true}));
          } else {
            control.querySelector('button').click();
            control.querySelector('[data-value="' + value + '"]').click();
          }
        };
        const partStart = performance.now();
        choose(part,'1');
        await paint();
        const filter = performance.now() - partStart;
        await new Promise(resolve => setTimeout(resolve,800));
        window.scrollTo({top:0,behavior:'instant'});
        await paint();
        const start = performance.now();
        choose(rule,'8');
        const target = document.querySelector('#rule-8');
        let previous = null, stable = 0, deadline = start + 1800;
        while (stable < 2 && (performance.now() < deadline)) {
          await new Promise(resolve => requestAnimationFrame(resolve));
          const top = target.getBoundingClientRect().top;
          stable = top >= 0 && top < innerHeight && previous === top ? stable + 1 : 0;
          previous = top;
        }
        return {furigana,reveal,filter,jump:performance.now()-start,landed:stable === 2,top:previous};
      },baseline);
      samples[name].push({...metrics,...operations});
      console.log(viewport.width, name, 'sample',samples[name].length,JSON.stringify({...metrics,...operations,fonts:undefined}));
      await context.close();
      await writeFile('/workspace/work/evidence/release-matched-performance.json',JSON.stringify(results,null,2)+'\n');
    }
  }
  await writeFile('/workspace/work/evidence/' + label + '-performance.json',JSON.stringify(results,null,2)+'\n');
  for (const [viewport, modes] of Object.entries(results)) {
   for (const [name,samples] of Object.entries(modes)) {
    const keys = ['lcp','cls','initialElements','bytes','furigana','reveal','filter','jump','top'];
    console.log(viewport, name, Object.fromEntries(keys.map(k => {
      const sorted = samples.map(s => s[k]).sort((a,b) => a-b);
      return [k,Math.round(sorted[Math.floor(sorted.length/2)] * 100) / 100];
    })), 'all jumps landed:', samples.every(s => s.landed), 'fonts:',samples[0].fonts);
   }
  }
} finally {await browser.close();}
