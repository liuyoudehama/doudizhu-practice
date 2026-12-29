'use strict';
// 用独立实现的暴力版（枚举所有子集 + 单独写的牌型识别 + 无记忆搜索）对拍
const assert = require('assert');
const R = require('../src/rules');
const { Solver, play } = require('../src/solver');
const T = R.T;

// —— 独立的牌型识别 ——
function naive(c) {
  const n = c.reduce((a, b) => a + b, 0);
  const by = (k) => c.map((x, i) => (x === k ? i : -1)).filter((i) => i >= 0);
  const kinds = c.filter((x) => x > 0).length;
  const run = (a) => a.length > 0 && a[a.length - 1] - a[0] === a.length - 1 && a[a.length - 1] <= 11;
  const [s1, s2, s3, s4] = [by(1), by(2), by(3), by(4)];
  const bothJ = c[13] && c[14];
  if (n === 1) return [T.SINGLE, 1, s1[0]];
  if (n === 2) return kinds === 1 ? [T.PAIR, 1, s2[0]] : bothJ ? [T.ROCKET, 1, 13] : null;
  if (n === 3 && kinds === 1) return [T.TRIPLE, 1, s3[0]];
  if (n === 4 && kinds === 1) return [T.BOMB, 1, s4[0]];
  if (n === 4 && s3.length === 1) return [T.TRIPLE_1, 1, s3[0]];
  if (n === 5 && s3.length === 1 && s2.length === 1) return [T.TRIPLE_2, 1, s3[0]];
  if (n >= 5 && s1.length === n && run(s1)) return [T.STRAIGHT, n, s1[0]];
  if (n >= 6 && s2.length * 2 === n && run(s2)) return [T.PAIRS, n / 2, s2[0]];
  if (n >= 6 && s3.length * 3 === n && run(s3)) return [T.PLANE, n / 3, s3[0]];
  if (n === 6 && s4.length === 1 && !bothJ) return [T.QUAD_1, 1, s4[0]];
  if (n === 8 && s4.length === 1 && s2.length === 2) return [T.QUAD_2, 1, s4[0]];
  if (n === 8 && !bothJ && s3.length === 2 && run(s3)) return [T.PLANE_1, 2, s3[0]];
  if (n === 10 && s3.length === 2 && run(s3) && s2.length === 2) return [T.PLANE_2, 2, s3[0]];
  return null;
}
function subsets(h) {
  let out = [[]];
  for (const c of h) { const nx = []; for (const p of out) for (let i = 0; i <= c; i++) nx.push(p.concat(i)); out = nx; }
  return out.filter((c) => c.some((x) => x));
}
function naiveMoves(h, last) {
  const out = [];
  for (const c of subsets(h)) {
    const t = naive(c);
    if (!t) continue;
    let ok = !last;
    if (last) {
      if (last[0] === T.ROCKET) ok = false;
      else if (t[0] === T.ROCKET) ok = true;
      else if (t[0] === T.BOMB) ok = last[0] !== T.BOMB || t[2] > last[2];
      else ok = t[0] === last[0] && t[1] === last[1] && t[2] > last[2];
    }
    if (ok) out.push([c, t]);
  }
  return out;
}
function brute(me, op, last) {
  for (const [c, t] of naiveMoves(me, last)) {
    const rest = me.map((x, i) => x - c[i]);
    if (!rest.some((x) => x) || !brute(op, rest, t)) return true;
  }
  return !!last && !brute(op, me, null);
}

let seed = 12345;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor((seed / 0x80000000) * n); };
function deal(na, nb, ranks) {
  const deck = [];
  for (const r of ranks) for (let i = 0; i < R.maxCount(r); i++) deck.push(r);
  for (let i = deck.length - 1; i > 0; i--) { const j = rnd(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const mk = (a) => { const h = new Array(15).fill(0); a.forEach((r) => h[r]++); return h; };
  return [mk(deck.slice(0, na)), mk(deck.slice(na, na + nb))];
}
function someRanks(k) { const a = [...Array(15).keys()]; while (a.length > k) a.splice(rnd(a.length), 1); return a; }

// 1. 出法枚举与暴力枚举完全一致（10 张以内每组牌的牌型唯一）
const seen = new Set();
for (let i = 0; i < 6000; i++) {
  const start = rnd(8), ranks = i % 2 ? someRanks(4 + rnd(6)) : [0, 1, 2, 3, 4].map((x) => x + start).concat([13, 14]);
  const [h] = deal(Math.min(1 + rnd(10), 10), 0, ranks);
  const a = R.allMoves(h).map((m) => R.format(m.cards) + ':' + [m.type, m.len, m.rank]).sort();
  const b = naiveMoves(h, null).map(([c, t]) => R.format(c) + ':' + t).sort();
  assert.deepStrictEqual(a, b, R.format(h));
  R.allMoves(h).forEach((m) => seen.add(m.type));
}
assert.strictEqual(seen.size, 14, '应覆盖全部 14 种牌型');
console.log('✓ 出法枚举：6000 手牌与暴力枚举一致，覆盖 14 种牌型');

// 2. 胜负判断与无记忆暴力搜索一致
let wins = 0; const total = 3000;
for (let i = 0; i < total; i++) {
  const [a, b] = deal(1 + rnd(6), 1 + rnd(6), someRanks(4 + rnd(5)));
  const got = new Solver(a, b).solve({ turn: 0, hands: [a, b], last: null });
  assert.strictEqual(got, brute(a, b, null), R.format(a) + ' / ' + R.format(b));
  if (got) wins++;
}
console.log(`✓ 胜负判断：${total} 局与暴力搜索一致（其中先手必胜 ${wins} 局）`);

// 3. 中途局面（含“要压牌”）的逐步分析也一致
let checked = 0;
for (let i = 0; i < 300; i++) {
  const [a, b] = deal(3 + rnd(4), 3 + rnd(4), someRanks(4 + rnd(4)));
  const s = new Solver(a, b);
  let pos = { turn: 0, hands: [a, b], last: null };
  while (R.size(pos.hands[0]) && R.size(pos.hands[1])) {
    const an = s.analyze(pos), p = pos.turn;
    const l = pos.last && [pos.last.type, pos.last.len, pos.last.rank];
    assert.strictEqual(an.win, brute(pos.hands[p], pos.hands[1 - p], l)); checked++;
    pos = play(pos, an.options[rnd(an.options.length)].move);
  }
}
console.log(`✓ 中途局面：${checked} 个局面与暴力搜索一致`);
