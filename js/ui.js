/* 畫面：把 view 畫出來，並把玩家的操作交給 session。文字一律以純文字節點放入。 */
(function (MJ) {
  'use strict';

  const $ = id => document.getElementById(id);
  const typeOf = MJ.typeOf;
  const byType = (a, b) => typeOf(a) - typeOf(b) || a - b;
  const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');

  function h(tag, cls, ...kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k);
    return e;
  }
  function button(cls, onclick, ...kids) {
    const b = h('button', cls, ...kids);
    b.type = 'button';
    b.addEventListener('click', onclick);
    return b;
  }

  /** 內容沒變就不重畫，保留焦點與動畫。 */
  const drawnAs = new WeakMap();
  function fill(el, key, build) {
    const k = JSON.stringify(key);
    if (drawnAs.get(el) === k) return false;
    drawnAs.set(el, k);
    el.replaceChildren(...build());
    return true;
  }

  function tile(id, tag) {
    const t = typeOf(id);
    const e = MJ.tileEl('t' + t, tag, MJ.tileName(t));
    e.dataset.t = t;
    return e;
  }
  function typeTile(t) {
    return MJ.tileEl('t' + t, 'span', MJ.tileName(t));
  }

  function meldEl(m) {
    const box = h('span', 'meld');
    if (m.k === 'ankan') {
      // 自己的暗槓翻開中間兩張，別人的全部蓋著
      for (let i = 0; i < 4; i++) box.append(m.ids && (i === 1 || i === 2) ? tile(m.ids[i]) : MJ.tileEl(null));
      box.setAttribute('aria-label', '暗槓');
    } else {
      for (const id of m.ids) {
        const e = tile(id);
        if (id === m.got) e.classList.add('got');
        box.append(e);
      }
    }
    return box;
  }

  /* ---------- 狀態 ---------- */

  let session = null;
  const S = {};
  function reset() {
    Object.assign(S, { v: null, sel: null, sent: false, lastEv: null, table: null, handNo: 0,
      timerEnd: 0, timerTotal: 0, tick: 0, nextEnd: 0, resultFor: null, resultAt: 0, cueStep: -1 });
    clearTimeout(S.resultTimer);
    $('result').hidden = true;
    $('peek').hidden = true;
    $('link-note').hidden = true;
    $('callouts').replaceChildren();
    closeSay();
  }

  function show(name) {
    for (const id of ['home', 'wait', 'game']) $(id).hidden = id !== name;
    document.body.dataset.screen = name;
    if (name === 'game') fit();
  }

  /* ---------- 尺寸：牌桌用固定比例排版，再整個縮放 ---------- */

  function fit() {
    const box = $('game');
    if (box.hidden) return;
    const cs = getComputedStyle(box);
    const w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const ht = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const portrait = ht > w * 1.05;
    const [bw, bh] = portrait ? [720, 1340] : [1280, 716];
    const k = Math.min(w / bw, ht / bh);
    const st = $('stage');
    st.classList.toggle('port', portrait);
    st.style.width = Math.floor(w / k) + 'px';
    st.style.height = Math.floor(ht / k) + 'px';
    st.style.transform = `scale(${k})`;
  }

  /* ---------- 等人畫面 ---------- */

  let waitEnd = 0;
  let waitInfo = null;
  function renderWait(info) {
    waitInfo = info;
    waitEnd = info.startIn ? performance.now() + info.startIn : 0;
    show('wait');
    $('wait-title').textContent = info.title || (info.open ? '隨機配對' : '好友房');
    const list = info.players || [];
    fill($('wait-seats'), [list, info.you], () => [0, 1, 2, 3].map(i => {
      const p = list[i];
      const li = h('li', p ? 'taken' : '');
      if (p) {
        li.append(h('span', 'who-name', String(p.name)));
        const tags = [i === info.you && '你', p.host && '房主'].filter(Boolean).join('・');
        if (tags) li.append(h('span', 'tag', tags));
      } else li.append(h('span', 'empty', '空位'));
      return li;
    }));
    const isHost = !!(session && session.isHost);
    $('wait-code').hidden = !info.code || info.open;
    $('wait-code-text').textContent = info.code || '';
    $('wait-start').hidden = !(isHost && info.code);
    waitNote();
  }
  function waitNote() {
    if (!waitInfo || $('wait').hidden) return;
    const n = (waitInfo.players || []).length;
    const isHost = !!(session && session.isHost);
    let text;
    if (waitInfo.note) text = waitInfo.note;
    else if (waitEnd) {
      const s = Math.max(0, Math.ceil((waitEnd - performance.now()) / 1000));
      text = n === 4 ? `四人到齊，${s} 秒後開打` : `還差 ${4 - n} 人，${s} 秒後由電腦補位開打`;
    } else if (waitInfo.open) text = '正在等其他玩家。可以繼續等，也可以先和電腦打。';
    else text = isHost ? '把房號或連結傳給朋友。人不夠時，空位由電腦補上。' : '等房主開打。';
    if ($('wait-note').textContent !== text) $('wait-note').textContent = text;
  }

  /* ---------- 牌桌 ---------- */

  function render(v) {
    if (S.table !== v.table) { reset(); S.table = v.table; }
    if (S.handNo !== v.handNo) { S.handNo = v.handNo; S.sel = null; }
    const first = !S.v;
    S.v = v;
    S.sent = false;
    if (S.sel !== null && !v.hand.includes(S.sel)) S.sel = null;
    if ($('game').hidden) show('game');

    const now = performance.now();
    S.timerEnd = v.timer ? now + v.timer.ms : 0;
    S.timerTotal = v.timer ? v.timer.total : 0;
    S.nextEnd = v.nextIn ? now + v.nextIn : 0;

    S.reads = reading ? MJ.readTable(v, minds()) : null;
    for (let r = 1; r < 4; r++) drawOpponent(r);
    for (let r = 0; r < 4; r++) drawRiver(r);
    drawCompass();
    drawMine();
    drawActions();
    drawHint();
    drawResult();
    effects(first);
    markSame();
    clock();
  }

  const seatAt = r => (S.v.me + r) % 4;
  const relOf = s => (s - S.v.me + 4) % 4;

  function who(p, s) {
    const v = S.v;
    const style = MJ.STYLES[p.style];
    const tag = !p.online ? '斷線' : p.auto ? '託管' : p.ai ? (style ? style.name : '電腦') : '';
    const dealer = s === v.dealer ? h('span', 'dealer', v.lian ? `莊・連${v.lian}` : '莊') : null;
    return h('header', 'who',
      h('span', 'seat-wind', MJ.WINDS[p.wind]),
      h('span', 'who-name', String(p.name)),
      dealer,
      tag && h('span', 'tag', tag),
      h('span', 'score' + (p.score < 0 ? ' neg' : ''), signed(p.score)));
  }

  /* ---------- 讀牌：每家現在看起來是什麼狀態 ---------- */

  const READING = 'mj-reading';
  let reading = true;
  try { reading = localStorage.getItem(READING) !== 'off'; } catch (e) { /* 用預設值 */ }
  const minds = () => (session && session.minds) || null;

  /** 畫面上要顯示的判讀；沒開讀牌時是 null。 */
  function moodOf(s) {
    if (!S.reads) return null;
    const m = minds();
    const e = MJ.explain(S.reads[s], m && m[s]);
    return { mood: e.mood, why: e.why, hot: e.level >= 0.6 ? 2 : e.level >= 0.33 ? 1 : 0,
      ting: S.reads[s].turns < 3 ? null : Math.round(S.reads[s].ting * 100) };
  }
  function moodEl(m, lead) {
    if (!m) return null;
    return h('div', 'mood hot' + m.hot,
      h('span', 'mood-name', (lead || '') + m.mood),
      m.ting === null ? null : h('span', 'mood-pct', `聽牌 ${m.ting}%`),
      ...m.why.map(t => h('small', 'mood-why', t)));
  }

  function setReading(on) {
    reading = on;
    try { localStorage.setItem(READING, on ? 'on' : 'off'); } catch (e) { /* 忽略 */ }
    $('t-read').setAttribute('aria-pressed', String(on));
    if (!S.v) return;
    S.reads = on ? MJ.readTable(S.v, minds()) : null;
    for (let r = 1; r < 4; r++) drawOpponent(r);
    drawMine();
  }

  /** 首頁「電腦對你的了解」。 */
  function drawMemory(reader) {
    const { hands, seen, tally } = reader;
    const out = [];
    if (!hands) {
      out.push(h('p', '', '還沒有紀錄。單機練習或自己開房時，每打完一局，電腦會攤牌對答案，慢慢記住你的打牌習慣。'));
    } else {
      out.push(h('ul', '',
        h('li', '', `看過你 ${hands} 局、${seen} 張打出的牌。`),
        h('li', '', `你聽牌 ${tally.ting} 局，被看穿 ${tally.caught} 局；沒聽牌卻被誤判 ${tally.wrong} 局。`),
        h('li', '', reader.trusted('ting') ? '已經改用你自己的習慣來判讀。' : '還在觀察，目前先用一般人的習慣判讀。')));
      const list = reader.habits();
      if (list.length) {
        out.push(h('h3', '', '你和一般人不一樣的地方'), h('ul', '', ...list.map(x =>
          h('li', '', `${x.text}：${x.diff > 0 ? '你這樣做時，更可能已經聽牌' : '你這樣做時，通常還沒聽牌'}。`))));
      }
    }
    out.push(h('p', 'fine', '紀錄只存在這台裝置的瀏覽器裡，不會上傳。'));
    $('memory-body').replaceChildren(...out);
    $('forget').disabled = !hands;
  }

  function drawOpponent(r) {
    const s = seatAt(r);
    const v = S.v;
    const p = v.players[s];
    const el = $('opp-' + r);
    const mood = moodOf(s);
    el.classList.toggle('active', v.phase === 'turn' && v.turn === s);
    fill(el, [p.name, p.wind, p.score, p.count, p.hand, p.flowers, p.melds, p.online, p.auto, p.ai, v.dealer, v.lian, mood], () => {
      const hand = h('div', 'backs' + (p.hand ? ' open' : ''));
      if (p.hand) for (const id of p.hand.slice().sort(byType)) hand.append(tile(id));
      else for (let i = 0; i < p.count; i++) hand.append(MJ.tileEl(null));
      hand.setAttribute('aria-label', `手牌 ${p.count} 張`);
      return [who(p, s), moodEl(mood) || '', hand,
        h('div', 'melds', ...p.melds.map(meldEl)),
        h('div', 'flowers', ...p.flowers.map(id => tile(id)))];
    });
  }

  function drawRiver(r) {
    const s = seatAt(r);
    const v = S.v;
    const p = v.players[s];
    const el = $('river-' + r);
    const hot = v.last && v.last.seat === s && !v.last.kong ? v.last.id : null;
    const before = new Set(Array.from(el.children, x => Number(x.dataset.id)));
    fill(el, [p.river, hot], () => p.river.map(id => {
      const e = tile(id);
      e.dataset.id = id;
      if (id === hot) e.classList.add('last');
      if (!before.has(id) && id === hot) e.classList.add('drop');
      return e;
    }));
  }

  function drawCompass() {
    const v = S.v;
    const el = $('compass');
    const dealerNo = (v.dealer - (v.firstDealer || 0) + 4) % 4;
    for (let r = 0; r < 4; r++) {
      const w = el.querySelector('.w' + r);
      const s = seatAt(r);
      w.textContent = MJ.WINDS[v.players[s].wind];
      w.classList.toggle('on', v.phase === 'turn' && v.turn === s);
      w.classList.toggle('east', s === v.dealer);
    }
    $('c-round').textContent = `${MJ.WINDS[v.round]}風${MJ.WINDS[dealerNo]}局`;
    $('c-left').textContent = `剩 ${v.left} 張`;
    $('c-lian').textContent = v.lian ? `連 ${v.lian} 拉 ${v.lian}` : `底 ${v.base}／台 ${v.tai}`;
  }

  /** 我的手牌，剛摸的那張放最右邊。 */
  function myHand() {
    const v = S.v;
    const list = v.hand.filter(id => id !== v.drawn).sort(byType);
    if (v.drawn !== null && v.hand.includes(v.drawn)) list.push(v.drawn);
    return list;
  }
  const myTurn = () => !!(S.v && S.v.opts && S.v.opts.discard);
  const myNeed = () => MJ.SETS - S.v.players[S.v.me].melds.length;

  /** 打掉哪些牌種之後會聽牌。 */
  function tingChoices() {
    const c = MJ.countTypes(S.v.hand.map(typeOf));
    const out = new Set();
    if (S.v.hand.length !== myNeed() * 3 + 2) return out;
    for (let t = 0; t < 34; t++) {
      if (!c[t]) continue;
      c[t]--;
      if (MJ.shanten(c, myNeed()) === 0 && MJ.waits(c, myNeed()).length) out.add(t);
      c[t]++;
    }
    return out;
  }

  function drawMine() {
    const v = S.v;
    const p = v.players[v.me];
    const turn = myTurn();
    const el = $('hand');
    const focus = document.activeElement && document.activeElement.parentNode === el ? document.activeElement.dataset.id : null;
    const list = myHand();
    fill(el, [list, v.drawn, turn], () => {
      const ting = turn ? tingChoices() : new Set();
      return list.map(id => {
        const b = tile(id, 'button');
        b.type = 'button';
        b.dataset.id = id;
        if (id === v.drawn) b.classList.add('drawn');
        if (ting.has(typeOf(id))) {
          b.classList.add('ting');
          b.setAttribute('aria-label', MJ.tileName(typeOf(id)) + '，打出後聽牌');
        }
        b.addEventListener('click', () => pick(id));
        return b;
      });
    });
    if (focus) {
      const again = el.querySelector(`[data-id="${focus}"]`) || el.lastElementChild;
      if (again) again.focus();
    }
    el.classList.toggle('turn', turn);
    const mood = moodOf(v.me);
    fill($('my-info'), [p.name, p.wind, p.score, p.auto, v.dealer, v.lian, mood], () => [who(p, v.me), moodEl(mood, '別人眼中的你：') || '']);
    fill($('my-flowers'), p.flowers, () => p.flowers.map(id => tile(id)));
    fill($('my-melds'), p.melds, () => p.melds.map(meldEl));
    $('t-auto').setAttribute('aria-pressed', String(!!p.auto));
    markPicked();
  }

  function pick(id) {
    if (S.sent) return;
    if (S.sel === id && myTurn()) {
      send({ a: 'discard', tile: id });
      const e = $('hand').querySelector(`[data-id="${id}"]`);
      if (e) e.classList.add('going');
      return;
    }
    S.sel = S.sel === id ? null : id;
    markPicked();
    drawHint();
    markSame();
  }
  function markPicked() {
    for (const b of $('hand').children) b.classList.toggle('sel', Number(b.dataset.id) === S.sel);
  }
  function markSame() {
    const t = S.sel === null ? -1 : typeOf(S.sel);
    for (const e of $('stage').querySelectorAll('.river .tile, .melds .tile')) {
      e.classList.toggle('same', e.dataset.t !== undefined && Number(e.dataset.t) === t);
    }
  }

  function send(a) {
    if (S.sent || !session) return;
    S.sent = true;
    session.act(S.v.step, a);
    // 動作若同步造成重畫，S.sent 會被 render 清掉；否則先收起按鈕等回應
    if (S.sent) drawActions();
  }

  function drawActions() {
    const v = S.v;
    const o = S.sent ? null : v.opts;
    const key = [v.step, o];
    const count = o ? ['hu', 'kong', 'pong'].filter(k => o[k]).length + (o.chi || []).length : 0;
    $('actions').classList.toggle('many', count >= 4);
    $('hint').hidden = count >= 4;
    fill($('actions'), key, () => {
      if (!o) return [];
      const out = [];
      const add = (cls, label, a, tiles) => out.push(button('act ' + cls, () => send(a),
        h('span', 'act-word', label), tiles && h('span', 'act-tiles', ...tiles)));
      if (o.hu) add('hu', o.discard ? '自摸' : '胡', { a: 'hu' });
      for (const t of o.ankan || []) add('', '暗槓', { a: 'ankan', t }, [typeTile(t)]);
      for (const t of o.kakan || []) add('', '加槓', { a: 'kakan', t }, [typeTile(t)]);
      if (o.kong) add('', '槓', { a: 'kong' });
      if (o.pong) add('', '碰', { a: 'pong' });
      for (const st of o.chi || []) {
        const got = typeOf(v.last.id);
        add('', '吃', { a: 'chi', s: st }, [st, st + 1, st + 2].map(t => {
          const e = typeTile(t);
          if (t === got) e.classList.add('got');
          return e;
        }));
      }
      if (!o.discard) add('pass', '過', { a: 'pass' });
      return out;
    });
  }

  function drawHint() {
    const v = S.v;
    const c = MJ.countTypes(v.hand.map(typeOf));
    const need = myNeed();
    let waits = [];
    let text = '';
    if (v.phase !== 'over' && v.players[v.me].auto) text = '電腦代打中，按「託管」可以拿回來自己打';
    else if (v.phase !== 'over') {
      if (v.hand.length === need * 3 + 2) {
        if (S.sel !== null) {
          c[typeOf(S.sel)]--;
          waits = MJ.waits(c, need);
          if (myTurn()) text = waits.length ? '再點一次打出，聽' : '再點一次打出';
        } else if (myTurn() && !v.opts.hu) text = '輪到你，點一張牌';
      } else if (v.hand.length === need * 3 + 1) {
        waits = MJ.waits(c, need);
        if (waits.length) text = '聽';
      }
    }
    const seen = waits.length ? MJ.visibleCounts(v) : null;
    fill($('hint'), [text, waits, seen && waits.map(t => seen[t])], () => {
      if (!text) return [];
      return [h('span', '', text), ...waits.map(t => {
        const left = Math.max(0, 4 - seen[t]);
        return h('span', 'wait-tile' + (left ? '' : ' none'), typeTile(t), h('small', '', `剩${left}`));
      })];
    });
  }

  /* ---------- 結果 ---------- */

  function drawResult() {
    const v = S.v;
    const el = $('result');
    if (v.phase !== 'over') {
      el.hidden = true;
      $('peek').hidden = true;
      S.resultFor = null;
      clearTimeout(S.resultTimer);
      return;
    }
    if (S.resultFor !== v.handNo) {
      S.resultFor = v.handNo;
      const at = v.handNo;
      // 先讓大家看到胡的那張牌，再蓋上結果
      S.resultTimer = setTimeout(() => {
        if (S.v && S.v.phase === 'over' && S.v.handNo === at) {
          el.hidden = false;
          el.scrollTop = 0;
        }
      }, v.result.kind === 'draw' ? 900 : 1500);
    }
    const r = v.result;
    const me = v.players[v.me];
    fill(el, [v.handNo, me.ready, v.matchOver, v.players.map(p => p.score)], () => {
      const out = [];
      if (!r.winners.length) {
        out.push(h('h2', '', '流局'), h('p', 'res-sub', '牌摸完了沒有人胡，莊家連莊。'));
      }
      for (const w of r.winners) out.push(winnerEl(w, r));
      out.push(scoreTable(r));
      const seen = verdict();
      if (seen) out.push(h('p', 'res-sub', seen));
      const row = h('div', 'res-actions');
      row.append(button('btn small', () => { el.hidden = true; $('peek').hidden = false; }, '看牌桌'));
      if (v.matchOver) {
        if (session.isHost) row.append(button('btn main', () => session.rematch(), '再來一場'));
        row.append(button('btn', () => MJ.app.goHome(), '回首頁'));
      } else {
        const b = button('btn main', () => { b.disabled = true; session.ready(); },
          me.ready ? '等其他人' : '下一局', h('small', '', ''));
        b.id = 'next-btn';
        b.disabled = me.ready;
        row.append(b);
      }
      out.push(row);
      return out;
    });
  }

  function winnerEl(w, r) {
    const v = S.v;
    const name = String(v.players[w.seat].name);
    const by = r.from === null ? null : String(v.players[r.from].name);
    const how = r.kind === 'tsumo' ? '自摸'
      : r.kind === 'rob' ? `搶槓，${by} 付`
      : r.kind === 'flower' ? (by ? `七搶一，${by} 付` : '八仙過海')
      : `胡牌，${by} 放槍`;
    const tiles = h('div', 'res-tiles', ...w.hand.slice().sort(byType).map(id => tile(id)));
    if (w.tile !== null) {
      const t = tile(w.tile);
      t.classList.add('win');
      tiles.append(t);
    }
    const p = v.players[w.seat];
    const side = h('div', 'res-side', ...p.melds.map(meldEl));
    if (p.flowers.length) side.append(h('span', 'meld', ...p.flowers.map(id => tile(id))));
    return h('div', 'res-win',
      h('h2', '', h('span', 'who-name', name), h('span', 'how', how), h('strong', 'tai', `${w.tai} 台`)),
      tiles, side,
      h('ul', 'res-items', ...w.items.map(i => h('li', '', i.name, h('b', '', String(i.tai))))),
      w.dealerPaysExtra ? h('p', 'res-sub', `莊家另外多付 ${w.dealerPaysExtra} 台。`) : null);
  }

  /** 攤牌後告訴玩家：電腦原本怎麼猜你，猜對了沒。 */
  function verdict() {
    const v = S.v;
    if (!reading || !v.players[v.me].hand) return null;
    const m = minds();
    const read = MJ.readTable(v, m)[v.me];
    if (read.turns < 3) return null;
    const p = v.players[v.me];
    const won = v.result.winners.some(w => w.seat === v.me);
    const c = MJ.countTypes(p.hand.map(typeOf));
    const ting = won || (p.hand.length === myNeed() * 3 + 1 && MJ.shanten(c, myNeed()) === 0);
    const guess = read.ting >= 0.5;
    const pct = Math.round(read.ting * 100);
    return `從你的進出張看，別人會覺得你有 ${pct}% 機率聽牌。` +
      (ting ? (guess ? '你確實聽牌了，被看穿。' : '你其實聽牌了，藏得很好。')
        : (guess ? '你其實還沒聽牌，成功唬到人。' : '你確實還沒聽牌。'));
  }

  function scoreTable(r) {
    const v = S.v;
    const order = [0, 1, 2, 3];
    if (v.matchOver) order.sort((a, b) => v.players[b].score - v.players[a].score);
    const box = h('div', 'res-scores');
    if (v.matchOver) box.append(h('h3', '', '牌局結束，總成績'));
    order.forEach((s, i) => {
      const p = v.players[s];
      const d = r.delta[s];
      box.append(h('div', 'res-line' + (s === v.me ? ' me' : ''),
        h('span', 'seat-wind', v.matchOver ? String(i + 1) : MJ.WINDS[p.wind]),
        h('span', 'who-name', String(p.name)),
        h('span', 'delta' + (d > 0 ? ' up' : d < 0 ? ' down' : ''), d ? signed(d) : '0'),
        h('span', 'total', signed(p.score) || '0')));
    });
    return box;
  }

  /* ---------- 喊牌與音效 ---------- */

  const CALL = { chi: '吃', pong: '碰', kong: '槓', ankan: '暗槓', kakan: '加槓', flower: '補花', hu: '胡', tsumo: '自摸', exhaust: '流局' };

  function callout(rel, text, cls) {
    const e = h('div', `callout c${rel} ${cls || ''}`, text);
    $('callouts').append(e);
    setTimeout(() => e.remove(), cls && cls.includes('talk') ? 2600 : 1300);
  }

  function effects(first) {
    const v = S.v;
    const last = v.events.length ? v.events[v.events.length - 1].n : 0;
    // 中途接回牌局時不重播舊的動作
    let from = S.lastEv;
    if (from === null) from = first && v.handNo === 1 && last < 12 ? 0 : last;
    S.lastEv = last;
    for (const e of v.events) {
      if (e.n <= from) continue;
      const text = CALL[e.e];
      if (e.e === 'deal') MJ.sound.play('deal');
      else if (e.e === 'discard') MJ.sound.play('discard');
      else if (e.e === 'draw') { if (e.seat === v.me) MJ.sound.play('draw'); }
      else if (e.e === 'flower') callout(relOf(e.seat), text, 'soft');
      else if (e.e === 'exhaust') { callout(4, text, 'big'); MJ.sound.play('lose'); }
      else if (e.e === 'hu' || e.e === 'tsumo') {
        for (const s of e.seats) callout(relOf(s), text, 'big');
        MJ.sound.play(e.seats.includes(v.me) ? 'win' : 'lose');
        MJ.sound.say(text);
      } else if (text) {
        callout(relOf(e.seat), text, '');
        MJ.sound.play('call');
        MJ.sound.say(text);
      }
    }
    if (v.opts && !v.opts.discard && S.cueStep !== v.step) {
      S.cueStep = v.step;
      MJ.sound.play('turn');
    }
  }

  function talk(seat, i) {
    if (!S.v || !MJ.SAYINGS[i]) return;
    callout(relOf(seat), MJ.SAYINGS[i], 'talk');
  }

  /* ---------- 計時顯示 ---------- */

  function clock() {
    waitNote();
    const v = S.v;
    if (!v || $('game').hidden) return;
    const now = performance.now();
    const bar = $('timer');
    const left = S.timerEnd - now;
    const on = S.timerEnd > 0 && !S.sent;
    bar.hidden = !on;
    if (on) {
      const k = Math.max(0, Math.min(1, left / S.timerTotal));
      bar.firstElementChild.style.transform = `scaleX(${k})`;
      bar.classList.toggle('low', left < 6000);
      const sec = Math.ceil(left / 1000);
      if (sec !== S.tick && sec > 0 && sec <= 5) MJ.sound.play('tick');
      S.tick = sec;
    }
    const next = $('next-btn');
    if (next && S.nextEnd) {
      next.querySelector('small').textContent = `${Math.max(0, Math.ceil((S.nextEnd - now) / 1000))} 秒後自動開始`;
    }
  }

  /* ---------- 工具列 ---------- */

  function closeSay() {
    $('say-menu').hidden = true;
    $('t-say').setAttribute('aria-expanded', 'false');
  }

  function init() {
    MJ.installArt();
    $('say-menu').append(...MJ.SAYINGS.map((text, i) => button('', () => { closeSay(); session.say(i); }, text)));
    $('t-say').addEventListener('click', () => {
      const m = $('say-menu');
      m.hidden = !m.hidden;
      $('t-say').setAttribute('aria-expanded', String(!m.hidden));
    });
    $('t-auto').addEventListener('click', () => session.auto($('t-auto').getAttribute('aria-pressed') !== 'true'));
    $('t-read').addEventListener('click', () => setReading(!reading));
    setReading(reading);
    const snd = $('t-sound');
    const showSound = () => snd.setAttribute('aria-pressed', String(MJ.sound.on));
    snd.addEventListener('click', () => { MJ.sound.toggle(); showSound(); });
    showSound();
    $('peek').addEventListener('click', () => { $('peek').hidden = true; $('result').hidden = false; });

    $('r-base').textContent = MJ.CONFIG.base;
    $('r-tai').textContent = MJ.CONFIG.tai;
    $('tai-body').append(...Object.values(MJ.TAI).map(([name, tai, note]) =>
      h('tr', '', h('td', '', name), h('td', 'num', String(tai)), h('td', '', note))));

    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', () => setTimeout(fit, 200));
    setInterval(clock, 200);
    reset();
  }

  MJ.ui = {
    init, show, reset, render, renderWait, talk, h, tile, drawMemory,
    use(s) { session = s; },
    link(ok) { $('link-note').hidden = ok; }
  };
})(window.MJ);
