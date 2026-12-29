'use strict';
// 评估一个残局：是否必胜、难度、考什么技巧
const R = require('./rules');
const { Solver, play } = require('./solver');
const { chooseMove, hintMove, intuitiveMove } = require('./ai');
const T = R.T;
const SEQ = [T.STRAIGHT, T.PAIRS, T.PLANE];
const QUAD = [T.QUAD_1, T.QUAD_2];
const WITH_KICKER = [T.TRIPLE_1, T.TRIPLE_2, T.PLANE_1, T.PLANE_2, T.QUAD_1, T.QUAD_2];

const over = (p) => !R.size(p.hands[0]) || !R.size(p.hands[1]);

// 关键一步（可选不止一种、只有一种能赢，且不是直接出完）考的技巧，对应 themes.js 的 key
function tagsOf(pos, move, options) {
  if (!move) return ['pass'];
  const hand = pos.hands[pos.turn], tags = [];
  const other = (fn) => options.some((o) => !o.win && o.move && fn(o.move));
  if (SEQ.includes(move.type) && !pos.last
    && other((m) => m.type === move.type && (m.rank !== move.rank || m.len !== move.len))) tags.push('seq');
  if (!pos.last && (move.type === T.SINGLE || move.type === T.PAIR)
    && other((m) => m.type === move.type && m.rank < move.rank)) tags.push('lead');
  if (move.type === T.BOMB || move.type === T.ROCKET) tags.push('bomb');
  if (QUAD.includes(move.type) || (WITH_KICKER.includes(move.type)
    && other((m) => m.type === move.type && m.rank === move.rank && m.len === move.len))) tags.push('kicker');
  if (move.cards.some((c, r) => c > 0 && c < hand[r])) tags.push('split');
  return tags;
}

// strict 为真时，不满足入选硬条件就尽早返回 null（批量生成用）
function rate(me, ai, strict) {
  const solver = new Solver(me, ai);
  const start = { turn: 0, hands: [me, ai], last: null };
  const first = solver.analyze(start);
  const firstWins = first.options.filter((o) => o.win).length;
  const base = { win: first.win, firstWins, firstOptions: first.options.length };
  if (strict && (!first.win || firstWins > 2)) return null;
  if (!first.win) return base;

  // 直觉打法会不会输：一旦走出必胜局面，电脑就不会再放过
  let pos = start, trapped = false;
  while (!over(pos)) {
    if (pos.turn === 0 && !solver.solve(pos)) { trapped = true; break; }
    pos = play(pos, pos.turn === 0 ? intuitiveMove(pos) : chooseMove(solver, pos));
  }
  if (strict && !trapped) return null;

  // 沿必胜路线找关键一步
  const keys = [];
  let turns = 0;
  pos = start;
  while (!over(pos)) {
    let move;
    if (pos.turn === 0) {
      const { options } = solver.analyze(pos);
      move = hintMove(solver, pos);
      turns++;
      const finishing = move && move.size === R.size(pos.hands[0]); // 一手出完谁都会，不算关键
      if (!finishing && options.length > 1 && options.filter((o) => o.win).length === 1) {
        keys.push({
          turn: turns, hand: R.format(pos.hands[0]), foe: R.format(pos.hands[1]),
          last: pos.last && R.format(pos.last.cards), play: move ? R.format(move.cards) : '',
          options: options.length, tags: tagsOf(pos, move, options),
        });
      }
    } else move = chooseMove(solver, pos);
    pos = play(pos, move);
  }
  if (strict && !keys.length) return null;
  const tags = [...new Set([].concat(...keys.map((k) => k.tags)))];
  return Object.assign(base, {
    trapped, turns, keys, tags,
    level: keys.length <= 1 ? 'easy' : keys.length <= 3 ? 'medium' : 'hard',
    theme: tags.length > 1 ? 'mix' : tags[0] || null,
  });
}

module.exports = { rate };
