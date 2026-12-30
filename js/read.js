/*
 * 讀牌：只看每家的進出張（打了什麼、從手裡打還是摸了就打、吃碰、想多久），推測他現在的狀態。
 *
 * SIGNS  是「看得到的動作」，STATES 是「推測的狀態」。
 * 每個狀態有一組權重，把出現的動作加總成機率。權重的起點是大量對局統計出來的，
 * 之後每打完一局就攤牌對答案，慢慢調成那位玩家自己的習慣。
 *
 * 想教電腦新的判斷：在 SIGNS 加一條動作，再到 PRIOR 填它對各狀態的影響
 * （正數代表更像、負數代表更不像，1 左右是明顯、2 左右是非常明顯）。
 */
(function (MJ) {
  'use strict';

  const suitOf = t => (t < 27 ? (t / 9) | 0 : 3);
  const isMiddle = t => t < 27 && t % 9 >= 2 && t % 9 <= 6;
  const isEdge = t => t >= 27 || t % 9 === 0 || t % 9 === 8;

  MJ.STATES = {
    ting: { name: '聽牌', calm: '還沒聽牌' },
    big: { name: '做大牌', calm: '打一般牌型' },
    fold: { name: '放棄胡牌', calm: '還在拚' }
  };

  /*
   * p：{ outs, calls, turns, open, chi, pong, score, last }
   *   outs[i] = { n, out: 牌種, how: 'drawn' 摸打 | 'hand' 手打 | 'call' 吃碰後打, ms, fresh: 之前沒人打過 }
   */
  const lastRun = p => {
    let k = 0;
    while (k < p.outs.length && p.outs[p.outs.length - 1 - k].how === 'drawn') k++;
    return k;
  };
  const recentHand = (p, n) => p.outs.slice(-4).filter(o => o.how !== 'drawn').slice(-n);

  const SIGNS = MJ.SIGNS = {
    still3: { text: '連續三張以上，摸什麼打什麼', test: p => lastRun(p) >= 3 },
    still5: { text: '連續五張以上都沒換過手牌', test: p => lastRun(p) >= 5 },
    wakeUp: {
      text: '摸打好幾張後，突然從手裡換一張出來',
      test: p => p.last.how === 'hand' && p.outs.length > 3 && p.outs.slice(-4, -1).every(o => o.how === 'drawn')
    },
    lateMiddle: { text: '中後段從手裡打出中張', test: p => p.turns >= 8 && p.last.how !== 'drawn' && isMiddle(p.last.out) },
    lateFresh: { text: '中後段敢打沒人打過的生張', test: p => p.turns >= 8 && p.last.fresh },
    lateEdge: { text: '中後段還在從手裡打字牌或么九', test: p => p.turns >= 8 && p.last.how !== 'drawn' && isEdge(p.last.out) },
    pairOut: {
      text: '接連打出兩張一樣的牌（拆對子）',
      test: p => { const r = recentHand(p, 2); return r.length === 2 && r[0].out === r[1].out; }
    },
    partOut: {
      text: '接連打出相鄰的牌（拆搭子）',
      test: p => {
        const r = recentHand(p, 2);
        return r.length === 2 && r[0].out < 27 && suitOf(r[0].out) === suitOf(r[1].out) &&
          r[0].out !== r[1].out && Math.abs(r[0].out - r[1].out) <= 2;
      }
    },
    earlyMiddle: { text: '前六張就打掉三張以上的中張', test: p => p.outs.slice(0, 6).filter(o => isMiddle(o.out)).length >= 3 },
    keepHonor: { text: '打了六張以上，一張字牌都沒丟', test: p => p.turns >= 6 && p.outs.every(o => o.out < 27) },
    oneSuit: {
      text: '某一種花色一張都不打',
      test: p => p.turns >= 7 && [0, 1, 2].some(s => p.outs.every(o => suitOf(o.out) !== s))
    },
    follow: { text: '連續跟著打別人剛打過的牌', test: p => p.outs.length >= 2 && p.outs.slice(-2).every(o => o.echo) },
    quickCall: { text: '一開局就急著吃碰', test: p => p.calls.some(c => c.at <= 3) },
    onlyPong: { text: '只碰不吃，已經兩組以上', test: p => p.pong >= 2 && p.chi === 0 },
    oneColor: { text: '吃碰的牌都是同一種花色或字牌', test: p => p.open >= 2 && p.meldSuits.size <= 1 },
    lateSwap: { text: '中後段還在從手裡換牌出來打', test: p => p.turns >= 5 && p.last.how === 'hand' },
    slow: { text: '想了很久才從手裡打出這張', test: p => p.last.how !== 'drawn' && p.last.ms > 7000 && p.last.ms > 2 * p.pace },
    behind: { text: '輸得最多，心裡比較急', test: p => p.behind }
  };

  /* 起始權重。one、turn、turn2、openN 是基本盤（第幾張、吃碰幾組），其餘對應上面的動作。 */
  const PRIOR = MJ.PRIOR = {
    ting: {
      one: -5.5, turn: 5.5, turn2: -1.4, open1: 0.6, open2: 1.25, open3: 1.95, open4: 3.05, open5: 6,
      still3: 0.55, still5: 0.4, wakeUp: 0.4, lateMiddle: 0.1, lateFresh: 0.7, lateEdge: -0.9, pairOut: -0.2, partOut: 0.2,
      earlyMiddle: 1.2, keepHonor: 0.3, oneSuit: -0.5, follow: -0.9, quickCall: -0.2, slow: 0.4
    },
    big: {
      one: -2.95, turn: 1.6, turn2: -0.75, open2: -2.6, open3: -1.7, open4: -0.2,
      onlyPong: 3.2, oneColor: 0.4, oneSuit: 0.4, keepHonor: 0.4, earlyMiddle: 0.5, partOut: 0.3
    },
    fold: {
      one: -4.9, turn: -0.2, turn2: 1, open1: 0.3, open3: -0.4, open4: -0.4,
      lateEdge: 1.4, lateMiddle: 0.5, follow: 0.6, pairOut: 0.4, oneSuit: 0.2, still3: -1.1, still5: -0.6, lateFresh: -0.7, earlyMiddle: -0.5
    }
  };

  /*
   * 看「玩家本人」時的起點：PRIOR 加上從真人打牌紀錄整理出來的習慣，之後再從這裡學。
   * 只用在房主本人的座位，電腦看電腦仍用 PRIOR，所以加減這裡不影響電腦之間的實力。
   * lateSwap：真人會先留一張安全的字牌、把手裡的牌換掉，所以還在換牌多半是還沒聽。
   *   依據是 16 局、168 張：這樣打了 49 次，只有 4 次真的聽牌（PRIOR 原本平均猜 22%）。
   *   後來 21 局的學習統計也相符，實際聽牌次數和預期幾乎一樣。
   * quickCall：真人一開局就吃碰時，手牌多半還很散，離聽牌比電腦預期的遠。
   *   三批資料（16、5、16 局）都偏同一邊，兩個 16 局各自估計約 -0.9。局數不多，所以取保守一點。
   */
  const HUMAN = { ting: { lateSwap: -0.8, quickCall: -0.8 }, big: {}, fold: {} };
  const START = MJ.START = {};
  for (const k in PRIOR) START[k] = Object.assign({}, PRIOR[k], HUMAN[k]);

  /* 不看動作、只看張數與吃碰時的權重（高手型使用）。 */
  const PLAIN = MJ.PLAIN = {
    ting: { one: -5.7, turn: 5.8, turn2: -1.3, open1: 0.55, open2: 1.15, open3: 1.85, open4: 2.9, open5: 6 },
    big: { one: -2.3 },
    fold: { one: -4.8, turn2: 0.8 }
  };
  /** 整理某一家的公開資訊。 */
  function gather(view, s, order) {
    const me = view.players[s];
    const outs = [];
    const calls = [];
    const meldSuits = new Set();
    for (const e of me.trail || []) {
      if (e.call) {
        if (e.call !== 'ankan') calls.push({ call: e.call, t: e.t, at: outs.length });
        continue;
      }
      const seenBefore = order.filter(o => o.n < e.n);
      outs.push({
        n: e.n, out: e.out, how: e.how, ms: e.ms || 0,
        fresh: !seenBefore.some(o => o.out === e.out),
        echo: seenBefore.slice(-4).some(o => o.s !== s && o.out === e.out)
      });
    }
    for (const m of me.melds) if (m.k !== 'ankan' && m.t < 27) meldSuits.add(suitOf(m.t));
    const open = me.melds.filter(m => m.k !== 'ankan');
    const times = outs.map(o => o.ms).filter(Boolean).sort((a, b) => a - b);
    const low = Math.min(...view.players.map(p => p.score));
    return {
      outs, calls, meldSuits, turns: outs.length, last: outs[outs.length - 1] || { how: 'none', out: -1, ms: 0 },
      open: open.length, chi: open.filter(m => m.k === 'chi').length, pong: open.filter(m => m.k !== 'chi').length,
      pace: times.length ? times[times.length >> 1] : 0,
      behind: me.score === low && me.score <= -200
    };
  }

  function timeline(view) {
    const order = [];
    view.players.forEach((p, s) => { for (const e of p.trail || []) if (!e.call) order.push({ n: e.n, out: e.out, s }); });
    return order.sort((a, b) => a.n - b.n);
  }

  /** 目前出現哪些動作，轉成權重表要用的欄位。 */
  function features(p, plain) {
    const t = p.turns / 10;
    const x = { one: 1, turn: t, turn2: t * t };
    if (p.open) x['open' + p.open] = 1;
    if (!plain && p.turns) for (const k in SIGNS) if (SIGNS[k].test(p)) x[k] = 1;
    return x;
  }

  const sigmoid = z => 1 / (1 + Math.exp(-z));
  const dot = (w, x) => { let z = 0; for (const k in x) z += (w[k] || 0) * x[k]; return z; };

  /** 做大牌時，最可能留哪一種花色：打得最少的那一種。 */
  function likelySuit(p) {
    if (p.meldSuits.size === 1) return [...p.meldSuits][0];
    const n = [0, 0, 0];
    for (const o of p.outs) if (o.out < 27) n[suitOf(o.out)]++;
    return n.indexOf(Math.min(...n));
  }

  /**
   * 推測另外三家（或全部）的狀態。
   * minds[s] 是那一家專用的權重，沒有就用 PRIOR。plain 為真時只看張數與吃碰，不看動作。
   */
  MJ.readTable = function (view, minds, plain) {
    const order = plain ? [] : timeline(view);
    return view.players.map((_, s) => {
      const p = gather(view, s, order);
      const x = features(p, plain);
      const w = plain ? PLAIN : (minds && minds[s]) || PRIOR;
      const r = { turns: p.turns, open: p.open, suit: likelySuit(p), x };
      for (const k in MJ.STATES) r[k] = sigmoid(dot(w[k], x));
      if (p.open === 5) r.ting = 1;
      return r;
    });
  };

  /** 讓人看得懂的說明：最像哪種狀態、因為哪些動作。 */
  MJ.explain = function (read, mind) {
    const w = mind || PRIOR;
    const why = state => Object.keys(SIGNS)
      .filter(k => read.x[k] && (w[state][k] || 0) > 0.15)
      .sort((a, b) => w[state][b] - w[state][a]).slice(0, 2).map(k => SIGNS[k].text);
    if (read.turns < 3) return { mood: '還看不出來', level: 0, why: [] };
    const say = (mood, state) => ({ mood, state, level: read[state], why: why(state) });
    if (read.ting >= 0.6) return say('很可能聽牌了', 'ting');
    if (read.fold >= 0.5) return say('像是放棄了，在打安全牌', 'fold');
    if (read.big >= 0.5) return say('想做大牌', 'big');
    if (read.ting >= 0.33) return say('快聽牌了，開始緊張', 'ting');
    if (read.big >= 0.3) return say('可能在湊大牌', 'big');
    if (read.x.slow) return { mood: '猶豫不決，手上牌很難取捨', state: 'ting', level: read.ting, why: [SIGNS.slow.text] };
    if (read.x.lateSwap && w.ting.lateSwap <= -0.5) return { mood: '還在換牌，應該還沒聽牌', state: 'ting', level: read.ting, why: [SIGNS.lateSwap.text] };
    if (read.x.behind && read.open) return { mood: '輸了想追回來，有點急', state: 'ting', level: read.ting, why: [SIGNS.behind.text] };
    if (read.x.quickCall) return { mood: '想搶快胡小牌', state: 'ting', level: read.ting, why: [SIGNS.quickCall.text] };
    if (read.turns >= 9 && read.ting < 0.12) return { mood: '牌還很亂', state: 'ting', level: read.ting, why: [] };
    return { mood: '正常整理牌', state: 'ting', level: read.ting, why: [] };
  };

  /** 攤牌後才用來對答案：這位玩家打完那一張時，實際上是什麼狀態。 */
  MJ.truthOf = function (counts, melds, bestBefore) {
    const need = MJ.SETS - melds.length;
    const now = MJ.shanten(counts, need);
    const suits = [0, 0, 0];
    let honors = 0;
    let groups = 0;
    for (let t = 0; t < 34; t++) {
      if (t < 27) suits[suitOf(t)] += counts[t]; else honors += counts[t];
      if (counts[t] >= 2) groups++;
    }
    let chi = 0;
    for (const m of melds) {
      if (m.t < 27) suits[suitOf(m.t)] += 3; else honors += 3;
      if (m.k === 'chi') chi++; else groups++;
    }
    return {
      ting: now <= 0 ? 1 : 0,
      big: Math.max(...suits) + honors >= 14 || (chi === 0 && groups >= 5) ? 1 : 0,
      fold: now > bestBefore ? 1 : 0
    };
  };

  /* ---------- 記住一位玩家的習慣 ---------- */

  const KEY = 'mj-reader';
  const RATE = 0.015;    // 每次對答案調整的幅度
  const PULL = 0.004;    // 往起始權重拉回的力道，避免被少數幾局帶偏
  const KEEP = 0.997;    // 近期表現的記憶長度
  const PROOF = 8;       // 要比起始版準多少才採用。太低會把運氣當成習慣，反而變笨
  const clone = o => JSON.parse(JSON.stringify(o));
  const lossOf = (p, y) => -Math.log(Math.max(1e-4, y ? p : 1 - p));

  class Reader {
    constructor(saved) {
      this.hands = 0;
      this.seen = 0;
      this.tally = { ting: 0, caught: 0, wrong: 0 }; // 聽牌幾局、被看穿幾局、沒聽牌卻被誤判幾局
      this.mine = clone(START);
      this.score = {};
      for (const k in MJ.STATES) this.score[k] = { mine: 0, base: 0, n: 0 };
      if (saved && saved.v === 1) {
        for (const k in MJ.STATES) {
          for (const f in (saved.mine || {})[k] || {}) {
            const v = saved.mine[k][f];
            if ((f in START[k] || f in SIGNS) && Number.isFinite(v)) this.mine[k][f] = v;
          }
          const sc = (saved.score || {})[k];
          if (sc && [sc.mine, sc.base, sc.n].every(Number.isFinite)) this.score[k] = { mine: sc.mine, base: sc.base, n: sc.n };
        }
        this.hands = Math.max(0, saved.hands | 0);
        this.seen = Math.max(0, saved.seen | 0);
        for (const k in this.tally) this.tally[k] = Math.max(0, (saved.tally || {})[k] | 0);
      }
    }

    /** 學到的判斷在近期實測明顯比起始版準，才會拿來用；否則維持起始版，避免越學越差。 */
    trusted(k) {
      const s = this.score[k];
      return s.n >= 40 && s.base - s.mine > PROOF;
    }

    get mind() {
      const out = {};
      for (const k in MJ.STATES) out[k] = this.trusted(k) ? this.mine[k] : START[k];
      return out;
    }

    /** samples：[{ x, y: { ting, big, fold } }]，一局結束後才呼叫。 */
    learn(samples) {
      if (!samples.length) return;
      this.hands++;
      const end = samples[samples.length - 1];
      const suspect = sigmoid(dot(this.mind.ting, end.x)) >= 0.5;
      if (end.y.ting) { this.tally.ting++; if (suspect) this.tally.caught++; } else if (suspect) this.tally.wrong++;
      for (const { x, y } of samples) {
        this.seen++;
        for (const k in MJ.STATES) {
          const w = this.mine[k];
          const guess = sigmoid(dot(w, x));
          const s = this.score[k];
          // 先考試再學習：分數都是用還沒看過答案時的猜測算的
          s.mine = s.mine * KEEP + lossOf(guess, y[k]);
          s.base = s.base * KEEP + lossOf(sigmoid(dot(START[k], x)), y[k]);
          s.n++;
          for (const f in x) {
            const from = START[k][f] || 0;
            const now = w[f] === undefined ? from : w[f];
            w[f] = now + RATE * ((y[k] - guess) * x[f] - PULL * (now - from));
          }
        }
      }
    }

    /** 你和一般人最不一樣的幾個習慣。 */
    habits() {
      if (!this.trusted('ting')) return [];
      return Object.keys(SIGNS)
        .map(k => ({ text: SIGNS[k].text, diff: (this.mine.ting[k] || 0) - (START.ting[k] || 0) }))
        .filter(h => Math.abs(h.diff) >= 0.2)
        .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 4);
    }

    toJSON() {
      return { v: 1, hands: this.hands, seen: this.seen, tally: this.tally, mine: this.mine, score: this.score };
    }

    save() { try { localStorage.setItem(KEY, JSON.stringify(this)); } catch (e) { /* 無法儲存時只記在這次 */ } }
    static load() {
      try { return new Reader(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return new Reader(); }
    }
    static forget() { try { localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ } }
  }
  MJ.Reader = Reader;
})(window.MJ);
