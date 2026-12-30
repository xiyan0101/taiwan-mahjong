/*
 * 測試版：把單機練習的每一手記下來，打完可以下載成檔案拿去復盤。
 *
 * 只有網址帶 ?record 才會啟動，一般網址完全不記錄。
 * 紀錄只留在這台裝置的瀏覽器裡，不會自動傳出去；有其他真人的牌桌也不記錄。
 * （自己架的本機伺服器可以設定 window.MJ_SAVE_TO，同時把紀錄存成檔案。）
 */
(function (MJ) {
  'use strict';
  const saveTo = window.MJ_SAVE_TO || null;
  const testing = new URLSearchParams(location.search).has('record');
  if (!saveTo && !testing) return;

  const KEY = 'mj-playlog';
  const $ = id => document.getElementById(id);
  const h = MJ.ui.h;
  const errs = [];
  const mine = {}; // 這個分頁打的場次：{ 場次編號: [每一手] }

  /* ---------- 存放 ---------- */

  const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  /** 全部紀錄。別的分頁也可能在記，所以每次都重新讀，再換上這個分頁的場次。 */
  const all = () => stored().filter(r => !mine[r.m]).concat(...Object.values(mine));
  const handsIn = rows => rows.filter(r => r.end).length;

  function add(id, row) {
    (mine[id] = mine[id] || []).push(row);
    const rows = all();
    try {
      localStorage.setItem(KEY, JSON.stringify(rows));
      if (!saveTo) tell(true, `記錄中・${handsIn(rows)} 局`);
    } catch (e) {
      errs.push(e.name);
      if (!saveTo) tell(false, '紀錄存不下了，請回首頁下載後清除');
    }
    if (saveTo) send(id);
    count();
  }

  // 存成檔案：每次送整場，漏了一次下次也會補上
  const busy = {}, again = {};
  async function send(id) {
    if (busy[id]) { again[id] = true; return; }
    busy[id] = true;
    try {
      const r = await fetch(`${saveTo}?id=${id}`, { method: 'POST', body: JSON.stringify(all().filter(x => x.m === id)) });
      if (!r.ok) throw new Error('save ' + r.status);
      tell(true, `記錄中・已存 ${(await r.json()).hands} 局`);
    } catch (e) {
      errs.push(String(e.message || e));
      tell(false, '紀錄沒有存到，請先不要繼續打');
    }
    busy[id] = false;
    if (again[id]) { again[id] = false; send(id); }
  }

  /* ---------- 畫面 ---------- */

  const badge = h('div', 'rec-badge');
  document.body.append(badge);
  function tell(ok, text) {
    badge.textContent = text;
    badge.classList.toggle('bad', !ok);
  }

  let count = () => {};
  function panel() {
    const total = h('p', 'rec-count');
    const get = h('button', 'btn small main', '下載紀錄');
    const wipe = h('button', 'btn small', '清除紀錄');
    get.type = wipe.type = 'button';
    count = () => {
      const rows = all();
      const moves = rows.filter(r => r.did).length;
      total.textContent = moves ? `已記錄 ${handsIn(rows)} 局、${moves} 手。` : '還沒有紀錄。';
      get.disabled = wipe.disabled = !moves;
      wipe.textContent = '清除紀錄';
    };
    get.addEventListener('click', () => {
      const now = new Date();
      const two = n => String(n).padStart(2, '0');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ game: 'taiwan-mahjong', v: 1, saved: now.toISOString(), log: all() })], { type: 'application/json' }));
      a.download = `mahjong-log-${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    });
    // 清掉就救不回來，所以要按兩次
    wipe.addEventListener('click', () => {
      if (wipe.textContent === '清除紀錄') { wipe.textContent = '再按一次就清除'; return; }
      for (const id in mine) delete mine[id];
      try { localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ }
      tell(true, '記錄中・0 局');
      count();
    });
    const box = h('section', 'rec-box',
      h('h2', '', '測試版：會記錄你的牌局'),
      h('p', '', '在「單機練習」打的每一手都會記在這台裝置裡，不會自動上傳。打完按「下載紀錄」，把檔案傳給分享連結給你的人，就能拿來復盤。'),
      total, h('div', 'rec-row', get, wipe));
    $('home-form').before(box);
    count();
  }

  /* ---------- 記錄 ---------- */

  const safe = fn => { try { return fn(); } catch (e) { errs.push(String(e && e.message || e)); return null; } };
  const types = ids => ids.map(MJ.typeOf).sort((a, b) => a - b);
  const sets = melds => melds.map(x => [x.k, x.t]);
  /** 要記錄的座位：玩家本人，而且另外三家都是電腦。 */
  const seatOf = t => (t.seats.filter(p => p.kind === 'human').length === 1 ? t.seats.findIndex(p => p.learn) : -1);
  const move = (a, tile) => (a.a === 'discard' ? { a: 'discard', t: MJ.typeOf(tile) } : { a: a.a, s: a.s, t: a.t });

  function before(t, s, a) {
    const g = t.game, v = t.viewFor(s), o = g.legal(s);
    if (!o) return null;
    const best = MJ.decide(v, { style: 'expert' });
    const reads = MJ.readTable(v);
    return {
      m: t.id, h: g.handNo, round: g.round, wind: g.windOf(s), dealer: s === g.dealer, left: g.left(),
      turn: g.rivers[s].length, hand: types(g.hands[s]), melds: sets(g.melds[s]),
      flowers: g.flowers[s].length, score: g.scores[s],
      opts: Object.keys(o), offer: g.phase === 'claim' ? MJ.typeOf(g.last.id) : null, chi: o.chi || null,
      drawn: g.phase === 'turn' && g.drawn !== null ? MJ.typeOf(g.drawn) : null, fresh: g.fresh,
      did: move(a, a.tile), best: move(best, best.tile),
      ms: Math.max(1, Date.now() - t.askedAt[s]),
      sh0: g.phase === 'turn' ? MJ.bestShanten(g.countOf(s), g.need(s)) : MJ.shanten(g.countOf(s), g.need(s)),
      others: [1, 2, 3].map(k => Math.round(100 * reads[(s + k) % 4].ting)),
      seenOut: MJ.visibleCounts(v)
    };
  }

  const P = MJ.Table.prototype;
  const { input, timeout, review } = P;

  P.input = function (s, step, a) {
    const g = this.game;
    const ok = g && g.phase !== 'over' && step === g.step && a && seatOf(this) === s;
    const row = ok ? safe(() => before(this, s, a)) : null;
    if (!row) return input.call(this, s, step, a);
    const apply = this.apply;
    // 動作成立之後、牌局往下走之前，補上這一手的結果
    this.apply = function (s2, a2, done) {
      delete this.apply;
      return apply.call(this, s2, a2, () => {
        safe(() => {
          const melds = this.game.melds[s];
          row.sh1 = MJ.shanten(this.game.countOf(s), MJ.SETS - melds.length);
          if (a.a === 'discard') {
            const r = MJ.readTable(this.game.viewFor((s + 1) % 4))[s];
            row.how = this.game.trail[s].filter(e => !e.call).pop().how;
            row.signs = Object.keys(r.x).filter(k => k in MJ.SIGNS);
            row.seen = [r.ting, r.big, r.fold].map(x => Math.round(100 * x));
            row.truth = MJ.truthOf(this.game.countOf(s), melds, row.sh0);
          }
          add(row.m, row);
        });
        if (done) done();
      });
    };
    try { return input.call(this, s, step, a); } finally { delete this.apply; }
  };

  P.timeout = function (s) {
    if (seatOf(this) === s) safe(() => add(this.id, { m: this.id, h: this.game.handNo, timeout: true }));
    return timeout.call(this, s);
  };

  P.review = function () {
    safe(() => {
      const g = this.game, r = g.result, s = seatOf(this);
      if (s < 0 || !r) return;
      const won = r.winners.find(w => w.seat === s);
      add(this.id, {
        m: this.id, h: g.handNo, end: r.kind, won: !!won, dealtIn: r.from === s, delta: r.delta[s],
        items: won ? won.items.map(i => i.name) : [], hand: types(g.hands[s]), melds: sets(g.melds[s]),
        bots: this.seats.map(x => (x.bot ? x.bot.style : 'me')),
        me: s, dealer: r.dealer, trails: g.trail, hands: g.hands.map(types), allMelds: g.melds.map(sets)
      });
    });
    return review.call(this);
  };

  /* ---------- 開始 ---------- */

  if (testing) panel();
  const ids = [...new Set(stored().map(r => r.m))];
  if (!saveTo) tell(true, `記錄中・${handsIn(stored())} 局`);
  else if (ids.length) ids.forEach(send);
  else fetch(`${saveTo}?state`).then(r => r.json()).then(d => tell(true, `記錄中・已存 ${d.hands} 局`), () => tell(false, '紀錄沒有存到，請先不要繼續打'));

  /** 測試版首頁已經有紀錄卡片，標籤只在牌桌上顯示。和真人同桌時不記錄，標籤也收起來。 */
  function place() {
    const s = MJ.app.session;
    const playing = document.body.dataset.screen === 'game';
    badge.hidden = playing ? !(s && s.table && seatOf(s.table) >= 0) : testing;
    count();
  }
  place();
  new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });

  MJ.record = { all, errs };
})(window.MJ);
