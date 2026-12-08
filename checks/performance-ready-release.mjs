import { chromium } from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const samples={};
try {
 for(const width of [390,1280]){
  const viewport={width,height:width===390?844:900};
  samples[width]={baseline:[],candidate:[]};
  for(const name of ['baseline','candidate','candidate','baseline','baseline','candidate']){
   const port=name==='baseline'?3001:3003;
   const p=await browser.newPage({viewport,hasTouch:width===390});
   await p.goto('http://localhost:'+port+'/n3-grammar.html');
   await p.evaluate(()=>document.fonts.ready);
   await p.waitForTimeout(500);
   const data=await p.evaluate(async()=>{
    const now=()=>performance.now();
    const frame=()=>new Promise(requestAnimationFrame);
    const settle=async()=>{await frame();await frame();await frame()};
    const measure=async control=>{
     const begin=now();
     control.click();
     await frame();
     await frame();
     return now()-begin;
    };
    const furigana=document.getElementById('furiganaToggle');
    const summary=document.querySelector('#rule-1 .examples10 summary');
    const samples={furigana:[],reveal:[]};
    for(const control of [furigana,summary]) {
     control.scrollIntoView({behavior:'instant',block:'center'});
     await settle();
     const rect=control.getBoundingClientRect();
     if (rect.bottom<0||rect.top>=innerHeight) throw new Error('Control is outside the viewport.');
     for(let i=0;i<7;i++){
      samples[control===furigana?'furigana':'reveal'].push(await measure(control));
      control.click();
      await settle();
     }
    }
    return samples;
   });
   for(const key of ['furigana','reveal']) console.log(width,name,key,data[key].map(i=>i.toFixed(1)).join(' '));
   samples[width][name].push(data);
   await p.close();
   await writeFile('/workspace/work/evidence/release-ready-control-performance.json',JSON.stringify(samples,null,2)+'\n');
  }
 }
} finally {await browser.close();}
