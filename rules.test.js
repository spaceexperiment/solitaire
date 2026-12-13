/* Pure rule-engine tests. No DOM and no dependencies: the Rules module is cut out of index.html
   (between the RULES-BEGIN / RULES-END markers) and evaluated in a bare vm context.
   Run:  node tests/rules.test.js */
const fs=require('fs'),vm=require('vm'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const a=html.indexOf('/* RULES-BEGIN'),b=html.indexOf('/* RULES-END */');
if(a<0||b<0){console.error('RULES markers not found');process.exit(1);}
const ctx={};vm.createContext(ctx);vm.runInContext(html.slice(a,b)+'\nthis.Rules=Rules;',ctx);
const Rules=ctx.Rules;
let pass=0,fail=0;
function ok(c,m){if(c)pass++;else{fail++;console.log('FAIL',m);}}
const id=(suit,rank)=>suit*13+rank-1; // suit 0 spade, 1 heart, 2 club, 3 diamond
const allUp=n=>Array(n).fill(true);
const E=()=>[[],[],[],[],[],[],[]];

/* ---- Klondike progress search ---- */
const P=(tab,up,fc,stock,waste,draw,lim)=>Rules.searchProgress(tab,up,fc,stock||[],waste||[],draw||0,lim||30000);
let tab=[[id(0,2)],[id(0,3)],[id(0,4)],[id(0,5)],[id(0,6)],[id(0,7)],[id(0,8)]];
ok(P(tab,allUp(52),[0,0,0,0])==='stuck','black singletons are stuck');
tab[0]=[id(0,1)];
ok(P(tab,allUp(52),[0,0,0,0])==='progress','exposed ace is progress');
tab=[[id(0,2)],[id(0,3)],[id(0,4)],[id(0,5)],[id(0,6)],[id(0,7)],[id(0,8)]];
ok(P(tab,allUp(52),[0,0,0,0],[id(1,1)],[],1)==='progress','draw-1 reaches ace');
ok(P(tab,allUp(52),[0,0,0,0],[id(0,10),id(0,11),id(1,1)],[],3)==='stuck','draw-3: ace drawn first is buried');
ok(P(tab,allUp(52),[0,0,0,0],[id(1,1),id(0,10),id(0,11)],[],3)==='progress','draw-3: ace drawn last is on top');
ok(P([[id(0,7)],[id(1,6)],[],[],[],[],[]],allUp(52),[0,0,0,0],[],[],0,1)==='unknown','state cap yields unknown, never a false loss');
{const up=allUp(52);up[id(2,9)]=false;
 ok(P([[id(0,7)],[id(1,6)],[id(2,9),id(3,13)],[id(0,2)],[id(0,3)],[id(0,4)],[id(0,5)]],up,[0,0,0,0])==='progress','neutral move then reveal');}

/* ---- Tri-Peaks / Golf wrap rules ---- */
ok(Rules.triFits({waste:[id(0,13)]},id(0,1))&&Rules.triFits({waste:[id(0,13)]},id(0,12)),'tri K wraps to A and Q');
ok(!Rules.triFits({waste:[id(0,5)]},id(0,5)),'tri same rank does not fit');
ok(!Rules.golfFits({waste:[id(0,13)]},id(0,1))&&Rules.golfFits({waste:[id(0,13)]},id(0,12)),'golf K does not wrap');
ok(!Rules.golfFits({waste:[id(0,1)]},id(0,13))&&Rules.golfFits({waste:[id(0,1)]},id(0,2)),'golf A does not wrap');
ok(!Rules.golfFits({waste:[]},id(0,5)),'golf with empty waste fits nothing');

/* ---- Pyramid ---- */
const pyr=(o)=>Object.assign({p:Array(28).fill(-1),stock:[],waste:[],removed:[],recycles:0},o);
function withBottom(cards,o){const p=Array(28).fill(-1);cards.forEach((c,i)=>p[27-i]=c);return pyr(Object.assign({p},o));}
ok(!Rules.pyrLost(withBottom([id(0,5)],{waste:[id(0,2)],recycles:0})),'pyramid: recycle left is not lost');
ok(Rules.pyrLost(withBottom([id(0,5)],{waste:[id(0,2)],recycles:2})),'pyramid: no recycles, no pair is lost');
ok(!Rules.pyrLost(withBottom([id(0,5)],{waste:[id(0,8)],recycles:2})),'pyramid: 5+8 pairs');
ok(!Rules.pyrLost(withBottom([id(0,13)],{recycles:2})),'pyramid: lone king is removable');
ok(!Rules.pyrLost(withBottom([id(0,5)],{stock:[id(0,1)],recycles:2})),'pyramid: stock remaining is not lost');
{const p=Array(28).fill(-1);p[0]=id(0,13);p[1]=id(0,6);p[2]=id(0,7); // apex covered by the two below it
 const s=pyr({p});const exp=Rules.pyrExposedList(s).map(e=>e.idx);
 ok(exp.indexOf(0)<0&&exp.indexOf(1)>=0,'pyramid: covered card is not exposed');
 ok(Rules.pyrPairs(s).some(x=>x.length===2),'pyramid: 6+7 pair found');}

/* ---- FreeCell supermove limit ---- */
{const mk=(cells,emptyCols)=>{const tab=[];for(let i=0;i<8;i++)tab.push(i<emptyCols?[]:[id(0,13)]);return{cells,tab};};
 ok(Rules.fcLimit(mk([-1,-1,-1,-1],0),false)===5,'fc: 4 free cells, 0 empty cols = 5');
 ok(Rules.fcLimit(mk([-1,-1,-1,-1],1),false)===10,'fc: 4 free cells, 1 empty col = 10');
 ok(Rules.fcLimit(mk([-1,-1,-1,-1],1),true)===5,'fc: moving into the only empty col does not double');
 ok(Rules.fcLimit(mk([0,1,2,3],0),false)===1,'fc: full cells = 1');
 ok(Rules.fcLimit(mk([-1,-1,0,1],2),false)===12,'fc: 2 cells,2 empty cols = 3*4');}
{const s={tab:[[id(0,8),id(1,7),id(2,6)],[],[],[],[],[],[],[]],cells:[-1,-1,-1,-1]};
 ok(Rules.fcRun(s,0,0),'fc: alternating descending run is valid');
 s.tab[0]=[id(0,8),id(2,7)];ok(!Rules.fcRun(s,0,0),'fc: same-colour pair is not a run');}
{const found=[[],[],[],[]],tab=[[],[],[],[],[],[],[],[]],cells=[-1,-1,-1,-1];
 for(let s=0;s<4;s++)for(let r=1;r<=13;r++)tab[s].unshift(id(s,r)); // each suit stacked K..A, ace on top
 ok(Rules.fcCanAuto({stock:[],tab,cells,found}),'fc: ordered stacks can auto-finish');
 tab[0].reverse();ok(!Rules.fcCanAuto({stock:[],tab,cells,found}),'fc: buried ace blocks auto-finish');}

/* ---- Spider collect / runs ---- */
{Rules.setSuitMap(Rules.spiderMap(1));
 const tab=[[],[],[],[],[],[],[],[],[],[]],up=allUp(104),col=[];
 for(let r=13;r>=1;r--)col.push(r-1); // one-suit K..A
 tab[0]=[50].concat(col);up[50]=false;
 const st={tab,up,done:[],score:500};
 ok(Rules.spiderCollect(st).length===13&&st.done.length===1,'spider: full K..A run is collected');
 ok(st.score===600,'spider: collecting scores 100');
 ok(st.up[50]===true,'spider: card exposed by collection is flipped');
 tab[1]=[12,11,10,9,8,7,6,5,4,3,2,1]; // K..2 only
 ok(Rules.spiderCollect(st).length===0,'spider: incomplete run not collected');
 ok(Rules.spiderRun({tab:[[3,2,1]],up:allUp(104)},0,0),'spider: same-suit descending run');
 Rules.setSuitMap(Rules.spiderMap(4));
 ok(!Rules.spiderRun({tab:[[id(0,3),id(1,2)]],up:allUp(104)},0,0),'spider: mixed suits are not a movable run (4 suits)');
 Rules.setSuitMap([0,1,2,3,0,1,2,3]);}

/* ---- Saved-state validation ---- */
const SPEC={
  klondike:{cards:52,fields:{stock:'pile',waste:'pile',found:'piles:4',tab:'piles:7'}},
  free:{cards:52,fields:{cells:'pile?:4',found:'piles:4',tab:'piles:8',stock:'pile'}},
  pyramid:{cards:52,fields:{p:'pile?:28',stock:'pile',waste:'pile',removed:'pile'}},
  tri:{cards:52,fields:{t:'pile?:28',stock:'pile',waste:'pile'}},
  spider:{cards:104,fields:{tab:'piles:10',stock:'pile',done:'runs:13'}}
};
const V=(m,d)=>Rules.validateState(SPEC[m],d);
function deal(n){const d=[];for(let i=0;i<n;i++)d.push(i);return d;}
{const d=deal(52),g={stock:d.slice(28),waste:[],found:[[],[],[],[]],tab:[[],[],[],[],[],[],[]],up:Array(52).fill(false),score:0,moves:0};
 let k=0;for(let c=0;c<7;c++)for(let r=0;r<=c;r++)g.tab[c].push(d[k++]);
 ok(V('klondike',g)===null,'validate: good klondike state');
 const dup=JSON.parse(JSON.stringify(g));dup.stock[0]=dup.tab[0][0];
 ok(V('klondike',dup)!==null,'validate: duplicate card rejected');
 const missing=JSON.parse(JSON.stringify(g));missing.stock.pop();
 ok(V('klondike',missing)!==null,'validate: missing card rejected');
 const oob=JSON.parse(JSON.stringify(g));oob.stock[0]=99;
 ok(V('klondike',oob)!==null,'validate: out-of-range card rejected');
 const nan=JSON.parse(JSON.stringify(g));nan.moves='x';
 ok(V('klondike',nan)!==null,'validate: bad moves rejected');
 ok(V('klondike',null)!==null&&V('nope',g)!==null,'validate: null state and missing spec rejected');
 const wrongShape=JSON.parse(JSON.stringify(g));wrongShape.tab.pop();
 ok(V('klondike',wrongShape)!==null,'validate: wrong column count rejected');
 ok(V('free',g)!==null&&V('pyramid',g)!==null,'validate: klondike state is not a freecell or pyramid state');}
{const d=deal(104),g={tab:[[],[],[],[],[],[],[],[],[],[]],stock:[],done:[],up:Array(104).fill(false),score:500,moves:0};
 let k=0;for(let c=0;c<10;c++)for(let r=0;r<5;r++)g.tab[c].push(d[k++]);g.stock=d.slice(k);
 ok(V('spider',g)===null,'validate: good spider state (104 cards)');
 g.up=Array(52).fill(false);ok(V('spider',g)!==null,'validate: short up table rejected');}
{const p=deal(52),g={t:p.slice(0,28),stock:p.slice(28),waste:[],up:Array(52).fill(false),score:0,moves:0};
 ok(V('tri',g)===null,'validate: good tri state');
 g.t[3]=-1;ok(V('tri',g)!==null,'validate: tri hole without its card elsewhere rejected');}

/* a malformed spec is reported, not trusted */
ok(Rules.validateState({cards:52,fields:{x:'bogus'}},{x:[]})!==null,'validate: malformed spec field is rejected');
ok(Rules.validateState({cards:4,fields:{a:'pile',b:'pile'}},{a:[0,1],b:[2,3],up:[0,0,0,0],score:0,moves:0})===null,'validate: custom card counts work');
ok(Rules.validateState({cards:4,fields:{a:'runs:2'}},{a:[[0,1],[2,3]],up:[0,0,0,0],score:0,moves:0})===null,'validate: runs:N accepts any number of fixed-size runs');
ok(Rules.validateState({cards:4,fields:{a:'runs:2'}},{a:[[0,1],[2]],up:[0,0,0,0],score:0,moves:0})!==null,'validate: runs:N rejects a short run');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
