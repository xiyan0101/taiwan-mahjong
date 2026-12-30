/*
 * 電腦玩家的腦袋。只拿得到 viewFor() 的內容，和真人看到的一樣，不會偷看。
 *
 * 高手的想法：每個選擇都換算成「期望輸贏多少分」再比較。
 *   期望分 = 胡牌機率 × 胡了收多少 − 放槍機率 × 放槍付多少
 * 吃、碰、槓也一樣：和「不要、繼續摸」比，真的比較划算才喊。
 */
(function (MJ) {
  'use strict';

  /* ---------- 向聽數 ----------
   * 對每一種花色算出「有沒有取眼 × 幾組面子」時最多還有幾組搭子，再合併四種花色。
   * 表格索引 = 有眼(0/1) * 6 + 面子數(0..5)，-1 代表做不到。
   */
  const NONE = -1;
  const suitMemo = new Map();
  const honorMemo = new Map();
  const EMPTY = new Int8Array(12).fill(NONE);
  EMPTY[0] = 0;
  const FROM = [0, 9, 18, 27];
  const TO = [9, 18, 27, 34];

  function merge(into, from, addPair, addSet, addPart) {
    for (let p = 0; p + addPair < 2; p++) {
      for (let m = 0; m + addSet < 6; m++) {
        const v = from[p * 6 + m];
        if (v === NONE) continue;
        const i = (p + addPair) * 6 + m + addSet;
        const nv = Math.min(5, v + addPart);
        if (nv > into[i]) into[i] = nv;
      }
    }
  }

  function table(c, suited) {
    let key = 0;
    let i = -1;
    for (let k = 0; k < c.length; k++) {
      key = key * 5 + c[k];
      if (i < 0 && c[k] > 0) i = k;
    }
    if (i < 0) return EMPTY;
    const memo = suited ? suitMemo : honorMemo;
    const hit = memo.get(key);
    if (hit) return hit;

    const out = new Int8Array(12).fill(NONE);
    const use = (parts, pair, set, part) => {
      for (const k of parts) c[k]--;
      merge(out, table(c, suited), pair, set, part);
      for (const k of parts) c[k]++;
    };
    use([i], 0, 0, 0);
    if (c[i] >= 3) use([i, i, i], 0, 1, 0);
    if (c[i] >= 2) { use([i, i], 1, 0, 0); use([i, i], 0, 0, 1); }
    if (suited) {
      const a = i + 1 < 9 && c[i + 1] > 0;
      const b = i + 2 < 9 && c[i + 2] > 0;
      if (a && b) use([i, i + 1, i + 2], 0, 1, 0);
      if (a) use([i, i + 1], 0, 0, 1);
      if (b) use([i, i + 2], 0, 0, 1);
    }
    if (memo.size > 60000) memo.clear();
    memo.set(key, out);
    return out;
  }

  function suitKey(c, s) {
    let key = 0;
    for (let k = FROM[s]; k < TO[s]; k++) key = key * 5 + c[k];
    return key;
  }

  /** 某一種花色的表格。先用整數鍵查，沒有才切出來算。 */
  function suitTable(c, s) {
    const key = suitKey(c, s);
    if (!key) return EMPTY;
    return (s < 3 ? suitMemo : honorMemo).get(key) || table(c.slice(FROM[s], TO[s]), s < 3);
  }

  function combine(a, b) {
    if (a === EMPTY) return b;
    if (b === EMPTY) return a;
    const out = new Int8Array(12).fill(NONE);
    for (let i = 0; i < 12; i++) {
      if (a[i] !== NONE) merge(out, b, i > 5 ? 1 : 0, i % 6, a[i]);
    }
    return out;
  }

  /** 兩份表格合起來的向聽數。 */
  function finish(a, b, need) {
    let best = 99;
    for (let i = 0; i < 12; i++) {
      const va = a[i];
      if (va === NONE) continue;
      const pa = i > 5 ? 1 : 0;
      const ma = i % 6;
      for (let j = 0; j < (pa ? 6 : 12); j++) {
        const vb = b[j];
        if (vb === NONE) continue;
        const sets = Math.min(ma + j % 6, need);
        const s = 2 * (need - sets) - Math.min(va + vb, need - sets) - pa - (j > 5 ? 1 : 0);
        if (s < best) best = s;
      }
    }
    return best;
  }

  /** 離胡牌還差幾步。-1 已胡、0 聽牌。 */
  const shanten = MJ.shanten = function (c, need) {
    return finish(combine(suitTable(c, 0), suitTable(c, 1)), combine(suitTable(c, 2), suitTable(c, 3)), need);
  };

  /** 輪到打牌時，打得最好可以剩幾步。 */
  MJ.bestShanten = function (c, need) {
    let min = 99;
    for (let t = 0; t < 34; t++) {
      if (!c[t]) continue;
      c[t]--;
      min = Math.min(min, shanten(c, need));
      c[t]++;
    }
    return min;
  };

  /** 場上看得到的牌，各牌種幾張（含自己的手牌）。 */
  MJ.visibleCounts = function (view) {
    const seen = MJ.countTypes(view.hand.map(MJ.typeOf));
    for (const p of view.players) {
      for (const id of p.river) seen[MJ.typeOf(id)]++;
      for (const m of p.melds) if (m.ids) for (const id of m.ids) seen[MJ.typeOf(id)]++;
    }
    return seen;
  };

  /**
   * 進張：哪些牌能讓手牌更近一步。
   * draw 是還剩幾張；pong、chi 是其中可以靠碰或吃拿到的張數。
   */
  function hopes(c, need, live) {
    const tabs = [suitTable(c, 0), suitTable(c, 1), suitTable(c, 2), suitTable(c, 3)];
    const ab = combine(tabs[0], tabs[1]);
    const cd = combine(tabs[2], tabs[3]);
    const s = finish(ab, cd, need);
    const out = { s, draw: 0, pong: 0, chi: 0 };
    for (let k = 0; k < 4; k++) {
      const rest = k < 2 ? combine(tabs[1 - k], cd) : combine(ab, tabs[5 - k]);
      for (let t = FROM[k]; t < TO[k]; t++) {
        if (live[t] <= 0 || c[t] >= 4) continue;
        c[t]++;
        const better = finish(rest, suitTable(c, k), need) < s;
        c[t]--;
        if (!better) continue;
        out.draw += live[t];
        if (c[t] >= 2) out.pong += live[t];
        else if (k < 3) {
          const r = t % 9;
          if ((r > 1 && c[t - 1] && c[t - 2]) || (r > 0 && r < 8 && c[t - 1] && c[t + 1]) || (r < 7 && c[t + 1] && c[t + 2])) out.chi += live[t];
        }
      }
    }
    return out;
  }

  /* ---------- 胡牌機率 ----------
   * 一巡一巡往後推：每一巡可能進張（自己摸，或別人打出來吃碰），也可能被別人先胡走。
   * 下面兩張表是大量自我對局的平均值。
   */
  // 還差幾步時，進張占未現牌的比例：[自己摸, 可碰, 可吃]
  const TYPICAL = [
    [0.074, 0, 0],
    [0.187, 0.027, 0.124],
    [0.292, 0.038, 0.177],
    [0.402, 0.044, 0.196],
    [0.503, 0.044, 0.197],
    [0.695, 0.036, 0.169]
  ];
  // 還能摸 n 次時，這一巡有別人胡牌的機率
  const RIVALS = [0, 0.261, 0.299, 0.253, 0.23, 0.207, 0.198, 0.167, 0.118, 0.09, 0.057, 0.028, 0.012, 0.003, 0.001];
  // 都用上萬局對戰比較後選定
  const TUNE = {
    call: 0.4,     // 可吃碰的進張，實際有人打出來的比例
    ron: 0.6,      // 聽的牌，別人會打出來的比例
    fear: 0.08,    // 別人聽牌時，這一巡就被胡走的機率
    risk: 1,       // 放槍損失的比重
    margin: 1.1,   // 吃碰要比不吃碰好多少才喊
    early: 1.3,    // 牌還很散、又是沒有台的牌時，標準更高
    narrow: 0.7,   // 做一色時，之後的進張比較少
    flush: 13      // 同花色加字牌有幾張才考慮做一色
  };

  /** 還能摸 draws 次時的胡牌機率。h 是 hopes() 的結果，narrow 表示正在做一色。 */
  function winChance(h, draws, st, narrow) {
    if (h.s < 0) return 1;
    if (h.draw <= 0 || draws <= 0) return 0;
    const rate = (s, d, p, c) => (s === 0
      ? 1 - (1 - d) * Math.pow(1 - TUNE.ron * d, 3)
      : 1 - (1 - d) * Math.pow(1 - TUNE.call * p, 3) * (1 - TUNE.call * c));
    const u = st.unseen;
    const go = [];
    for (let s = 0; s <= h.s; s++) {
      const y = narrow ? TYPICAL[Math.min(s, 5)].map(v => v * TUNE.narrow) : TYPICAL[Math.min(s, 5)];
      if (s === h.s) go.push(rate(s, h.draw / u, h.pong / u, h.chi / u));
      else go.push(rate(s, y[0], y[1], y[2]));
    }
    const reach = turns => {
      let f = new Array(h.s + 2).fill(0);
      f[0] = 1; // f[s + 1]：還差 s 步時最後胡牌的機率
      for (let n = 1; n <= turns; n++) {
        const alive = 1 - Math.min(0.6, (RIVALS[n] || 0) + st.tension);
        const g = [1];
        for (let s = 0; s <= h.s; s++) g.push(go[s] * (s ? alive * f[s] : 1) + (1 - go[s]) * alive * f[s + 1]);
        f = g;
      }
      return f[h.s + 1];
    };
    const k = Math.floor(draws);
    const lo = reach(k);
    return draws > k ? lo + (draws - k) * (reach(k + 1) - lo) : lo;
  }

  /* ---------- 胡了值多少 ---------- */

  const suitOf = t => (t < 27 ? (t / 9) | 0 : 3);
  const honorTai = (view, s, t) =>
    (t >= 31 ? 1 : 0) + (t === 27 + view.players[s].wind ? 1 : 0) + (t === 27 + view.round ? 1 : 0);

  function flowerTai(view, s) {
    const f = view.players[s].flowers.map(MJ.typeOf);
    let tai = 0;
    for (const base of [34, 38]) {
      const got = f.filter(t => t >= base && t < base + 4);
      tai += got.length === 4 ? 2 : got.includes(base + view.players[s].wind) ? 1 : 0;
    }
    return tai;
  }

  /** 門清做到底的機會：離胡牌越遠，途中越可能需要吃碰。 */
  const STAY_CLOSED = [1, 0.6, 0.35, 0.2, 0.1, 0.05];

  /** 胡牌大約收多少分。s 是還差幾步，flush 表示正在做一色。 */
  function reward(view, c, melds, s, flush) {
    const me = view.me;
    const open = melds.filter(m => m.k !== 'ankan').length;
    let tai = flowerTai(view, me);
    let pongs = 0;
    let pairs = 0;
    let honors = 0;
    for (const m of melds) {
      if (m.t >= 27) honors++;
      if (m.k !== 'chi') { pongs++; tai += honorTai(view, me, m.t); }
    }
    for (let t = 0; t < 34; t++) {
      if (!c[t]) continue;
      if (t >= 27) honors++;
      if (c[t] >= 3) pongs++; else if (c[t] === 2) pairs++;
      if (t >= 27 && c[t] >= 2) tai += honorTai(view, me, t) * (c[t] >= 3 ? 1 : 0.35);
    }
    const chi = melds.some(m => m.k === 'chi');
    if (!chi && pongs + pairs >= 5) tai += 4 * Math.pow((pongs + 0.5 * (pairs - 1)) / 5, 2);
    if (flush) tai += honors ? 4 : 8;
    if (!honors && !pongs && !view.players[me].flowers.length) tai += 0.6;
    if (view.dealer === me) tai += 1 + 2 * view.lian;
    const closed = open ? 0 : STAY_CLOSED[Math.min(Math.max(s, 0), 5)];
    const ron = view.base + view.tai * (tai + closed);
    const tsumo = 3 * (view.base + view.tai * (tai + 1 + 2 * closed));
    return 0.65 * ron + 0.35 * tsumo;
  }

  /* ---------- 放槍的風險 ---------- */

  /** 對手 s 聽牌時，各牌種被他胡的機率。 */
  function aims(view, s, seen, read) {
    const outs = [];
    let lastOwn = 0;
    for (const e of view.players[s].trail || []) { if (!e.call) outs.push(e); lastOwn = Math.max(lastOwn, e.n); }
    // 他上次動作之後別人打過、他沒胡的牌：這一巡一定安全
    const safe = new Array(34).fill(false);
    view.players.forEach((q, i) => {
      if (i !== s) for (const e of q.trail || []) if (!e.call && e.n > lastOwn) safe[e.out] = true;
    });
    return shapes(seen.map(x => Math.max(0, 4 - x)), outs, safe, read);
  }

  /* 都是大量對局統計出來的倍率，1 代表沒有影響。 */
  const AIM = {
    one: 0.03, two: 0.5, gap: 0.33, edge: 0.8,  // 單吊、雙碰、嵌張、邊張（兩面是 1）
    own: 0.06,                                  // 他自己打過的牌
    near: 0.45,                                 // 搭子裡有他打過的牌
    line: 0.04,                                 // 兩面的另一頭他打過
    cut1: 1.4, cut2: 1.4, cut0: 1.15,           // 最後從手裡換出的牌，隔壁、隔一張、同花色其他
    early: 0.8,                                 // 開局就丟的牌，隔壁
    honor: 0.7, rim: 0.87,                      // 字牌、么九
    total: 1.7
  };

  /**
   * 聽牌的人可能在等什麼：把「手上剛好是那兩張搭子」的組合數加起來當權重，
   * 再依他的進出張調整。outs 是他依序打出的牌。
   */
  function shapes(live, outs, safe, read) {
    const A = AIM;
    const own = new Array(34).fill(false);
    for (const e of outs) own[e.out] = true;
    const near = new Array(34).fill(1);
    const around = (t, d1, d2) => {
      if (t >= 27) return;
      for (const d of [-2, -1, 1, 2]) {
        const u = t + d;
        if (u >= 0 && u < 27 && suitOf(u) === suitOf(t)) near[u] *= Math.abs(d) === 1 ? d1 : d2;
      }
    };
    let cut = null;
    for (let i = 4; i < outs.length; i++) if (outs[i].how !== 'drawn') cut = outs[i].out;
    if (cut !== null && cut < 27) {
      for (let u = 0; u < 27; u++) if (suitOf(u) === suitOf(cut)) near[u] *= A.cut0;
      around(cut, A.cut1, A.cut2);
    }
    for (const t of new Set(outs.slice(0, 4).map(e => e.out))) around(t, A.early, 1);
    const color = t => (t >= 27 ? 1 + read.big : suitOf(t) === read.suit ? 1 + 1.5 * read.big : 1 - 0.9 * read.big);
    const kept = t => (own[t] ? A.near : 1);
    const w = new Array(34).fill(0);
    let sum = 0;
    for (let t = 0; t < 34; t++) {
      const n = live[t];
      let v = n * A.one + n * (n - 1) * A.two;
      if (t < 27) {
        const r = t % 9;
        if (r <= 6) v += live[t + 1] * live[t + 2] * (r === 6 ? A.edge : own[t + 3] ? A.line : 1) * kept(t + 1) * kept(t + 2);
        if (r >= 2) v += live[t - 1] * live[t - 2] * (r === 2 ? A.edge : own[t - 3] ? A.line : 1) * kept(t - 1) * kept(t - 2);
        if (r >= 1 && r <= 7) v += live[t - 1] * live[t + 1] * A.gap * kept(t - 1) * kept(t + 1);
        if (r === 0 || r === 8) v *= A.rim;
      } else v *= A.honor;
      w[t] = v * color(t) * near[t] * (own[t] ? A.own : 1);
      sum += w[t];
    }
    for (let t = 0; t < 34; t++) w[t] = safe[t] || !sum ? 0 : Math.min(0.6, A.total * w[t] / sum);
    return w;
  }

  /** 放槍給 s 大約要付多少。 */
  function price(view, s, read) {
    const p = view.players[s];
    let tai = 1 + flowerTai(view, s) + 4 * read.big;
    for (const m of p.melds) if (m.k !== 'chi' && m.t !== null) tai += honorTai(view, s, m.t);
    if (view.dealer === s || view.dealer === view.me) tai += 1 + 2 * view.lian;
    return view.base + view.tai * tai;
  }

  /** 打出各牌種的期望損失（分）。 */
  function riskTable(view, seen, reads) {
    const risk = new Array(34).fill(0);
    for (let s = 0; s < 4; s++) {
      if (s === view.me) continue;
      const ting = reads[s].ting * (1 - 0.6 * reads[s].fold);
      const w = aims(view, s, seen, reads[s]);
      const cost = price(view, s, reads[s]);
      for (let t = 0; t < 34; t++) risk[t] += ting * w[t] * cost * TUNE.risk;
    }
    return risk;
  }

  /* ---------- 比較選擇 ---------- */

  /** 整理出判斷要用的東西，同一個決定只算一次。 */
  function study(view, reads) {
    const seen = MJ.visibleCounts(view);
    let threat = 0;
    reads.forEach((r, s) => { if (s !== view.me) threat += r.ting * (1 - 0.6 * r.fold); });
    return {
      view, seen,
      live: seen.map(n => 4 - n),
      risk: riskTable(view, seen, reads),
      melds: view.players[view.me].melds,
      unseen: Math.max(20, 136 - seen.reduce((a, b) => a + b, 0)),
      tension: TUNE.fear * threat, // 別人越像聽牌，越可能被搶先
      calm: Math.max(0, 1 - threat)
    };
  }

  /** 手上這些牌（等著摸下一張）的期望收入。 */
  function worth(st, c, melds, draws) {
    const need = MJ.SETS - melds.length;
    const h = hopes(c, need, st.live);
    let best = winChance(h, draws, st) * reward(st.view, c, melds, h.s, false);
    const f = flushSuit(c, melds);
    if (f >= 0) {
      const only = c.map((n, t) => (t >= 27 || suitOf(t) === f ? n : 0));
      const liveOnly = st.live.map((n, t) => (t >= 27 || suitOf(t) === f ? n : 0));
      const hf = hopes(only, need, liveOnly);
      if (hf.s <= h.s + 2) best = Math.max(best, winChance(hf, draws, st, true) * reward(st.view, only, melds, hf.s, true));
    }
    return { ev: best, s: h.s, draw: h.draw };
  }

  /** 值得考慮做一色的花色，沒有就回傳 -1。 */
  function flushSuit(c, melds) {
    const n = [0, 0, 0, 0];
    for (let t = 0; t < 34; t++) n[suitOf(t)] += c[t];
    const used = new Set();
    for (const m of melds) { n[suitOf(m.t)] += 3; if (m.t < 27) used.add(suitOf(m.t)); }
    if (used.size > 1) return -1;
    const f = used.size ? [...used][0] : [0, 1, 2].reduce((a, b) => (n[b] > n[a] ? b : a));
    return n[f] + n[3] >= TUNE.flush ? f : -1;
  }

  /** 差不多好的時候先丟哪張：沒用的字牌、么九先走，中張留著。 */
  function loose(view, c, t) {
    if (t >= 27) return c[t] > 1 ? 0 : honorTai(view, view.me, t) ? 1.6 : 2.4;
    const r = t % 9;
    return r === 0 || r === 8 ? 1.4 : r === 1 || r === 7 ? 0.7 : 0;
  }

  /** 該打哪一張。c 會暫時改動後還原。 */
  function bestDiscard(st, c, melds) {
    const need = MJ.SETS - melds.length;
    const draws = st.view.left / 4;
    const list = [];
    let min = 99;
    for (let t = 0; t < 34; t++) {
      if (!c[t]) continue;
      c[t]--;
      const s = shanten(c, need);
      c[t]++;
      min = Math.min(min, s);
      list.push({ t, s });
    }
    const flush = flushSuit(c, melds) >= 0;
    const tense = st.risk.some((r, t) => c[t] && r > 4);
    let best = null;
    for (const o of list) {
      let ev = 0;
      if (o.s === min || ((flush || tense) && o.s === min + 1)) {
        c[o.t]--;
        ev = worth(st, c, melds, draws).ev;
        c[o.t]++;
      }
      ev += loose(st.view, c, o.t) * st.calm - st.risk[o.t]; // 有人快胡時，安全比整理牌重要
      if (!best || ev > best.ev) best = { t: o.t, ev, s: o.s };
    }
    return best;
  }

  function tileFor(view, t) {
    if (view.drawn !== null && MJ.typeOf(view.drawn) === t) return view.drawn;
    return view.hand.find(id => MJ.typeOf(id) === t);
  }

  function expertTurn(view, o, reads) {
    if (o.hu) return { a: 'hu' };
    const st = study(view, reads);
    const c = MJ.countTypes(view.hand.map(MJ.typeOf));
    const out = bestDiscard(st, c, st.melds);
    const draws = view.left / 4 + 1; // 開槓會馬上補一張
    let act = { a: 'discard', tile: tileFor(view, out.t) };
    let top = out.ev;
    for (const t of o.ankan || []) {
      c[t] -= 4;
      const ev = worth(st, c, st.melds.concat({ k: 'ankan', t }), draws).ev;
      c[t] += 4;
      if (ev > top) { top = ev; act = { a: 'ankan', t }; }
    }
    for (const t of o.kakan || []) {
      c[t]--;
      const ev = worth(st, c, st.melds, draws).ev - st.risk[t]; // 可能被搶槓
      c[t]++;
      if (ev > top) { top = ev; act = { a: 'kakan', t }; }
    }
    return act;
  }

  function expertClaim(view, o, reads) {
    if (o.hu) return { a: 'hu' };
    const t = MJ.typeOf(view.last.id);
    const c = MJ.countTypes(view.hand.map(MJ.typeOf));
    const st = study(view, reads);
    // 不要的話，過幾家輪到自己摸
    const wait = (view.me - view.last.seat + 4) % 4;
    const now = worth(st, c, st.melds, (view.left + 4 - wait) / 4);
    // 要明顯比較划算才喊。牌還很散、又是沒有台的牌時，標準更高
    const early = now.s >= 3 && !honorTai(view, view.me, t);
    let top = now.ev * (early ? TUNE.early : TUNE.margin) + 0.5;
    let act = { a: 'pass' };
    const consider = (a, meld, tiles) => {
      for (const x of tiles) c[x]--;
      const melds = st.melds.concat(meld);
      const ev = a.a === 'kong' ? worth(st, c, melds, view.left / 4 + 1).ev : bestDiscard(st, c, melds).ev;
      for (const x of tiles) c[x]++;
      if (ev > top) { top = ev; act = a; }
    };
    if (o.pong) consider({ a: 'pong' }, { k: 'pong', t }, [t, t]);
    if (o.kong) consider({ a: 'kong' }, { k: 'kong', t }, [t, t, t]);
    for (const s of o.chi || []) consider({ a: 'chi', s }, { k: 'chi', t: s }, [s, s + 1, s + 2].filter(x => x !== t));
    return act;
  }

  /** 高手。reads 是對四家的判讀，見 read.js。 */
  MJ.expert = function (view, reads) {
    const o = view.opts;
    return o.discard ? expertTurn(view, o, reads) : expertClaim(view, o, reads);
  };

  MJ.lab = { TUNE, AIM, hopes, shapes }; // 給測試與統計用
})(window.MJ);
