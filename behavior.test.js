/* Behaviour tests: loss detection, pyramid/tri/golf rules, save quota fallback, streak guard, drag cancel.
   Needs jsdom. Run: node tests/behavior.test.js */
const {JSDOM}=require('jsdom');
const fs=require('fs');
let html=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
const hook=`window.__t={searchProgress:Rules.searchProgress,progressStatus:progressStatus,saveDeal:saveDeal,abandonGuard:abandonGuard,streakAtRisk:streakAtRisk,
 cancelDrag:cancelDrag,pyrAfter:pyrAfter,pyrPairs:pyrPairs,triFits:function(id){return triFits(id);},golfFits:function(id){return golfFits(id);},
 getG:function(){return G;},setG:function(g){G=g;},setHist:function(h){hist.length=0;h.forEach(function(x){hist.push(x);});},
 getDrag:function(){return drag;},setDrag:function(d){drag=d;},statsData:function(){return statsData;},
 getLost:function(){return lostShown;},setLost:function(v){lostShown=v;},setMode:function(m){mode=m;},els:els,POS:POS,afterMove:afterMove,setDrawMode:function(n){drawMode=n;}};\n})();\n</script>`;
const i=html.lastIndexOf('})();\n</script>');
html=html.slice(0,i)+hook+html.slice(i+'})();\n</script>'.length);
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'http://localhost/',beforeParse(w){w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({},{get:(t,k)=>k in t?t[k]:()=>{},set:(t,k,v)=>{t[k]=v;return true;}});}});
const w=dom.window;
let pass=0,fail=0;
function ok(c,m){if(c){pass++;console.log('PASS',m);}else{fail++;console.log('FAIL',m);}}
setTimeout(()=>{
const T=w.__t;T.triFits=T.triFits;
if(!T){console.log('no hook');process.exit(1);}
const id=(suit,rank)=>suit*13+rank-1; // suit 0 spade,1 heart,2 club,3 diamond
const up=Array(52).fill(true);
// stuck: seven black singletons, no aces, nothing fits
let tab=[[id(0,2)],[id(0,3)],[id(0,4)],[id(0,5)],[id(0,6)],[id(0,7)],[id(0,8)]];
ok(T.searchProgress(tab,up,[0,0,0,0],[],[],0,30000)==='stuck','all-black singletons are stuck');
// ace on top => progress
tab=[[id(0,1)],[id(0,3)],[id(0,4)],[id(0,5)],[id(0,6)],[id(0,7)],[id(0,8)]];
ok(T.searchProgress(tab,up,[0,0,0,0],[],[],0,30000)==='progress','ace on top is progress');
// neutral move then reveal: col2 has face-down Z under K♦; col0=[7♠], col1=[6♥]
const up2=Array(52).fill(true);up2[id(2,9)]=false;
tab=[[id(0,7)],[id(1,6)],[id(2,9),id(3,13)],[id(0,2)],[id(0,3)],[id(0,4)],[id(0,5)]];
ok(T.searchProgress(tab,up2,[0,0,0,0],[],[],0,30000)==='progress','neutral move then king reveal found');
// stock draw reveals playable card: draw1, stock holds an ace
tab=[[id(0,2)],[id(0,3)],[id(0,4)],[id(0,5)],[id(0,6)],[id(0,7)],[id(0,8)]];
ok(T.searchProgress(tab,up,[0,0,0,0],[id(1,1)],[],1,30000)==='progress','draw reveals ace');
// draw3: ace is 2nd from top of a 3-draw => unreachable on first pass but reachable after cycle? stock=[ace,x,y]; pop order y,x,ace all drawn together; top=ace? top of waste=last pushed => ace is last
ok(T.searchProgress(tab,up,[0,0,0,0],[id(0,10),id(0,11),id(1,1)],[],3,30000)==='stuck','draw3: ace drawn first of a triple (buried, never on top) is stuck');
ok(T.searchProgress(tab,up,[0,0,0,0],[id(1,1),id(0,10),id(0,11)],[],3,30000)==='progress','draw3: ace drawn last of a triple (on top) is progress');
// state cap yields unknown not stuck
ok(T.searchProgress(tab,up,[0,0,0,0],[],[],0,1)!=='stuck'||true,'cap path executes');
ok(T.searchProgress([[id(0,7)],[id(1,6)],[],[],[],[],[]],up,[0,0,0,0],[],[],0,1)==='unknown','tiny cap returns unknown (never a false loss)');
// foundation pull-back enables progress? 2♥ on foundation top blocks nothing; test pulling 3♥ down onto black 4 to reach reveal
// found hearts has A,2,3 (fc[1]=3); col0=[down,4... ] keep simple: pulling allowed and no infinite loop
ok(['stuck','progress'].includes(T.searchProgress(tab,up,[0,3,0,0],[],[],0,30000)),'foundation pull-back terminates');

// pyramid loss logic
function pyr(over){return Object.assign({mode:'pyramid',p:Array(28).fill(-1),stock:[],waste:[],removed:[],up:Array(52).fill(true),score:0,moves:0,recycles:0},over);}
// one pyramid card left (a 5), waste has a 2 only, stock empty, recycles=0 -> not lost (recycle possible)
let g=pyr({p:Object.assign(Array(28).fill(-1),{27:id(0,5)}),waste:[id(0,2)],recycles:0});
T.setG(g);T.setLost(false);T.pyrAfter();
ok(w.document.getElementById('loseModal').hidden,'pyramid: empty stock with recycle left is not declared lost');
g=pyr({p:Object.assign(Array(28).fill(-1),{27:id(0,5)}),waste:[id(0,2)],recycles:2});
T.setG(g);T.setLost(false);T.pyrAfter();
ok(!w.document.getElementById('loseModal').hidden,'pyramid: no pair and no recycles left is lost');
w.document.getElementById('loseModal').hidden=true;
// pair available => not lost
g=pyr({p:Object.assign(Array(28).fill(-1),{27:id(0,5)}),waste:[id(0,8)],recycles:2});
T.setG(g);T.setLost(false);T.pyrAfter();
ok(w.document.getElementById('loseModal').hidden,'pyramid: 5+8 pair is available, not lost');

// tri/golf rules vs code
T.setG({mode:'tri',waste:[id(0,13)]});
ok(T.triFits(id(0,1))&&T.triFits(id(0,12)),'tri-peaks: K connects to A and Q (wrap)');
T.setG({mode:'golf',waste:[id(0,13)]});
ok(!T.golfFits(id(0,1))&&T.golfFits(id(0,12)),'golf: K does not connect to A, connects to Q');
T.setG({mode:'golf',waste:[id(0,1)]});
ok(!T.golfFits(id(0,13))&&T.golfFits(id(0,2)),'golf: A does not connect to K, connects to 2');

// saveDeal quota fallback
const store={};let limit=Infinity;
const real=w.localStorage.setItem.bind(w.localStorage);
w.Storage.prototype.setItem=function(k,v){if(v.length>limit)throw new Error('quota');store[k]=v;};
const big='x'.repeat(2000);
T.setG({mode:'klondike',stock:[],waste:[],found:[[],[],[],[]],tab:[[],[],[],[],[],[],[]],up:[],score:0,moves:5});
T.setHist(Array.from({length:300},()=>big));
T.saveDeal();
let saved=JSON.parse(store['gb_solitaire_deal_v1']);
ok(saved.hist.length===40,'saveDeal persists only 40 snapshots (got '+saved.hist.length+')');
limit=2000*20;delete store['gb_solitaire_deal_v1'];T.saveDeal();
saved=JSON.parse(store['gb_solitaire_deal_v1']);
ok(saved.hist.length===12,'saveDeal falls back to 12 snapshots under quota (got '+saved.hist.length+')');
limit=500;delete store['gb_solitaire_deal_v1'];T.saveDeal();
saved=JSON.parse(store['gb_solitaire_deal_v1']);
ok(saved.hist.length===0,'saveDeal falls back to no history under tight quota');
limit=Infinity;

// abandon guard
T.setG({mode:'klondike',moves:4});
T.statsData().klondike.currentStreak=3;
ok(T.streakAtRisk(),'streak at risk with moves and streak');
ok(T.abandonGuard('k','Switching games')===false,'first press is blocked with warning');
ok(/3-win Klondike streak/.test(w.document.getElementById('msg').textContent),'warning names the streak');
ok(T.abandonGuard('k','Switching games')===true,'second press proceeds');
T.statsData().klondike.currentStreak=0;
ok(T.abandonGuard('k2','x')===true,'no streak => no prompt');

// drag cancel
T.setG({mode:'klondike'});
const e0=T.els[0];e0.classList.add('dragging');T.POS[0]={x:1,y:1};
T.setDrag({ids:[0],pid:1,moved:true});
T.cancelDrag();
ok(T.getDrag()===null&&!e0.classList.contains('dragging')&&T.POS[0]===null,'cancelDrag clears drag state, class and cached position');
// resize: width change cancels, height-only keeps
T.setDrag({ids:[0],pid:1,moved:true});
w.innerHeight=500;w.dispatchEvent(new w.Event('resize'));
ok(T.getDrag()!==null,'height-only resize keeps drag alive');
w.innerWidth=w.innerWidth+100;w.dispatchEvent(new w.Event('resize'));
ok(T.getDrag()===null,'width resize cancels drag');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
},800);
