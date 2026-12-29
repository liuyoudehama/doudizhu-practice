'use strict';
const R = require('./rules');
const { play } = require('./solver');
const EXACT_DISTANCE_CARDS = 16;

// 电脑出牌。必胜时走必胜步（多个时出牌最多的）；
// 必败时让对手“正确应对数 ÷ 可选应对数”最小，打平选拖得最久的。
function chooseMove(solver, pos) {
  const { win, options } = solver.analyze(pos);
  const sizeOf = (o) => (o.move ? o.move.size : 0);
  if (win) {
    return options.filter((o) => o.win).reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a)).move;
  }
  let best = [], bestRatio = Infinity;
  for (const o of options) {
    const reply = solver.analyze(play(pos, o.move)).options;
    const ratio = reply.filter((x) => x.win).length / reply.length;
    if (ratio < bestRatio - 1e-9) { best = [o]; bestRatio = ratio; } else if (Math.abs(ratio - bestRatio) < 1e-9) best.push(o);
  }
  if (best.length === 1) return best[0].move;
  // 精确计算“能拖多久”在牌多时要好几秒，此时改用出牌最少来近似
  if (R.size(pos.hands[0]) + R.size(pos.hands[1]) > EXACT_DISTANCE_CARDS) {
    return best.reduce((a, b) => (sizeOf(b) < sizeOf(a) ? b : a)).move;
  }
  let pick = best[0], far = -1;
  for (const o of best) {
    const d = solver.distance(play(pos, o.move));
    if (d > far) { far = d; pick = o; }
  }
  return pick.move;
}

// 给玩家的提示：出牌最多的必胜步；没有则返回 undefined
function hintMove(solver, pos) {
  const wins = solver.analyze(pos).options.filter((o) => o.win);
  if (!wins.length) return undefined;
  return wins.reduce((a, b) => ((b.move ? b.move.size : 0) > (a.move ? a.move.size : 0) ? b : a)).move;
}

// 直觉打法：能压就压（先不用炸弹，用最小的）；任意出牌时从最小的牌出，尽量多出
function intuitiveMove(pos) {
  const moves = R.legalMoves(pos.hands[pos.turn], pos.last);
  if (!moves.length) return null;
  const whole = moves.find((m) => m.size === R.size(pos.hands[pos.turn]));
  if (whole) return whole;
  const isBomb = (m) => m.type === R.T.BOMB || m.type === R.T.ROCKET;
  const plain = moves.filter((m) => !isBomb(m));
  const pool = plain.length ? plain : moves;
  const kickerSum = (m) => m.cards.reduce((s, c, r) => s + c * r, 0);
  if (pos.last) return pool.reduce((a, b) => (b.rank - a.rank || kickerSum(b) - kickerSum(a)) < 0 ? b : a);
  const low = pos.hands[pos.turn].findIndex((c) => c > 0);
  const withLow = pool.filter((m) => m.cards[low] > 0);
  return (withLow.length ? withLow : pool).reduce((a, b) =>
    (a.size - b.size || kickerSum(b) - kickerSum(a)) < 0 ? b : a);
}

module.exports = { chooseMove, hintMove, intuitiveMove };
