'use strict';
// 用法：node tools/gen.js [种子] [秒数] [只要某个技巧]   输出候选题，每行一个 JSON
const R = require('../src/rules');
const { makeRng, randomDeal } = require('../src/generator');
const { rate } = require('../src/rate');
const [, , seed, seconds, only] = process.argv;
const rng = makeRng(Number(seed) || 1);
const end = Date.now() + (Number(seconds) || 20) * 1000;
let tried = 0, kept = 0;
while (Date.now() < end) {
  tried++;
  const [me, ai] = randomDeal(rng);
  const r = rate(me, ai, true);
  if (!r || !r.theme || (only && r.theme !== only)) continue;
  kept++;
  console.log(JSON.stringify(Object.assign({ me: R.format(me), ai: R.format(ai) }, r)));
}
console.error(`尝试 ${tried} 局，留下 ${kept} 局`);
