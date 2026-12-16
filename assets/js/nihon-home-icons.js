// Render each home illustration once. Links and labels stay usable without artwork.
(() => {
'use strict';
const palette=[['#ae93ff','#6650df'],['#ff9875','#f14b5a'],['#52d2bd','#008f8c'],['#68bcff','#3366e0'],['#ffd976','#ee8c26'],['#a393ff','#5956de'],['#ff9bcb','#e34991'],['#74cefc','#3276d8']];
const art=[
'<path fill="#4333a3" d="M15 14L44 7L52 46L20 55Q13 55 12 50L7 23Q6 16 15 14Z"/><path d="M12 48L47 39L50 48L19 55Q10 56 12 48" fill="#f0efff"/><path fill="url(#g0)" d="M8 22Q7 15 14 13L43 6Q48 5 49 9L56 42L17 49Q11 50 12 54Z"/><path d="M14 14L20 47M24 22L42 18M25 28L38 25" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M35 45L37 58L42 54L47 56L45 43Z" fill="#ffba49"/>',
'<rect x="11" y="10" width="43" height="47" rx="12" transform="rotate(9 32 32)" fill="#bd374f"/><rect x="8" y="6" width="44" height="46" rx="12" transform="rotate(-6 32 32)" fill="url(#g1)"/><g stroke="#fff" fill="none" stroke-width="3.4" stroke-linecap="round" transform="rotate(-6 31 30)"><path d="M19 26V22H43V26M31 16V20M24 28H37L31 34V42H27M20 35H42"/></g>',
'<rect x="18" y="11" width="37" height="44" rx="8" fill="#118885" transform="rotate(14 36 33)"/><rect x="13" y="9" width="37" height="43" rx="8" fill="#acfff2" transform="rotate(3 30 31)"/><g transform="rotate(-11 30 31)"><rect x="7" y="7" width="39" height="44" rx="8" fill="url(#g2)"/><path d="M17 36L25 17H29L36 36M20 30H33" stroke="white" fill="none" stroke-width="4" stroke-linecap="round"/><path d="M16 43H35" stroke="#a8ffeb" stroke-width="3" stroke-linecap="round"/></g>',
'<path d="M9 38V31A23 23 0 0 1 55 31V38" stroke="url(#g3)" fill="none" stroke-width="8"/><path d="M12 27A20 20 0 0 1 52 27" stroke="#a4ddff" fill="none" stroke-width="3"/><rect x="5" y="31" width="17" height="24" rx="7" fill="url(#g3)"/><rect x="42" y="31" width="17" height="24" rx="7" fill="url(#g3)"/><rect x="17" y="30" width="7" height="26" rx="3.5" fill="#344ea6"/><rect x="40" y="30" width="7" height="26" rx="3.5" fill="#344ea6"/>',
'<path fill="#db862b" d="M6 17Q16 11 32 18Q47 11 58 17V53Q44 49 32 56Q20 49 6 53Z"/><path fill="url(#g4)" d="M5 13Q16 7 32 14Q46 7 59 13V48Q45 44 32 51Q19 44 5 48Z"/><path d="M32 15V50M13 24L24 25M13 31L24 32M40 25L51 24M40 32L51 31" stroke="#fff6da" stroke-width="3" stroke-linecap="round"/><path d="M43 11V24L47 21L51 23V10Z" fill="#ef6157"/>',
'<rect x="11" y="9" width="42" height="49" rx="10" fill="url(#g5)"/><rect x="17" y="15" width="30" height="37" rx="5" fill="#fafaff"/><rect x="21" y="5" width="22" height="13" rx="6" fill="#ffc153"/><path d="M23 29L26 32L31 25M23 41L26 44L31 37M36 29H41M36 41H41" fill="none" stroke="#6754db" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
'<path d="M5 17Q5 7 16 7H39Q49 7 49 17V31Q49 41 39 41H24L12 49V40Q5 39 5 32Z" fill="url(#g6)"/><path d="M15 19H37M15 27H29" stroke="white" stroke-width="3" stroke-linecap="round"/><path d="M25 39Q25 29 34 29H51Q59 29 59 38V45Q59 53 53 53V59L43 53H33Q25 53 25 45Z" fill="#903fa7"/><path d="M34 41H50" stroke="#fff" stroke-width="4" stroke-dasharray="1 7" stroke-linecap="round"/>',
'<circle cx="32" cy="31" r="24" fill="#dff3ff"/><circle cx="42" cy="16" r="10" fill="#fc7967"/><path d="M1 51L25 16H36L63 51Z" fill="url(#g7)"/><path d="M15 30L25 16H36L48 31L35 27L30 33L25 26Z" fill="#fff"/><path d="M5 49Q16 42 33 48T60 48V55H5Z" fill="#43bb96"/>'
];
function object(i){
 const c=palette[i];return '<svg class="object" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="g'+i+'" x1=".15" y1="0" x2=".75" y2="1"><stop stop-color="'+c[0]+'"/><stop offset="1" stop-color="'+c[1]+'"/></linearGradient></defs>'+art[i]+'</svg>'
}


function miniature(key) {
  const old=['grammar','kanji','vocab','headphones','read','test','talk','japan'];
  if(old.includes(key))return object(old.indexOf(key));
  const fill='url(#paint-'+key+')';
  const path=(d,c=fill)=>'<path d="'+d+'" fill="'+c+'"/>';
  const line=(d,c='#fff',w=3)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"/>';
  const rect=(x,y,w,h,r,c=fill)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>';
  const circle=(x,y,r,c=fill)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
  const tilt=(deg,s)=>'<g transform="rotate('+deg+' 32 32)">'+s+'</g>';
  const draw=(light,dark,art)=>'<svg class="object" aria-hidden="true" viewBox="0 0 64 64"><defs><linearGradient id="paint-'+key+'" x1="0.1" y1="0" x2=".78" y2="1"><stop stop-color="'+light+'"/><stop offset="1" stop-color="'+dark+'"/></linearGradient></defs>'+art+'</svg>';
  const navy='#303661',milk='#fffdfa',gold='#ffcd61';
  if(/^n[2345]$/.test(key)){
    const course={
      n5:['#85dcbe','#118878',circle(39,21,7,'#fff4bd')+path('M14 36Q22 28 31 34Q39 40 53 27V50H14Z','#99e7c9')+path('M15 43Q26 35 36 40T53 34V51H15Z','#077d7d')+line('M20 43Q28 38 36 43T50 41','#e4fff7',2)],
      n4:['#6accff','#3065be',circle(39,20,6,'#ffe4a5')+path('M14 44L30 24H35L53 46V49H14Z','#c2e3ff')+path('M14 44L26 29 30 34 35 31 40 35 41 31 53 45V50H14Z','#385caa')+path('M26 29L30 24H35L41 31 36 30 31 33Z',milk)],
      n3:['#ffab97','#de505d',circle(35,25,13,'#ffdaab')+line('M25 27L23 46M43 27L45 46M20 33H48M34 26V33','#ab3853',4)+path('M16 21Q34 25 52 21L49 27H19Z','#733553')+path('M14 43L23 41 30 46 45 43 53 40V50H14Z','#a13253')],
      n2:['#9f91ed','#494090',circle(40,20,7,'#fff0be')+path('M14 46L33 36 53 41V50H14Z','#5650a3')+path('M20 47H40V44H20ZM23 44V27H37V44ZM17 37L30 31 43 37ZM19 30L30 24 41 30ZM20 24L30 17 40 24Z','#313063')+line('M25 33H35M24 40H36','#ffbc73',2)+line('M30 15V21','#313063',2)]
    }[key];
    return draw(course[0],course[1],rect(10,9,44,50,6,navy)+rect(13,47,40,9,3,'#ffefd7')+rect(10,5,44,47,5)+course[2]+rect(11,7,6,44,2,'#16245330')+line('M17 8V49M20 54H49','#ffffff90',1.6)+path('M38 52H45V61L41.5 58 38 61Z',gold));
  }
  switch(key){
    case 'quiz':return draw('#63d6b6','#09826f',tilt(-6,rect(8,10,49,43,13,'#137065')+rect(8,7,49,43,13)+path('M17 44V60L35 47Z','#0a9079')+line('M24 22C24 11 43 12 40 23Q39 27 33 29L32 33',milk,5)+circle(32,41,3,milk)));
    case 'kana':return draw('#ffa88a','#ed554f',tilt(8,rect(17,9,39,46,8,'#c64d54'))+tilt(-6,rect(9,7,42,47,9)+line('M16 21Q29 22 39 19M26 14Q22 32 28 43M36 24Q31 40 20 41C10 41 18 26 32 27C47 26 48 41 35 44',milk,3.4)));
    case 'flash':return draw('#87c5ff','#3873dd',tilt(14,rect(21,8,33,45,6,'#94b8ef'))+tilt(3,rect(15,8,34,46,6,'#dce9ff'))+tilt(-10,rect(9,9,36,46,6)+path('M30 16L18 34H26L23 47L37 28H29Z','#ffe481')));
    case 'revision':return draw('#b58af8','#7345c5',circle(32,32,25)+circle(32,32,21,'#ffffff20')+line('M17 30A15 15 0 1 1 19 40M16 21V31H25',milk,4)+line('M32 24V33L39 37',gold,3.2));
    case 'versus':return draw('#53c9c4','#108585',tilt(-8,rect(6,9,32,38,8)+line('M13 20H28M13 27H22',milk,3))+tilt(7,rect(28,20,31,36,8,'#5870d8')+line('M36 32H50M36 39H46'))+circle(24,44,10,'#ffbb50')+line('M19 41H29M19 47H29',milk,2.5));
    case 'tutor':return draw('#b69cff','#544aca',line('M32 10V18',navy,4)+circle(32,9,5,'#ffb453')+rect(3,26,58,16,6,'#504096')+rect(7,15,50,39,13)+rect(13,22,38,25,10,'#252b62')+line('M23 31V35M41 31V35','#a0fff0',4)+line('M29 39Q32 42 35 39','#a0fff0',2.2));
    case 'game':return draw('#f593cc','#bf419d',path('M18 16Q6 16 3 45C1 56 12 61 22 47L25 43H39L44 50C53 60 64 55 61 43L57 25Q55 15 44 16Z','#8b367d')+path('M18 12Q6 12 3 41C1 52 12 57 22 43L25 39H39L44 46C53 56 64 51 61 39L57 21Q55 11 44 12Z')+line('M13 28H26M19.5 21.5V34.5',milk,4.6)+circle(44,30,3.7,gold)+circle(51,23,3.6,'#a5fff1'));
    case 'library':return draw('#6395f0','#374dae',rect(5,13,15,41,4)+rect(21,6,15,48,4,'#ec7863')+line('M9 21H16M9 44H16M25 16H32M25 44H32',milk,2.5)+tilt(-13,rect(42,14,13,43,3,'#239e9e')+line('M45 23H52M45 49H52','#ffe695',3)));
    case 'news':return draw('#aeccf5','#738cc3',rect(12,18,48,37,6)+rect(5,9,48,46,6,'#b1c0df')+rect(5,6,48,46,6,'#ecf2ff')+rect(11,12,36,7,2,'#e85d6b')+rect(11,24,14,14,2,'#76a2de')+line('M31 26H46M31 33H46M11 44H46','#4c6192',3)+circle(18,31,4,milk));
    case 'jft':return draw('#ffab83','#e9624c',tilt(-6,rect(8,11,48,43,8,'#b4434a')+rect(8,8,48,43,8)+rect(13,13,38,26,5,milk)+circle(32,26,9,'#ea4952')+line('M17 45H26M32 45H47','#ffc5a8',2)));
    case 'ssw':return draw('#ffd964','#eb8b18',path('M9 40V34Q9 12 32 12Q55 12 55 34V40Z')+rect(4,37,56,13,5,'#db761e')+rect(4,35,56,11,5,'#ffb63d')+rect(25,8,14,28,4,'#ffce46')+line('M17 31V22M47 31V22','#fff2ba',3)+line('M31 16V31','#ffe59c',3));
    case 'skill':return draw('#82b6ff','#3454a6',tilt(43,rect(26,8,11,46,5,'#e9a548')+rect(22,28,19,31,7,'#e36e46')+line('M31 35V51','#ffaf75',3))+tilt(-40,rect(23,16,18,40,8)+path('M21 8L27 14 36 14 43 7Q53 24 33 29Q12 26 21 8Z','#80aff6')+circle(32,48,3.6,'#eaf3ff')));
    case 'drive':return draw('#75b4ff','#3261ce',rect(9,39,11,16,4,navy)+rect(44,39,11,16,4,navy)+path('M9 32L16 15Q17 11 25 11H42Q47 11 49 16L56 32Z')+path('M15 30L21 17H44L49 30Z','#cceeff')+rect(4,28,56,21,7)+rect(8,33,12,7,3,'#fff1b9')+rect(44,33,12,7,3,'#fff1b9')+rect(24,39,16,5,2,navy));
    case 'study':return draw('#4ed5bd','#068777',circle(32,34,26,'#135e68')+circle(32,31,26)+circle(32,31,20,milk)+path('M46 16L36 35 18 46 27 27Z','#42668c')+path('M46 16L36 35 27 27Z','#fb675b')+circle(32,31,3,gold));
    case 'job':return draw('#ac93f8','#7954c9',rect(7,9,50,46,12)+circle(32,24,8,milk)+path('M16 47V43Q20 33 32 33Q44 33 48 43V47Z',milk)+path('M28 33H36L34 37 36 44 32 48 28 44 30 37Z','#e56b71'));
    case 'cv':return draw('#b5def9','#6990db',tilt(-7,rect(10,6,41,50,6)+rect(13,6,38,46,5,'#eef6ff')+rect(19,13,13,14,2,'#77abe7')+circle(25,18,3,milk)+path('M20 26Q25 17 30 26Z',milk)+line('M37 15H45M37 22H45M19 33H43M19 40H36','#55669b',3))+tilt(36,rect(46,4,9,32,3,'#ffab4b')+path('M46 36L50 45 55 36Z','#875449')));
    case 'tools':return draw('#50c8b3','#108a83',line('M23 19V11H41V19',navy,5)+rect(5,17,54,37,6,'#0a7775')+rect(5,16,54,21,6)+rect(5,31,54,4,2,'#086963')+rect(14,30,8,12,2,'#ffe293')+rect(42,30,8,12,2,'#ffe293'));
    case 'mosque':return draw('#70d3a4','#13855d',path('M9 54V41Q6 35 14 31Q19 35 18 41V54H45V41Q42 35 50 31Q57 35 55 41V54Z','#147558')+rect(16,33,32,22,3)+path('M17 35Q5 24 32 11Q59 24 47 35Z')+circle(32,9,7,'#f6b54b')+circle(35,6,6,'#f6f8fc')+path('M26 55V48Q26 43 32 40Q38 43 38 48V55Z',milk)+line('M16 35H48',gold,3));
    case 'scan':return draw('#71d3c5','#058279',rect(7,6,50,52,12)+line('M15 23V15H24M40 15H49V23M15 41V49H24M40 49H49V41',milk,3)+line('M20 26V39M26 26V39M37 26V39M44 26V39',milk,2)+line('M31 26V39',milk,4)+line('M12 32H52','#ffdb6b',2.5));
    case 'yen':return draw('#ffd86b','#f19a21',circle(31,35,24,'#dc762f')+circle(31,31,24)+circle(31,31,19,'#ffdd80')+line('M22 19L31 31 40 19M31 31V44M23 31H39M23 37H39','#ac531e',3.5));
    case 'teacher':return draw('#8479e6','#5644be',rect(5,8,54,38,6)+rect(9,12,46,30,4,'#304c79')+line('M17 21H38M17 29H27M23 46L18 56M41 46L46 56','#adbafa',4)+line('M35 31L41 36 51 24','#80f4ce',4));
    case 'jobs':return draw('#7ea9ff','#3548b4',rect(15,5,34,45,5,'#d2e5ff')+line('M22 13H41M22 19H34','#6393e5',3)+rect(6,24,52,33,7)+line('M6 35Q32 47 58 35',milk,2)+rect(28,36,8,10,2,gold));
  }
  throw Error('Missing section artwork: '+key);
}
function paint() {
  for (const link of document.querySelectorAll('.home-items > .app-tool, .app-tool[data-key="jobs"]')) {
    if (!link.dataset.key && link.getAttribute('href') === '/sensei-hub.html') {
      link.dataset.key = 'teacher';
      link.querySelector('.app-tool-icon')?.replaceWith(document.createElement('span'));
      link.firstElementChild.className = 'home-key';
    }
    const box = link.querySelector('.home-key');
    if (box && link.dataset.key && !box.firstElementChild) box.innerHTML = miniature(link.dataset.key);
  }
}
paint();
window.addEventListener('an-home-mode',paint);
})();
