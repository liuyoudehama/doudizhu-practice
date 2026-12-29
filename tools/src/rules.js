'use strict';
// 牌面规则：手牌用长度 15 的计数数组表示，下标即点数大小。
// 3 4 5 6 7 8 9 T J Q K A 2 X(小王) D(大王)
const CHARS = '3456789TJQKA2XD';
const LABELS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2', '小王', '大王'];
const N = 15;
const SEQ_END = 12; // 顺子、连对、飞机最大到 A，即下标 < 12
const TWO = 12, SJ = 13, BJ = 14;

const T = {
  SINGLE: 1, PAIR: 2, TRIPLE: 3, TRIPLE_1: 4, TRIPLE_2: 5,
  STRAIGHT: 6, PAIRS: 7, PLANE: 8, PLANE_1: 9, PLANE_2: 10,
  QUAD_1: 11, QUAD_2: 12, BOMB: 13, ROCKET: 14,
};
const TYPE_NAMES = {
  1: '单张', 2: '对子', 3: '三张', 4: '三带一', 5: '三带二', 6: '顺子', 7: '连对',
  8: '飞机', 9: '飞机带单', 10: '飞机带对', 11: '四带二', 12: '四带两对', 13: '炸弹', 14: '王炸',
};

function parse(str) {
  const h = new Array(N).fill(0);
  for (const ch of String(str).toUpperCase().replace(/10/g, 'T').replace(/\s+/g, '')) {
    const r = CHARS.indexOf(ch);
    if (r < 0) throw new Error('无法识别的牌：' + ch);
    h[r]++;
    if (h[r] > maxCount(r)) throw new Error(LABELS[r] + ' 的张数超出一副牌');
  }
  return h;
}
function maxCount(r) { return r >= SJ ? 1 : 4; }
function format(h) {
  let s = '';
  for (let r = 0; r < N; r++) s += CHARS[r].repeat(h[r]);
  return s;
}
function size(h) { let n = 0; for (let r = 0; r < N; r++) n += h[r]; return n; }
function subtract(h, c) { return h.map((x, i) => x - c[i]); }
function contains(h, c) { return c.every((x, i) => x <= h[i]); }

// 两手牌合起来是否不超过一副牌
function validDeal(a, b) { return a.every((x, r) => x + b[r] <= maxCount(r)); }

// 从 pool 中选 k 张带牌（按点数去重），大小王不能同时带
function pickSingles(pool, k) {
  const out = [];
  const cur = new Array(N).fill(0);
  (function rec(r, left) {
    if (left === 0) { if (!(cur[SJ] && cur[BJ])) out.push(cur.slice()); return; }
    if (r >= N) return;
    for (let c = Math.min(pool[r], left); c >= 0; c--) { cur[r] = c; rec(r + 1, left - c); }
    cur[r] = 0;
  })(0, k);
  return out;
}
// 从 pool 中选 k 个点数不同的对子
function pickPairs(pool, k) {
  const out = [];
  const cur = new Array(N).fill(0);
  (function rec(r, left) {
    if (left === 0) { out.push(cur.slice()); return; }
    if (r > TWO) return;
    if (pool[r] >= 2) { cur[r] = 2; rec(r + 1, left - 1); cur[r] = 0; }
    rec(r + 1, left);
  })(0, k);
  return out;
}

// 枚举一手牌的所有出法。出法：{type, rank, len, size, cards}
// rank 是主体的最小点数，len 是主体长度（顺子张数、连对对数、飞机组数）
function allMoves(h) {
  const out = [];
  const add = (type, rank, len, cards) => out.push({ type, rank, len, size: size(cards), cards });
  const body = (from, len, per) => {
    const c = new Array(N).fill(0);
    for (let r = from; r < from + len; r++) c[r] = per;
    return c;
  };
  const without = (from, len) => h.map((x, r) => (r >= from && r < from + len ? 0 : x));
  const withKickers = (type, rank, len, base, kickers) => {
    for (const k of kickers) add(type, rank, len, base.map((x, i) => x + k[i]));
  };

  for (let r = 0; r < N; r++) {
    if (h[r] >= 1) add(T.SINGLE, r, 1, body(r, 1, 1));
    if (h[r] >= 2) add(T.PAIR, r, 1, body(r, 1, 2));
    if (h[r] >= 3) {
      const b = body(r, 1, 3), rest = without(r, 1);
      add(T.TRIPLE, r, 1, b);
      withKickers(T.TRIPLE_1, r, 1, b, pickSingles(rest, 1));
      withKickers(T.TRIPLE_2, r, 1, b, pickPairs(rest, 1));
    }
    if (h[r] === 4) {
      const b = body(r, 1, 4), rest = without(r, 1);
      add(T.BOMB, r, 1, b);
      withKickers(T.QUAD_1, r, 1, b, pickSingles(rest, 2));
      withKickers(T.QUAD_2, r, 1, b, pickPairs(rest, 2));
    }
  }
  const runs = (per, min, fn) => {
    for (let s = 0; s < SEQ_END; s++) {
      let e = s;
      while (e < SEQ_END && h[e] >= per) { e++; if (e - s >= min) fn(s, e - s); }
    }
  };
  runs(1, 5, (s, len) => add(T.STRAIGHT, s, len, body(s, len, 1)));
  runs(2, 3, (s, len) => add(T.PAIRS, s, len, body(s, len, 2)));
  runs(3, 2, (s, len) => {
    const b = body(s, len, 3), rest = without(s, len);
    add(T.PLANE, s, len, b);
    withKickers(T.PLANE_1, s, len, b, pickSingles(rest, len));
    withKickers(T.PLANE_2, s, len, b, pickPairs(rest, len));
  });
  if (h[SJ] && h[BJ]) {
    const c = new Array(N).fill(0); c[SJ] = c[BJ] = 1;
    add(T.ROCKET, SJ, 1, c);
  }
  return out;
}

// m 能否压过 last（last 为 null 表示任意出牌）
function beats(m, last) {
  if (!last) return true;
  if (last.type === T.ROCKET) return false;
  if (m.type === T.ROCKET) return true;
  if (m.type === T.BOMB && last.type !== T.BOMB) return true;
  return m.type === last.type && m.len === last.len && m.rank > last.rank;
}
function legalMoves(h, last) { return allMoves(h).filter((m) => beats(m, last)); }

// 把一组牌识别成牌型。10 张以内识别结果唯一；更多张时可能有多种解释。
function classify(cards) {
  const n = size(cards);
  return n ? allMoves(cards).filter((m) => m.size === n) : [];
}

module.exports = {
  CHARS, LABELS, N, T, TYPE_NAMES, parse, format, size, subtract, contains,
  validDeal, maxCount, allMoves, legalMoves, beats, classify,
};
