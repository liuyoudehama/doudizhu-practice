'use strict';
const R = require('./rules');

function makeRng(seed) { // mulberry32，可复现
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 发一手 n 张的牌：按概率塞入顺子、连对、三张、炸弹、对子等结构，其余补单张
function dealHand(deck, n, rng) {
  const h = new Array(R.N).fill(0);
  const int = (k) => Math.floor(rng() * k);
  const chunk = () => {
    const x = rng(), body = (s, l, p) => { const c = new Array(R.N).fill(0); for (let r = s; r < s + l; r++) c[r] = p; return c; };
    if (x < 0.12) { const l = 5 + int(2); return body(int(13 - l), l, 1); }
    if (x < 0.17) return body(int(10), 3, 2);
    if (x < 0.22) return body(int(11), 2, 3);
    if (x < 0.36) return body(int(13), 1, 3);
    if (x < 0.42) return body(int(13), 1, 4);
    if (x < 0.65) return body(int(13), 1, 2);
    return body(int(15), 1, 1);
  };
  let left = n;
  while (left > 0) {
    const c = chunk(), s = R.size(c);
    if (s > left || !R.contains(deck, c)) continue;
    for (let r = 0; r < R.N; r++) { h[r] += c[r]; deck[r] -= c[r]; }
    left -= s;
  }
  return h;
}

function randomDeal(rng) {
  const deck = new Array(R.N).fill(0).map((_, r) => R.maxCount(r));
  const n = () => 5 + Math.floor(rng() * 6);
  return [dealHand(deck, n(), rng), dealHand(deck, n(), rng)];
}

module.exports = { makeRng, randomDeal };
