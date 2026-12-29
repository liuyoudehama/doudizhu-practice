'use strict';
/* global document, window, Worker, Blob, URL, PUZZLES, __require */
const R = require('./rules');
const { play } = require('./solver');
const THEMES = require('./themes');

const LEVELS = [['easy', '简单'], ['medium', '中等'], ['hard', '困难']];
const LEVEL_NAME = Object.fromEntries(LEVELS);
const LEVEL_RANK = { easy: 0, medium: 1, hard: 2 };
const total = (p) => p.me.length + p.ai.length;
const AI_DELAY = 650;
const $ = (s) => document.querySelector(s);

// —— 本地存储（被浏览器禁用时静默降级）——
const DONE = 'done.v2'; // 题目重新编号后换了键名，旧的通关记录不再沿用
const store = {
  get(k, d) { try { const v = window.localStorage.getItem('ddz.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { window.localStorage.setItem('ddz.' + k, JSON.stringify(v)); } catch (e) { /* 忽略 */ } },
};

// —— 求解引擎 ——
const engine = (() => {
  const waiting = new Map();
  let seq = 0, worker = null;
  try {
    const src = $('#engine').textContent + ';__require("./worker").start(self);';
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id); waiting.delete(data.id);
      if (data.error) w.reject(new Error(data.error)); else w.resolve(data.result);
    };
  } catch (e) { worker = null; }
  return (msg) => {
    if (!worker) return Promise.resolve().then(() => require('./worker').handle(msg));
    return new Promise((resolve, reject) => {
      msg.id = ++seq; waiting.set(msg.id, { resolve, reject }); worker.postMessage(msg);
    });
  };
})();

// —— 牌面 ——
const SUITS = ['♠', '♥', '♣', '♦'];
function makeCards(h, taken) { // 花色只用于显示，保证双方不重复
  const out = [];
  h.forEach((n, r) => { for (let i = 0; i < n; i++) out.push({ r, s: (taken[r] + i + r) % 4, id: r + '-' + (taken[r] + i) }); });
  return out.sort((a, b) => a.r - b.r || a.s - b.s); // 同点数固定按 ♠♥♣♦ 排
}
function cardHtml(c, tag, extra) {
  const joker = c.r >= 13;
  const red = joker ? c.r === 14 : c.s % 2 === 1;
  const name = joker ? R.LABELS[c.r] : { '♠': '黑桃', '♥': '红桃', '♣': '梅花', '♦': '方块' }[SUITS[c.s]] + R.LABELS[c.r];
  const face = joker
    ? `<span class="jk">${R.LABELS[c.r]}</span>`
    : `<span class="rk">${R.LABELS[c.r]}</span><span class="st">${SUITS[c.s]}</span><span class="pip">${SUITS[c.s]}</span>`;
  return `<${tag} class="card${red ? ' red' : ''}${joker ? ' joker' : ''}" aria-label="${name}" ${extra || ''}>${face}</${tag}>`;
}
const cardsText = (counts) => counts.map((n, r) => Array(n).fill(R.LABELS[r]).join(' ')).filter(Boolean).join(' ');
const moveText = (m) => (m ? `${R.TYPE_NAMES[m.type]} ${cardsText(m.cards)}` : '不要');

// —— 对局状态 ——
let G = null;
let token = 0; // 悔棋、换题后让还没返回的计算结果作废
let showStatus = store.get('showStatus', true);

function takeCards(list, counts) {
  const need = counts.slice();
  return list.filter((c) => { if (need[c.r] > 0) { need[c.r]--; return false; } return true; });
}

async function startPuzzle(p) {
  const me = R.parse(p.me), ai = R.parse(p.ai);
  const t = ++token;
  G = {
    p, pos: { turn: 0, hands: [me, ai], last: null },
    cards: [makeCards(me, new Array(15).fill(0)), makeCards(ai, me)],
    sel: new Set(), history: [], log: [], an: null, busy: true, over: null, msg: '',
  };
  $('#library').hidden = true; $('#game').hidden = false;
  window.scrollTo(0, 0);
  render();
  await engine({ cmd: 'load', me: p.me, ai: p.ai });
  if (t === token) await playerTurn(t);
}

async function playerTurn(t) {
  G.busy = true; G.an = null; render();
  const an = await engine({ cmd: 'analyze', pos: G.pos });
  if (t !== token) return;
  G.an = an; G.busy = false;
  if (G.pos.last && !an.canBeat) G.msg = '没有能压过的牌，只能不要。';
  render();
}

async function commit(move) {
  const correct = G.an.winning.includes(move ? R.format(move.cards) : '');
  G.history.push({ pos: G.pos, cards: G.cards, logLen: G.log.length, an: G.an, move, mistake: G.an.win && !correct });
  apply(move);
  const t = token;
  if (finish()) return;
  G.busy = true; render();
  const [reply] = await Promise.all([
    engine({ cmd: 'choose', pos: G.pos }),
    new Promise((r) => setTimeout(r, AI_DELAY)),
  ]);
  if (t !== token) return;
  apply(reply);
  if (!finish()) await playerTurn(t);
}

function apply(move) {
  const p = G.pos.turn;
  G.log.push({ p, move, used: move ? G.cards[p].filter((c) => !takeCards(G.cards[p], move.cards).includes(c)) : [] });
  if (move) G.cards = G.cards.map((l, i) => (i === p ? takeCards(l, move.cards) : l));
  G.pos = play(G.pos, move);
  G.sel.clear(); G.msg = '';
}

function finish() {
  const w = G.cards.findIndex((l) => l.length === 0);
  if (w < 0) return false;
  G.over = w === 0 ? 'win' : 'lose'; G.busy = false;
  if (w === 0) { const d = store.get(DONE, {}); d[G.p.id] = true; store.set(DONE, d); }
  render();
  $('#result').scrollIntoView({ block: 'nearest' });
  return true;
}

function rewind(i) { // 回到第 i 次出牌之前
  const h = G.history[i];
  token++;
  Object.assign(G, { pos: h.pos, cards: h.cards, an: h.an, busy: false, over: null, msg: '' });
  G.log.length = h.logLen; G.history.length = i; G.sel.clear();
  if (G.pos.last && !h.an.canBeat) G.msg = '没有能压过的牌，只能不要。';
  render();
}

function selection() { // 当前选中的牌能不能出
  const counts = new Array(15).fill(0);
  G.cards[0].forEach((c) => { if (G.sel.has(c.id)) counts[c.r]++; });
  if (!G.sel.size) return { move: null, why: '' };
  const kinds = R.classify(counts);
  if (!kinds.length) return { move: null, why: '选中的牌不成牌型。' };
  const move = kinds.find((m) => R.beats(m, G.pos.last));
  if (move) return { move, why: moveText(move) };
  return { move: null, why: `${moveText(kinds[0])}，压不过电脑的${moveText(G.pos.last)}。` };
}

// —— 渲染 ——
// 首页的三种排列。每组：{name, desc, list}
const SORTS = {
  route: () => THEMES.map((t, i) => ({ name: `${i + 1}. ${t.name}`, desc: t.desc, list: PUZZLES.filter((p) => p.theme === t.key) })),
  cards: () => [[10, 14], [15, 16], [17, 20]].map(([a, b]) => ({
    name: `${a}–${b} 张`, desc: '双方合计的张数。',
    list: PUZZLES.filter((p) => total(p) >= a && total(p) <= b)
      .sort((x, y) => total(x) - total(y) || LEVEL_RANK[x.level] - LEVEL_RANK[y.level] || x.id - y.id),
  })),
  level: () => LEVELS.map(([k, name]) => ({
    name, desc: '', list: PUZZLES.filter((p) => p.level === k).sort((x, y) => total(x) - total(y) || x.id - y.id),
  })),
};
let sort = store.get('sort', 'route');
if (!SORTS[sort]) sort = 'route';
let onlyTodo = store.get('onlyTodo', false);
let libraryScroll = 0;

// 按当前排列的下一题；开了“只看未通关”就跳过已通关的
function nextPuzzle(p) {
  const all = [].concat(...SORTS[sort]().map((g) => g.list)), done = store.get(DONE, {});
  return all.slice(all.findIndex((x) => x.id === p.id) + 1).find((x) => !onlyTodo || !done[x.id]);
}

function renderLibrary() {
  token++; G = null;
  $('#game').hidden = true; $('#library').hidden = false;
  document.querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.sort === sort));
  $('#todo').checked = onlyTodo;
  const done = store.get(DONE, {});
  $('#progress').textContent = `已通关 ${PUZZLES.filter((p) => done[p.id]).length} / ${PUZZLES.length}`;
  const groups = SORTS[sort]().map((g) => Object.assign(g, {
    shown: g.list.filter((p) => !onlyTodo || !done[p.id]), got: g.list.filter((p) => done[p.id]).length,
  })).filter((g) => g.shown.length);
  $('#levels').innerHTML = groups.map((g) => `
    <section class="level">
      <header><h2>${g.name}</h2><span>${g.got} / ${g.list.length}</span></header>
      ${g.desc ? `<p>${g.desc}</p>` : ''}
      <ul>${g.shown.map((p) => `
      <li><button class="entry" data-id="${p.id}">
        <span class="no">${p.id}</span>
        <span class="hands"><span><i>电脑</i>${cardsText(R.parse(p.ai))}</span><span><i>你</i>${cardsText(R.parse(p.me))}</span></span>
        <span class="mark">${sort === 'level' ? total(p) + ' 张' : LEVEL_NAME[p.level]}${done[p.id] ? '<b>已通关</b>' : ''}</span>
      </button></li>`).join('')}</ul>
    </section>`).join('') || '<p class="empty">全部通关了。关掉“只看未通关”可以重玩。</p>';
}

function backToLibrary() { renderLibrary(); window.scrollTo(0, libraryScroll); }

function render() {
  const { p, pos, cards, log } = G;
  const mine = pos.turn === 0 && !G.busy && !G.over;
  $('#title').textContent = `第 ${p.id} 题`;
  // 技巧名会透露思路，只在学习路线里显示
  const theme = THEMES.find((t) => t.key === p.theme);
  $('#level').textContent = LEVEL_NAME[p.level] + (sort === 'route' && theme ? ' · ' + theme.name : '');

  // 手牌：同点数竖着叠成一列。高度按开局时最高的一列预留，出牌后版面不跳动
  const stacks = (el, list, tag, start) => {
    const cols = [];
    list.forEach((c) => { (cols[c.r] = cols[c.r] || []).push(c); });
    const used = cols.filter(Boolean);
    el.style.setProperty('--n', Math.max(used.length, 2));
    el.style.setProperty('--deep', Math.max(...start));
    el.innerHTML = used.map((col) => `<div class="col">${col.map((c) => cardHtml(c, tag, tag === 'button'
      ? `type="button" data-card="${c.id}" aria-pressed="${G.sel.has(c.id)}"` : 'role="img"')).join('')}</div>`).join('');
  };
  $('#aiCount').textContent = `剩 ${cards[1].length} 张`;
  $('#myCount').textContent = `剩 ${cards[0].length} 张`;
  stacks($('#aiHand'), cards[1], 'span', R.parse(p.ai));
  stacks($('#myHand'), cards[0], 'button', R.parse(p.me));

  // 桌面：最近一手
  const last = log[log.length - 1], prev = log[log.length - 2];
  const shown = last && !last.move && prev ? prev : last;
  $('#table').innerHTML = !last ? '<p class="lead">你先出牌</p>' : `
    <p>${last.move ? `${last.p ? '电脑' : '你'}出了${R.TYPE_NAMES[last.move.type]}` : `${last.p ? '电脑' : '你'}不要，${last.p ? '你' : '电脑'}任意出牌`}</p>
    <div class="row small${last.move ? '' : ' faded'}" style="--n:${Math.max(shown.used.length, 2)}">${shown.used.map((c) => cardHtml(c, 'span', 'role="img"')).join('')}</div>`;

  // 状态条
  const st = $('#status');
  let text = '正在计算', cls = '';
  if (G.over) { text = G.over === 'win' ? '你赢了' : '你输了'; cls = G.over === 'win' ? 'good' : 'bad'; }
  else if (!showStatus) text = '胜负状态已隐藏';
  else if (G.an) { text = G.an.win ? '仍然必胜' : '已不是必胜'; cls = G.an.win ? 'good' : 'bad'; }
  if (showStatus && G.busy && G.history.length && !G.over) {
    const h = G.history[G.history.length - 1], ok = h.an.win && !h.mistake;
    text = ok ? '仍然必胜' : '已不是必胜'; cls = ok ? 'good' : 'bad';
  }
  st.className = 'status ' + cls;
  $('#statusText').textContent = text;
  $('#toggle').textContent = showStatus ? '隐藏' : '显示';
  $('#toggle').hidden = !!G.over;

  const s = mine ? selection() : { move: null, why: '' };
  $('#msg').textContent = G.over ? '' : (pos.turn === 1 ? '电脑在想……' : s.why || G.msg || (mine ? (pos.last ? '选牌压过它，或者不要。' : '轮到你任意出牌。') : ''));
  $('#play').disabled = !s.move;
  $('#pass').disabled = !mine || !pos.last;
  $('#pass').classList.toggle('primary', mine && !!pos.last && !G.an.canBeat);
  $('#hint').disabled = !mine;
  $('#undo').disabled = !G.history.length;
  $('#controls').hidden = !!G.over;

  // 结果与复盘
  const res = $('#result');
  res.hidden = !G.over;
  if (G.over) {
    const i = G.history.findIndex((h) => h.mistake);
    const next = nextPuzzle(p);
    res.innerHTML = G.over === 'win'
      ? `<h2>通关</h2><p>你用 ${G.history.length} 手解开了这一题。</p><div class="btns">
          ${next ? `<button class="primary" data-act="next">下一题</button>` : `<button class="primary" data-act="back">回到题库</button>`}
          <button data-act="again">再来一次</button></div>`
      : `<h2>问题出在你的第 ${i + 1} 手</h2>
          <dl><dt>你出的</dt><dd>${moveText(G.history[i].move)}</dd><dt>应该出</dt><dd>${moveText(G.history[i].an.hint)}</dd></dl>
          <div class="btns"><button class="primary" data-act="fix" data-i="${i}">从这一手重玩</button><button data-act="again">重新开始</button></div>`;
  }

  // 出牌记录
  $('#record').hidden = !log.length;
  $('#log').innerHTML = log.map((l) => `<li class="${l.p ? 'ai' : 'me'}"><b>${l.p ? '电脑' : '你'}</b>${moveText(l.move)}</li>`).join('');
}

// —— 事件 ——
$('#levels').addEventListener('click', (e) => {
  const b = e.target.closest('[data-id]');
  if (!b) return;
  libraryScroll = window.scrollY;
  startPuzzle(PUZZLES.find((p) => p.id === +b.dataset.id));
});
$('#myHand').addEventListener('click', (e) => {
  const b = e.target.closest('[data-card]');
  if (!b || G.busy || G.over) return;
  const id = b.dataset.card;
  if (!G.sel.delete(id)) G.sel.add(id);
  G.msg = '';
  render();
  const again = document.querySelector(`[data-card="${id}"]`);
  if (again) again.focus({ preventScroll: true });
});
$('#play').addEventListener('click', () => { const s = selection(); if (s.move) commit(s.move); });
$('#pass').addEventListener('click', () => commit(null));
$('#undo').addEventListener('click', () => rewind(G.history.length - 1));
$('#hint').addEventListener('click', () => {
  G.sel.clear();
  if (G.an.win) {
    if (!G.an.hint) G.msg = '提示：这一手应该不要。';
    else {
      const left = takeCards(G.cards[0], G.an.hint.cards);
      G.cards[0].forEach((c) => { if (!left.includes(c)) G.sel.add(c.id); });
    }
  } else G.msg = `已经没有必胜的走法。请悔棋到你的第 ${G.history.findIndex((h) => h.mistake) + 1} 手。`;
  render();
});
$('#toggle').addEventListener('click', () => { showStatus = !showStatus; store.set('showStatus', showStatus); render(); });
$('#back').addEventListener('click', backToLibrary);
document.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
  sort = b.dataset.sort; store.set('sort', sort); renderLibrary();
}));
$('#todo').addEventListener('change', (e) => { onlyTodo = e.target.checked; store.set('onlyTodo', onlyTodo); renderLibrary(); });
$('#restart').addEventListener('click', () => startPuzzle(G.p));
$('#result').addEventListener('click', (e) => {
  const act = e.target.dataset.act;
  if (act === 'again') startPuzzle(G.p);
  if (act === 'back') backToLibrary();
  if (act === 'next') startPuzzle(nextPuzzle(G.p));
  if (act === 'fix') rewind(+e.target.dataset.i);
});

renderLibrary();
