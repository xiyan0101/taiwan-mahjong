/*
 * 牌的定義、胡牌判斷、聽牌、台數計算。
 *
 * 牌有兩種編號：
 *   id   0..143  每一張實體牌
 *   type 0..41   牌種：0-8 萬、9-17 筒、18-26 條、27-30 東南西北、31-33 中發白、
 *                34-37 春夏秋冬、38-41 梅蘭竹菊
 */
(function (MJ) {
  'use strict';

  const NUM = '一二三四五六七八九';
  const SUIT = ['萬', '筒', '條'];
  const HONOR = ['東風', '南風', '西風', '北風', '紅中', '青發', '白板'];
  const FLOWER = '春夏秋冬梅蘭竹菊';

  MJ.WINDS = ['東', '南', '西', '北'];
  MJ.TILE_COUNT = 144;
  MJ.SETS = 5;          // 十六張麻將：五組面子加一對眼
  MJ.DEAD_WALL = 16;    // 鐵八墩：最後十六張不摸

  MJ.typeOf = id => (id < 136 ? id >> 2 : id - 102);
  MJ.isFlower = id => id >= 136;
  MJ.tileName = t => (t < 27 ? NUM[t % 9] + SUIT[(t / 9) | 0] : t < 34 ? HONOR[t - 27] : FLOWER[t - 34]);

  MJ.countTypes = function (types) {
    const c = new Array(34).fill(0);
    for (const t of types) if (t < 34) c[t]++;
    return c;
  };

  const chowStart = t => t < 27 && t % 9 <= 6;

  function setsOnly(c, from) {
    let i = from;
    while (i < 34 && c[i] === 0) i++;
    if (i === 34) return true;
    if (c[i] >= 3) {
      c[i] -= 3;
      const ok = setsOnly(c, i);
      c[i] += 3;
      if (ok) return true;
    }
    if (chowStart(i) && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      const ok = setsOnly(c, i);
      c[i]++; c[i + 1]++; c[i + 2]++;
      if (ok) return true;
    }
    return false;
  }

  /** counts：手上的牌（含胡的那張），need：還需要幾組面子。 */
  MJ.isWin = function (counts, need) {
    let n = 0;
    for (const x of counts) n += x;
    if (n !== need * 3 + 2) return false;
    for (let p = 0; p < 34; p++) {
      if (counts[p] < 2) continue;
      counts[p] -= 2;
      const ok = setsOnly(counts, 0);
      counts[p] += 2;
      if (ok) return true;
    }
    return false;
  };

  /** 少一張牌時，摸到哪些牌種可以胡。 */
  MJ.waits = function (counts, need) {
    const out = [];
    for (let t = 0; t < 34; t++) {
      if (counts[t] >= 4) continue;
      counts[t]++;
      if (MJ.isWin(counts, need)) out.push(t);
      counts[t]--;
    }
    return out;
  };

  /** 列出所有拆法。 */
  MJ.decompose = function (counts, need) {
    const c = counts.slice();
    const out = [];
    const sets = [];
    function walk(from, pair) {
      let i = from;
      while (i < 34 && c[i] === 0) i++;
      if (i === 34) {
        if (sets.length === need) out.push({ pair, sets: sets.slice() });
        return;
      }
      if (sets.length === need) return;
      if (c[i] >= 3) {
        c[i] -= 3; sets.push({ pong: true, t: i });
        walk(i, pair);
        sets.pop(); c[i] += 3;
      }
      if (chowStart(i) && c[i + 1] > 0 && c[i + 2] > 0) {
        c[i]--; c[i + 1]--; c[i + 2]--; sets.push({ pong: false, t: i });
        walk(i, pair);
        sets.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
      }
    }
    for (let p = 0; p < 34; p++) {
      if (c[p] < 2) continue;
      c[p] -= 2; walk(0, p); c[p] += 2;
    }
    return out;
  };

  /* 台數表。遊戲內的說明頁也用這張表產生。 */
  const TAI = MJ.TAI = {
    dealer:     ['莊家', 1, '胡牌或放槍的一方是莊家；非莊家自摸時只有莊家多付'],
    streak:     ['連N拉N', '2N', '莊家連莊 N 次，加 2N 台'],
    clean:      ['門清', 1, '沒有吃、碰、明槓，胡別人打的牌'],
    selfDraw:   ['自摸', 1, '自己摸到胡的牌'],
    cleanSelf:  ['門清自摸', 3, '門清又自摸（門清一摸三，不再另計門清與自摸）'],
    robKong:    ['搶槓', 1, '別人加槓的那張剛好是要胡的牌'],
    kongDraw:   ['槓上開花', 1, '開槓後補進的牌胡牌'],
    lastDraw:   ['海底撈月', 1, '摸到最後一張可摸的牌自摸'],
    lastDiscard:['河底撈魚', 1, '胡最後一張打出的牌'],
    single:     ['獨聽', 1, '只聽一種牌（邊張、嵌張、單吊）'],
    seatWind:   ['門風', 1, '自己門風的刻子'],
    roundWind:  ['圈風', 1, '當圈圈風的刻子'],
    dragon:     ['三元牌', 1, '中、發、白的刻子，每組一台'],
    flower:     ['正花', 1, '與自己門風相同順位的花，每張一台'],
    flowerSet:  ['花槓', 2, '春夏秋冬或梅蘭竹菊收齊一組（該組不另計正花）'],
    allChow:    ['平胡', 2, '全順子、無字、無花、聽兩面以上、胡別人打的牌'],
    allCalled:  ['全求人', 2, '五組都是吃碰明槓，單吊胡別人打的牌（不另計獨聽）'],
    halfCalled: ['半求人', 1, '五組都是吃碰明槓，單吊自摸（不另計獨聽）'],
    hidden3:    ['三暗刻', 2, '三組沒有碰出來的刻子（含暗槓）'],
    hidden4:    ['四暗刻', 5, ''],
    hidden5:    ['五暗刻', 8, ''],
    allPong:    ['碰碰胡', 4, '五組都是刻子或槓'],
    mixedSuit:  ['混一色', 4, '只有一種花色加字牌'],
    pureSuit:   ['清一色', 8, '只有一種花色，沒有字牌'],
    smallDragon:['小三元', 4, '中發白兩組刻子加一對（不另計三元牌）'],
    bigDragon:  ['大三元', 8, '中發白三組刻子（不另計三元牌）'],
    smallWind:  ['小四喜', 8, '東南西北三組刻子加一對（不另計風牌）'],
    bigWind:    ['大四喜', 16, '東南西北四組刻子（不另計風牌）'],
    allHonor:   ['字一色', 16, '全部都是字牌（不另計碰碰胡）'],
    eightFlower:['八仙過海', 8, '一人收齊八張花，視同自摸，立即胡牌'],
    sevenRob:   ['七搶一', 8, '一人有七張花、另一張在別人手上，由那個人付'],
    earthly:    ['地胡', 16, '閒家第一次摸牌就自摸，且之前沒有人吃碰槓'],
    heavenly:   ['天胡', 16, '莊家起手就胡牌']
  };

  const item = (key, name) => ({ name: name || TAI[key][0], tai: TAI[key][1] });
  MJ.taiItem = item;

  /**
   * 計算牌型台數（不含莊家、連莊，那兩項依付錢的人而定，由結算處理）。
   *
   * ctx = {
   *   concealed: 手牌 type 陣列（含胡的那張）,
   *   melds: [{ k: 'chi'|'pong'|'kong'|'kakan'|'ankan', t: 起始 type }],
   *   flowers: 花牌 type 陣列, win: 胡的 type, selfDraw, seatWind, roundWind,
   *   robKong, kongDraw, lastTile, heavenly, earthly
   * }
   */
  MJ.score = function (ctx) {
    const need = MJ.SETS - ctx.melds.length;
    const counts = MJ.countTypes(ctx.concealed);
    const before = counts.slice();
    before[ctx.win]--;
    const waitCount = MJ.waits(before, need).length;

    let best = null;
    for (const d of MJ.decompose(counts, need)) {
      const places = [];
      if (ctx.selfDraw) {
        places.push(null);
      } else {
        if (d.pair === ctx.win) places.push({ pair: true });
        for (const s of d.sets) {
          if (s.pong ? s.t === ctx.win : ctx.win >= s.t && ctx.win <= s.t + 2) places.push({ set: s });
        }
      }
      for (const place of places) {
        const items = judge(ctx, d, place, waitCount);
        const tai = items.reduce((a, b) => a + b.tai, 0);
        if (!best || tai > best.tai) best = { items, tai };
      }
    }
    return best;
  };

  function judge(ctx, d, place, waitCount) {
    const out = [];
    const add = (key, name) => out.push(item(key, name));

    const isChi = m => m.k === 'chi';
    const pongs = d.sets.filter(s => s.pong).map(s => s.t)
      .concat(ctx.melds.filter(m => !isChi(m)).map(m => m.t));
    const chowCount = MJ.SETS - pongs.length;
    const pair = d.pair;
    const open = ctx.melds.filter(m => m.k !== 'ankan').length;
    const blessed = ctx.heavenly || ctx.earthly;

    // 胡牌方式
    if (ctx.heavenly) add('heavenly');
    if (ctx.earthly) add('earthly');
    if (!blessed) {
      if (open === 0 && ctx.selfDraw) add('cleanSelf');
      else if (open === 0) add('clean');
      else if (ctx.selfDraw) add('selfDraw');
    }
    if (ctx.robKong) add('robKong');
    if (ctx.kongDraw && ctx.selfDraw) add('kongDraw');
    if (ctx.lastTile) add(ctx.selfDraw ? 'lastDraw' : 'lastDiscard');

    if (open === MJ.SETS) add(ctx.selfDraw ? 'halfCalled' : 'allCalled');
    else if (waitCount === 1 && !blessed) add('single');

    // 花牌
    for (const base of [34, 38]) {
      const got = ctx.flowers.filter(f => f >= base && f < base + 4);
      if (got.length === 4) add('flowerSet');
      else if (got.includes(base + ctx.seatWind)) add('flower', '正花・' + MJ.tileName(base + ctx.seatWind));
    }

    // 字牌
    const winds = pongs.filter(t => t >= 27 && t <= 30);
    const dragons = pongs.filter(t => t >= 31 && t <= 33);
    if (winds.length === 4) add('bigWind');
    else if (winds.length === 3 && pair >= 27 && pair <= 30) add('smallWind');
    else {
      if (winds.includes(27 + ctx.seatWind)) add('seatWind', '門風・' + MJ.WINDS[ctx.seatWind]);
      if (winds.includes(27 + ctx.roundWind)) add('roundWind', '圈風・' + MJ.WINDS[ctx.roundWind]);
    }
    if (dragons.length === 3) add('bigDragon');
    else if (dragons.length === 2 && pair >= 31 && pair <= 33) add('smallDragon');
    else for (const t of dragons) add('dragon', MJ.tileName(t));

    // 暗刻：胡別人的牌湊成的刻子不算暗刻
    let hidden = d.sets.filter(s => s.pong).length + ctx.melds.filter(m => m.k === 'ankan').length;
    if (place && place.set && place.set.pong) hidden--;
    if (hidden === 5) add('hidden5');
    else if (hidden === 4) add('hidden4');
    else if (hidden === 3) add('hidden3');

    // 花色
    const all = ctx.concealed.slice();
    for (const m of ctx.melds) all.push(m.t);
    const suits = new Set(all.filter(t => t < 27).map(t => (t / 9) | 0));
    const honors = all.some(t => t >= 27);
    if (suits.size === 0) add('allHonor');
    else {
      if (pongs.length === MJ.SETS) add('allPong');
      if (suits.size === 1) add(honors ? 'mixedSuit' : 'pureSuit');
    }

    // 平胡
    if (chowCount === MJ.SETS && !honors && ctx.flowers.length === 0 && !ctx.selfDraw &&
        waitCount >= 2 && place && place.set) {
      const s = place.set.t;
      const twoSided = (ctx.win === s && s % 9 <= 5) || (ctx.win === s + 2 && s % 9 >= 1);
      if (twoSided) add('allChow');
    }
    return out;
  }
})(window.MJ);
