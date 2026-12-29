'use strict';
// 求解引擎的消息入口。正常在 Web Worker 里运行；无法创建 Worker 时由页面直接调用 handle。
const R = require('./rules');
const { Solver } = require('./solver');
const { chooseMove, hintMove } = require('./ai');

let solver = null;
function handle(msg) {
  if (msg.cmd === 'load') { solver = new Solver(R.parse(msg.me), R.parse(msg.ai)); return true; }
  if (msg.cmd === 'choose') return chooseMove(solver, msg.pos);
  if (msg.cmd === 'analyze') {
    const { win, options } = solver.analyze(msg.pos);
    return {
      win,
      hint: win ? hintMove(solver, msg.pos) : undefined,
      canBeat: options.some((o) => o.move),
      winning: options.filter((o) => o.win).map((o) => (o.move ? R.format(o.move.cards) : '')),
    };
  }
  throw new Error('未知命令 ' + msg.cmd);
}
function start(scope) {
  scope.onmessage = (e) => {
    try { scope.postMessage({ id: e.data.id, result: handle(e.data) }); }
    catch (err) { scope.postMessage({ id: e.data.id, error: String(err.message || err) }); }
  };
}
module.exports = { handle, start };
