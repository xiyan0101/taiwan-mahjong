/*
 * 電腦玩家的類型。
 *
 *   rookie 新手：看到能吃碰的就想喊，打牌也常常打錯
 *   lucky  隨緣：每一局憑心情打，不照牌理
 *   expert 高手：算期望值，吃碰槓都要划算才喊
 *   reader 讀心：高手的底子，再加上讀進出張猜心態，並記住你的習慣
 */
(function (MJ) {
  'use strict';

  const pick = a => a[Math.floor(Math.random() * a.length)];
  const chance = p => Math.random() < p;
  const suitOf = t => (t < 27 ? (t / 9) | 0 : 3);
  const holding = (view, t) => (view.drawn !== null && MJ.typeOf(view.drawn) === t ? view.drawn
    : view.hand.find(id => MJ.typeOf(id) === t));
  const discard = (view, t) => ({ a: 'discard', tile: holding(view, t) });

  /* ---------- 新手 ---------- */

  function rookie(view) {
    const o = view.opts;
    if (o.hu) return { a: 'hu' };
    if (!o.discard) {
      if (o.kong && chance(0.7)) return { a: 'kong' };
      if (o.pong && chance(0.85)) return { a: 'pong' };
      if (o.chi && chance(0.7)) return { a: 'chi', s: pick(o.chi) };
      return { a: 'pass' };
    }
    if (o.ankan) return { a: 'ankan', t: o.ankan[0] };
    if (o.kakan) return { a: 'kakan', t: o.kakan[0] };
    const c = MJ.countTypes(view.hand.map(MJ.typeOf));
    const have = [];
    for (let t = 0; t < 34; t++) if (c[t]) have.push(t);
    if (chance(0.2)) return discard(view, pick(have)); // 手滑
    // 只會看「這張旁邊有沒有伴」，不會看別人
    const friends = t => {
      let n = (c[t] - 1) * 3;
      if (t < 27) for (const d of [-2, -1, 1, 2]) {
        const u = t + d;
        if (u >= 0 && u < 27 && suitOf(u) === suitOf(t) && c[u]) n += Math.abs(d) === 1 ? 2 : 1;
      }
      return n;
    };
    const least = Math.min(...have.map(friends));
    return discard(view, pick(have.filter(t => friends(t) === least)));
  }

  /* ---------- 隨緣 ---------- */

  const MOODS = {
    honors: { like: () => t => (t >= 27 ? 6 : 0), call: 0.5 },      // 今天就是想留字牌
    suit: { like: () => { const s = Math.floor(Math.random() * 3); return t => (suitOf(t) === s ? 6 : 0); }, call: 0.35 },
    lucky: { like: () => { const n = Math.floor(Math.random() * 9); return t => (t < 27 && t % 9 === n ? 8 : 0); }, call: 0.4 }, // 幸運數字
    still: { like: () => () => 0, call: 0.03 },                      // 不求人，等自摸
    wild: { like: () => () => Math.random() * 8, call: 0.6 }         // 亂打
  };

  function lucky(view, bot) {
    // 每局換心情，偶爾打到一半也會改變主意
    if (!bot.mood || bot.moodHand !== view.handNo || chance(0.02)) {
      const m = MOODS[pick(Object.keys(MOODS))];
      bot.mood = { like: m.like(), call: m.call };
      bot.moodHand = view.handNo;
    }
    const { like, call } = bot.mood;
    const o = view.opts;
    if (o.hu) return { a: 'hu' };
    if (!o.discard) {
      if (o.kong && chance(call + 0.2)) return { a: 'kong' };
      if (o.pong && chance(call)) return { a: 'pong' };
      if (o.chi && chance(call)) return { a: 'chi', s: pick(o.chi) };
      return { a: 'pass' };
    }
    if (o.ankan) return { a: 'ankan', t: o.ankan[0] };
    if (o.kakan && chance(0.7)) return { a: 'kakan', t: o.kakan[0] };
    const c = MJ.countTypes(view.hand.map(MJ.typeOf));
    const need = MJ.SETS - view.players[view.me].melds.length;
    let best = null;
    for (let t = 0; t < 34; t++) {
      if (!c[t]) continue;
      c[t]--;
      const s = MJ.shanten(c, need);
      c[t]++;
      const score = Math.random() * 6 - like(t) - s * 2.5;
      if (!best || score > best.score) best = { t, score };
    }
    return discard(view, best.t);
  }

  MJ.STYLES = {
    rookie: { name: '新手', play: rookie },
    lucky: { name: '隨緣', play: lucky },
    expert: { name: '高手', play: view => MJ.expert(view, MJ.readTable(view, null, true)) },
    reader: { name: '讀心', play: (view, bot, minds) => MJ.expert(view, MJ.readTable(view, minds)) }
  };

  /** 單機與好友房可選的對手組合。 */
  MJ.LINEUPS = {
    reader: ['reader', 'reader', 'reader'],
    expert: ['expert', 'expert', 'expert'],
    mixed: ['reader', 'lucky', 'rookie'],
    lucky: ['lucky', 'lucky', 'lucky'],
    rookie: ['rookie', 'rookie', 'rookie']
  };

  /**
   * 依照 view 決定動作。
   * bot：{ style }，同一個座位要傳同一個物件，隨緣型用它記住心情。
   * minds：每個座位的判讀權重，讀心型使用。
   */
  MJ.decide = function (view, bot, minds) {
    if (!view.opts) return null;
    const b = bot || { style: 'expert' };
    return (MJ.STYLES[b.style] || MJ.STYLES.expert).play(view, b, minds);
  };
})(window.MJ);
