'use strict';
// 用法：node tools/select.js 候选文件... [--keep=题库.json] [--ban=牌面,牌面]  把选出的题库打印到标准输出
// 按章节和难度配额，从候选里挑牌面互不相似的题
const fs = require('fs');
const R = require('../src/rules');
const { rate } = require('../src/rate');
const THEMES = require('../src/themes');

const QUOTA = { // 简单、中等、困难
  seq: [4, 3, 0], lead: [2, 4, 2], bomb: [4, 4, 0], kicker: [4, 3, 0], split: [2, 3, 3], pass: [1, 1, 2], mix: [1, 2, 5],
};
const LEVELS = ['easy', 'medium', 'hard'];
const IDEAL = { easy: 13, medium: 15, hard: 17 }; // 双方合计张数的理想值
const args = process.argv.slice(2);
const opt = (k) => (args.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
const ban = new Set((opt('ban') || '').split(',').filter(Boolean));

const pool = [];
for (const f of args.filter((a) => !a.startsWith('--'))) {
  for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (l) pool.push(JSON.parse(l));
}
const kept = opt('keep') ? JSON.parse(fs.readFileSync(opt('keep'), 'utf8')).map((p) =>
  Object.assign({ me: p.me, ai: p.ai, kept: true }, rate(R.parse(p.me), R.parse(p.ai)))) : [];

const cards = (x) => x.me.length + x.ai.length;
const diff = (a, b) => R.parse(a).reduce((s, c, r) => s + Math.abs(c - R.parse(b)[r]), 0);
const mainKey = (x) => { // 最能代表本章的关键一步
  const k = x.keys.find((s) => s.tags.includes(x.theme)) || x.keys.find((s) => s.tags.length) || x.keys[0];
  return k.play + '<' + (k.last || '');
};
// 套路：手牌的张数结构 + 关键一步的牌型。同章里套路相同的不重复选
const shape = (x) => {
  const k = x.keys.find((s) => s.tags.includes(x.theme)) || x.keys[0];
  const type = k.play ? R.classify(R.parse(k.play))[0].type : 0;
  return R.parse(x.me).filter(Boolean).sort().join('') + ':' + type;
};
function score(x) {
  if (x.kept) return 1000;
  const on = x.keys.filter((k) => (x.theme === 'mix' ? k.tags.length : k.tags.includes(x.theme))).length;
  const bombs = [x.me, x.ai].reduce((s, h) => s + R.parse(h).filter((c) => c === 4).length, 0);
  return 10 * (on / x.keys.length) // 关键步越集中在本章技巧越好
    + (x.keys[0].turn === 1 && x.keys[0].tags.length ? 3 : 0) // 第一手就考
    - 0.8 * Math.abs(cards(x) - IDEAL[x.level]) - 3 * Math.max(0, bombs - 1) - (x.firstWins - 1);
}

const chosen = [];
for (const { key } of THEMES) {
  LEVELS.forEach((level, li) => {
    const list = kept.concat(pool).filter((x) => x.theme === key && x.level === level && !ban.has(x.me + '/' + x.ai))
      .map((x) => { x.shape = shape(x); return { x, s: score(x) }; }).sort((a, b) => b.s - a.s).slice(0, 600);
    for (let n = 0; n < QUOTA[key][li]; n++) {
      let best = null, bestScore = -Infinity;
      for (const { x, s } of list) {
        if (chosen.includes(x)) continue;
        // 和已选的题比：手牌差异越大越好，同章里关键一步相同的不要
        if (chosen.some((c) => c.theme === key && (mainKey(c) === mainKey(x) || c.shape === x.shape))) continue;
        const near = Math.min(12, ...chosen.map((c) => (diff(c.me, x.me) + diff(c.ai, x.ai)) / 1.5));
        const v = s + near;
        if (v > bestScore) { bestScore = v; best = x; }
      }
      if (!best) throw new Error(`候选不够：${key} ${level}`);
      chosen.push(best);
    }
  });
}
const order = (x) => [THEMES.findIndex((t) => t.key === x.theme), LEVELS.indexOf(x.level), x.keys.length, cards(x), x.firstOptions];
chosen.sort((a, b) => { const p = order(a), q = order(b); const i = p.findIndex((v, k) => v !== q[k]); return i < 0 ? 0 : p[i] - q[i]; });

console.log('[\n' + chosen.map((x, i) => '  ' + JSON.stringify({ id: i + 1, me: x.me, ai: x.ai, level: x.level, theme: x.theme })).join(',\n') + '\n]');
let last = '';
chosen.forEach((x, i) => {
  if (x.theme !== last) console.error('== ' + (last = x.theme));
  console.error(`${i + 1} ${x.level} ${x.me} / ${x.ai}${x.kept ? '（保留）' : ''}  首步 ${x.firstWins}/${x.firstOptions}`);
  x.keys.forEach((k) => console.error(`     第${k.turn}手 ${k.hand}/${k.foe} ${k.last ? '压 ' + k.last : '任意出'} → ${k.play || '不要'}  1/${k.options} [${k.tags}]`));
});
