/* Behaviour tests: loss detection, pyramid/tri/golf/newer-game rules, save quota fallback,
   games modal + streak guard, drag cancel.
   Needs jsdom. Run: node tests/behavior.test.js */
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

let html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const hook = `window.__t={
  searchProgress:Rules.searchProgress,progressStatus:progressStatus,saveDeal:saveDeal,
  abandonGuard:abandonGuard,streakAtRisk:streakAtRisk,cancelDrag:cancelDrag,
  pyrAfter:pyrAfter,pyrPairs:pyrPairs,bhAfter:bhAfter,belleRedeal:belleRedeal,
  auAfter:auAfter,mcConsolidate:mcConsolidate,mcAfter:mcAfter,
  triFits:function(id){return triFits(id);},golfFits:function(id){return golfFits(id);},
  canAutoFinish:Rules.canAutoFinish,
  getG:function(){return G;},setG:function(g){G=g;},
  setHist:function(h){hist.length=0;h.forEach(function(x){hist.push(x);});},
  getDrag:function(){return drag;},setDrag:function(d){drag=d;},
  statsData:function(){return statsData;},
  getLost:function(){return lostShown;},setLost:function(v){lostShown=v;},
  getMode:function(){return mode;},setMode:function(m){mode=m;},
  setWon:function(v){won=v;},setBusy:function(v){busy=v;},
  els:els,POS:POS,afterMove:afterMove,setDrawMode:function(n){drawMode=n;},
  hint:hint,flash:flash,clearHint:clearHint,resetHint:resetHint,render:render
};\n})();\n</script>`;
const i = html.lastIndexOf('})();\n</script>');
html = html.slice(0, i) + hook + html.slice(i + '})();\n</script>'.length);

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'http://localhost/',
  beforeParse(w) {
    w.HTMLCanvasElement.prototype.getContext = () =>
      new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  }
});
const w = dom.window;
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('PASS', m); } else { fail++; console.log('FAIL', m); } }

setTimeout(() => {
  const T = w.__t;
  if (!T) { console.log('no hook'); process.exit(1); }
  const id = (suit, rank) => suit * 13 + rank - 1; // suit 0 spade,1 heart,2 club,3 diamond
  const up = Array(52).fill(true);

  /* ---- Klondike searchProgress ---- */
  let tab = [[id(0, 2)], [id(0, 3)], [id(0, 4)], [id(0, 5)], [id(0, 6)], [id(0, 7)], [id(0, 8)]];
  ok(T.searchProgress(tab, up, [0, 0, 0, 0], [], [], 0, 30000) === 'stuck', 'all-black singletons are stuck');
  tab = [[id(0, 1)], [id(0, 3)], [id(0, 4)], [id(0, 5)], [id(0, 6)], [id(0, 7)], [id(0, 8)]];
  ok(T.searchProgress(tab, up, [0, 0, 0, 0], [], [], 0, 30000) === 'progress', 'ace on top is progress');
  const up2 = Array(52).fill(true); up2[id(2, 9)] = false;
  tab = [[id(0, 7)], [id(1, 6)], [id(2, 9), id(3, 13)], [id(0, 2)], [id(0, 3)], [id(0, 4)], [id(0, 5)]];
  ok(T.searchProgress(tab, up2, [0, 0, 0, 0], [], [], 0, 30000) === 'progress', 'neutral move then king reveal found');
  tab = [[id(0, 2)], [id(0, 3)], [id(0, 4)], [id(0, 5)], [id(0, 6)], [id(0, 7)], [id(0, 8)]];
  ok(T.searchProgress(tab, up, [0, 0, 0, 0], [id(1, 1)], [], 1, 30000) === 'progress', 'draw reveals ace');
  ok(T.searchProgress(tab, up, [0, 0, 0, 0], [id(0, 10), id(0, 11), id(1, 1)], [], 3, 30000) === 'stuck', 'draw3: ace drawn first of a triple (buried) is stuck');
  ok(T.searchProgress(tab, up, [0, 0, 0, 0], [id(1, 1), id(0, 10), id(0, 11)], [], 3, 30000) === 'progress', 'draw3: ace drawn last of a triple (on top) is progress');
  ok(T.searchProgress([[id(0, 7)], [id(1, 6)], [], [], [], [], []], up, [0, 0, 0, 0], [], [], 0, 1) === 'unknown', 'tiny cap returns unknown (never a false loss)');
  ok(['stuck', 'progress'].includes(T.searchProgress(tab, up, [0, 3, 0, 0], [], [], 0, 30000)), 'foundation pull-back terminates');

  /* ---- Pyramid loss logic ---- */
  function pyr(over) {
    return Object.assign({ mode: 'pyramid', p: Array(28).fill(-1), stock: [], waste: [], removed: [], up: Array(52).fill(true), score: 0, moves: 0, recycles: 0 }, over);
  }
  let g = pyr({ p: Object.assign(Array(28).fill(-1), { 27: id(0, 5) }), waste: [id(0, 2)], recycles: 0 });
  T.setG(g); T.setLost(false); T.pyrAfter();
  ok(w.document.getElementById('loseModal').hidden, 'pyramid: empty stock with recycle left is not declared lost');
  g = pyr({ p: Object.assign(Array(28).fill(-1), { 27: id(0, 5) }), waste: [id(0, 2)], recycles: 2 });
  T.setG(g); T.setLost(false); T.pyrAfter();
  ok(!w.document.getElementById('loseModal').hidden, 'pyramid: no pair and no recycles left is lost');
  w.document.getElementById('loseModal').hidden = true;
  g = pyr({ p: Object.assign(Array(28).fill(-1), { 27: id(0, 5) }), waste: [id(0, 8)], recycles: 2 });
  T.setG(g); T.setLost(false); T.pyrAfter();
  ok(w.document.getElementById('loseModal').hidden, 'pyramid: 5+8 pair is available, not lost');

  /* ---- Tri-Peaks / Golf rules ---- */
  T.setG({ mode: 'tri', waste: [id(0, 13)] });
  ok(T.triFits(id(0, 1)) && T.triFits(id(0, 12)), 'tri-peaks: K connects to A and Q (wrap)');
  T.setG({ mode: 'golf', waste: [id(0, 13)] });
  ok(!T.golfFits(id(0, 1)) && T.golfFits(id(0, 12)), 'golf: K does not connect to A, connects to Q');
  T.setG({ mode: 'golf', waste: [id(0, 1)] });
  ok(!T.golfFits(id(0, 13)) && T.golfFits(id(0, 2)), 'golf: A does not connect to K, connects to 2');

  /* ---- Black Hole / La Belle Lucie / Aces Up / Monte Carlo behaviour ---- */
  const emptyFans = Array.from({ length: 17 }, () => []);
  T.setMode('blackhole'); T.setWon(false); T.setBusy(false);
  T.setG({ mode: 'blackhole', fans: emptyFans.map((f, i) => i === 0 ? [id(0, 5)] : []), hole: [id(0, 1)], up: Array(52).fill(true), score: 0, moves: 1 });
  T.setLost(false); T.bhAfter();
  ok(!w.document.getElementById('loseModal').hidden, 'blackhole: declares loss when no fan top is +/-1 from hole');
  w.document.getElementById('loseModal').hidden = true;

  T.setMode('belle'); T.setWon(false); T.setBusy(false);
  const belleFans = Array.from({ length: 18 }, (_, i) => i < 2 ? [id(0, i + 2), id(1, i + 3)] : []);
  T.setG({ mode: 'belle', found: [[], [], [], []], fans: belleFans, redeals: 2, up: Array(52).fill(true), score: 0, moves: 0 });
  T.belleRedeal();
  ok(T.getG().redeals === 1 && T.getG().fans[0].length === 3 && T.getG().fans[1].length === 1, 'belleRedeal decrements redeals and repacks 3 per fan');
  T.getG().redeals = 0;
  T.belleRedeal();
  ok(T.getG().redeals === 0 && /No redeals remaining/.test(w.document.getElementById('msg').textContent), 'belleRedeal refuses when 0 redeals remain');

  T.setMode('acesup'); T.setWon(false); T.setBusy(false);
  T.setG({ mode: 'acesup', stock: [], discard: [], tab: [[id(0, 2)], [id(1, 5)], [id(2, 9)], [id(3, 13)]], up: Array(52).fill(true), score: 0, moves: 5 });
  T.setLost(false); T.auAfter();
  ok(!w.document.getElementById('loseModal').hidden, 'acesup: declares loss with empty stock and no discards or empty column moves');
  w.document.getElementById('loseModal').hidden = true;

  T.setMode('montecarlo'); T.setWon(false); T.setBusy(false);
  const mcGrid = Array(25).fill(-1);
  mcGrid[0] = id(0, 2); mcGrid[2] = id(1, 5); mcGrid[4] = id(2, 9);
  T.setG({ mode: 'montecarlo', grid: mcGrid, stock: [id(3, 12)], removed: [], up: Array(52).fill(true), score: 0, moves: 1 });
  T.mcConsolidate();
  ok(T.getG().grid[0] === id(0, 2) && T.getG().grid[1] === id(1, 5) && T.getG().grid[2] === id(2, 9) && T.getG().grid[3] === id(3, 12), 'mcConsolidate compacts gaps and deals from stock');

  /* ---- saveDeal quota fallback ---- */
  const store = {}; let limit = Infinity;
  w.Storage.prototype.setItem = function (k, v) { if (v.length > limit) throw new Error('quota'); store[k] = v; };
  const big = 'x'.repeat(2000);
  T.setMode('klondike'); T.setWon(false);
  T.setG({ mode: 'klondike', stock: [], waste: [], found: [[], [], [], []], tab: [[], [], [], [], [], [], []], up: [], score: 0, moves: 5 });
  T.setHist(Array.from({ length: 300 }, () => big));
  T.saveDeal();
  let saved = JSON.parse(store['gb_solitaire_deal_v1']);
  ok(saved.hist.length === 40, 'saveDeal persists only 40 snapshots (got ' + saved.hist.length + ')');
  limit = 2000 * 20; delete store['gb_solitaire_deal_v1']; T.saveDeal();
  saved = JSON.parse(store['gb_solitaire_deal_v1']);
  ok(saved.hist.length === 12, 'saveDeal falls back to 12 snapshots under quota (got ' + saved.hist.length + ')');
  limit = 500; delete store['gb_solitaire_deal_v1']; T.saveDeal();
  saved = JSON.parse(store['gb_solitaire_deal_v1']);
  ok(saved.hist.length === 0, 'saveDeal falls back to no history under tight quota');
  limit = Infinity;

  /* ---- abandon guard + #gamesModal UI ---- */
  T.setMode('klondike');
  T.setG({ mode: 'klondike', moves: 4 });
  T.statsData().klondike.currentStreak = 3;
  ok(T.streakAtRisk(), 'streak at risk with moves and streak');
  ok(T.abandonGuard('k', 'Switching games') === false, 'first press is blocked with warning');
  ok(/3-win Klondike streak/.test(w.document.getElementById('msg').textContent), 'warning names the streak');
  ok(T.abandonGuard('k', 'Switching games') === true, 'second press proceeds');

  // Test #gamesModal streak warning flow
  w.document.getElementById('gameBtn').click();
  ok(!w.document.getElementById('gamesModal').hidden, '#gameBtn opens #gamesModal');
  const spiderOpt = w.document.querySelector('#gamesGrid .game-opt[data-mode="spider"]');
  spiderOpt.click();
  ok(!w.document.getElementById('gamesModal').hidden && !w.document.getElementById('gamesWarn').hidden, 'first modal click with active streak keeps modal open and shows #gamesWarn');
  ok(/3-win Klondike streak/.test(w.document.getElementById('gamesWarn').textContent), '#gamesWarn displays streak warning');
  spiderOpt.click();
  ok(w.document.getElementById('gamesModal').hidden && T.getMode() === 'spider', 'second modal click switches game and closes #gamesModal');
  T.statsData().klondike.currentStreak = 0;
  ok(T.abandonGuard('k2', 'x') === true, 'no streak => no prompt');

  /* ---- drag cancel ---- */
  T.setMode('klondike');
  T.setG({ mode: 'klondike' });
  const e0 = T.els[0]; e0.classList.add('dragging'); T.POS[0] = { x: 1, y: 1 };
  T.setDrag({ ids: [0], pid: 1, moved: true });
  T.cancelDrag();
  ok(T.getDrag() === null && !e0.classList.contains('dragging') && T.POS[0] === null, 'cancelDrag clears drag state, class and cached position');
  T.setDrag({ ids: [0], pid: 1, moved: true });
  w.innerHeight = 500; w.dispatchEvent(new w.Event('resize'));
  ok(T.getDrag() !== null, 'height-only resize keeps drag alive');
  w.innerWidth = w.innerWidth + 100; w.dispatchEvent(new w.Event('resize'));
  ok(T.getDrag() === null, 'width resize cancels drag');

  /* ---- hint cycling & directional arrow ---- */
  T.setMode('klondike'); T.setWon(false); T.setBusy(false); T.resetHint();
  T.setG({ mode: 'klondike', stock: [], waste: [], found: [[], [], [], []], tab: [[id(0, 1)], [id(1, 1)], [], [], [], [], []], up: Array(52).fill(true), score: 0, moves: 0 });
  T.render({ snap: true });
  T.hint();
  const c1 = w.document.querySelector('.card.hint') && w.document.querySelector('.card.hint').dataset.id;
  const arrow = w.document.getElementById('hintArrow');
  ok(w.document.getElementById('msg').textContent === '', 'hint displays arrow/glow without text');
  ok(!!arrow && arrow.classList.contains('on'), 'flash draws #hintArrow with .on for distinct source and target');
  ok(/M\d/.test(arrow.querySelector('.hint-line').getAttribute('d') || ''), '#hintArrow path has SVG curve coordinates');
  T.hint();
  const c2 = w.document.querySelector('.card.hint') && w.document.querySelector('.card.hint').dataset.id;
  ok(c1 !== c2, 'second hint click displays a different hint when multiple moves exist');
  T.hint();
  const c3 = w.document.querySelector('.card.hint') && w.document.querySelector('.card.hint').dataset.id;
  ok(c3 === c1, 'third hint click wraps back to the first hint');
  T.clearHint();
  ok(!arrow.classList.contains('on') && w.document.querySelectorAll('.hint').length === 0, 'clearHint removes .hint and #hintArrow.on');

  /* ---- stockpile hint (non-empty and empty stock) ---- */
  T.resetHint();
  T.setG({ mode: 'klondike', stock: [id(0, 5)], waste: [], found: [[], [], [], []], tab: [[], [], [], [], [], [], []], up: Array(52).fill(false), score: 0, moves: 0 });
  T.render({ snap: true });
  T.hint();
  ok(!!T.els[id(0, 5)].classList.contains('hint') && arrow.classList.contains('on'), 'non-empty stock hint highlights top stock card and shows #hintArrow');
  ok(/M[-\d.]+\s+[-\d.]+\s+Q/.test(arrow.querySelector('.hint-line').getAttribute('d') || ''), 'stockpile hint draws pointer curve');
  T.resetHint();
  T.setG({ mode: 'klondike', stock: [], waste: [id(0, 5)], found: [[], [], [], []], tab: [[], [], [], [], [], [], []], up: Array(52).fill(true), score: 0, moves: 0 });
  T.render({ snap: true });
  T.hint();
  ok(w.document.querySelectorAll('.slot.stock.hint').length === 1 && arrow.classList.contains('on'), 'empty stock recycle hint highlights .slot.stock and shows #hintArrow');
  T.clearHint();

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}, 800);
