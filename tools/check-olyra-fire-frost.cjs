// Run with Node 18+ from a checkout. No browser or external packages required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../works/experimente/olyra/index.html'), 'utf8');

// Exercise the actual inline game logic without adding debug hooks to the page.
function section(start, end) {
  const a = html.lastIndexOf(start);
  const b = html.indexOf(end, a);
  assert(a >= 0 && b > a, 'Missing game section ' + start);
  return html.slice(a, b);
}
for (const [, js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(js);
const game = new Function([
  section('function mulberry32(seed)', '// WebKit can suspend'),
  section('function cloneFlasks(', 'function computeRowLayout('),
  section('function snapshot(board', 'function startLevel('),
  section('function mergeRecords(', 'function restoreGame('),
  'function win(state, save) { const persistSave = () => {};',
  section('function recordVictory(', 'function showVictory('),
  'return recordVictory(); }',
  'return { CLASSIC, FIRE_FROST, CELESTIAL, WILD, skyMode, weaveSky, mulberry32, createBoard, reserveBoard, isBoardSolved, replay, snapshot,',
  '  canPour, hotTop, rating, suggest, findRoute, available, decodeSave, mergeRecords, missed, win };',
].join('\n'))();

const { createBoard, replay, snapshot, rating, canPour, decodeSave } = game;
const decode = save => decodeSave(JSON.stringify(save));
const moves = b => b.route.map(({ from, to }) => [from, to]);
const solved = b => game.isBoardSolved(b.flasks, b.colorSize);
const orders = new Set();
let frost = 0;
function verify(level, board) {
  const initial = snapshot(board);
  const log = [];
  assert(board.route?.length && board.route.length <= board.parMoves);
  assert.equal(!!board.order, level >= 40);
  if (board.order) {
    orders.add(board.order.kind);
    assert(!replay(['bonus'], board));
  }
  if (level >= 50 && ((level - 50) % 4 === 0 || level % 10 === 0)) {
    assert.equal(board.order.kind, 'thaw');
    assert.equal(board.ice.filter(Boolean).length, level >= 70 ? 2 : 1);
    assert.equal(board.flasks[board.burner].length, 0);
    frost++;
  } else assert.equal(board.burner, -1);

  const route = moves(board);
  for (const [from, to] of route) {
    assert(!solved(board));
    const hint = game.suggest(board, log);
    assert.deepEqual([hint.from, hint.to], [from, to]);
    assert(game.available(board).some(m => m.from === from && m.to === to));
    assert(replay([[from, to]], board));
    log.push([from, to]);
    assert(board.flasks.every((f, i) => f.length <= board.capacities[i] && !(board.heat[i] >> f.length)));
    assert(!game.missed(board));
  }
  assert(solved(board) && !board.ice.some(Boolean) && !board.bonusUsed);
  if (board.order) assert(board.history.at(-1).earned, 'Order must unlock before victory');
  assert.equal(rating(board), 3);
  assert.deepEqual(board.flasks.flat().sort(), initial.flasks.flat().sort());
  while (board.history.length) Object.assign(board, board.history.pop());
  assert.deepEqual(snapshot(board), initial);
}

const levels = Array.from({ length: 1000 }, (_, i) => i + 1);
for (const level of levels) {
  try {
    const b = createBoard(level, game.FIRE_FROST);
    if (level % 10 === 0 || level <= 12) assert.deepEqual(createBoard(level, game.FIRE_FROST), b);
    verify(level, b);
  } catch (e) {
    console.error('Level', level);
    throw e;
  }
}
assert.deepEqual(orders, new Set(['first', 'pair', 'quick', 'empty', 'mist', 'seal', 'thaw']));
console.log(levels.length, 'levels,', frost, 'Fire & Frost, all seven orders, hints, three stars and undo OK');
for (const level of [1, 40, 46, 50, 70, 100, 573]) verify(level, game.reserveBoard(level));

// Fire, ice, color matching, cooling, undo, persistent thermal state and bonus cost.
const b = createBoard(50);
assert(!canPour(b, 6, 3) && !canPour(b, 2, 6));
assert(replay([[0, 3]], b));
assert(game.hotTop(b, 3) && !canPour(b, 3, 6));
Object.assign(b, b.history.pop());
assert(replay([[2, 3]], b));
assert(game.hotTop(b, 3) && canPour(b, 3, 6));
const heated = snapshot(b);
assert(replay([[3, 6], 'bonus'], b));
assert(!b.ice.some(Boolean) && !b.heat.some(Boolean) && b.earned && b.bonusUsed);
assert(!replay(['bonus'], b));
assert.equal(rating(b), 2);
Object.assign(b, b.history.pop());
assert.equal(rating(b), 3);
Object.assign(b, b.history.pop());
assert.deepEqual(snapshot(b), heated);
const backup = decode({ currentLevel:50, highestUnlocked:50, rules:2, actions:[[2, 3]] });
const loaded = createBoard(backup.currentLevel, backup.rules);
assert(replay(backup.actions, loaded));
assert.deepEqual(snapshot(loaded), heated);
assert(replay([[3, 6], 'bonus', ...moves(loaded).slice(2)], loaded));
assert(solved(loaded) && rating(loaded) === 2);
assert.equal(rating({ ...loaded, moves: loaded.parMoves + 1 }), 1);
assert.equal(rating({ ...loaded, moves: 500 }), 1);
assert.equal(rating({ ...loaded, moves: loaded.parMoves + 1, bonusUsed: false }), 2);
assert(!replay([[0, 1]], loaded));

const quick = createBoard(46);
assert.equal(quick.order.kind, 'quick');
assert(replay([[0, 7], [1, 3], [3, 5], [5, 3], [2, 5], [4, 5]], quick));
assert(game.missed(quick) && !replay(['bonus'], quick));
assert(!replay([[0, 999]], quick));
assert(!replay([[0, 0]], quick));
const remainder = game.findRoute(quick);
assert(remainder && replay(remainder.map(({from, to}) => [from, to]), quick));
assert(solved(quick) && !quick.earned, 'Missing the order must not block victory');

// Deviate from the prepared solution. Only show a hint with a known continuation.
const detour = createBoard(50);
const log = [[0, 3], [2, 4], [2, 3]];
assert(replay(log.slice(0, 1), detour));
const hint = game.suggest(detour, log.slice(0, 1));
assert(canPour(detour, hint.from, hint.to));
assert(replay(log.slice(1), detour));
assert(!solved(detour) && !game.available(detour).length);
assert(!game.suggest(detour, log) && !replay(['bonus'], detour));
assert.throws(() => decode({ highestUnlocked:50, rules:123, actions:[] }));

// Saves from both versions before the update, including an in-flight classic game.
const records = { highestUnlocked:80, currentLevel:50, bestStars:{1:3, 50:3}, bestMoves:{1:9, 50:12} };
const legacy = decode({ ...records, lang:'en', soundOn:false, actions:['bonus'] });
assert.equal(legacy.rules, game.CLASSIC);
const old = createBoard(50, legacy.rules);
assert(!old.order && replay(legacy.actions, old));
assert.equal(rating({ ...old, moves: old.parMoves + 1 }), 2);
assert.equal(decode(legacy).rules, game.CLASSIC);
assert.equal(decode({ ...legacy, actions:[] }).rules, game.CLASSIC);
assert.equal(decode(records).currentLevel, 80);
assert.equal(decode({ ...records, actions:[] }).rules, game.CELESTIAL);
assert.equal(legacy.soundOn, false);
assert.equal(legacy.lang, 'en');
assert.equal(game.win({ ...loaded, level:50 }, legacy), 2);
assert.deepEqual(legacy.bestMoves, records.bestMoves);
assert.deepEqual(legacy.bestStars, records.bestStars);
assert.equal(legacy.highestUnlocked, 80);
assert.equal(legacy.currentLevel, 51);
assert.equal(legacy.rules, game.CELESTIAL);
const incoming = decode({ highestUnlocked:55, bestStars:{1:1, 10:2}, bestMoves:{1:12, 10:20, 50:11} });
game.mergeRecords(incoming, legacy);
assert.deepEqual(incoming.bestStars, {1:3, 10:2, 50:3});
assert.deepEqual(incoming.bestMoves, {1:9, 10:20, 50:11});
assert.equal(incoming.highestUnlocked, 80);
console.log('Reserve boards, heat, ice, bonus, scores, legacy saves and backup merging OK');

// Current rules. The 1,000 Fire & Frost boards above remain independently
// covered even for levels which now have a new layout or sign.
const { WILD, CELESTIAL } = game;
const action = m => m.shift ? 'shift' : [m.from, m.to];
const modes = {}, skyOrders = new Set();
let changes = 0;
function celestial(level, b) {
  const shape = snapshot(b);
  const original = b.flasks.flat();
  assert.equal(b.rules, CELESTIAL);
  assert(new Set(game.available(b).map(m => m.from)).size >= 2, 'Need two opening sources');
  if (b.phase) {
    assert.equal(b.phase, 1);
    assert(b.gates.includes(1) && b.gates.includes(2));
  }
  assert.equal(original.filter(c => c === WILD).length, b.wildCount);
  if (b.cfg.type === 'eclipse') {
    assert(b.wildCount && b.phase && b.ice.filter(Boolean).length === 2);
    assert.equal(b.gates[b.burner], 0);
  }
  assert(!replay(['bonus'], b));
  const actions = [];
  for (const step of b.route) {
    const move = action(step);
    assert.deepEqual(action(game.suggest(b, actions)), move);
    const { phase, ticks, moves: count, bound } = b;
    if (!step.shift) {
      assert(game.available(b).some(m => m.from === step.from && m.to === step.to));
      for (const i of move) assert(!b.gates[i] || b.gates[i] === phase);
    } else {
      assert(phase);
      changes++;
    }
    assert(replay([move], b));
    actions.push(move);
    assert.equal(b.moves, count + 1);
    assert.equal(b.phase, phase && (step.shift || ticks === 2) ? 3 - phase : phase);
    assert.equal(b.ticks, !phase || step.shift ? 0 : (ticks + 1) % 3);
    const units = b.flasks.flat();
    assert.equal(units.length, original.length);
    assert.equal(units.filter(c => c === WILD).length, b.wildCount - b.bound);
    assert(b.bound === bound || b.bound === bound + 1);
    assert(b.flasks.every((f, i) => f.length <= b.capacities[i] && !(b.heat[i] >> f.length)));
    for (const color of new Set(units)) assert(units.filter(c => c === color).length <= b.colorSize);
    assert(!game.missed(b));
  }
  assert(b.history.at(-1).earned && !b.bonusUsed);
  assert(solved(b) && b.bound === b.wildCount && !b.ice.some(Boolean) && rating(b) === 3);
  assert(!replay(['shift'], b));
  while (b.history.length) Object.assign(b, b.history.pop());
  assert.deepEqual(snapshot(b), shape);
  return actions;
}

for (const level of levels) {
  const b = createBoard(level);
  if (!game.skyMode(level)) {
    assert(!b.phase && !b.wildCount);
    verify(level, b);
    continue;
  }
  try {
    modes[b.cfg.type] = (modes[b.cfg.type] || 0) + 1;
    skyOrders.add(b.order.kind);
    const actions = celestial(level, b);
    const cut = Math.floor(actions.length / 2);
    const partial = decode({ currentLevel:level, highestUnlocked:level, actions:actions.slice(0, cut), rules:3 });
    const resume = createBoard(level, partial.rules);
    assert.deepEqual(resume, b);
    assert(replay(partial.actions, resume) && replay(actions.slice(cut), resume));
    assert(solved(resume) && rating(resume) === 3);
  } catch (e) {
    console.error('Celestial level', level);
    throw e;
  }
}
assert.deepEqual(skyOrders, new Set(['sun', 'night', 'bind', 'pure', 'double', 'swift', 'thaw']));
assert(changes > 0);
console.log('1,000 current levels, all special orders, replay, undo, three stars OK', modes, changes, 'manual switches');
for (const n of [80, 90, 100]) {
  const reserve = game.reserveBoard(n === 100 ? 100 : 40);
  celestial(n, game.weaveSky(reserve, n, game.mulberry32(111)));
}

const day = createBoard(80);
assert(!replay([[6,0]], day));
assert(replay([[2,5], 'shift'], day));
assert.equal(day.phase, 2);
assert(!replay([[7,0]], day));
assert.equal(day.moves, 2);
assert.equal(day.ticks, 0);
assert(!replay(['shift'], createBoard(80, 2)));
const prism = createBoard(90);
assert(!replay(['shift'], prism));
assert(!canPour(prism, 0, 7)); // No fifth ruby layer.
assert(replay([[0,1]], prism) && prism.flasks[1][0] === WILD);
assert(replay([[1,6]], prism) && prism.flasks[6].at(-1) === 1 && prism.earned);
assert(replay(['bonus'], prism) && rating(prism) === 2);
assert(!replay(['bonus'], prism));
const heatedWild = game.weaveSky(game.reserveBoard(100), 100, game.mulberry32(111));
for (const move of heatedWild.route) {
  const {from, to} = move;
  if (!move.shift && heatedWild.flasks[from].at(-1) === WILD && heatedWild.ice[to])
    assert(game.hotTop(heatedWild, from));
  assert(replay([action(move)], heatedWild));
}
const fire = decode({ highestUnlocked:120, currentLevel:100, rules:2, bestStars:{50:3}, bestMoves:{50:17},
  actions:[[2,8],[8,1],[4,8],[8,9],'bonus'] });
const previous = createBoard(100, fire.rules);
assert(replay(fire.actions, previous) && previous.bonusUsed && !previous.phase);
assert.equal(previous.flasks.length, 12);
assert.equal(decode(fire).rules, game.FIRE_FROST);
assert.equal(createBoard(100).cfg.type, 'eclipse');
console.log('Manual switches, rainbow constraints, previous Fire & Frost game and reserves OK');
