(() => {
'use strict';
/* A layered landscape. Keep the silhouettes and windows stable across redraws. */
const depart=(()=>{
 const host=document.getElementById('art');
 let seed=172;
 function rand(){seed=(seed*16807)%2147483647;return seed/2147483647}
 const n=(a,b)=>Math.round(a+(b-a)*rand()), list=(len,fn)=>Array.from({length:len},(_,i)=>fn(i)).join('');
 const path=(d,c,props='')=>'<path d="'+d+'" fill="'+c+'" '+props+'/>';
 const rect=(x,y,w,h,c,p='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" '+p+'/>';
 const dot=(x,y,r,c,p='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" '+p+'/>';
 const group=(t,s,p='')=>'<g transform="'+t+'" '+p+'>'+s+'</g>';
 const grad=(id,colors,attr='x2="0" y2="1"')=>'<linearGradient id="'+id+'" '+attr+'>'+colors.map((c,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="'+c+'"/>').join('')+'</linearGradient>';
 const pine=(x,y,h,c)=>group('translate('+x+' '+y+') scale('+h/100+')',path('M-3 4V-12L-24 -10 L-14 -21 -25 -17 -8 -40 -19 -36 -6 -57 -13 -53 -3 -76 -8 -71 0 -100 9 -71 4 -75 15 -52 7 -56 22 -34 11 -39 27 -15 16 -21 26 -10 3 -12 3 4Z',c));
 const tower=list(4,i=>{
    const x=-(49-6*i),w=-x,y=-i*23;
    return group('translate(0 '+y+')',rect(x*.53,-23,w*1.06,23,'#462b53')+rect(x*.5,-13,w,9,'#ee8f63')+list(8,j=>rect(x*.5+w*j/8,-14,2.8,13,'#3b2549'))+rect(x*.77,-17,1.54*w,4,'#b84846')+path('M'+x+' -27 Q'+x*.48+' -18 -9 -44 H9 Q'+w*.48+' -18 '+w+' -27 L'+w*.84+' -18 Q0 -12 '+x*.84+' -18Z','#1b2848')+path('M'+x+' -27 Q0 -20 '+w+' -27 Q0 -12 '+x+' -27','#ef7866')+rect(-w*.63,-4,w*1.26,5,'#201d42'));
 })+path('M-1 -112l1 -47 2 47z','#151835')+list(6,i=>dot(0,-115-i*4,3.6-i*.32,'#263054'));
 const cloud=(x,y,k)=>group('translate('+x+' '+y+') scale('+k+')',path('M0 0Q24 -4 45 -4 Q60 -14 80 -10 Q93 -23 129 -16 Q154 -13 170 -6 Q210 -8 233 1 L158 3 L182 6 L30 5 L61 2Z','var(--cloud)')+path('M70 11H248L207 13H65Z','var(--cloud)'));
 const branches=path('M1210 -6L1173 31 1115 42 1050 37 1004 24 977 30 938 19 973 25 1010 15 1064 28 1114 30 1144 17 1140 -2Z M1200 21L1173 57 1156 110 1110 149 1149 104 1157 64 1108 81 1058 75 1106 76 1163 39 1207 3Z','#382748')+
 list(105,i=>{
   const t=i/105,x=944+t*279+n(-15,15),y=6+(x-942)*.057+n(-24,23)+(i%5===0?16:0);
   return group('translate('+x+' '+y+') scale('+(n(5,17)/10)+') rotate('+n(-80,80)+')',list(5,j=>'<ellipse cx="0" cy="-6" rx="4.6" ry="6.8" fill="var(--b'+(i%3)+')" transform="rotate('+j*72+')"/>')+dot(0,0,2,'#ffe3ac'));
 })+list(52,i=>dot(n(1157,1210),n(16,104),n(5,17),'var(--b'+i%3+')'));
 const ridge = list(90,i=>{let x=i*14,y=226+Math.cos(i*.095)*12;return pine(x,y+22,n(16,34),'#514776')});
 const town=list(120,i=>{
   const x=i*10,y=230+n(-12,10)-Math.round(6*Math.sin(i*.46)),h=255-y;
   return rect(x,y,11,h,'#3a416b')+rect(x,y-2,10,3,'#433663')+rect(x+3,y+4,n(1,6),1.9,i%3?'#ffcf91':'#9394b0');
 });
 const trainShape=path('M0 20 Q2 16 20 13 L58 2 Q64 0 78 0 H1450 V28 H19 Q0 26 0 20Z','url(#trainPaint)')+
 path('M21 14L61 3 81 3 68 12Z','#193253')+path('M1 20L30 18H1450V21H30L0 21Z','#244f95')+path('M3 23H1450V24H8Z','#4ba3d4')+rect(4,18,10,2.4,'#ffe485','rx="1"')+
 list(8,i=>group('translate('+(92+i*172)+' 0)',rect(0,2,2,25,'#68788f')+rect(4,3,11,23,'none','stroke="#9cabbc" stroke-width=".9" rx="2"')+rect(7,6,5,8,'#15294b','rx="2"')+list(12,k=>rect(22+12.5*k,6,8,8,k%4?'#1e3862':'#4e526e','rx="2"')+rect(23+12.5*k,7,5.6,2,'#ffdb8f','opacity=".86"'))+rect(16,-2,64,2,'#8798b5')+rect(2,27,164,3,'#182446')));
 host.innerHTML='<svg id="panorama" viewBox="0 0 1200 360" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">'+
 '<defs>'+grad('sky',['var(--zenith)','var(--sky)','var(--haze)','var(--horizon)','#f9c292'])+grad('fuji',['var(--peak)','var(--mountain)','var(--foot)'])+grad('water',['var(--water)','#655c94','#151941'])+grad('trainPaint',['#fffffc','#faf8ff','#cbdbf4'])+grad('sun',['#fffbe7','#ffe298'])+
 '<radialGradient id="glow"><stop stop-color="#ffcf79" stop-opacity=".7"/><stop offset="1" stop-color="#ffc493" stop-opacity="0"/></radialGradient>'+
 '<linearGradient id="shade"><stop stop-color="#0c143d"/><stop offset=".37" stop-color="#161b52" stop-opacity=".8"/><stop offset=".71" stop-color="#19174a" stop-opacity="0"/></linearGradient></defs>'+
 rect(0,0,1200,360,'url(#sky)')+list(75,i=>dot(n(80,1170),n(0,126),n(4,14)/10,'#fffde8','opacity="'+n(3,9)/10+'"'))+
 '<g id="orb">'+dot(724,139,183,'url(#glow)')+dot(724,139,78,'#ffe7bc33')+dot(724,139,68,'#fff4ca33')+dot(724,139,60,'url(#sun)')+'</g>'+
 '<g id="wisps" opacity=".5">'+cloud(437,117,.83)+cloud(570,148,.62)+cloud(935,107,1.1)+cloud(775,65,.52)+cloud(680,162,.7)+cloud(239,66,.7)+'</g>'+
 path('M0 185L363 158 442 188 502 180 604 199 642 193 667 196 833 152 908 170 998 148 1060 164 1151 132 1200 157V267H0Z','var(--ridge)')+
 '<g id="mount">'+path('M475 239 Q617 213 704 166 L766 129 805 99 839 64 849 63 854 65 862 62 880 64 911 97 940 118 952 130 999 152 1024 169 Q1110 211 1200 221V250H475Z','url(#fuji)')+
 path('M539 238L710 172 762 140 812 96 845 69 804 121 796 138 749 165 789 151 721 195 661 213 742 196 831 136 859 77 844 138 871 85 887 151 871 138 857 150 841 173 775 207 721 237Z','#ffb19c55')+
 path('M871 75L911 113 930 136 966 155 951 151 1032 214 953 172 928 154 950 180 916 149 899 126 913 154 897 128Z','#1e337850')+
 path('M736 148L766 129 805 99 839 64 849 63 854 65 862 62 880 64 911 97 940 118 952 130 984 145 950 136 924 112 930 129 914 116 897 98 909 125 889 103 881 94 880 109 872 93 868 124 860 92 853 110 848 104 821 142 831 112 812 125 821 104 807 114 795 132 785 134 792 121 759 141 775 126Z','#fff0e7')+
 path('M860 65L880 64 911 97 940 118 952 130 984 145 950 136 924 112 930 129 914 116 897 98 909 125 889 103 881 94 880 109 872 93 868 124 860 92 853 110 848 104 858 77 835 99 854 68Z','#c6d8ff')+
 path('M879 68L907 107 885 89 888 99 875 85 871 77 864 86 869 66Z','#a5b7ee')+
 path('M800 118L827 83 812 109 828 95 790 143 809 114 748 156Z','#ffdfc1')+'</g>'+
 '<g opacity=".43">'+cloud(526,189,.93)+cloud(858,168,.8)+cloud(1050,186,.65)+'</g>'+
 path('M0 233L314 190 465 193 568 177 622 197 673 205 701 221 747 208 780 215 819 201 864 207 948 176 992 185 1027 178 1108 165 1200 162V265H0Z','var(--near)')+
 path('M0 189L476 178 565 211 649 216 682 230 735 239 811 227 849 215 884 219 965 194 1034 205 1200 174V270H0Z','#514776')+ridge+town+
 rect(0,247,1200,113,'url(#water)')+
 list(125,i=>rect(n(400,1170),n(248,359),n(4,48),n(1,2),i%3?'#ffdec54d':'#151e4866'))+
 list(30,i=>rect(724+n(-32,32),248+3*i,n(14,65),2,'#ffe8ab99'))+
 '<g>'+list(11,i=>group('translate('+i*126+' 0)',path('M-24 297H24L12 316 10 365H-10L-12 316Z','#162349')+rect(-6,318,5,42,'#5a4b72')+rect(-12,345,24,2,'#091539')))+
 rect(0,294,1200,12,'#111e42')+rect(0,290,1200,4,'#07152e')+rect(0,293,1200,2,'#b97870')+rect(0,301,1200,1,'#4a4162')+'</g>'+
 '<g id="train">'+group('translate(0 260)',trainShape)+'</g>'+
 '<g id="temple">'+group('translate(1083 268) scale(1.15)',tower)+
 path('M884 360Q944 305 993 300L1052 255 1093 246 1200 211V360Z','#151d43')+
 list(45,i=>{const x=924+i*7;return pine(x,342-(x-923)*.41,n(23,85),'#1c2147')})+
 list(102,i=>{const x=938+i*3.45;return dot(x,356-(x-934)*.32+n(-19,21),n(4,15),'var(--b'+(i%3)+')')})+
 '<g opacity=".68">'+path('M944 360Q986 347 1003 353T1042 342Q1092 329 1099 317T1158 298Q1170 274 1220 269V360Z','#192042')+'</g></g>'+
 rect(0,0,1200,360,'url(#shade)')+
 '<g id="sakura">'+branches+'</g>'+
 '<g id="birds">'+list(4,i=>group('translate('+(628+i*21)+' '+[82,74,78,66][i]+') scale('+[.75,1,.6,.5][i]+')',path('M-10 -4 Q-2 -4 0 1 Q4 -4 10 -3 Q3 -2 0 4 Q-2 -1 -10 -4','#4b3559')))+'</g></svg>';
 const svg=host.querySelector('svg'), train=host.querySelector('#train');
 function fit(){
   const w=host.clientWidth,h=host.clientHeight;
   const vw=Math.min(1200,Math.max(498,360*w/h));
   let origin=vw>=1100?(1200-vw)*.62:Math.min(1200-vw,860-vw*.73);
   svg.setAttribute('viewBox',origin+' 0 '+vw+' 360');
   const center=origin+vw*.74, offset=vw<940?center-860:0;
   host.querySelector('#mount').setAttribute('transform','translate('+offset+' '+(vw<720?56:0)+')');
   host.querySelector('#orb').setAttribute('transform','translate('+(vw<720?offset+77:offset)+' '+(vw<720?12:0)+')');
   host.querySelector('#temple').setAttribute('transform','translate('+(vw<900?origin+vw*.94-1083:0)+' '+(vw<760?35:0)+')');
   host.querySelector('#sakura').setAttribute('transform','translate('+(origin+vw-1200)+' 0)');
   const start=origin+vw*(vw<680?.36:.42);
   train.style.transform='translateX('+start+'px)';
   train.dataset.at=start;
 }
 new ResizeObserver(fit).observe(host);fit();
 const field=document.querySelector('#petals');
 field.innerHTML=list(14,i=>'<span style="--pos:'+n(44,110)+'%;--size:'+n(4,10)+'px;--drift:'+n(-98,-26)+'px;--delay:-'+(n(1,60)/10)+'s;--speed:'+n(7,14)+'s"></span>');
 return function(moving){
   train.getAnimations().forEach(a=>a.cancel());
   if(!moving)return;
   const x=+train.dataset.at;
   train.animate([{transform:'translateX(1220px)'},{transform:'translateX('+x+'px)'}],{duration:1420,easing:'cubic-bezier(.24,.58,.27,.99)'});
   const sun=host.querySelector('#orb');
   sun.animate([{opacity:.38},{opacity:1}],{duration:920});
 };
})();

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const icons={
globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M2 12h20 M12 2c-5.6 5-5.6 15 0 20 5.6-5 5.6-15 0-20Z',
test:'M20.5 13.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0 M9.5 2h5M12 2v3M18.5 7.5l2-2 M8.5 13.5l2.5 2.6 4.9-5.1',
tutor:'M14 4H9C4.7 4 2 7 2 11v1a7 7 0 0 0 4 6.5V22l5-3h3a7 7 0 0 0 7-7v-.6 M8 10.5V12m6-1.5V12 M19 1q.6 3.6 4 4-3.4.6-4 4-.6-3.4-4-4 3.4-.4 4-4Z',
search:'M17 17L22 22 M19 10.5a8.5 8.5 0 1 1-17 0a8.5 8.5 0 1 1 17 0',
user:'M16.3 7a4.3 4.3 0 1 1-8.6 0a4.3 4.3 0 1 1 8.6 0 M4 21v-1a8 6 0 0 1 16 0v1',
home:'M3 10L12 2 21 10v10q0 1-1 1h-5v-7H9v7H4q-1 0-1-1Z',
quiz:'M9 4H6Q3 4 3 7V19Q3 22 6 22H18Q21 22 21 19V7Q21 4 18 4H15 M9 2H15V6H9Z M8 14L11 17 16 11',
x:'M6 6L18 18 M18 6L6 18',plus:'M12 4V20M4 12H20',
check:'M4 12L10 18 21 6',down:'M6 9L12 15 18 9',
play:'M6 4Q6 2 8 3L20 11Q21 12 20 13L8 21Q6 22 6 20Z',
pause:'M6 4h3v16H6Z M15 4h3v16h-3Z',
bolt:'M14 2L3 14H10L9 22 21 9H13Z',
spring:'M12 6C7-1 2 5 6 9C-1 10 1 17 7 16C5 23 12 23 13 18C16 24 22 20 18 15C25 14 23 7 17 9C20 3 14 0 12 6Z M14.4 12a2.4 2.4 0 1 1-4.8 0a2.4 2.4 0 1 1 4.8 0',
summer:'M17 12a5 5 0 1 1-10 0a5 5 0 1 1 10 0 M12 1V4M12 20V23M1 12H4M20 12H23M4 4L6 6M18 18L20 20M4 20L6 18M18 6L20 4',
autumn:'M3 21L15 10 M6 18C-2 5 16 7 21 2C22 15 17 24 6 18Z',
winter:'M12 2V22M4 7L20 17M20 7L4 17M9 4L12 7 15 4M9 20L12 17 15 20M4 11L8 10 8 6M4 13L8 14 8 18M20 11L16 10 16 6M20 13L16 14 16 18',
repeat:'M20 10A8 8 0 1 0 19 16 M20 4V10H14',
};
function icon(key){return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[key]+'" '+(['play','pause','bolt'].includes(key)?'style="fill:currentColor"':'')+'/></svg>'}
$$('[data-home-icon]').forEach(item=>item.innerHTML=icon(item.dataset.homeIcon));

const jp=s=>s.replace(/\[([^|\]]+)\|([^\]]+)\]/g,'<ruby>$1<rt>$2</rt></ruby>').replace('＿','<em>（　）</em>');
const words = {
  "bn": {
    "search": "খুঁজুন",
    "home": "হোম",
    "quizNav": "কুইজ",
    "tutorNav": "AI টিউটর",
    "mockNav": "মক টেস্ট",
    "profile": "প্রোফাইল",
    "practice": "অনুশীলন",
    "course": "কোর্স ও রিভিশন",
    "work": "পড়াশোনা ও কাজ",
    "more": "আরও শিখুন",
    "life": "জাপানে জীবন",
    "desk": "শিক্ষকের ডেস্ক",
    "grammar": "গ্রামার",
    "kanji": "কানজি",
    "vocab": "ভোকাব",
    "headphones": "লিসেনিং",
    "read": "রিডিং",
    "talk": "কথা বলা",
    "quiz": "কুইজ",
    "test": "মক টেস্ট",
    "kana": "কানা",
    "flash": "ফ্ল্যাশকার্ড",
    "revision": "রিভিশন",
    "versus": "গ্রামার VS",
    "skill": "SSW স্কিল",
    "drive": "ড্রাইভিং",
    "study": "স্টাডি গাইড",
    "job": "ইন্টারভিউ",
    "cv": "সিভি তৈরি",
    "tools": "স্টুডেন্ট টুলস",
    "tutor": "AI টিউটর",
    "game": "গেম",
    "library": "ই-বুক",
    "news": "জাপানি খবর",
    "japan": "জাপান লাইফ",
    "mosque": "মুসলিম জাপান",
    "scan": "হালাল স্ক্যান",
    "yen": "ইয়েন রেট",
    "sensei": "সেনসেই হাব",
    "spring": "বসন্ত",
    "summer": "গ্রীষ্ম",
    "autumn": "শরৎ",
    "winter": "শীত",
    "h3": "জাপানি ইমেইল",
    "unit": "পাঠ",
    "resume": "পড়া চালিয়ে যান",
    "create": "কুইজ তৈরি করুন",
    "daily": "আজকের কুইজ",
    "prompt": "শূন্যস্থানে কোনটি বসবে?",
    "correct": "সঠিক!",
    "answer": "সঠিক উত্তর",
    "next": "পরের প্রশ্ন",
    "results": "ফলাফল দেখুন",
    "score": "স্কোর",
    "retry": "আবার খেলুন",
    "perfect": "দারুণ! সব উত্তর সঠিক।",
    "try": "আরেকবার চেষ্টা করে দেখুন।",
    "menu": "প্রধান মেনু",
    "pause": "অ্যানিমেশন বন্ধ করুন",
    "play": "অ্যানিমেশন চালু করুন",
    "begin": "প্রাথমিক",
    "basic": "মৌলিক",
    "mid": "মধ্যবর্তী",
    "upper": "উচ্চতর"
  },
  "ja": {
    "search": "さがす",
    "home": "ホーム",
    "quizNav": "クイズ",
    "tutorNav": "AI せんせい",
    "mockNav": "もぎテスト",
    "profile": "マイ",
    "practice": "れんしゅう",
    "course": "コースとふくしゅう",
    "work": "べんきょうとしごと",
    "more": "もっとまなぶ",
    "life": "にほんのくらし",
    "desk": "せんせいのデスク",
    "grammar": "ぶんぽう",
    "kanji": "かんじ",
    "vocab": "ごい",
    "headphones": "きく",
    "read": "よむ",
    "talk": "はなす",
    "quiz": "クイズ",
    "test": "もぎテスト",
    "kana": "かな",
    "flash": "カード",
    "revision": "ふくしゅう",
    "versus": "ぶんぽう VS",
    "skill": "SSW スキル",
    "drive": "うんてん",
    "study": "ガイド",
    "job": "めんせつ",
    "cv": "りれきしょ",
    "tools": "ツール",
    "tutor": "AI せんせい",
    "game": "ゲーム",
    "library": "でんしブック",
    "news": "ニュース",
    "japan": "くらし",
    "mosque": "ムスリム",
    "scan": "ハラル",
    "yen": "えんレート",
    "sensei": "せんせいハブ",
    "spring": "はる",
    "summer": "なつ",
    "autumn": "あき",
    "winter": "ふゆ",
    "h3": "にほんごのメール",
    "unit": "レッスン",
    "resume": "つづきから",
    "create": "クイズをつくる",
    "daily": "きょうのクイズ",
    "prompt": "どちらがはいりますか？",
    "correct": "せいかい！",
    "answer": "こたえ",
    "next": "つぎへ",
    "results": "けっかをみる",
    "score": "スコア",
    "retry": "もういちど",
    "perfect": "ぜんぶせいかい！",
    "try": "もういちどやってみよう。",
    "menu": "メニュー",
    "pause": "うごきをとめる",
    "play": "うごかす",
    "begin": "はじめて",
    "basic": "きほん",
    "mid": "ちゅうきゅう",
    "upper": "じょうきゅう"
  },
  "en": {
    "search": "Search",
    "home": "Home",
    "quizNav": "Quiz",
    "tutorNav": "AI Tutor",
    "mockNav": "Mock",
    "profile": "Profile",
    "practice": "Practice",
    "course": "Courses & review",
    "work": "Study & work",
    "more": "Explore more",
    "life": "Life in Japan",
    "desk": "Teacher’s desk",
    "grammar": "Grammar",
    "kanji": "Kanji",
    "vocab": "Vocabulary",
    "headphones": "Listening",
    "read": "Reading",
    "talk": "Speaking",
    "quiz": "Quiz",
    "test": "Mock test",
    "kana": "Kana",
    "flash": "Flashcards",
    "revision": "Review",
    "versus": "Grammar VS",
    "skill": "SSW skills",
    "drive": "Driving",
    "study": "Study guide",
    "job": "Interview",
    "cv": "CV builder",
    "tools": "Study tools",
    "tutor": "AI Tutor",
    "game": "Games",
    "library": "E-books",
    "news": "Japan news",
    "japan": "Japan guide",
    "mosque": "Muslim life",
    "scan": "Halal scan",
    "yen": "Yen rate",
    "sensei": "Sensei Hub",
    "spring": "Spring",
    "summer": "Summer",
    "autumn": "Autumn",
    "winter": "Winter",
    "h3": "Japanese emails",
    "unit": "Lesson",
    "resume": "Continue learning",
    "create": "Create a quiz",
    "daily": "Daily quiz",
    "prompt": "Which word fills the gap?",
    "correct": "Correct!",
    "answer": "Answer",
    "next": "Next question",
    "results": "View results",
    "score": "Score",
    "retry": "Try again",
    "perfect": "Excellent! All correct.",
    "try": "Give it another go.",
    "menu": "Main menu",
    "pause": "Pause motion",
    "play": "Resume motion",
    "begin": "Beginner",
    "basic": "Basic",
    "mid": "Intermediate",
    "upper": "Advanced"
  },
  "vi": {
    "search": "Tìm kiếm",
    "home": "Trang chủ",
    "quizNav": "Đố vui",
    "tutorNav": "Trợ lý AI",
    "mockNav": "Thi thử",
    "profile": "Hồ sơ",
    "practice": "Luyện tập",
    "course": "Khóa học và ôn tập",
    "work": "Học tập và việc làm",
    "more": "Khám phá thêm",
    "life": "Cuộc sống ở Nhật",
    "desk": "Góc giáo viên",
    "grammar": "Ngữ pháp",
    "kanji": "Kanji",
    "vocab": "Từ vựng",
    "headphones": "Nghe",
    "read": "Đọc",
    "talk": "Nói",
    "quiz": "Đố vui",
    "test": "Thi thử",
    "kana": "Kana",
    "flash": "Thẻ từ",
    "revision": "Ôn tập",
    "versus": "So sánh",
    "skill": "Kỹ năng SSW",
    "drive": "Lái xe",
    "study": "Hướng dẫn",
    "job": "Phỏng vấn",
    "cv": "Tạo CV",
    "tools": "Công cụ",
    "tutor": "Gia sư AI",
    "game": "Trò chơi",
    "library": "Sách điện tử",
    "news": "Tin Nhật",
    "japan": "Đời sống",
    "mosque": "Hồi giáo",
    "scan": "Quét Halal",
    "yen": "Tỷ giá yên",
    "sensei": "Sensei Hub",
    "spring": "Xuân",
    "summer": "Hạ",
    "autumn": "Thu",
    "winter": "Đông",
    "h3": "Email tiếng Nhật",
    "unit": "Bài",
    "resume": "Học tiếp",
    "create": "Tạo câu đố",
    "daily": "Đố vui hôm nay",
    "prompt": "Chọn từ điền vào chỗ trống.",
    "correct": "Đúng rồi!",
    "answer": "Đáp án",
    "next": "Câu tiếp theo",
    "results": "Xem kết quả",
    "score": "Điểm",
    "retry": "Thử lại",
    "perfect": "Đúng hết rồi!",
    "try": "Hãy thử lại nhé.",
    "menu": "Menu chính",
    "pause": "Tạm dừng",
    "play": "Bật chuyển động",
    "begin": "Nhập môn",
    "basic": "Cơ bản",
    "mid": "Trung cấp",
    "upper": "Nâng cao"
  },
  "ne": {
    "search": "खोज्नुहोस्",
    "home": "गृह",
    "quizNav": "क्विज",
    "tutorNav": "AI गुरु",
    "mockNav": "नमुना",
    "profile": "प्रोफाइल",
    "practice": "अभ्यास",
    "course": "कोर्स र पुनरावृत्ति",
    "work": "पढाइ र काम",
    "more": "थप सिक्नुहोस्",
    "life": "जापानमा जीवन",
    "desk": "शिक्षकको डेस्क",
    "grammar": "व्याकरण",
    "kanji": "कान्जी",
    "vocab": "शब्दावली",
    "headphones": "सुनाइ",
    "read": "पढाइ",
    "talk": "बोलाइ",
    "quiz": "क्विज",
    "test": "नमुना परीक्षा",
    "kana": "काना",
    "flash": "फ्ल्यासकार्ड",
    "revision": "पुनरावृत्ति",
    "versus": "तुलना",
    "skill": "SSW सीप",
    "drive": "ड्राइभिङ",
    "study": "अध्ययन गाइड",
    "job": "अन्तर्वार्ता",
    "cv": "CV बनाउने",
    "tools": "उपकरण",
    "tutor": "AI शिक्षक",
    "game": "खेल",
    "library": "ई-पुस्तक",
    "news": "जापान समाचार",
    "japan": "जीवनशैली",
    "mosque": "मुस्लिम जीवन",
    "scan": "हलाल स्क्यान",
    "yen": "येन दर",
    "sensei": "सेन्सेई हब",
    "spring": "वसन्त",
    "summer": "गर्मी",
    "autumn": "शरद",
    "winter": "जाडो",
    "h3": "जापानी इमेल",
    "unit": "पाठ",
    "resume": "पढाइ जारी राख्नुहोस्",
    "create": "क्विज बनाउनुहोस्",
    "daily": "आजको क्विज",
    "prompt": "खाली ठाउँमा के आउँछ?",
    "correct": "सही!",
    "answer": "सही उत्तर",
    "next": "अर्को प्रश्न",
    "results": "नतिजा हेर्नुहोस्",
    "score": "अङ्क",
    "retry": "फेरि खेल्नुहोस्",
    "perfect": "सबै सही!",
    "try": "फेरि प्रयास गर्नुहोस्।",
    "menu": "मुख्य मेनु",
    "pause": "एनिमेसन रोक्नुहोस्",
    "play": "एनिमेसन चलाउनुहोस्",
    "begin": "सुरुवात",
    "basic": "आधारभूत",
    "mid": "मध्यम",
    "upper": "उच्च"
  },
  "hi": {
    "search": "खोजें",
    "home": "होम",
    "quizNav": "क्विज़",
    "tutorNav": "AI गुरु",
    "mockNav": "मॉक टेस्ट",
    "profile": "प्रोफ़ाइल",
    "practice": "अभ्यास",
    "course": "कोर्स और रिविज़न",
    "work": "पढ़ाई और काम",
    "more": "और सीखें",
    "life": "जापान में जीवन",
    "desk": "शिक्षक डेस्क",
    "grammar": "व्याकरण",
    "kanji": "कांजी",
    "vocab": "शब्दावली",
    "headphones": "सुनना",
    "read": "पढ़ना",
    "talk": "बोलना",
    "quiz": "क्विज़",
    "test": "मॉक टेस्ट",
    "kana": "काना",
    "flash": "फ़्लैशकार्ड",
    "revision": "रिविज़न",
    "versus": "तुलना",
    "skill": "SSW कौशल",
    "drive": "ड्राइविंग",
    "study": "स्टडी गाइड",
    "job": "इंटरव्यू",
    "cv": "CV बनाएँ",
    "tools": "स्टडी टूल्स",
    "tutor": "AI शिक्षक",
    "game": "गेम",
    "library": "ई-बुक",
    "news": "जापान की खबरें",
    "japan": "जीवनशैली",
    "mosque": "मुस्लिम जीवन",
    "scan": "हलाल स्कैन",
    "yen": "येन का भाव",
    "sensei": "सेंसेई हब",
    "spring": "वसंत",
    "summer": "गर्मी",
    "autumn": "शरद",
    "winter": "सर्दी",
    "h3": "जापानी ईमेल",
    "unit": "पाठ",
    "resume": "पढ़ाई जारी रखें",
    "create": "क्विज़ बनाएँ",
    "daily": "आज की क्विज़",
    "prompt": "खाली जगह में क्या आएगा?",
    "correct": "सही!",
    "answer": "सही उत्तर",
    "next": "अगला सवाल",
    "results": "नतीजे देखें",
    "score": "अंक",
    "retry": "फिर खेलें",
    "perfect": "बहुत खूब! सभी सही।",
    "try": "फिर कोशिश करें।",
    "menu": "मुख्य मेनू",
    "pause": "एनिमेशन रोकें",
    "play": "एनिमेशन चलाएँ",
    "begin": "शुरुआती",
    "basic": "बुनियादी",
    "mid": "मध्यम",
    "upper": "उन्नत"
  },
  "ur": {
    "search": "تلاش",
    "home": "ہوم",
    "quizNav": "کوئز",
    "tutorNav": "AI استاد",
    "mockNav": "ماک ٹیسٹ",
    "profile": "پروفائل",
    "practice": "مشق",
    "course": "کورس اور دہرائی",
    "work": "تعلیم اور کام",
    "more": "مزید سیکھیں",
    "life": "جاپان میں زندگی",
    "desk": "استاد کا ڈیسک",
    "grammar": "گرامر",
    "kanji": "کانجی",
    "vocab": "الفاظ",
    "headphones": "سننا",
    "read": "پڑھنا",
    "talk": "بولنا",
    "quiz": "کوئز",
    "test": "ماک ٹیسٹ",
    "kana": "کانا",
    "flash": "فلیش کارڈز",
    "revision": "دہرائی",
    "versus": "موازنہ",
    "skill": "SSW مہارت",
    "drive": "ڈرائیونگ",
    "study": "مطالعہ گائیڈ",
    "job": "انٹرویو",
    "cv": "سی وی بنائیں",
    "tools": "تعلیمی ٹولز",
    "tutor": "AI استاد",
    "game": "کھیل",
    "library": "ای بکس",
    "news": "جاپان کی خبریں",
    "japan": "رہنمائی",
    "mosque": "مسلم زندگی",
    "scan": "حلال اسکین",
    "yen": "ین کی شرح",
    "sensei": "سینسی ہب",
    "spring": "بہار",
    "summer": "گرمی",
    "autumn": "خزاں",
    "winter": "سردی",
    "h3": "جاپانی ای میل",
    "unit": "سبق",
    "resume": "پڑھنا جاری رکھیں",
    "create": "کوئز بنائیں",
    "daily": "آج کا کوئز",
    "prompt": "خالی جگہ میں کیا آئے گا؟",
    "correct": "درست!",
    "answer": "درست جواب",
    "next": "اگلا سوال",
    "results": "نتائج دیکھیں",
    "score": "اسکور",
    "retry": "دوبارہ کھیلیں",
    "perfect": "سب درست!",
    "try": "پھر کوشش کریں۔",
    "menu": "مرکزی مینو",
    "pause": "حرکت روکیں",
    "play": "حرکت چلائیں",
    "begin": "ابتدائی",
    "basic": "بنیادی",
    "mid": "درمیانی",
    "upper": "اعلیٰ"
  },
  "my": {
    "search": "ရှာရန်",
    "home": "ပင်မ",
    "quizNav": "ဉာဏ်စမ်း",
    "tutorNav": "AI ဆရာ",
    "mockNav": "အစမ်း",
    "profile": "ကိုယ်ရေး",
    "practice": "လေ့ကျင့်ရန်",
    "course": "သင်တန်းနှင့် ပြန်လည်လေ့လာမှု",
    "work": "ပညာရေးနှင့် အလုပ်အကိုင်",
    "more": "ပိုမိုလေ့လာရန်",
    "life": "ဂျပန်လူနေမှု",
    "desk": "ဆရာ့စားပွဲ",
    "grammar": "သဒ္ဒါ",
    "kanji": "ခန်းဂျီး",
    "vocab": "ဝေါဟာရ",
    "headphones": "နားထောင်",
    "read": "ဖတ်ရန်",
    "talk": "ပြောရန်",
    "quiz": "ဉာဏ်စမ်း",
    "test": "အစမ်းစာမေးပွဲ",
    "kana": "ကာနာ",
    "flash": "မှတ်ကတ်",
    "revision": "ပြန်နွှေး",
    "versus": "နှိုင်းယှဉ်",
    "skill": "SSW ကျွမ်းကျင်မှု",
    "drive": "ကားမောင်း",
    "study": "လမ်းညွှန်",
    "job": "အင်တာဗျူး",
    "cv": "CV ရေးရန်",
    "tools": "ကိရိယာ",
    "tutor": "AI ဆရာ",
    "game": "ဂိမ်း",
    "library": "အီးဘွတ်",
    "news": "ဂျပန်သတင်း",
    "japan": "နေထိုင်မှု",
    "mosque": "မွတ်စလင်",
    "scan": "ဟာလာလ်",
    "yen": "ယန်းဈေး",
    "sensei": "Sensei Hub",
    "spring": "နွေဦး",
    "summer": "နွေ",
    "autumn": "ဆောင်းဦး",
    "winter": "ဆောင်း",
    "h3": "ဂျပန်အီးမေးလ်",
    "unit": "သင်ခန်းစာ",
    "resume": "ဆက်လေ့လာရန်",
    "create": "ဉာဏ်စမ်းဖန်တီးရန်",
    "daily": "ယနေ့ ဉာဏ်စမ်း",
    "prompt": "ကွက်လပ်ကို ဖြည့်ပါ။",
    "correct": "မှန်ပါတယ်။",
    "answer": "အဖြေမှန်",
    "next": "နောက်မေးခွန်း",
    "results": "ရလဒ်ကြည့်ရန်",
    "score": "ရမှတ်",
    "retry": "ထပ်စမ်းရန်",
    "perfect": "အားလုံးမှန်ပါတယ်။",
    "try": "ထပ်ကြိုးစားပါ။",
    "menu": "ပင်မမီနူး",
    "pause": "လှုပ်ရှားမှု ရပ်ရန်",
    "play": "ပြန်ဖွင့်ရန်",
    "begin": "အစ",
    "basic": "အခြေခံ",
    "mid": "အလယ်",
    "upper": "အဆင့်မြင့်"
  },
  "zh": {
    "search": "搜索",
    "home": "首页",
    "quizNav": "测验",
    "tutorNav": "AI 导师",
    "mockNav": "模拟考",
    "profile": "我的",
    "practice": "练习",
    "course": "课程与复习",
    "work": "学习与工作",
    "more": "探索更多",
    "life": "日本生活",
    "desk": "教师工作台",
    "grammar": "语法",
    "kanji": "汉字",
    "vocab": "词汇",
    "headphones": "听力",
    "read": "阅读",
    "talk": "口语",
    "quiz": "测验",
    "test": "模拟考试",
    "kana": "假名",
    "flash": "记忆卡",
    "revision": "复习",
    "versus": "语法对比",
    "skill": "SSW 技能",
    "drive": "驾驶",
    "study": "学习指南",
    "job": "面试",
    "cv": "制作简历",
    "tools": "学习工具",
    "tutor": "AI 导师",
    "game": "游戏",
    "library": "电子书",
    "news": "日本新闻",
    "japan": "生活指南",
    "mosque": "穆斯林生活",
    "scan": "清真扫描",
    "yen": "日元汇率",
    "sensei": "教师中心",
    "spring": "春季",
    "summer": "夏季",
    "autumn": "秋季",
    "winter": "冬季",
    "h3": "日语邮件",
    "unit": "课程",
    "resume": "继续学习",
    "create": "创建测验",
    "daily": "每日一测",
    "prompt": "空格里应该填什么？",
    "correct": "答对了！",
    "answer": "正确答案",
    "next": "下一题",
    "results": "查看结果",
    "score": "得分",
    "retry": "再试一次",
    "perfect": "全部答对了！",
    "try": "再试一次吧。",
    "menu": "主菜单",
    "pause": "暂停动画",
    "play": "开启动画",
    "begin": "入门",
    "basic": "基础",
    "mid": "中级",
    "upper": "高级"
  },
  "si": {
    "search": "සොයන්න",
    "home": "මුල්",
    "quizNav": "ප්‍රශ්න",
    "tutorNav": "AI ගුරු",
    "mockNav": "පෙරහුරු",
    "profile": "ගිණුම",
    "practice": "පුහුණුව",
    "course": "පාඨමාලා සහ පුනරීක්ෂණ",
    "work": "අධ්‍යාපනය සහ රැකියා",
    "more": "තවත් ඉගෙන ගන්න",
    "life": "ජපානයේ ජීවිතය",
    "desk": "ගුරු මේසය",
    "grammar": "ව්‍යාකරණ",
    "kanji": "කන්ජි",
    "vocab": "වචන",
    "headphones": "සවන්දීම",
    "read": "කියවීම",
    "talk": "කථනය",
    "quiz": "ප්‍රශ්න",
    "test": "පෙරහුරු විභාග",
    "kana": "කනා",
    "flash": "මතක කාඩ්",
    "revision": "පුනරීක්ෂණ",
    "versus": "සැසඳීම",
    "skill": "SSW කුසලතා",
    "drive": "රිය පැදවීම",
    "study": "අධ්‍යයන මග",
    "job": "සම්මුඛ පරීක්ෂණ",
    "cv": "CV සාදන්න",
    "tools": "මෙවලම්",
    "tutor": "AI ගුරු",
    "game": "ක්‍රීඩා",
    "library": "ඊ පොත්",
    "news": "ජපන් පුවත්",
    "japan": "ජීවන රටාව",
    "mosque": "මුස්ලිම් ජීවිතය",
    "scan": "හලාල් පරීක්ෂා",
    "yen": "යෙන් අගය",
    "sensei": "Sensei Hub",
    "spring": "වසන්තය",
    "summer": "ගිම්හානය",
    "autumn": "සරත්",
    "winter": "ශීත",
    "h3": "ජපන් ඊමේල්",
    "unit": "පාඩම",
    "resume": "දිගටම ඉගෙන ගන්න",
    "create": "ප්‍රශ්න සාදන්න",
    "daily": "අද ප්‍රශ්න",
    "prompt": "හිස්තැනට ගැළපෙන්නේ කුමක්ද?",
    "correct": "නිවැරදියි!",
    "answer": "නිවැරදි පිළිතුර",
    "next": "ඊළඟ ප්‍රශ්නය",
    "results": "ප්‍රතිඵල බලන්න",
    "score": "ලකුණු",
    "retry": "නැවත කරන්න",
    "perfect": "සියල්ල නිවැරදියි!",
    "try": "නැවත උත්සාහ කරන්න.",
    "menu": "ප්‍රධාන මෙනුව",
    "pause": "චලනය නවතන්න",
    "play": "චලනය අරඹන්න",
    "begin": "ආරම්භක",
    "basic": "මූලික",
    "mid": "මධ්‍යම",
    "upper": "උසස්"
  },
  "fil": {
    "search": "Hanapin",
    "home": "Home",
    "quizNav": "Quiz",
    "tutorNav": "AI Tutor",
    "mockNav": "Mock",
    "profile": "Profile",
    "practice": "Pagsasanay",
    "course": "Mga kurso at pagbalik-aral",
    "work": "Pag-aaral at trabaho",
    "more": "Matuto pa",
    "life": "Buhay sa Japan",
    "desk": "Para sa guro",
    "grammar": "Balarila",
    "kanji": "Kanji",
    "vocab": "Talasalitaan",
    "headphones": "Pakikinig",
    "read": "Pagbasa",
    "talk": "Pagsasalita",
    "quiz": "Quiz",
    "test": "Mock test",
    "kana": "Kana",
    "flash": "Flashcards",
    "revision": "Balik-aral",
    "versus": "Paghambing",
    "skill": "SSW skills",
    "drive": "Pagmamaneho",
    "study": "Gabay",
    "job": "Panayam",
    "cv": "Gumawa ng CV",
    "tools": "Mga tool",
    "tutor": "AI Tutor",
    "game": "Mga laro",
    "library": "E-book",
    "news": "Balita",
    "japan": "Gabay sa Japan",
    "mosque": "Buhay Muslim",
    "scan": "Halal scan",
    "yen": "Palitan ng yen",
    "sensei": "Sensei Hub",
    "spring": "Sibol",
    "summer": "Tag-init",
    "autumn": "Taglagas",
    "winter": "Taglamig",
    "h3": "Email sa Hapon",
    "unit": "Aralin",
    "resume": "Magpatuloy",
    "create": "Gumawa ng quiz",
    "daily": "Quiz ngayon",
    "prompt": "Ano ang ilalagay sa patlang?",
    "correct": "Tama!",
    "answer": "Tamang sagot",
    "next": "Susunod",
    "results": "Tingnan ang resulta",
    "score": "Iskor",
    "retry": "Ulitin",
    "perfect": "Tama ang lahat!",
    "try": "Subukan muli.",
    "menu": "Menu",
    "pause": "Ihinto ang galaw",
    "play": "Ibalik ang galaw",
    "begin": "Simula",
    "basic": "Batayan",
    "mid": "Gitna",
    "upper": "Mataas"
  },
  "id": {
    "search": "Cari",
    "home": "Beranda",
    "quizNav": "Kuis",
    "tutorNav": "Tutor AI",
    "mockNav": "Simulasi",
    "profile": "Profil",
    "practice": "Latihan",
    "course": "Kursus dan ulasan",
    "work": "Studi dan kerja",
    "more": "Belajar lebih lanjut",
    "life": "Hidup di Jepang",
    "desk": "Meja guru",
    "grammar": "Tata bahasa",
    "kanji": "Kanji",
    "vocab": "Kosakata",
    "headphones": "Menyimak",
    "read": "Membaca",
    "talk": "Berbicara",
    "quiz": "Kuis",
    "test": "Simulasi",
    "kana": "Kana",
    "flash": "Kartu kilat",
    "revision": "Ulasan",
    "versus": "Perbandingan",
    "skill": "Skill SSW",
    "drive": "Mengemudi",
    "study": "Panduan",
    "job": "Wawancara",
    "cv": "Buat CV",
    "tools": "Alat belajar",
    "tutor": "Tutor AI",
    "game": "Gim",
    "library": "E-book",
    "news": "Berita Jepang",
    "japan": "Kehidupan",
    "mosque": "Muslim",
    "scan": "Pindai halal",
    "yen": "Kurs yen",
    "sensei": "Sensei Hub",
    "spring": "Semi",
    "summer": "Panas",
    "autumn": "Gugur",
    "winter": "Dingin",
    "h3": "Email Jepang",
    "unit": "Pelajaran",
    "resume": "Lanjut belajar",
    "create": "Buat kuis",
    "daily": "Kuis harian",
    "prompt": "Pilih kata yang sesuai.",
    "correct": "Benar!",
    "answer": "Jawaban",
    "next": "Berikutnya",
    "results": "Lihat hasil",
    "score": "Skor",
    "retry": "Ulangi",
    "perfect": "Semua benar!",
    "try": "Coba lagi.",
    "menu": "Menu utama",
    "pause": "Jeda animasi",
    "play": "Mulai animasi",
    "begin": "Pemula",
    "basic": "Dasar",
    "mid": "Menengah",
    "upper": "Lanjutan"
  },
  "ar": {
    "search": "بحث",
    "home": "الرئيسية",
    "quizNav": "اختبار",
    "tutorNav": "معلّم AI",
    "mockNav": "تجريبي",
    "profile": "حسابي",
    "practice": "تدرّب",
    "course": "الدورات والمراجعة",
    "work": "الدراسة والعمل",
    "more": "تعلّم المزيد",
    "life": "الحياة في اليابان",
    "desk": "مكتب المعلّم",
    "grammar": "قواعد",
    "kanji": "كانجي",
    "vocab": "مفردات",
    "headphones": "استماع",
    "read": "قراءة",
    "talk": "محادثة",
    "quiz": "اختبار",
    "test": "اختبار تجريبي",
    "kana": "كانا",
    "flash": "بطاقات",
    "revision": "مراجعة",
    "versus": "مقارنة",
    "skill": "مهارات SSW",
    "drive": "القيادة",
    "study": "دليل الدراسة",
    "job": "مقابلة",
    "cv": "إنشاء سيرة",
    "tools": "أدوات الطالب",
    "tutor": "معلّم AI",
    "game": "ألعاب",
    "library": "كتب رقمية",
    "news": "أخبار اليابان",
    "japan": "دليل الحياة",
    "mosque": "حياة المسلم",
    "scan": "فحص الحلال",
    "yen": "سعر الين",
    "sensei": "مركز المعلّم",
    "spring": "الربيع",
    "summer": "الصيف",
    "autumn": "الخريف",
    "winter": "الشتاء",
    "h3": "البريد باليابانية",
    "unit": "الدرس",
    "resume": "تابع التعلّم",
    "create": "أنشئ اختبارًا",
    "daily": "اختبار اليوم",
    "prompt": "ماذا تضع في الفراغ؟",
    "correct": "صحيح!",
    "answer": "الإجابة الصحيحة",
    "next": "السؤال التالي",
    "results": "عرض النتيجة",
    "score": "النتيجة",
    "retry": "أعد المحاولة",
    "perfect": "كل الإجابات صحيحة!",
    "try": "جرّب مرة أخرى.",
    "menu": "القائمة الرئيسية",
    "pause": "أوقف الحركة",
    "play": "شغّل الحركة",
    "begin": "مبتدئ",
    "basic": "أساسي",
    "mid": "متوسط",
    "upper": "متقدم"
  },
  "ml": {
    "search": "തിരയുക",
    "home": "ഹോം",
    "quizNav": "ക്വിസ്",
    "tutorNav": "AI ഗുരു",
    "mockNav": "മോക്ക്",
    "profile": "പ്രൊഫൈൽ",
    "practice": "പരിശീലനം",
    "course": "കോഴ്സുകളും ആവർത്തനവും",
    "work": "പഠനവും ജോലിയും",
    "more": "കൂടുതൽ പഠിക്കാം",
    "life": "ജപ്പാനിലെ ജീവിതം",
    "desk": "അധ്യാപക ഡെസ്ക്",
    "grammar": "വ്യാകരണം",
    "kanji": "കാഞ്ചി",
    "vocab": "പദാവലി",
    "headphones": "കേൾക്കുക",
    "read": "വായന",
    "talk": "സംസാരം",
    "quiz": "ക്വിസ്",
    "test": "മോക്ക് ടെസ്റ്റ്",
    "kana": "കാന",
    "flash": "ഓർമ്മ കാർഡ്",
    "revision": "ആവർത്തനം",
    "versus": "താരതമ്യം",
    "skill": "SSW നൈപുണ്യം",
    "drive": "ഡ്രൈവിങ്",
    "study": "പഠന സഹായി",
    "job": "അഭിമുഖം",
    "cv": "CV തയ്യാറാക്കുക",
    "tools": "പഠന ഉപകരണങ്ങൾ",
    "tutor": "AI ഗുരു",
    "game": "കളികൾ",
    "library": "ഇ-ബുക്ക്",
    "news": "വാർത്ത",
    "japan": "ജീവിതം",
    "mosque": "മുസ്‌ലിം ജീവിതം",
    "scan": "ഹലാൽ സ്കാൻ",
    "yen": "യെൻ നിരക്ക്",
    "sensei": "സെൻസെയ് ഹബ്",
    "spring": "വസന്തം",
    "summer": "വേനൽ",
    "autumn": "ശരത്",
    "winter": "ശീതം",
    "h3": "ജാപ്പനീസ് ഇമെയിൽ",
    "unit": "പാഠം",
    "resume": "പഠനം തുടരുക",
    "create": "ക്വിസ് സൃഷ്ടിക്കുക",
    "daily": "ഇന്നത്തെ ക്വിസ്",
    "prompt": "വിട്ട ഭാഗത്ത് എന്തു വരും?",
    "correct": "ശരി!",
    "answer": "ശരിയുത്തരം",
    "next": "അടുത്ത ചോദ്യം",
    "results": "ഫലം കാണുക",
    "score": "സ്കോർ",
    "retry": "വീണ്ടും കളിക്കുക",
    "perfect": "എല്ലാം ശരി!",
    "try": "വീണ്ടും ശ്രമിക്കുക.",
    "menu": "പ്രധാന മെനു",
    "pause": "ചലനം നിർത്തുക",
    "play": "ചലനം തുടങ്ങുക",
    "begin": "തുടക്കം",
    "basic": "അടിസ്ഥാനം",
    "mid": "ഇടത്തരം",
    "upper": "ഉന്നതം"
  }
};
const bank = {
  "5": [
    [
      "バス＿[駅|えき]へ[行|い]きます。",
      "で",
      "を",
      0,
      "বাসে করে স্টেশনে যাই। বাহনের পরে で বসে।"
    ],
    [
      "[明日|あした]、[学校|がっこう]＿[行|い]きます。",
      "を",
      "へ",
      1,
      "কাল স্কুলে যাব। へ গন্তব্য বোঝায়।"
    ],
    [
      "[電車|でんしゃ]は８[時|じ]＿[来|き]ます。",
      "に",
      "を",
      0,
      "ট্রেনটি আটটায় আসে। নির্দিষ্ট সময়ের পরে に বসে।"
    ]
  ],
  "4": [
    [
      "[写真|しゃしん]を＿もいいですか。",
      "とる",
      "とって",
      1,
      "ছবি তুলতে পারি কি? অনুমতি চাইতে て-রূপ লাগে।"
    ],
    [
      "ここで＿もいいですか。",
      "たべて",
      "たべる",
      0,
      "এখানে খেতে পারি কি? たべる-এর て-রূপ たべて।"
    ],
    [
      "この[本|ほん]を＿もいいですか。",
      "よむ",
      "よんで",
      1,
      "বইটি পড়তে পারি কি? よむ-এর て-রূপ よんで।"
    ]
  ],
  "3": [
    [
      "[資料|しりょう]を＿いただけますか。",
      "おくって",
      "おくる",
      0,
      "দয়া করে নথিগুলো পাঠাবেন কি? いただけますか-এর আগে て-রূপ বসে।"
    ],
    [
      "ご[返信|へんしん]、ありがとう＿。",
      "ございましたら",
      "ございます",
      1,
      "উত্তর দেওয়ার জন্য ধন্যবাদ। এখানে ありがとうございます দিয়ে কৃতজ্ঞতা জানানো হচ্ছে।"
    ],
    [
      "[明日|あした]＿にご[連絡|れんらく]ください。",
      "まで",
      "から",
      0,
      "কালকের মধ্যে যোগাযোগ করুন। までに কাজের শেষ সময় বোঝায়।"
    ]
  ],
  "2": [
    [
      "[残念|ざんねん]＿、[参加|さんか]できません。",
      "つつ",
      "ながら",
      1,
      "দুঃখের সঙ্গে জানাচ্ছি, অংশ নিতে পারব না। এটি একটি প্রচলিত অভিব্যক্তি।"
    ],
    [
      "[知|し]ってい＿、[黙|だま]っていた。",
      "ながら",
      "ものの",
      0,
      "জানা সত্ত্বেও চুপ ছিলাম। এখানে ながら-এর আগে いる-এর ます-রূপ থেকে ます বাদ যায়।"
    ],
    [
      "[彼|かれ]は[新人|しんじん]で＿、とても[頼|たよ]りになる。",
      "あると",
      "ありながら",
      1,
      "নতুন হওয়া সত্ত্বেও তিনি খুবই নির্ভরযোগ্য। বিশেষ্যের পরে でありながら বসে।"
    ]
  ]
};
// Use site-wide language and account state. Only home presentation and the
// three-question warm-up live locally. Full quizzes open the existing quiz hub.
function read(key, fallback) {
  try { return localStorage.getItem('an.home.'+key) ?? fallback; }
  catch { return fallback; }
}
function remember(key,value) {
  try { localStorage.setItem('an.home.'+key,value); } catch { /* Private browsing */ }
}
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const seasons = ['spring','summer','autumn','winter'];
const savedLevel = Number(read('level',3));
let level = [2,3,4,5].includes(savedLevel) ? savedLevel : 3;
let season = read('season','spring');
if (!seasons.includes(season)) season='spring';
let moving = !reduce.matches && read('motion','yes')!=='no';
let lang, ui;
function motion(value) {
  moving=value;
  $('#hero').classList.toggle('still',!moving);
  $('#motion').innerHTML=icon(moving?'pause':'play');
  $('#motion').setAttribute('aria-label',moving?ui.pause:ui.play);
  depart(moving);
}
function menu(open) {
  $('#seasons').setAttribute('aria-expanded',String(open));
  $('#seasonMenu').hidden=!open;
}
function renderSeason() {
  $('#hero').dataset.season=season;
  $('#seasons').innerHTML=icon(season)+ui[season]+icon('down');
  $('#seasonMenu').innerHTML=seasons.map(s=>'<button type="button" data-season-option="'+s+'" aria-pressed="'+(s===season)+'">'+icon(s)+ui[s]+(s===season?icon('check'):'')+'</button>').join('');
  menu(false);
}
$('#seasons').onclick=()=>menu($('#seasonMenu').hidden);
$('#seasonMenu').onclick=e=>{
  const key=e.target.closest('button')?.dataset.seasonOption;
  if(!seasons.includes(key))return;
  season=key;
  remember('season',key);
  renderSeason();
  depart(moving);
  $('#seasons').focus();
};
document.addEventListener('click',e=>{if(!e.target.closest('.controls'))menu(false)});
$('#motion').onclick=()=>{motion(!moving);remember('motion',moving?'yes':'no')};
reduce.addEventListener('change',()=>motion(!reduce.matches && read('motion','yes')!=='no'));
const input=$('#appSearchInput');
document.addEventListener('keydown', e=>{
  if(e.key==='Escape') {
    if(!$('#seasonMenu').hidden){menu(false);$('#seasons').focus()}
    if(document.activeElement===input){
      input.value='';
      input.dispatchEvent(new Event('input'));
      input.blur();
    }
  }
  if(e.key==='/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input,textarea,select,[contenteditable]') && !document.body.classList.contains('aponar-language-open')){
    e.preventDefault();input.focus();
  }
});
function course(l) {
  if(l===2){
    const guide='/n2-quartet-study-guide.html#guide-1-part-';
    return {grammar:'/n2-quartet-grammar.html',kanji:guide+'3',vocab:guide+'2',read:guide+'5'};
  }
  const base='/n'+l+'-';
  return {grammar:base+'grammar.html',kanji:base+'kanji.html',vocab:base+'vocabulary.html',read:l===5?'/N5-Reading-part1.html':base+'reading.html'};
}
const digits=n=>lang==='bn'?String(n).replace(/[0-9]/g,d=>'০১২৩৪৫৬৭৮৯'[d]):String(n);
function updateHero(){
  const teacher=document.body.dataset.activeMode==='teacher';
  const title=level===3?ui.h3:level===2?'QUARTET II':'JLPT N'+level;
  const detail=level===3?ui.unit+' '+digits(2)+' · '+ui.read:level===2?ui.unit+' '+digits(7)+' · '+ui.read:ui.grammar+' · '+ui.vocab+' · '+ui.kanji;
  $('#eyebrow').innerHTML='<span>N'+level+'</span> '+(teacher?'SENSEI HUB':level===3?'QUARTET I':'JLPT');
  $('#lessonTitle').textContent=teacher?ui.sensei:title;
  $('#detail').textContent=teacher?ui.desk:detail;
  $('#start').innerHTML=icon(teacher?'plus':'play')+(teacher?ui.create:ui.resume);
  $('#start').href=teacher?'/sensei-hub.html':level===3?'/n3-quartet-study-guide.html#guide-2-part-6':level===2?course(2).read:'/n'+level+'.html';
  $('#heading-life').textContent=teacher?ui.desk:ui.life;
}
function refreshLinks(){
  const links=course(level);
  const jobs=window.AponarUIStrings?.dictionary(lang).get('জাপানে চাকরি');
  for(const a of $$('.app-tools-grid .app-tool[data-key]')){
    const k=a.dataset.key;
    if(k==='teacher')continue;
    if(links[k])a.setAttribute('href',links[k]);
    const title=k==='jobs'?(jobs||'জাপানে চাকরি'):ui[k];
    if(!title)continue;
    if(!a.dataset.terms)a.dataset.terms=[a.dataset.search,a.dataset.label,words.bn[k]||'',words.en[k]||''].join(' ');
    a.dataset.search=a.dataset.terms+(links[k]?' N'+level:'');
    a.dataset.label=title;
    a.querySelector('b').textContent=title;
  }
  if(document.activeElement===input)input.dispatchEvent(new Event('input'));
}
function selectLevel(l){
  level=l;
  $$('.levels button').forEach(btn=>btn.setAttribute('aria-pressed',String(Number(btn.dataset.level)===l)));
  $('#slider').style.setProperty('--index',5-l);
  updateHero();
  refreshLinks();
  renderQuiz();
}
$$('.levels button').forEach(btn=>btn.addEventListener('click',()=>{
  const next=Number(btn.dataset.level);
  if(level===next)return;
  remember('level',next);
  selectLevel(next);
  if(moving){
    depart(true);
    $('#headline').animate([{opacity:.5,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:210});
  }
}));
function render(){
  const selected=window.AponarI18n?.getLanguage()||document.documentElement.lang;
  lang=Object.hasOwn(words,selected)?selected:'bn';
  ui=words[lang];
  for(const el of $$('[data-home-word]'))el.textContent=ui[el.dataset.homeWord];
  for(const a of $$('.app-dock-link')){
    const [glyph,label]={
      home:['home',ui.home],quiz:['quiz',ui.quizNav],tutor:['tutor',ui.tutorNav],
      mock:['test',lang==='bn'?ui.mockNav:ui.test],profile:['user',ui.profile]
    }[a.dataset.nav];
    a.innerHTML='<span class="home-nav-icon">'+icon(glyph)+'</span><span>'+label+'</span>';
  }
  $('.app-dock').setAttribute('aria-label',ui.menu);
  $('#all-sections-title').textContent=ui.menu;
  $('.app-search-card').setAttribute('aria-label',ui.search);
  input.setAttribute('aria-label',ui.search);

  renderSeason();
  selectLevel(level);
  motion(moving);
  $('.controls').hidden=false;
}
const rounds=new Map();
function renderQuiz(){
  const box=$('#challenge');
  const now=new Date(), today=[now.getFullYear(),now.getMonth()+1,now.getDate()].join('-');
  const rows=bank[level];
  const key='quick.'+level;
  let state=rounds.get(level);
  if(!state){
    try {state=JSON.parse(read(key,'null'))} catch {state=null}
  }
  if(!state || state.day!==today || !Array.isArray(state.picks) || state.picks.some(k=>k!==0&&k!==1) || !Number.isInteger(state.at) || state.at<0 || state.at>rows.length || state.picks.length<state.at || state.picks.length>Math.min(rows.length,state.at+1)){
    state={day:today,at:0,picks:[]};
  }
  rounds.set(level,state);
  const i=state.at;
  const number=digits(Math.min(i+1,rows.length))+' / '+digits(rows.length);
  box.setAttribute('aria-label',ui.daily);
  box.innerHTML='<div class="topline"><h2 class="quizTitle"><span>'+icon('bolt')+'</span>'+ui.daily+'</h2><span class="tag">'+number+'</span></div>';
  function refresh(focus){
    remember(key,JSON.stringify(state));
    renderQuiz();
    box.querySelector(focus)?.focus({preventScroll:true});
  }
  if(i===rows.length){
    const score=rows.filter((q,j)=>q[3]===state.picks[j]).length;
    box.insertAdjacentHTML('beforeend','<h3 class="score" role="status">'+ui.score+' '+digits(score)+' / '+digits(rows.length)+'</h3><p class="subtext">'+(score===rows.length?ui.perfect:ui.try)+'</p><button class="secondary">'+icon('repeat')+ui.retry+'</button><a class="primary" href="/quiz.html">'+ui.quiz+'</a>');
    box.querySelector('button').onclick=()=>{state.at=0;state.picks=[];refresh('[data-answer]')};
    return;
  }
  const [q,a,b,correct,note]=rows[i];
  box.insertAdjacentHTML('beforeend','<div class="progress">'+rows.map((_,j)=>'<i class="'+(j<i?'done':j===i?'active':'')+'"></i>').join('')+'</div><div class="subtext">'+ui.prompt+'</div><p lang="ja" class="jp">'+jp(q)+'</p><div class="answers">'+[a,b].map((option,k)=>'<button lang="ja" data-answer="'+k+'">'+option+'</button>').join('')+'</div><div class="msg" role="status"></div>');
  const choices=[...box.querySelectorAll('[data-answer]')];
  const picked=state.picks[i];
  if(picked===undefined){
    choices.forEach((btn,k)=>btn.onclick=()=>{state.picks.push(k);refresh('.primary')});
    return;
  }
  choices.forEach((btn,k)=>{
    btn.disabled=true;
    if(k===correct || k===picked){
      btn.className=k===correct?'ok':'bad';
      btn.insertAdjacentHTML('afterbegin',icon(k===correct?'check':'x'));
    }
  });
  const right=picked===correct, msg=box.querySelector('.msg');
  msg.classList.toggle('err',!right);
  msg.textContent=(right?ui.correct:ui.answer+' · '+[a,b][correct])+' ';
  if(lang==='bn')msg.append(note);
  else msg.insertAdjacentHTML('beforeend','<p lang="ja">'+jp(q.replace('＿',correct?b:a))+'</p>');
  box.insertAdjacentHTML('beforeend','<button class="primary">'+(i+1===rows.length?ui.results:ui.next)+'</button>');
  box.querySelector('.primary').onclick=()=>{state.at++;refresh('button:not(:disabled)')};
}
window.addEventListener('an-home-mode',()=>{if(ui)updateHero()});
window.addEventListener('aponar:languagechange',render);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render);
else render();
})();
