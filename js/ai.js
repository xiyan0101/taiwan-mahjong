/*
 * 電腦玩家。只拿得到 viewFor() 的內容，和真人看到的一樣，不會偷看。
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

  /** 離胡牌還差幾步。-1 已胡、0 聽牌。 */
  MJ.shanten = function (counts, need) {
    let acc = EMPTY;
    for (const [from, to, suited] of [[0, 9, true], [9, 18, true], [18, 27, true], [27, 34, false]]) {
      const t = table(counts.slice(from, to), suited);
      const next = new Int8Array(12).fill(NONE);
      for (let p = 0; p < 2; p++) {
        for (let m = 0; m < 6; m++) {
          const v = t[p * 6 + m];
          if (v !== NONE) merge(next, acc, p, m, v);
        }
      }
      acc = next;
    }
    let best = 99;
    for (let p = 0; p < 2; p++) {
      for (let m = 0; m < 6; m++) {
        const v = acc[p * 6 + m];
        if (v === NONE) continue;
        const sets = Math.min(m, need);
        const s = 2 * (need - sets) - Math.min(v, need - sets) - p;
        if (s < best) best = s;
      }
    }
    return best;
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

  /* ---------- 決策 ---------- */

  const isValue = (view, t) => {
    const wind = view.players[view.me].wind;
    return t >= 31 || t === 27 + wind || t === 27 + view.round;
  };

  /** 別人看起來快胡了嗎？0..1 */
  function threat(view) {
    let worst = 0;
    view.players.forEach((p, s) => {
      if (s === view.me) return;
      const open = p.melds.length;
      const late = view.left < 24 ? 0.35 : view.left < 40 ? 0.15 : 0;
      worst = Math.max(worst, (open >= 4 ? 0.75 : open === 3 ? 0.45 : open === 2 ? 0.15 : 0) + late);
    });
    return Math.min(1, worst);
  }

  /** 打出去的危險程度，越大越危險。 */
  function danger(view, seen, t) {
    const live = 4 - seen[t];
    let d;
    if (t >= 27) d = live <= 0 ? 0 : live === 1 ? 1 : live === 2 ? 4 : 7;
    else {
      const n = t % 9;
      d = n === 0 || n === 8 ? 4 : n === 1 || n === 7 ? 6 : 8;
      d -= Math.max(0, 3 - live);
    }
    // 剛剛才有人打過、沒人要的牌最安全
    for (const p of view.players) {
      const recent = p.river.slice(-2).map(MJ.typeOf);
      if (recent.includes(t)) d -= 4;
    }
    return Math.max(0, d);
  }

  function pickDiscard(view) {
    const types = view.hand.map(MJ.typeOf);
    const c = MJ.countTypes(types);
    const need = MJ.SETS - view.players[view.me].melds.length;
    const seen = MJ.visibleCounts(view);
    const fear = threat(view);
    const options = [];
    let min = 99;
    for (let t = 0; t < 34; t++) {
      if (!c[t]) continue;
      c[t]--;
      const s = MJ.shanten(c, need);
      min = Math.min(min, s);
      options.push({ t, s });
      c[t]++;
    }
    // 離聽牌還遠而別人很兇時，改打安全牌
    const fold = fear >= 0.6 && min >= 2;
    let best = null;
    for (const o of options) {
      let score = 0;
      if (!fold) {
        if (o.s > min) continue;
        c[o.t]--;
        for (let t = 0; t < 34; t++) {
          const live = 4 - seen[t];
          if (live <= 0) continue;
          c[t]++;
          if (MJ.shanten(c, need) < o.s) score += live;
          c[t]--;
        }
        c[o.t]++;
        if (o.t >= 27) score += c[o.t] === 1 ? (isValue(view, o.t) ? 0.5 : 1.5) : 0;
        else if (o.t % 9 === 0 || o.t % 9 === 8) score += 0.6;
        if (c[o.t] >= 2 && isValue(view, o.t)) score -= 3;
      } else {
        score = -4 * (o.s - min);
      }
      score -= danger(view, seen, o.t) * (fold ? 3 : fear * 0.9);
      if (!best || score > best.score) best = { t: o.t, score };
    }
    const drawnMatches = view.drawn !== null && MJ.typeOf(view.drawn) === best.t;
    return drawnMatches ? view.drawn : view.hand.find(id => MJ.typeOf(id) === best.t);
  }

  function decideTurn(view, o) {
    if (o.hu) return { a: 'hu' };
    const c = MJ.countTypes(view.hand.map(MJ.typeOf));
    const need = MJ.SETS - view.players[view.me].melds.length;
    const now = MJ.shanten(c, need);
    for (const t of o.ankan || []) {
      c[t] -= 4;
      const s = MJ.shanten(c, need - 1);
      c[t] += 4;
      if (s <= now) return { a: 'ankan', t };
    }
    for (const t of o.kakan || []) {
      c[t]--;
      const s = MJ.shanten(c, need);
      c[t]++;
      if (s <= now) return { a: 'kakan', t };
    }
    return { a: 'discard', tile: pickDiscard(view) };
  }

  function decideClaim(view, o) {
    if (o.hu) return { a: 'hu' };
    const t = MJ.typeOf(view.last.id);
    const c = MJ.countTypes(view.hand.map(MJ.typeOf));
    const need = MJ.SETS - view.players[view.me].melds.length;
    const now = MJ.shanten(c, need);
    const after = tiles => {
      for (const x of tiles) c[x]--;
      const s = MJ.shanten(c, need - 1);
      for (const x of tiles) c[x]++;
      return s;
    };
    if (o.kong && after([t, t, t]) <= now) return { a: 'kong' };
    if (o.pong) {
      const s = after([t, t]);
      if (s < now || (s === now && isValue(view, t))) return { a: 'pong' };
    }
    if (o.chi && now <= 5) {
      let best = null;
      for (const st of o.chi) {
        const s = after([st, st + 1, st + 2].filter(x => x !== t));
        if (s < now && (!best || s < best.s)) best = { st, s };
      }
      if (best) return { a: 'chi', s: best.st };
    }
    return { a: 'pass' };
  }

  /** 依照 view 決定動作。 */
  MJ.decide = function (view) {
    const o = view.opts;
    if (!o) return null;
    return o.discard ? decideTurn(view, o) : decideClaim(view, o);
  };
})(window.MJ);
