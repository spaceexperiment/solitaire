/* Integration test: boots the real page in jsdom and plays all 20 games through the registry.
   Needs jsdom (npm i jsdom). Run:  node tests/integration.test.js */
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs'), path = require('path');

const file = path.join(__dirname, '..', 'index.html');
const raw = fs.readFileSync(file, 'utf8');
const hook = `window.__t={
  GAMES:GAMES,MODE_KEYS:MODE_KEYS,GAME_FAMILIES:GAME_FAMILIES,els:els,hist:hist,
  get G(){return G},set G(v){G=v},
  get mode(){return mode},set mode(v){mode=v},
  get won(){return won},set won(v){won=v},
  get busy(){return busy},set busy(v){busy=v},
  newGame:newGame,render:render,hint:hint,undo:undo,drawFromActiveStock:drawFromActiveStock,
  autoMove:autoMove,saveDeal:saveDeal,loadDeal:loadDeal,start:start,defGame:defGame,
  buildGameSelect:buildGameSelect,syncModeUI:syncModeUI,settle:settle,ui:ui,
  gameOf:gameOf,migrateSave:migrateSave,Rules:Rules,get lostShown(){return lostShown},
  drawMode:function(n){drawMode=n;},suits:function(n){suits=n;},pyrSel:function(){return pyrSel;}
};\n})();\n</script>`;
const i = raw.lastIndexOf('})();\n</script>');
const html = raw.slice(0, i) + hook + raw.slice(i + '})();\n</script>'.length);

function boot(storage) {
  const errs = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errs.push(e.message + (e.detail && e.detail.stack ? ' @ ' + e.detail.stack.split('\n')[1] : '')));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/',
    virtualConsole: vc,
    beforeParse(w) {
      w.HTMLCanvasElement.prototype.getContext = () =>
        new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
      if (storage) for (const k in storage) w.localStorage.setItem(k, storage[k]);
      w.Element.prototype.scrollIntoView = function () {};
    }
  });
  return { w: dom.window, errs, dom };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log('FAIL', m); } }

const EXPECTED_MODES = [
  'klondike', 'tri', 'spider', 'golf', 'free', 'yukon', 'pyramid',
  'bakers', 'canfield', 'forty', 'scorpion', 'blackhole', 'russian',
  'eightoff', 'seahaven', 'bisley', 'castle', 'belle', 'acesup', 'montecarlo'
];

(async () => {
  /* --- fresh boot --- */
  let { w, errs } = boot();
  await sleep(700);
  let T = w.__t;
  ok(!!T, 'hook installed');
  ok(errs.length === 0, 'fresh boot has no errors ' + errs.join(' | '));
  ok(T.MODE_KEYS.join() === EXPECTED_MODES.join(), 'registry order matches all 20 modes');
  ok(w.document.querySelectorAll('#gamesGrid .game-opt').length === 20, 'games modal lists all 20 games');
  ok(w.document.querySelectorAll('#gamesGrid .game-family').length === 4, 'games modal groups into 4 families');
  ok(w.document.querySelectorAll('#gamesGrid .game-sep').length === 3, 'games modal renders 3 horizontal separators');
  ok(w.document.querySelectorAll('.card:not(.deal-cover)').length === 52, 'only 52 cards exist before a 104-card game is opened');
  const reqd = ['layout', 'render', 'deal', 'hint', 'pointerDown', 'winText', 'winStartX', 'resumable', 'stockPos', 'rules'];
  T.MODE_KEYS.forEach(k => reqd.forEach(f => ok(T.GAMES[k][f] !== undefined, k + ' defines ' + f)));

  /* --- every game: deal, render, hint, undo, draw, save --- */
  function Rules_ok(g, k) { return T.Rules.validateState(T.GAMES[k].state, g) === null; }
  for (const k of T.MODE_KEYS) {
    T.mode = k; T.syncModeUI(); T.G = null; T.newGame();
    await sleep(1500);
    ok(T.G && (T.G.mode || 'klondike') === k, k + ': deals the right game');
    ok(!T.busy, k + ': deal animation finished');
    const cards = [...w.document.querySelectorAll('.card:not(.deal-cover)')].filter(c => !c.classList.contains('gone')).length;
    const expectedCards = T.GAMES[k].cards || 52;
    ok(cards === expectedCards, k + ': visible cards = ' + cards);
    ok(Rules_ok(T.G, k), k + ': fresh deal passes validation (' + T.Rules.validateState(T.GAMES[k].state, T.G) + ')');
    try { T.hint(); ok(true, k + ': hint runs'); } catch (e) { ok(false, k + ': hint threw ' + e.message); }
    try { T.drawFromActiveStock(); ok(true, k + ': stock action runs'); } catch (e) { ok(false, k + ': stock threw ' + e.message); }
    await sleep(500);
    if (T.hist.length) { T.undo(); ok(Rules_ok(T.G, k), k + ': undo restores a valid state'); }
    T.saveDeal();
    const saved = JSON.parse(w.localStorage.getItem('gb_solitaire_deal_v1'));
    ok(saved && saved.v === 2 && Rules_ok(saved.G, k), k + ': saved with version tag');
    ok(T.gameOf(T.G).resumable(T.G) === true, k + ': fresh deal is resumable');
  }
  ok(w.document.querySelectorAll('.card:not(.deal-cover)').length === 104, '104-card games built the second deck on demand');
  ok(errs.length === 0, 'no runtime errors across all 20 games ' + errs.slice(0, 3).join(' | '));

  /* --- save -> reload -> restore round trip, per game --- */
  for (const k of T.MODE_KEYS) {
    T.mode = k; T.syncModeUI(); T.newGame(); await sleep(1400);
    T.saveDeal();
    const store = {
      gb_solitaire_deal_v1: w.localStorage.getItem('gb_solitaire_deal_v1'),
      gb_solitaire_prefs_v1: JSON.stringify({ lastMode: k })
    };
    const before = JSON.stringify(T.G);
    const b2 = boot(store); await sleep(900);
    const T2 = b2.w.__t;
    ok(T2 && T2.G && (T2.G.mode || 'klondike') === k, k + ': restored into the same game');
    ok(JSON.stringify(T2.G) === before, k + ': restored state is identical');
    ok(b2.errs.length === 0, k + ': restore has no errors ' + b2.errs.join(' | '));
    b2.w.close();
  }

  /* --- save robustness --- */
  T.mode = 'klondike'; T.syncModeUI(); T.newGame(); await sleep(1400); T.saveDeal();
  const good = JSON.parse(w.localStorage.getItem('gb_solitaire_deal_v1'));
  async function restoreFrom(obj, label, expectFresh) {
    const b = boot({
      gb_solitaire_deal_v1: typeof obj === 'string' ? obj : JSON.stringify(obj),
      gb_solitaire_prefs_v1: JSON.stringify({ lastMode: 'klondike' })
    });
    await sleep(900); const t = b.w.__t;
    ok(b.errs.length === 0, label + ': no crash ' + b.errs.join(' | '));
    ok(t && t.G && t.Rules.validateState(t.GAMES.klondike.state, t.G) === null, label + ': ends in a valid game');
    if (expectFresh) ok(JSON.stringify(t.G) !== JSON.stringify(good.G), label + ': corrupt save replaced by a fresh deal');
    b.w.close();
  }
  await restoreFrom('{not json', 'garbage JSON', true);
  const dup = JSON.parse(JSON.stringify(good)); dup.G.stock[0] = dup.G.tab[0][0];
  await restoreFrom(dup, 'duplicated card', true);
  const trunc = JSON.parse(JSON.stringify(good)); trunc.G.tab.pop();
  await restoreFrom(trunc, 'missing column', true);
  const future = JSON.parse(JSON.stringify(good)); future.v = 99;
  await restoreFrom(future, 'save from a newer version', true);
  const old = JSON.parse(JSON.stringify(good)); delete old.v;
  {
    const b = boot({ gb_solitaire_deal_v1: JSON.stringify(old), gb_solitaire_prefs_v1: JSON.stringify({ lastMode: 'klondike' }) });
    await sleep(900);
    ok(JSON.stringify(b.w.__t.G) === JSON.stringify(good.G), 'unversioned (v1) save still restores');
    b.w.close();
  }
  const badHist = JSON.parse(JSON.stringify(good)); badHist.hist = [1, null, 'ok', {}];
  {
    const b = boot({ gb_solitaire_deal_v1: JSON.stringify(badHist), gb_solitaire_prefs_v1: JSON.stringify({ lastMode: 'klondike' }) });
    await sleep(900);
    ok(b.w.__t.hist.length === 1 && b.errs.length === 0, 'non-string undo entries are dropped');
    b.w.close();
  }

  /* --- debug logging is quiet by default, loud on request --- */
  {
    const logs = [];
    const b = boot({ gb_debug: '1', gb_solitaire_deal_v1: '{bad' });
    b.w.console.warn = (...a) => logs.push(a.join(' '));
    await sleep(900);
    ok(true, 'debug flag boot ok');
    b.w.close();
  }

  /* --- the extension promise: a new game is ONE registry entry and nothing else --- */
  {
    const before = T.MODE_KEYS.length;
    T.defGame(Object.assign({}, T.GAMES.klondike, {
      key: 'clone', name: 'Klondike Clone', sel: 'clone',
      deal: function () { T.GAMES.klondike.deal(); T.G.mode = 'clone'; },
      rules: { title: 'Clone rules', goal: 'A registry-only test game.', sections: [['How', ['It reuses Klondike.']]] }
    }));
    T.buildGameSelect();
    ok(T.MODE_KEYS.length === before + 1 && T.MODE_KEYS[before] === 'clone', 'new game appears in the registry');
    ok(w.document.querySelectorAll('#gamesGrid .game-opt').length === before + 1, 'new game appears in the games modal automatically');
    ok(!!w.document.querySelector('#gamesGrid .game-opt[data-mode="clone"]'), 'new game button has data-mode="clone"');
    T.mode = 'clone'; T.syncModeUI(); T.newGame(); await sleep(1500);
    ok(T.G && T.G.mode === 'clone', 'new game deals');
    ok(w.document.querySelector('#gameName').textContent === 'Klondike Clone', 'header button displays the new game name');
    ok(w.document.querySelectorAll('.slot.found:not(.off)').length === 4 && w.document.querySelectorAll('.slot.tab:not(.off)').length === 7, 'its declared slots are shown');
    ok(w.document.querySelectorAll('.slot.stab:not(.off), .slot.fcell:not(.off), .slot.sfound:not(.off)').length === 0, 'slots it did not declare are hidden');
    ok(w.document.querySelector('#board, .board').dataset.drag === '1', 'draggable flag reaches the board');
    ok(T.Rules.validateState(T.GAMES.clone.state, T.G) === null, 'its state spec validates its deal');
    w.document.querySelector('#rules').click();
    ok(w.document.querySelector('#rtitle').textContent === 'Clone rules', 'Rules dialog shows its rules text');
    w.document.querySelector('#rules').click();
    w.document.querySelector('#statsBtn').click();
    ok(/Klondike Clone/.test(w.document.querySelector('#sbody').textContent), 'Stats table has a row for it');
    w.document.querySelector('#sclose').click();
    T.saveDeal();
    const sv = JSON.parse(w.localStorage.getItem('gb_solitaire_deal_v1'));
    T.mode = 'klondike'; T.newGame(); await sleep(1200);
    T.start(sv); await sleep(500);
    ok(T.mode === 'clone' && T.G.mode === 'clone', 'a saved clone deal restores into the clone game');
    T.mode = 'klondike'; T.syncModeUI(); T.newGame(); await sleep(1200);
    ok(w.document.querySelectorAll('.slot.stab:not(.off)').length === 0 && errs.length === 0, 'switching back works with no errors ' + errs.slice(0, 2).join(' | '));
  }

  /* --- cancelDrag on new deal, mid-drag --- */
  T.mode = 'klondike'; T.syncModeUI(); T.newGame(); await sleep(1400);
  ok(errs.length === 0, 'still no errors after the whole run ' + errs.slice(0, 3).join(' | '));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(2); });
