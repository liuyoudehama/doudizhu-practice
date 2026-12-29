'use strict';
// 把 src/ 和题库打包成单个 docs/index.html
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const wrap = (n) => `__mods[${JSON.stringify('./' + n)}]=function(module,exports,require){${read(`src/${n}.js`)}\n};\n`;
const loader = 'var __mods={},__cache={};function __require(n){if(!__cache[n]){var m=__cache[n]={exports:{}};__mods[n](m,m.exports,__require);}return __cache[n].exports;}\n';
const parts = {
  '/*STYLE*/': read('src/style.css'),
  '/*ENGINE*/': loader + ['rules', 'solver', 'ai', 'themes', 'worker'].map(wrap).join(''),
  '/*UI*/': `var PUZZLES=${JSON.stringify(JSON.parse(read('data/puzzles.json')))};\n${wrap('ui')}__require("./ui");`,
};
let html = read('src/template.html');
for (const k of Object.keys(parts)) html = html.replace(k, () => parts[k]);
fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs/index.html'), html);
console.log(`docs/index.html ${(html.length / 1024).toFixed(0)} KB`);
