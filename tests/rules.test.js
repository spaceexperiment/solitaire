/* Pure rule-engine tests. No DOM and no dependencies: the Rules module is cut out of index.html
   (between the RULES-BEGIN / RULES-END markers) and evaluated in a bare vm context.
   Run:  node tests/rules.test.js */
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const a = html.indexOf('/* RULES-BEGIN'), b = html.indexOf('/* RULES-END */');
if (a < 0 || b < 0) { console.error('RULES markers not found'); process.exit(1); }
const ctx = {};
vm.createContext(ctx);
vm.runInContext(html.slice(a, b) + '\nthis.Rules=Rules;', ctx);
const Rules = ctx.Rules;

let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log('FAIL', m); } }
const id = (suit, rank) => suit * 13 + rank - 1; // suit 0 spade, 1 heart, 2 club, 3 diamond
const allUp = n => Array(n).fill(true);

/* ---- Klondike progress search & canAutoFinish ---- */
const P = (tab, up, fc, stock, waste, draw, lim) =>
  Rules.searchProgress(tab, up, fc, stock || [], waste || [], draw || 0, lim || 30000);
let tab = [[id(0, 2)], [id(0, 3)], [id(0, 4)], [id(0, 5)], [id(0, 6)], [id(0, 7)], [id(0, 8)]];
ok(P(tab, allUp(52), [0, 0, 0, 0]) === 'stuck', 'black singletons are stuck');
tab[0] = [id(0, 1)];
ok(P(tab, allUp(52), [0, 0, 0, 0]) === 'progress', 'exposed ace is progress');
tab = [[id(0, 2)], [id(0, 3)], [id(0, 4)], [id(0, 5)], [id(0, 6)], [id(0, 7)], [id(0, 8)]];
ok(P(tab, allUp(52), [0, 0, 0, 0], [id(1, 1)], [], 1) === 'progress', 'draw-1 reaches ace');
ok(P(tab, allUp(52), [0, 0, 0, 0], [id(0, 10), id(0, 11), id(1, 1)], [], 3) === 'stuck', 'draw-3: ace drawn first is buried');
ok(P(tab, allUp(52), [0, 0, 0, 0], [id(1, 1), id(0, 10), id(0, 11)], [], 3) === 'progress', 'draw-3: ace drawn last is on top');
ok(P([[id(0, 7)], [id(1, 6)], [], [], [], [], []], allUp(52), [0, 0, 0, 0], [], [], 0, 1) === 'unknown', 'state cap yields unknown, never a false loss');
{
  const up = allUp(52); up[id(2, 9)] = false;
  ok(P([[id(0, 7)], [id(1, 6)], [id(2, 9), id(3, 13)], [id(0, 2)], [id(0, 3)], [id(0, 4)], [id(0, 5)]], up, [0, 0, 0, 0]) === 'progress', 'neutral move then reveal');
}
ok(Rules.canAutoFinish('klondike', { stock: [], waste: [], tab: [[id(0, 1)]], up: allUp(52) }), 'klondike canAutoFinish when stock/waste empty and all up');
ok(!Rules.canAutoFinish('klondike', { stock: [id(0, 2)], waste: [], tab: [[id(0, 1)]], up: allUp(52) }), 'klondike cannot auto-finish with stock');
ok(Rules.canAutoFinish('russian', { tab: [[id(0, 1)]], up: allUp(52) }), 'russian canAutoFinish when all tab cards up');
ok(!Rules.canAutoFinish('blackhole', { fans: [], hole: [] }), 'blackhole has no auto-finish');

/* ---- Tri-Peaks / Golf wrap rules ---- */
ok(Rules.triFits({ waste: [id(0, 13)] }, id(0, 1)) && Rules.triFits({ waste: [id(0, 13)] }, id(0, 12)), 'tri K wraps to A and Q');
ok(!Rules.triFits({ waste: [id(0, 5)] }, id(0, 5)), 'tri same rank does not fit');
ok(!Rules.golfFits({ waste: [id(0, 13)] }, id(0, 1)) && Rules.golfFits({ waste: [id(0, 13)] }, id(0, 12)), 'golf K does not wrap');
ok(!Rules.golfFits({ waste: [id(0, 1)] }, id(0, 13)) && Rules.golfFits({ waste: [id(0, 1)] }, id(0, 2)), 'golf A does not wrap');
ok(!Rules.golfFits({ waste: [] }, id(0, 5)), 'golf with empty waste fits nothing');

/* ---- Pyramid ---- */
const pyr = o => Object.assign({ p: Array(28).fill(-1), stock: [], waste: [], removed: [], recycles: 0 }, o);
function withBottom(cards, o) { const p = Array(28).fill(-1); cards.forEach((c, i) => { p[27 - i] = c; }); return pyr(Object.assign({ p }, o)); }
ok(!Rules.pyrLost(withBottom([id(0, 5)], { waste: [id(0, 2)], recycles: 0 })), 'pyramid: recycle left is not lost');
ok(Rules.pyrLost(withBottom([id(0, 5)], { waste: [id(0, 2)], recycles: 2 })), 'pyramid: no recycles, no pair is lost');
ok(!Rules.pyrLost(withBottom([id(0, 5)], { waste: [id(0, 8)], recycles: 2 })), 'pyramid: 5+8 pairs');
ok(!Rules.pyrLost(withBottom([id(0, 13)], { recycles: 2 })), 'pyramid: lone king is removable');
ok(!Rules.pyrLost(withBottom([id(0, 5)], { stock: [id(0, 1)], recycles: 2 })), 'pyramid: stock remaining is not lost');
{
  const p = Array(28).fill(-1); p[0] = id(0, 13); p[1] = id(0, 6); p[2] = id(0, 7);
  const s = pyr({ p });
  const exp = Rules.pyrExposedList(s).map(e => e.idx);
  ok(exp.indexOf(0) < 0 && exp.indexOf(1) >= 0, 'pyramid: covered card is not exposed');
  ok(Rules.pyrPairs(s).some(x => x.length === 2), 'pyramid: 6+7 pair found');
}

/* ---- FreeCell supermove limit ---- */
{
  const mk = (cells, emptyCols) => {
    const tab = [];
    for (let i = 0; i < 8; i++) tab.push(i < emptyCols ? [] : [id(0, 13)]);
    return { cells, tab };
  };
  ok(Rules.fcLimit(mk([-1, -1, -1, -1], 0), false) === 5, 'fc: 4 free cells, 0 empty cols = 5');
  ok(Rules.fcLimit(mk([-1, -1, -1, -1], 1), false) === 10, 'fc: 4 free cells, 1 empty col = 10');
  ok(Rules.fcLimit(mk([-1, -1, -1, -1], 1), true) === 5, 'fc: moving into the only empty col does not double');
  ok(Rules.fcLimit(mk([0, 1, 2, 3], 0), false) === 1, 'fc: full cells = 1');
  ok(Rules.fcLimit(mk([-1, -1, 0, 1], 2), false) === 12, 'fc: 2 cells, 2 empty cols = 3*4');
}
{
  const s = { tab: [[id(0, 8), id(1, 7), id(2, 6)], [], [], [], [], [], [], []], cells: [-1, -1, -1, -1] };
  ok(Rules.fcRun(s, 0, 0), 'fc: alternating descending run is valid');
  s.tab[0] = [id(0, 8), id(2, 7)];
  ok(!Rules.fcRun(s, 0, 0), 'fc: same-colour pair is not a run');
}
{
  const found = [[], [], [], []], tab = [[], [], [], [], [], [], [], []], cells = [-1, -1, -1, -1];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) tab[s].unshift(id(s, r));
  ok(Rules.fcCanAuto({ stock: [], tab, cells, found }), 'fc: ordered stacks can auto-finish');
  tab[0].reverse();
  ok(!Rules.fcCanAuto({ stock: [], tab, cells, found }), 'fc: buried ace blocks auto-finish');
}

/* ---- Baker's Game ---- */
{
  const s = {
    tab: [[id(0, 8), id(0, 7), id(0, 6)], [id(0, 9)], [], [], [], [], [], []],
    cells: [-1, -1, -1, -1],
    found: [[], [], [], []]
  };
  ok(Rules.bgRun(s, 0, 0), 'bg: same-suit descending run is valid');
  s.tab[2] = [id(0, 8), id(1, 7)];
  ok(!Rules.bgRun(s, 2, 0), 'bg: alternating-color pair is not a valid Baker run');
  ok(Rules.bgTabFits(s, id(0, 8), 1, 1), 'bg: 8S fits on 9S');
  ok(!Rules.bgTabFits(s, id(1, 8), 1, 1), 'bg: 8H does not fit on 9S');
  ok(Rules.bgMoves(s).some(m => m.tgt.pile === 'tab' && m.tgt.idx === 1), 'bg: bgMoves finds same-suit move');
}

/* ---- Canfield ---- */
{
  const s = {
    baseRank: 5,
    found: [[id(0, 5), id(0, 6)], [], [], []],
    tab: [[id(0, 1)], [id(1, 13)], [], []],
    up: allUp(52),
    stock: [],
    waste: [],
    reserve: []
  };
  ok(Rules.cfFoundSlot(s, id(0, 7)) === 0, 'cf: 7S continues 5S-6S foundation');
  ok(Rules.cfFoundSlot(s, id(1, 5)) === 1, 'cf: 5H opens empty foundation when baseRank is 5');
  ok(Rules.cfFoundSlot(s, id(1, 1)) === -1, 'cf: Ace does not open empty foundation when baseRank is 5');
  const wrapS = { baseRank: 5, found: [[id(0, 13)], [], [], []], tab: [[], [], [], []], up: allUp(52) };
  ok(Rules.cfCanFound(wrapS, id(0, 1), 0), 'cf: Ace wraps onto King in foundation');
  ok(Rules.cfCanTab(s, id(1, 13), 0), 'cf: K♥ fits on A♠ (wrapping A -> K)');
  ok(Rules.cfCanTab(s, id(0, 12), 1), 'cf: Q♠ fits on K♥');
  ok(Rules.cfCanTab(s, id(2, 4), 2), 'cf: any card fits empty Canfield column');
  ok(Rules.cfRun({ tab: [[id(0, 2), id(1, 1), id(2, 13)]], up: allUp(52) }, 0, 0), 'cf: alternating run wraps 2-A-K');
  ok(Rules.cfCanAuto(s), 'cf: can auto-finish when stock, waste, reserve empty and all tab up');
}

/* ---- Forty Thieves ---- */
{
  Rules.setSuitMap([0, 1, 2, 3, 0, 1, 2, 3]);
  const s = {
    found: [[id(0, 1)], [], [], [], [], [], [], []],
    tab: [[id(0, 9)], [id(0, 8)], [], [], [], [], [], [], [], []],
    stock: [],
    waste: [id(1, 1)]
  };
  ok(Rules.ftFoundSlot(s, id(0, 2)) === 0, 'ft: 2S goes to first spade foundation');
  ok(Rules.ftFoundSlot(s, id(1, 1)) === 1, 'ft: AH opens second foundation');
  ok(Rules.ftCanTab(s, id(0, 8), 0), 'ft: 8S fits on 9S');
  ok(!Rules.ftCanTab(s, id(1, 8), 0), 'ft: 8H does not fit on 9S');
  ok(Rules.ftCanTab(s, id(2, 3), 2), 'ft: any card fits empty Forty Thieves column');
  ok(Rules.ftMoves(s).some(m => m.loc.pile === 'waste' && m.tgt.pile === 'found'), 'ft: ftMoves suggests waste Ace to foundation');
  const autoTab = Array.from({ length: 10 }, () => []);
  const autoFound = Array.from({ length: 8 }, () => []);
  for (let d = 0; d < 2; d++) {
    for (let su = 0; su < 4; su++) {
      for (let r = 13; r >= 1; r--) autoTab[d * 4 + su].push(d * 52 + su * 13 + r - 1);
    }
  }
  ok(Rules.ftCanAuto({ stock: [], waste: [], tab: autoTab, found: autoFound }), 'ft: ordered 104-card tableau can auto-finish');
}

/* ---- Scorpion ---- */
{
  const up = allUp(52);
  const col = [];
  for (let r = 13; r >= 1; r--) col.push(id(0, r));
  up[id(1, 5)] = false;
  const st = { tab: [[id(1, 5)].concat(col), [id(2, 9)], [], [], [], [], []], up, done: [], score: 0 };
  ok(Rules.scCanTab(st, id(2, 8), 1), 'sc: 8C fits on 9C');
  ok(!Rules.scCanTab(st, id(1, 8), 1), 'sc: 8H does not fit on 9C');
  ok(Rules.scCanTab(st, id(3, 13), 2) && !Rules.scCanTab(st, id(3, 12), 2), 'sc: only King fills empty column');
  ok(Rules.scCollect(st).length === 13 && st.done.length === 1, 'sc: K..A same-suit run collected');
  ok(st.up[id(1, 5)] === true && st.score === 105, 'sc: collecting scores 100 and flips exposed card for +5');
  const mv = { tab: [[id(1, 2), id(0, 13)], [], [id(2, 5)], [], [], [], []], up: allUp(52) };
  mv.up[id(1, 2)] = false;
  ok(Rules.scMoves(mv).some(m => m.t === 0 && m.t2 === 1 && m.pr === 1), 'sc: moving King to empty column to reveal scores priority 1');
}

/* ---- Spider collect / runs ---- */
{
  Rules.setSuitMap(Rules.spiderMap(1));
  const tab = [[], [], [], [], [], [], [], [], [], []], up = allUp(104), col = [];
  for (let r = 13; r >= 1; r--) col.push(r - 1);
  tab[0] = [50].concat(col); up[50] = false;
  const st = { tab, up, done: [], score: 500 };
  ok(Rules.spiderCollect(st).length === 13 && st.done.length === 1, 'spider: full K..A run is collected');
  ok(st.score === 600, 'spider: collecting scores 100');
  ok(st.up[50] === true, 'spider: card exposed by collection is flipped');
  tab[1] = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  ok(Rules.spiderCollect(st).length === 0, 'spider: incomplete run not collected');
  ok(Rules.spiderRun({ tab: [[3, 2, 1]], up: allUp(104) }, 0, 0), 'spider: same-suit descending run');
  Rules.setSuitMap(Rules.spiderMap(4));
  ok(!Rules.spiderRun({ tab: [[id(0, 3), id(1, 2)]], up: allUp(104) }, 0, 0), 'spider: mixed suits are not a movable run (4 suits)');
  Rules.setSuitMap([0, 1, 2, 3, 0, 1, 2, 3]);
}

/* ---- Black Hole / Russian / Eight Off / Bisley / Castle / La Belle Lucie / Aces Up / Monte Carlo ---- */
{
  const fans = Array.from({ length: 17 }, () => []);
  fans[0] = [id(1, 13)]; fans[1] = [id(2, 2)]; fans[2] = [id(3, 5)];
  const bh = { hole: [id(0, 1)], fans };
  ok(Rules.bhFits(bh, id(1, 13)) && Rules.bhFits(bh, id(2, 2)) && !Rules.bhFits(bh, id(3, 5)), 'bh: wraps A<->K and accepts +/-1');
  ok(Rules.bhMoves(bh).join(',') === '0,1', 'bh: bhMoves returns playable fan indices');
}
{
  const rs = { tab: [[id(0, 9)], []], up: allUp(52) };
  ok(Rules.rsCanTab(rs, id(0, 8), 0) && !Rules.rsCanTab(rs, id(1, 8), 0), 'rs: same-suit descending only');
  ok(Rules.rsCanTab(rs, id(2, 13), 1) && !Rules.rsCanTab(rs, id(2, 12), 1), 'rs: only King fills empty column');
}
{
  const eo = { cells: [-1, -1, -1, -1, -1, -1, -1, -1], found: [[], [], [], []], tab: [[id(0, 9)], [id(0, 8)], [], [], [], [], [], []] };
  ok(Rules.eoTabFits(eo, id(0, 8), 1, 0) && !Rules.eoTabFits(eo, id(1, 8), 1, 0), 'eo: same-suit descending');
  ok(Rules.eoTabFits(eo, id(1, 13), 1, 2) && !Rules.eoTabFits(eo, id(1, 12), 1, 2), 'eo: only King fills empty column');
  const eoAuto = { cells: [-1, -1, -1, -1, -1, -1, -1, -1], found: [[], [], [], []], tab: [[], [], [], [], [], [], [], []] };
  for (let s = 0; s < 4; s++) for (let r = 13; r >= 1; r--) eoAuto.tab[s].push(id(s, r));
  ok(Rules.eoCanAuto(eoAuto), 'eo: ordered stacks can auto-finish');
  ok(Rules.eoMoves(eo).some(m => m.tgt.pile === 'tab' && m.tgt.idx === 0), 'eo: eoMoves finds legal moves');
}
{
  const bis = {
    foundUp: [[id(0, 1)], [id(1, 1)], [id(2, 1)], [id(3, 1)]],
    foundDown: [[], [], [], []],
    tab: Array.from({ length: 13 }, () => [])
  };
  bis.tab[0] = [id(0, 2)]; bis.tab[1] = [id(0, 13)]; bis.tab[2] = [id(0, 3)];
  ok(Rules.bisCanUp(bis, id(0, 2), 0), 'bis: 2S builds up on AS');
  ok(Rules.bisCanDown(bis, id(0, 13), 0), 'bis: KS starts down foundation');
  ok(Rules.bisCanTab(bis, id(0, 2), 2), 'bis: same-suit +/-1 fits on tableau');
  ok(!Rules.bisCanTab(bis, id(0, 2), 3), 'bis: cannot move into empty Bisley column');
  ok(Rules.bisMoves(bis).length > 0, 'bis: bisMoves finds foundation and tableau moves');
}
{
  const cas = { found: [[], [], [], []], tab: [[id(0, 7)], [id(1, 6)], [], [], [], [], [], []] };
  ok(Rules.casCanTab(cas, id(1, 6), 0) && Rules.casCanTab(cas, id(0, 6), 0), 'cas: any-suit descending fits');
  ok(Rules.casCanTab(cas, id(2, 4), 2), 'cas: any card fits empty Beleaguered Castle column');
  ok(Rules.casMoves(cas).some(m => m.tgt.pile === 'tab' && m.tgt.idx === 0), 'cas: casMoves finds moves');
}
{
  const belle = { found: [[], [], [], []], fans: Array.from({ length: 18 }, () => []) };
  belle.fans[0] = [id(0, 9)]; belle.fans[1] = [id(0, 8)];
  ok(Rules.belleCanTab(belle, id(0, 8), 0), 'belle: same-suit descending fits');
  ok(!Rules.belleCanTab(belle, id(1, 8), 0), 'belle: different suit does not fit');
  ok(!Rules.belleCanTab(belle, id(0, 13), 2), 'belle: empty fan cannot be filled');
  ok(Rules.belleMoves(belle).some(m => m.f === 1 && m.tgt.idx === 0), 'belle: belleMoves finds fan move');
}
{
  ok(Rules.auRank(id(0, 1)) === 14 && Rules.auRank(id(0, 13)) === 13, 'au: Ace outranks King');
  const au = { tab: [[id(0, 5)], [id(0, 1)], [id(1, 10)], []] };
  ok(Rules.auCanDiscard(au, 0) && !Rules.auCanDiscard(au, 1) && !Rules.auCanDiscard(au, 2), 'au: discards only lower card of same suit');
}
{
  ok(Rules.mcAdjacent(0, 1) && Rules.mcAdjacent(0, 6) && !Rules.mcAdjacent(0, 2), 'mc: 5x5 8-neighborhood adjacency');
  const grid = Array(25).fill(-1);
  grid[1] = id(0, 7); grid[6] = id(1, 7);
  ok(Rules.mcPairs({ grid }).length === 1, 'mc: finds adjacent pair of same rank');
  ok(Rules.mcCanCompact({ grid }), 'mc: detects leading gap before card');
  const packed = Array(25).fill(-1); packed[0] = id(0, 7); packed[1] = id(1, 7);
  ok(!Rules.mcCanCompact({ grid: packed }), 'mc: packed grid has no gaps to compact');
}

/* ---- Saved-state validation for all 20 games ---- */
const SPEC = {
  klondike: { cards: 52, fields: { stock: 'pile', waste: 'pile', found: 'piles:4', tab: 'piles:7' } },
  tri: { cards: 52, fields: { t: 'pile?:28', stock: 'pile', waste: 'pile' } },
  spider: { cards: 104, fields: { tab: 'piles:10', stock: 'pile', done: 'runs:13' } },
  golf: { cards: 52, fields: { tab: 'piles:7', stock: 'pile', waste: 'pile' } },
  free: { cards: 52, fields: { cells: 'pile?:4', found: 'piles:4', tab: 'piles:8', stock: 'pile' } },
  yukon: { cards: 52, fields: { stock: 'pile', waste: 'pile', found: 'piles:4', tab: 'piles:7' } },
  pyramid: { cards: 52, fields: { p: 'pile?:28', stock: 'pile', waste: 'pile', removed: 'pile' } },
  bakers: { cards: 52, fields: { cells: 'pile?:4', found: 'piles:4', tab: 'piles:8', stock: 'pile' } },
  canfield: { cards: 52, fields: { stock: 'pile', waste: 'pile', found: 'piles:4', reserve: 'pile', tab: 'piles:4' } },
  forty: { cards: 104, fields: { stock: 'pile', waste: 'pile', found: 'piles:8', tab: 'piles:10' } },
  scorpion: { cards: 52, fields: { stock: 'pile', tab: 'piles:7', done: 'runs:13' } },
  blackhole: { cards: 52, fields: { fans: 'piles:17', hole: 'pile' } },
  russian: { cards: 52, fields: { stock: 'pile', waste: 'pile', found: 'piles:4', tab: 'piles:7' } },
  eightoff: { cards: 52, fields: { cells: 'pile?:8', found: 'piles:4', tab: 'piles:8' } },
  seahaven: { cards: 52, fields: { cells: 'pile?:4', found: 'piles:4', tab: 'piles:10' } },
  bisley: { cards: 52, fields: { foundUp: 'piles:4', foundDown: 'piles:4', tab: 'piles:13' } },
  castle: { cards: 52, fields: { found: 'piles:4', tab: 'piles:8' } },
  belle: { cards: 52, fields: { found: 'piles:4', fans: 'piles:18' } },
  acesup: { cards: 52, fields: { stock: 'pile', discard: 'pile', tab: 'piles:4' } },
  montecarlo: { cards: 52, fields: { grid: 'pile?:25', stock: 'pile', removed: 'pile' } }
};
const V = (m, d) => Rules.validateState(SPEC[m], d);
function deal(n) { const d = []; for (let i = 0; i < n; i++) d.push(i); return d; }

{
  const d = deal(52), g = { stock: d.slice(28), waste: [], found: [[], [], [], []], tab: [[], [], [], [], [], [], []], up: Array(52).fill(false), score: 0, moves: 0 };
  let k = 0; for (let c = 0; c < 7; c++) for (let r = 0; r <= c; r++) g.tab[c].push(d[k++]);
  ok(V('klondike', g) === null, 'validate: good klondike state');
  const dup = JSON.parse(JSON.stringify(g)); dup.stock[0] = dup.tab[0][0];
  ok(V('klondike', dup) !== null, 'validate: duplicate card rejected');
  const missing = JSON.parse(JSON.stringify(g)); missing.stock.pop();
  ok(V('klondike', missing) !== null, 'validate: missing card rejected');
  const oob = JSON.parse(JSON.stringify(g)); oob.stock[0] = 99;
  ok(V('klondike', oob) !== null, 'validate: out-of-range card rejected');
  const nan = JSON.parse(JSON.stringify(g)); nan.moves = 'x';
  ok(V('klondike', nan) !== null, 'validate: bad moves rejected');
  ok(V('klondike', null) !== null && V('nope', g) !== null, 'validate: null state and missing spec rejected');
  const wrongShape = JSON.parse(JSON.stringify(g)); wrongShape.tab.pop();
  ok(V('klondike', wrongShape) !== null, 'validate: wrong column count rejected');
  ok(V('free', g) !== null && V('pyramid', g) !== null, 'validate: klondike state is not a freecell or pyramid state');
}
{
  const d = deal(104), g = { tab: [[], [], [], [], [], [], [], [], [], []], stock: [], done: [], up: Array(104).fill(false), score: 500, moves: 0 };
  let k = 0; for (let c = 0; c < 10; c++) for (let r = 0; r < 5; r++) g.tab[c].push(d[k++]); g.stock = d.slice(k);
  ok(V('spider', g) === null, 'validate: good spider state (104 cards)');
  g.up = Array(52).fill(false); ok(V('spider', g) !== null, 'validate: short up table rejected');
}
{
  const d = deal(104), tab = Array.from({ length: 10 }, () => []);
  let k = 0; for (let c = 0; c < 10; c++) for (let r = 0; r < 4; r++) tab[c].push(d[k++]);
  const g = { stock: d.slice(k), waste: [], found: Array.from({ length: 8 }, () => []), tab, up: allUp(104), score: 0, moves: 0 };
  ok(V('forty', g) === null, 'validate: good forty thieves state (104 cards)');
}
{
  const p = deal(52), g = { t: p.slice(0, 28), stock: p.slice(28), waste: [], up: Array(52).fill(false), score: 0, moves: 0 };
  ok(V('tri', g) === null, 'validate: good tri state');
  g.t[3] = -1; ok(V('tri', g) !== null, 'validate: tri hole without its card elsewhere rejected');
}
{
  const d = deal(52);
  ok(V('blackhole', { fans: Array.from({ length: 17 }, (_, i) => d.slice(i * 3, i * 3 + 3)), hole: [d[51]], up: allUp(52), score: 0, moves: 0 }) === null, 'validate: good blackhole state');
  ok(V('montecarlo', { grid: d.slice(0, 25), stock: d.slice(25), removed: [], up: allUp(52), score: 0, moves: 0 }) === null, 'validate: good montecarlo state');
  ok(V('acesup', { stock: d.slice(4), discard: [], tab: [[d[0]], [d[1]], [d[2]], [d[3]]], up: allUp(52), score: 0, moves: 0 }) === null, 'validate: good acesup state');
  ok(V('bisley', { foundUp: [[d[0]], [d[1]], [d[2]], [d[3]]], foundDown: [[], [], [], []], tab: Array.from({ length: 13 }, (_, i) => i < 12 ? d.slice(4 + i * 4, 8 + i * 4) : []), up: allUp(52), score: 0, moves: 0 }) === null, 'validate: good bisley state');
}

/* a malformed spec is reported, not trusted */
ok(Rules.validateState({ cards: 52, fields: { x: 'bogus' } }, { x: [] }) !== null, 'validate: malformed spec field is rejected');
ok(Rules.validateState({ cards: 4, fields: { a: 'pile', b: 'pile' } }, { a: [0, 1], b: [2, 3], up: [0, 0, 0, 0], score: 0, moves: 0 }) === null, 'validate: custom card counts work');
ok(Rules.validateState({ cards: 4, fields: { a: 'runs:2' } }, { a: [[0, 1], [2, 3]], up: [0, 0, 0, 0], score: 0, moves: 0 }) === null, 'validate: runs:N accepts any number of fixed-size runs');
ok(Rules.validateState({ cards: 4, fields: { a: 'runs:2' } }, { a: [[0, 1], [2]], up: [0, 0, 0, 0], score: 0, moves: 0 }) !== null, 'validate: runs:N rejects a short run');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
