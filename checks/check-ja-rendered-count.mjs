import { chromium } from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const url=port=>'http://localhost:'+port+'/ja/n3/grammar/';
const measurements = {};
try {
  const read = selectors => selectors.map(selector=>{
    const el = document.querySelector(selector);
    const textNodes = [...el.childNodes].filter(node=>node.nodeType===Node.TEXT_NODE);
    const node=textNodes[0];
    return {selector, text:node.data, han:node.data.match(/[\p{Script=Han}々〆〻]/gu),
            htmlHidden:Boolean(el.closest('[hidden]')),
            rubyElements:el.querySelectorAll('ruby').length};
  });
  const base = await browser.newPage();
  await base.goto(url(4301));
  measurements.baseline = await base.evaluate(read,['#partSelect > option:first-child']);
  await base.close();
  const candidate=await browser.newPage();
  await candidate.goto(url(4303));
  const trigger=candidate.locator('#partSelect button');
  const selectors=['#partSelect-value','#partSelect-options [data-value="all"] > span'];
  measurements.candidateClosed=await candidate.evaluate(read,selectors);
  await trigger.press('Enter');
  measurements.candidateOpen=await candidate.evaluate(read,selectors);
  assert.equal(await trigger.getAttribute('aria-expanded'),'true');
  await candidate.locator('#partSelect-options [data-value="1"]').click();
  measurements.afterPart1=await candidate.evaluate(()=>{
    const value=document.querySelector('#partSelect-value');
    return {selectedValue:value.textContent,allPartsOption:document.querySelector('#partSelect-options [data-value="all"] > span').textContent};
  });
  assert.deepEqual(measurements.baseline[0].han,['全','文','法']);
  for(const detail of [...measurements.candidateClosed,...measurements.candidateOpen]){
    assert.equal(detail.text,measurements.baseline[0].text);
    assert.deepEqual(detail.han,['全','文','法']);
    assert.equal(detail.rubyElements,0);
  }
  assert.equal(measurements.candidateClosed[1].htmlHidden,true);
  assert.equal(measurements.candidateOpen[1].htmlHidden,false);
  assert.equal(measurements.afterPart1.allPartsOption,measurements.baseline[0].text);
  assert.notEqual(measurements.afterPart1.selectedValue,measurements.baseline[0].text);
  await writeFile('/workspace/work/evidence/ja-rendered-count-explanation.json',JSON.stringify(measurements,null,2)+'\n');
  console.log(JSON.stringify(measurements,null,2));
} finally {await browser.close();}
