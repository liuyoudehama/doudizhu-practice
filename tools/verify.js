'use strict';
// 用法：node tools/verify.js <先手的牌> <后手的牌>   例：node tools/verify.js 445TTK 67899X
// 不带参数时验证整个题库
const R = require('../src/rules');
const { Solver } = require('../src/solver');
function check(a, b) {
  const me = R.parse(a), ai = R.parse(b);
  if (!R.validDeal(me, ai)) throw new Error('两手牌合起来超出一副牌');
  return new Solver(me, ai).analyze({ turn: 0, hands: [me, ai], last: null });
}
const show = (m) => `${R.TYPE_NAMES[m.type]} ${R.format(m.cards)}`;
const [a, b] = process.argv.slice(2);
if (a && b) {
  const r = check(a, b), w = r.options.filter((o) => o.win);
  console.log(r.win ? `先手必胜，${r.options.length} 种首步中有 ${w.length} 种能赢：` : '先手必败');
  w.forEach((o) => console.log('  ' + show(o.move)));
} else {
  // 重新评估每一题，并核对题库里写的难度和技巧
  const { rate } = require('../src/rate');
  const list = require('../data/puzzles.json');
  const errors = [];
  if (new Set(list.map((p) => p.id)).size !== list.length) errors.push('编号重复');
  if (new Set(list.map((p) => p.me + '/' + p.ai)).size !== list.length) errors.push('牌面重复');
  for (const p of list) {
    const me = R.parse(p.me), ai = R.parse(p.ai), r = rate(me, ai), bad = [];
    if (!R.validDeal(me, ai)) bad.push('超出一副牌');
    if ([me, ai].some((h) => R.size(h) < 5 || R.size(h) > 10)) bad.push('张数不在 5 到 10');
    if (!r.win) bad.push('先手必败');
    if (r.firstWins > 2) bad.push('必胜首步超过 2 种');
    if (!r.trapped) bad.push('直觉打法也能赢');
    if (r.level !== p.level) bad.push(`难度应为 ${r.level}`);
    if (r.theme !== p.theme) bad.push(`技巧应为 ${r.theme}`);
    if (bad.length) errors.push(`第 ${p.id} 题：${bad.join('，')}`);
  }
  errors.forEach((e) => console.log('✗ ' + e));
  if (!errors.length) console.log(`✓ 题库 ${list.length} 题全部通过`);
  process.exit(errors.length ? 1 : 0);
}
