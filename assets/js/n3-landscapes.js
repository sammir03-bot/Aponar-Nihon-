(() => {
'use strict'
// Miniature landscapes, drawn in layers for the course covers.
function paint(id, prefix){
 let seed=2865+id*430
 const R=(a=0,b=1)=>a+(b-a)*((seed=seed*16807%2147483647)/2147483647),r=(a,b)=>Math.round(R(a,b))
 const pick=a=>a[r(0,a.length-1)],many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
 const w=id===8?720:360,h=180
 let defs='',art=''
 const D=(n)=>prefix+n,ref=n=>'url(#'+D(n)+')'
 const grad=(n,c,rad=false,dir='')=>{
  let tag=rad?'radialGradient':'linearGradient'
  defs+='<'+tag+' id="'+D(n)+'" '+(dir||(rad?'':'x2="0" y2="1"'))+'>'+c.map((e,i)=>'<stop offset="'+i/(c.length-1)+'" stop-color="'+e.slice(0,7)+'" '+(e.length>7?'stop-opacity="'+e.slice(7)+'"':'')+'/>').join('')+'</'+tag+'>'
  return ref(n)
 }
 const P=(d,c,op=1)=>'<path fill="'+c+'" opacity="'+op+'" d="'+d+'"/>',
 L=(d,c,sw=1,op=1)=>'<path fill="none" stroke="'+c+'" stroke-width="'+sw+'" opacity="'+op+'" d="'+d+'"/>',
 B=(x,y,w,h,c,op=1)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" opacity="'+op+'"/>',
 C=(x,y,a,c,op=1)=>'<circle cx="'+x+'" cy="'+y+'" r="'+a+'" fill="'+c+'" opacity="'+op+'"/>',
 G=(s,t='',a='')=>'<g transform="'+t+'" '+a+'>'+s+'</g>',
 sky=cs=>B(0,0,w,h,grad('sky',cs)),
 halo=(x,y,a,c='#fff2a0')=>C(x,y,a,grad('light'+x,[c+'.86',c+'.24',c+'0'],true)),
 moon=(x,y,a,c,d)=>G(halo(x,y,a*2.5,c)+C(x,y,a,grad('sun',[c,d])),'','class="orb"'),
 birds=(x,y,c,n=5)=>many(n,i=>G(L('M-6 -2Q-2 -2 0 2Q2 -2 7 -3',c,1.5),'translate('+(x+12*i)+' '+(y+r(-8,9))+') scale('+R(.48,1.1).toFixed(1)+')')),
 stars=(n,y=110)=>many(n,()=>C(r(0,w),r(0,y),pick([.6,1,1.6]),'#fffaff',R(.35,1).toFixed(1))),
 clouds=(c,n=12)=>many(n,()=>G(P('M0 0l30 -2 25 -3 26 2 41 3z',c,.4),'translate('+r(-100,w)+' '+r(8,88)+') scale('+R(.5,1.32).toFixed(2)+')')),
 mountains=(y,c,amp=20,scale=1)=>{let ph=R(0,6),Y=y;return P('M-5 200'+many(Math.ceil(w/6)+2,i=>{Y=Math.round(y+amp*(Math.sin(i*scale/6+ph)*.55+Math.sin(i*scale/2.9+ph)*.38+Math.sin(i*scale/2+ph)*.2)+R(-3,3));return 'L'+(i*6)+' '+Y})+'V200Z',c)},
 lake=(y,cs,x,c)=>B(0,y,w,180-y,grad('water',cs))+many(76,i=>{let Y=r(y+1,179),hot=i%2,X=hot?x+r(-28,28):r(0,w);return B(X,Y,r(3,hot?32:56),pick([1,1.5,2]),hot?c:pick([cs[1],cs[0],'#ffefde']),R(.16,.72).toFixed(1))}),
 pine=(x,y,a,c)=>G(P('M-1 0L0 -94 2 0Z M0 -95l9 27 -6 -3 13 20 -8 -2 15 18 -13 -3 17 19 -27 -5 -25 5 15 -19 -11 4 13 -21 -8 4 11 -20 -5 4Z',c),'translate('+x+' '+y+') scale('+(a/100)+')'),
 woods=(n,x,y,width,height,c)=>many(n,()=>pine(r(x,x+width),y,r(height*.42,height),c)),
 house=(x,y,z,c='#1f1c38',l='#ffe79a')=>G(B(-18,-18,36,18,c)+P('M-26 -17l8 -11h35l10 11Z',c)+B(-13,-14,26,11,l)+L('M-11 -14v11m6 -11v11m7 -11v11m5 -11v11M-13 -10h26',c,2),'translate('+x+' '+y+') scale('+z+')'),
 boat=(x,y,c)=>G(P('M-41 0q26 2 75 -2l9 -3 -10 10h-61zM-11 1v-8h28v8M-17 -6l8 -5h25l7 5Z',c)+L('M-15 0v-25M-21 1l-15 9',c,1.8)+B(-8,-6,20,5,'#ffcb72')+B(-1,-6,2,5,c)+B(-22,8,55,2,c,.64),'translate('+x+' '+y+')'),
 bloom=(x,y,n,cs)=>many(n,()=>{let a=R(0,6.3),k=R(0,1);return C(Math.round(x+k*Math.sin(a)*60),Math.round(y+Math.cos(a)*k*29),r(2,11),pick(cs))}),
 spark=grad('spark',['#fffaba','#ffbd4d.35','#ffda9d0'],true),
 lights=(n,y=160)=>G(many(n,()=>{let x=r(0,w),Y=r(16,y),a=r(1,2);return C(x,Y,a*4,spark)+C(x,Y,a,'#fffbbe')}),'','class="gleam"')
 if(id===0){
  art=sky(['#094c54','#32b699','#f2efa1','#23474b'])+halo(200,86,95,'#fff599')
  for(let i=0;i<3;i++)art+=many([30,20,10][i],()=>{
    let x=r(0,360),b=[2,4,7][i];if(Math.abs(x-199)<i*37+12)return ''
    return G(B(0,-18,b,177,['#297b70','#135059','#073141'][i],.64)+L('M0 18h'+b+'m-'+b+' 44h'+b+'m-'+b+' 36h'+b,'#89dba2',1.6,.8),'translate('+x+' 0) rotate('+r(-7,7)+')')
  })
  art+=P('M0 89Q78 80 190 113Q280 91 360 88V180H0Z','#065556')+P('M190 111h15l69 69H73Z',grad('road',['#fff7a8','#87bc87','#25656b']))+many(11,i=>B(188-i*9,112+Math.round(i*i*.7),20+i*14,1+i*.3,'#103f49',.65))
  for(let s of [0,1])art+=G(L('M0 71L153 110M0 118L153 116','#06333e',5)+many(8,i=>B(18+i*20,70+i*5,7,95-i*10,'#032f3d'))+L('M0 68L153 108','#b3d48f',1.4),s?'translate(382 0) scale(-1 1)':'')
  for(let [x,a] of [[47,-5],[90,6],[311,-7],[346,6],[13,2]]){
   art+=G(B(-9,-20,18,201,'#062937')+B(6,-20,3,201,'#38ba91',.85)+L('M-11 10h22M-11 55h22M-11 114h22','#508376',3),'translate('+x+' 0) rotate('+a+')')
  }
  art+=many(47,i=>G(P('M0 0q21 -5 38 8Q17 9 0 0',pick(['#042937','#0b534b','#0c6e5c'])),'translate('+r(0,360)+' '+r(-9,30)+') rotate('+r(0,180)+')'))
  for(let x of [115,270,160,227]){let f=x===115||x===270
    art+=G(B(-4,0,8,35,'#072639')+C(0,0,40,spark)+B(-11,-14,22,24,'#0a3640')+B(-8,-12,16,18,'#ffe698')+L('M0 -12V6M-9 -6H9','#9d5f3c',1.5)+P('M-16 -13L0 -26L16 -13Z','#07303b')+C(0,-24,3,'#072933'),'translate('+x+' '+(f?108:105)+') scale('+(f?1:.48)+')')
  }
  art+=lights(24)
 }
 if(id===1){
  art=sky(['#ac3359','#ff8655','#ffdd91','#e15352'])+moon(154,73,42,'#fffcd4','#ffd49a')+clouds('#ffdc9f')+birds(71,41,'#631c3c')
  art+=mountains(86,'#d85c54',20)+mountains(100,'#873450',26,.69)+lake(108,['#ff9e61','#7d2851'],141,'#ffe29a')+P('M0 87l32 5 28 13 55 5 -115 7ZM360 69l-57 34 -45 7 102 5Z','#482044')
  art+=G(P('M-56 75l8 -111h11l-5 112M56 75l-8 -111h-11l5 112M-68 -12H68V-3H-68Z M-72 -40Q0 -30 72 -40L69 -31Q0 -21 -69 -31Z M-4 -29h8v19h-8Z','#7f1631')+P('M-54 66l7 -102h5l-4 102M47 66l-6 -102h5l6 102M-66 -12H66v3H-66M-70 -39Q0 -30 70 -39L69 -35Q0 -26 -69 -35Z','#f54c30')+P('M-79 -47Q-4 -33 79 -47L75 -38Q0 -26 -75 -38Z M-58 76l2 -17h15v17M58 76l-2 -17H41v17M-8 -28H8v14H-8Z','#371931')+L('M-41 -2Q0 24 41 -2','#472037',2)+L('M-25 5v8m15 -3v8m19 -8v8m15 -14v8','#ffe7be',3)+B(-3,-25,6,8,'#f6ab49'),'translate(196 72)')
  art+=L('M141 148v27m107 -27v27','#64213a',10,.72)+B(127,147,136,2,'#ffbd72')+P('M0 135l27 -12 46 13 67 22 33 22H0ZM360 119l-32 9 -24 24 -71 28h127Z','#231636')
  art+=woods(9,-4,112,51,53,'#371730')+woods(8,312,111,56,59,'#371730')
 }
 if(id===2){
  art=sky(['#2a2580','#9059da','#ffa6c6','#4d4185'])+stars(64)+moon(155,59,38,'#fffbe3','#ffdbef')+clouds('#ffcce5',7)+mountains(105,'#984eac')+mountains(119,'#583a91',31)+woods(25,0,157,360,56,'#382560')
  art+=L('M213 13v44','#241947',3)+many(5,i=>C(213,19+i*4,2.6,'#301f52'))+many(5,i=>G(B(-21,-2,42,24,'#321a4a')+B(-15,4,30,13,'#ffb060')+L('M-10 3v13m5 -13v13m5 -13v13m5 -13v13m5 -13v13M-15 8h30','#4e1c45',2.2)+P('M-42 1Q-15 0 0 -11Q13 0 42 1L34 6H-34Z','#201941')+L('M-42 0Q-14 -1 0 -11','#ffc9ea',1.5)+B(-29,17,58,3,'#28163b'),'translate(213 '+(42+i*23)+') scale('+(.79+i*.122)+')'))
  art+=woods(8,260,156,100,88,'#1d1940')+many(9,i=>house(15+i*45,r(146,172),R(.65,1.1).toFixed(1),'#211838','#ffab7d'))+P('M0 150L164 165L200 146L360 138V180H0Z','#20153f')
  art+=L('M-6 1Q59 27 122 24M32 12L73 51','#2c143d',7)+bloom(32,15,46,['#ab3c87','#d952a6','#f685c4'])+bloom(82,9,24,['#ec6cbb','#ffaecb','#f59ec8'])+lights(12)
 }
 if(id===3){
  art=sky(['#dd633c','#fdae42','#ffe199','#954255'])+moon(174,75,43,'#fffbea','#ffeb97')+clouds('#ffe9ad')+birds(63,41,'#662438')+mountains(98,'#e47b3c',18)+mountains(108,'#b94638')+mountains(126,'#682645')+lake(133,['#ffbc49','#8c3e41'],160,'#ffeb98')
  art+=many(6,i=>L('M'+i*62+' 115l31 27 31 -27m-31 2v26','#522337',5))+B(0,112,360,8,'#2c1a32')+B(0,119,360,3,'#773034')
  art+=G(many(3,i=>G(B(1,3,92,32,'#5c2630')+B(2,4,89,24,'#fff3c6')+B(1,23,91,9,'#d64427')+B(0,1,92,4,'#30213b')+B(8,-2,58,3,'#65413b')+many(6,j=>B(6+j*14,8,11,12,'#192538')+B(7+j*14,10,7,6,'#f68237'))+B(16,34,60,4,'#221b36'),'translate('+(i*95)+' 0)'))+B(274,6,10,19,'#1b243c')+C(283,27,3,'#fffadd')+C(285,28,18,spark),'translate(-8 74)','class="rail"')
  art+=L('M49 25v134M278 12v165M34 32h34M258 20h40','#331c31',5)+L('M0 36L36 31Q155 89 261 17Q310 50 360 43M0 50L64 31Q172 77 290 18Q324 46 360 29M0 66Q208 83 360 56','#4f2632',1.6)
  art+=woods(12,302,169,63,75,'#391932')+P('M0 102L92 145L140 180H0ZM360 102L308 138L246 180H360Z','#341831')
 }
 if(id===4){
  art=sky(['#903f87','#ff8eaa','#ffe0ac','#fc968b'])+clouds('#fff3d4')+birds(132,37,'#8c3c6a')+mountains(87,'#ea7a94',17)+mountains(109,'#a14a77')+many(10,i=>house(i*40,r(103,117),.7,'#7e3658'))+lake(109,['#ffb59b','#8c447b'],213,'#ffe4b0')
  art+=P('M43 128Q179 13 317 128H288Q179 63 70 128Z','#622044')+L('M44 115Q179 4 316 115','#cf2b41',7)+L('M44 96Q179 -15 316 96','#b32536',5)+many(17,i=>{let x=(i-8)/8;return B(177+136*x,35+56*x*x,5,25,'#c01c35')+C(180+136*x,34+56*x*x,3.5,'#ffe39b')})
  art+=P('M0 89L83 126L34 131L97 162L0 174ZM360 98L283 115L308 129L267 157L360 174Z','#4c2346')+L('M10 111Q13 34 128 11M347 124Q332 42 269 33','#36183b',13)+L('M42 49L67 1M300 48L220 8','#451944',6)
  for(let x of [27,335,85,285])art+=bloom(x,22,44,['#e74579','#f55e96','#ff86ab','#ffadbc'])+bloom(x+14,1,22,['#ffc5cf','#ffeaed','#ff91bc'])
  art+=G(many(27,i=>P('M'+r(0,w)+' '+r(13,165)+'q-1 7 -8 4q1 -5 8 -4','#ffe3e4')),'','class="drift"')
 }
 if(id===5){
  art=sky(['#15418d','#38abdc','#ffe5b1','#4494b8'])+moon(113,63,33,'#fffcde','#ffbb9c')+clouds('#f8eff5')+birds(243,48,'#133560',4)
  art+=P('M20 123Q124 93 187 24L211 24Q270 96 368 114V140H20Z',grad('fuji',['#2d81c4','#233872']))+P('M208 27L195 62L157 85L187 45L130 88L180 34Z','#50badc')+P('M140 70L187 24L196 25L202 23L211 24L258 71L221 51L226 64L205 45L209 69L194 48L169 79L181 50L150 73L165 55Z','#fffbfa')+P('M139 69L187 24L198 25L180 43Z','#ffcbaf')+mountains(99,'#1b729d',14)+mountains(114,'#153f72',12)+lake(117,['#51b2e1','#182d63'],99,'#fff0c6')
  art+=P('M0 97L117 124H0ZM360 99L289 112L232 123L360 129Z','#122c4b')+woods(13,0,111,54,64,'#142846')+woods(10,290,119,70,52,'#10254f')+G(boat(203,142,'#10264c'),'','class="boat"')
 }
 if(id===6){
  art=sky(['#100e51','#4542ae','#eb85bf','#4143ac'])+P('M17 114L161 0H279L17 125Z',grad('galaxy',['#bd83ff.07','#e994fe.5','#bd83ff.16'],'','x1=".4" x2=".6" y1=".4" y2=".82"'))+stars(97)+G(L('M225 6L126 63','#eeecff',1.5)+C(126,63,3,'#fff')+C(126,63,18,spark),'','class="comet"')+mountains(115,'#312868',14)+lake(122,['#7168cd','#192166'],193,'#ffaeb0')
  art+=P('M360 84L292 90L245 100L208 116L213 128L183 142L158 147L146 167L24 180H360Z','#12143c')+woods(10,294,110,70,44,'#141232')+house(268,111,1,'#242144')
  art+=P('M217 118L225 50H245L254 118Z','#ffd9c3')+P('M236 118L238 51H245L254 118Z','#72619a')+P('M223 69H248L250 83H221Z','#ca3d66')+B(218,48,33,6,'#100e31')+B(223,31,23,17,'#261645')+B(226,33,16,14,'#fff5b8')+P('M218 32L234 21L251 32Z','#1e1433')+L('M234 16v9','#101436',2)+halo(235,40,35,'#ffd191')+G(P('M233 39L0 32V98Z',grad('light',['#fff4cd0','#fff4cd.72'],false,'x2="1" y2="0"')),'','class="beamLight"')+P('M0 111L29 121L64 156L98 173V180H0Z','#161039')
 }
 if(id===7){
  art=sky(['#12565d','#f8a359','#ffe39d','#592135'])+B(45,5,300,162,'#4c2433')+B(82,10,222,129,grad('inside',['#a84632','#ff9944','#ffde78']))+P('M43 -10H340L358 24H24Z','#18172b')+B(38,22,309,6,'#a9482a')+B(54,29,277,9,'#251b30')
  for(let a of [45,93,248,296]){
   for(let j=0;j<4;j++){
    art+=B(a,39+24*j,46,22,'#562b37')+many(7,i=>{let t=r(11,20);return B(a+3+i*6,61+j*24-t,5,t,pick(['#f89257','#fed279','#29a298','#bd5741','#ffae4c']))})+B(a,61+24*j,46,4,'#301730')
   }
  }
  for(let x of [42,88,137,244,292,337])art+=B(x,34,6,115,'#25182d')
  art+=B(143,57,101,3,'#592333')+B(143,33,101,22,'#ffd57e')+B(150,37,87,15,'#f48636')+many(8,i=>B(154+i*11,36,2,17,'#8e3634'))+B(0,133,360,7,'#231c32')+B(65,145,278,6,'#e96741')+B(45,151,315,30,'#1b1829')
  art+=G(L('M190 23V76','#231827',2.4)+P('M174 77L189 65L204 77Z','#301937')+C(189,79,6,'#ffffcc')+C(189,79,28,spark),'','class="pendant"')
  art+=P('M160 133Q147 112 168 104L161 98L161 82L171 91L187 91L196 82L195 98L191 104Q211 107 203 134Z','#1d182a')+L('M196 130Q234 138 221 114Q218 108 225 105','#1d182a',6)+B(154,132,88,2,'#fff097')
  art+=L('M0 170Q15 28 82 2M356 151L339 68L294 0','#271a26',14)+bloom(9,29,48,['#962323','#eb5e1e','#ff9e22'])+bloom(331,37,45,['#ba3c20','#f67b27','#ffad2b'])+bloom(304,0,21,['#ffb523','#ffd43e'])+lights(14)
 }
 if(id===8){
  art=sky(['#1a1b61','#7a45bf','#ff719e','#ffb772'])+moon(473,88,49,'#ffdba4','#ff91af')+stars(82,96)+clouds('#fea5d2')
  const city=(y,cs)=>many(30,i=>{
    let x=i*25,Y=r(y,Math.min(170,y+46)),b=r(19,43)
    return B(x,Y,b,180-Y,pick(cs))+B(x+7,Y-6,9,6,cs[0])+L('M'+(x+6)+' '+Y+'v-17',cs[0],2)+C(x+6,Y-17,1.8,'#ff6c80')+many(Math.floor((171-Y)/8),j=>pick([L('M'+(x+5)+' '+(Y+6+j*8)+'h'+(b-9),pick(['#dab3f2','#59efff','#ff8fc8','#fbbe8e']),2,.63),'']))
  })
  art+=city(98,['#593780','#954288'])+city(111,['#28265f','#35206e'])
  art+=G(L('M0 10V40','#ff9075',4)+C(0,10,3,'#ff696b')+C(0,10,10,spark)+P('M-49 169Q-14 129 -5 35H5Q16 132 49 169H26Q0 95 -26 169Z','#ff4b41')+L('M-48 169Q-14 128 -4 37M4 37Q14 128 48 169M-20 134L18 119L-14 100L12 85L-9 75L7 64L-6 52H6','#ffcb6c',3)+L('M-18 121L15 102L-13 85L10 75L-8 63L6 52','#ffc66f',2)+B(-20,96,40,11,'#f83b3d')+B(-19,98,38,5,'#feef99')+B(-9,48,18,7,'#ffe7b3')+C(0,101,29,spark),'translate(535 0)')
  art+=city(140,['#0b1538','#111740'])+P('M0 175Q250 106 740 161L740 191H0Z','#0c1232')+L('M0 175Q250 106 740 161','#ff599f',3)+G(L('M267 141Q355 127 483 141','#ffeba3',3),'','class="streak"')
 }
 return '<svg aria-hidden="true" class="artwork" viewBox="0 0 '+w+' 180" preserveAspectRatio="xMidYMid slice"><defs>'+defs+'</defs>'+art+'</svg>'
}

const covers = ['vocabulary','kanji','grammar','passage','matome','quartet-grammar','quartet-study','reading','mock']
window.N3Landscape = (track, prefix) => paint(covers.indexOf(track), prefix)
})()
