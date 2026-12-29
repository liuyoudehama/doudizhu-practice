'use strict';
// 1v1 明牌残局求解器：记忆化搜索，返回“当前出牌方是否必胜”。
// 玩家 0 = 你，玩家 1 = 电脑。局面：{turn, hands:[计数数组, 计数数组], last: 出法或 null}
const R = require('./rules');
const MAX_CARDS = 10;

class Solver {
  constructor(me, ai) {
    if (R.size(me) > MAX_CARDS || R.size(ai) > MAX_CARDS) throw new Error('每方最多 ' + MAX_CARDS + ' 张牌');
    // 剩余手牌用混合进制编号：每个点数一位，n 张牌最多 2^n 个编号
    this.mult = [me, ai].map((h) => {
      let m = 1;
      return h.map((c) => { const x = m; m *= c + 1; return x; });
    });
    this.full = [me, ai];
    this.keyIds = new Map(); // 要压的牌（牌型、长度、点数）→ 编号，0 表示任意出牌
    this.keys = [null];
    this.moveCache = [[], []];
    this.memo = new Map();
    this.distMemo = new Map();
  }

  handId(p, h) { let id = 0; for (let r = 0; r < R.N; r++) id += h[r] * this.mult[p][r]; return id; }

  handOf(p, id) {
    return this.full[p].map((c, r) => Math.floor(id / this.mult[p][r]) % (c + 1));
  }

  keyId(m) {
    if (!m) return 0;
    const k = m.type * 1000 + m.len * 20 + m.rank;
    let id = this.keyIds.get(k);
    if (id === undefined) {
      id = this.keys.length;
      this.keys.push({ type: m.type, len: m.len, rank: m.rank });
      this.keyIds.set(k, id);
    }
    return id;
  }

  // 某手牌的全部出法，出牌多的排在前面
  movesOf(p, id) {
    let list = this.moveCache[p][id];
    if (!list) {
      list = R.allMoves(this.handOf(p, id));
      for (const m of list) { m.key = this.keyId(m); m.next = id - this.handId(p, m.cards); }
      list.sort((a, b) => b.size - a.size);
      this.moveCache[p][id] = list;
    }
    return list;
  }

  code(p, hp, ho, k) {
    const a = p === 0 ? hp : ho, b = p === 0 ? ho : hp;
    return (p << 28) | (k << 20) | (a << 10) | b;
  }

  // 出牌方 p 持有 hp、对手持有 ho、要压编号 k 的牌时，p 是否必胜
  win(p, hp, ho, k) {
    const code = this.code(p, hp, ho, k);
    const hit = this.memo.get(code);
    if (hit !== undefined) return hit;
    const list = this.movesOf(p, hp), last = this.keys[k];
    let res = false;
    for (let i = 0; i < list.length && !res; i++) {
      if (list[i].next === 0 && R.beats(list[i], last)) res = true;
    }
    for (let i = 0; i < list.length && !res; i++) {
      if (R.beats(list[i], last) && !this.win(1 - p, ho, list[i].next, list[i].key)) res = true;
    }
    if (!res && k !== 0 && !this.win(1 - p, ho, hp, 0)) res = true;
    this.memo.set(code, res);
    return res;
  }

  // 到分出胜负还有几手：必胜方走最快，必败方拖最久
  dist(p, hp, ho, k) {
    if (hp === 0 || ho === 0) return 0;
    const code = this.code(p, hp, ho, k);
    const hit = this.distMemo.get(code);
    if (hit !== undefined) return hit;
    const w = this.win(p, hp, ho, k), last = this.keys[k];
    let best = w ? Infinity : 0;
    const visit = (nextHp, nextK) => {
      if (w && nextHp !== 0 && this.win(1 - p, ho, nextHp, nextK)) return;
      const d = 1 + this.dist(1 - p, ho, nextHp, nextK);
      best = w ? Math.min(best, d) : Math.max(best, d);
    };
    for (const m of this.movesOf(p, hp)) if (R.beats(m, last)) visit(m.next, m.key);
    if (k !== 0) visit(hp, 0);
    this.distMemo.set(code, best);
    return best;
  }

  ids(pos) {
    const p = pos.turn;
    return [p, this.handId(p, pos.hands[p]), this.handId(1 - p, pos.hands[1 - p]), this.keyId(pos.last)];
  }

  solve(pos) { return this.win(...this.ids(pos)); }

  // 每种合法出法是赢是输。move 为 null 表示“不要”
  analyze(pos) {
    const [p, hp, ho, k] = this.ids(pos);
    const options = this.movesOf(p, hp).filter((m) => R.beats(m, pos.last)).map((m) => ({
      move: m, win: m.next === 0 || !this.win(1 - p, ho, m.next, m.key),
    }));
    if (k !== 0) options.push({ move: null, win: !this.win(1 - p, ho, hp, 0) });
    return { win: options.some((o) => o.win), options };
  }

  distance(pos) { return this.dist(...this.ids(pos)); }
}

function play(pos, move) {
  const p = pos.turn, hands = pos.hands.slice();
  if (move) hands[p] = R.subtract(hands[p], move.cards);
  return { turn: 1 - p, hands, last: move };
}

module.exports = { Solver, play, MAX_CARDS };
