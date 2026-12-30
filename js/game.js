/*
 * 牌局狀態機。只管規則，不管時間、畫面、網路。
 * 所有動作都經過 act() 驗證，不合法就回傳 false 且不改變狀態。
 */
(function (MJ) {
  'use strict';

  const typeOf = MJ.typeOf;

  function cryptoRand() {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] / 4294967296;
  }
  MJ.cryptoRand = cryptoRand;

  MJ.shuffle = function (arr, rand) {
    const r = rand || cryptoRand;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  class Game {
    constructor(opt) {
      this.opt = Object.assign({ rounds: 1, base: 100, tai: 20 }, opt);
      this.rand = this.opt.rand || cryptoRand;
      this.scores = [0, 0, 0, 0];
      this.dealer = this.firstDealer = Math.floor(this.rand() * 4);
      this.round = 0;       // 圈風
      this.lian = 0;        // 連莊次數
      this.handNo = 0;
      this.step = 0;        // 每次輪到新的決定就加一，用來擋掉過期的動作
      this.phase = 'idle';  // turn | claim | over
      this.matchOver = false;
      this.events = [];
      this.eventNo = 0;
    }

    left() { return this.wall.length - MJ.DEAD_WALL; }
    windOf(seat) { return (seat - this.dealer + 4) % 4; }

    log(e, data) {
      this.events.push(Object.assign({ n: ++this.eventNo, e }, data));
      if (this.events.length > 16) this.events.shift();
    }

    /* ---------- 開局 ---------- */

    deal(presetWall) {
      this.wall = presetWall ? presetWall.slice()
        : MJ.shuffle(Array.from({ length: MJ.TILE_COUNT }, (_, i) => i), this.rand);
      this.hands = [[], [], [], []];
      this.melds = [[], [], [], []];
      this.flowers = [[], [], [], []];
      this.rivers = [[], [], [], []];
      this.trail = [[], [], [], []];  // 進出張：每家依序打了什麼、吃碰槓了什麼
      this.trailNo = 0;
      // 過水：放掉之後，要等自己摸過牌才解除（吃碰不算摸牌）
      this.passed = [false, false, false, false]; // 放掉胡：不能再胡別人的牌
      this.missed = [[], [], [], []];             // 放掉碰：同一種牌不能再碰
      this.draws = [0, 0, 0, 0];
      this.calls = 0;
      this.claims = null;
      this.replies = null;
      this.last = null;
      this.drawn = null;
      this.fresh = false;     // 這一輪是否剛摸牌（吃碰之後不能自摸或開槓）
      this.kongDraw = false;
      this.result = null;
      this.handNo++;
      this.log('deal', { seat: this.dealer });

      for (let r = 0; r < 4; r++) {
        for (let k = 0; k < 4; k++) {
          const s = (this.dealer + k) % 4;
          for (let i = 0; i < 4; i++) this.hands[s].push(this.wall.shift());
        }
      }
      this.hands[this.dealer].push(this.wall.shift());

      // 從莊家開始依序補花，補到都沒有花為止
      let again = true;
      while (again) {
        again = false;
        for (let k = 0; k < 4; k++) {
          const s = (this.dealer + k) % 4;
          const got = this.hands[s].filter(MJ.isFlower);
          if (!got.length) continue;
          this.hands[s] = this.hands[s].filter(id => !MJ.isFlower(id));
          this.flowers[s].push(...got);
          for (let i = 0; i < got.length; i++) this.hands[s].push(this.wall.pop());
          again = true;
        }
      }
      this.turn = this.dealer;
      if (this.checkFlowers()) return;
      this.fresh = true;
      this.phase = 'turn';
      this.step++;
    }

    nextHand() {
      if (this.phase !== 'over' || this.matchOver) return false;
      this.deal();
      return true;
    }

    /** 記下一筆進出張。只記牌桌上人人看得到的事。 */
    track(seat, entry) {
      this.trail[seat].push(Object.assign({ n: ++this.trailNo }, entry));
    }

    /* ---------- 摸牌 ---------- */

    draw(seat, fromBack, afterKong) {
      this.passed[seat] = false;
      this.missed[seat] = [];
      this.turn = seat;
      this.claims = this.replies = null;
      this.kongDraw = !!afterKong;
      this.drawn = null;
      let back = fromBack;
      for (;;) {
        if (this.left() <= 0) return this.finishDraw();
        const id = back ? this.wall.pop() : this.wall.shift();
        if (MJ.isFlower(id)) {
          this.flowers[seat].push(id);
          this.log('flower', { seat, tile: id });
          if (this.checkFlowers()) return;
          back = true;
          continue;
        }
        this.hands[seat].push(id);
        this.drawn = id;
        this.fresh = true;
        this.draws[seat]++;
        this.phase = 'turn';
        this.step++;
        this.log('draw', { seat });
        return;
      }
    }

    checkFlowers() {
      for (let s = 0; s < 4; s++) {
        const n = this.flowers[s].length;
        if (n === 8) { this.finishWin([s], null, null, 'flower'); return true; }
        if (n === 7) {
          const other = this.flowers.findIndex((f, i) => i !== s && f.length === 1);
          if (other >= 0) { this.finishWin([s], other, null, 'flower'); return true; }
        }
      }
      return false;
    }

    /* ---------- 可以做什麼 ---------- */

    countOf(seat) { return MJ.countTypes(this.hands[seat].map(typeOf)); }
    need(seat) { return MJ.SETS - this.melds[seat].length; }

    canHuOn(seat, t) {
      if (this.passed[seat]) return false;
      const c = this.countOf(seat);
      c[t]++;
      return MJ.isWin(c, this.need(seat));
    }

    /** 這個座位現在可以做的事；沒有就回傳 null。 */
    legal(seat) {
      if (this.phase === 'turn' && seat === this.turn) {
        const o = { discard: true };
        if (this.fresh) {
          const c = this.countOf(seat);
          if (MJ.isWin(c, this.need(seat))) o.hu = true;
          if (this.left() > 0) {
            const an = [];
            for (let t = 0; t < 34; t++) if (c[t] === 4) an.push(t);
            if (an.length) o.ankan = an;
            const ka = this.melds[seat].filter(m => m.k === 'pong' && c[m.t] > 0).map(m => m.t);
            if (ka.length) o.kakan = ka;
          }
        }
        return o;
      }
      if (this.phase === 'claim' && this.claims[seat] && !this.replies[seat]) return this.claims[seat];
      return null;
    }

    /* ---------- 執行動作 ---------- */

    act(seat, a) {
      const o = this.legal(seat);
      if (!o || !a || typeof a !== 'object') return false;
      if (this.phase === 'claim') return this.reply(seat, a, o);
      switch (a.a) {
        case 'discard':
          if (!this.hands[seat].includes(a.tile)) return false;
          this.discard(seat, a.tile);
          return true;
        case 'hu':
          if (!o.hu) return false;
          this.finishWin([seat], null, this.drawn, 'tsumo');
          return true;
        case 'ankan':
          if (!o.ankan || !o.ankan.includes(a.t)) return false;
          this.melds[seat].push({ k: 'ankan', t: a.t, ids: this.take(seat, a.t, 4), from: seat });
          this.calls++;
          this.log('ankan', { seat });
          this.track(seat, { call: 'ankan' });
          this.draw(seat, true, true);
          return true;
        case 'kakan':
          if (!o.kakan || !o.kakan.includes(a.t)) return false;
          this.addKong(seat, a.t);
          return true;
      }
      return false;
    }

    take(seat, t, n) {
      const out = [];
      this.hands[seat] = this.hands[seat].filter(id => {
        if (out.length < n && typeOf(id) === t) { out.push(id); return false; }
        return true;
      });
      return out;
    }

    discard(seat, id) {
      const t = typeOf(id);
      // 摸打：剛摸的直接打掉；手打：從手牌換出來；吃碰後打：剛吃碰完打的
      const how = !this.fresh ? 'call' : id === this.drawn ? 'drawn' : 'hand';
      this.track(seat, { out: t, how, ms: this.thinkMs || 0 });
      this.thinkMs = 0;
      this.hands[seat] = this.hands[seat].filter(x => x !== id);
      this.rivers[seat].push(id);
      this.last = { seat, id };
      this.drawn = null;
      this.fresh = false;
      this.kongDraw = false;
      this.log('discard', { seat, tile: id });

      const huOnly = this.left() <= 0;
      const claims = {};
      for (let k = 1; k <= 3; k++) {
        const s = (seat + k) % 4;
        const o = {};
        if (this.canHuOn(s, t)) o.hu = true;
        if (!huOnly) {
          const c = this.countOf(s);
          if (!this.missed[s].includes(t)) {
            if (c[t] >= 2) o.pong = true;
            if (c[t] >= 3) o.kong = true;
          }
          if (k === 1 && t < 27) {
            const chi = [];
            for (let st = t - 2; st <= t; st++) {
              if (st < 0 || ((st / 9) | 0) !== ((t / 9) | 0) || st % 9 > 6) continue;
              if ([st, st + 1, st + 2].every(x => x === t || c[x] > 0)) chi.push(st);
            }
            if (chi.length) o.chi = chi;
          }
        }
        if (Object.keys(o).length) claims[s] = o;
      }
      this.openClaims(claims, 'discard', () => this.draw((seat + 1) % 4, false));
    }

    addKong(seat, t) {
      const m = this.melds[seat].find(x => x.k === 'pong' && x.t === t);
      const [id] = this.take(seat, t, 1);
      m.k = 'kakan';
      m.ids = m.ids.concat(id);
      this.calls++;
      this.drawn = null;
      this.fresh = false;
      this.last = { seat, id, kong: true };
      this.log('kakan', { seat, tile: id });
      this.track(seat, { call: 'kakan', t });
      const claims = {};
      for (let k = 1; k <= 3; k++) {
        const s = (seat + k) % 4;
        if (this.canHuOn(s, t)) claims[s] = { hu: true };
      }
      this.openClaims(claims, 'rob', () => this.draw(seat, true, true));
    }

    openClaims(claims, kind, otherwise) {
      this.afterClaims = otherwise;
      if (!Object.keys(claims).length) return otherwise();
      this.claims = claims;
      this.claimKind = kind;
      this.replies = {};
      this.phase = 'claim';
      this.step++;
    }

    reply(seat, a, o) {
      const ok = a.a === 'pass' ||
        (a.a === 'hu' && o.hu) ||
        (a.a === 'pong' && o.pong) ||
        (a.a === 'kong' && o.kong) ||
        (a.a === 'chi' && o.chi && o.chi.includes(a.s));
      if (!ok) return false;
      this.replies[seat] = { a: a.a, s: a.s };
      if (o.hu && a.a !== 'hu') this.passed[seat] = true;
      if (o.pong && (a.a === 'pass' || a.a === 'chi')) this.missed[seat].push(typeOf(this.last.id));
      this.resolve();
      return true;
    }

    /** 優先順序：胡 > 碰、槓 > 吃。較高優先權的人還沒決定就先等。 */
    resolve() {
      const seats = Object.keys(this.claims).map(Number);
      const waiting = seats.filter(s => !this.replies[s]);
      const waitingFor = keys => waiting.some(s => keys.some(k => this.claims[s][k]));
      const said = kinds => seats.filter(s => this.replies[s] && kinds.includes(this.replies[s].a));

      const hu = said(['hu']);
      if (waitingFor(['hu'])) return;
      if (hu.length) {
        const { seat, id } = this.last;
        // 一炮多響：同時胡的人都算
        hu.sort((x, y) => (x - seat + 4) % 4 - (y - seat + 4) % 4);
        return this.finishWin(hu, seat, id, this.claimKind === 'rob' ? 'rob' : 'ron');
      }
      const pong = said(['pong', 'kong'])[0];
      if (pong !== undefined) return this.call(pong, this.replies[pong]);
      if (waitingFor(['pong', 'kong'])) return;
      const chi = said(['chi'])[0];
      if (chi !== undefined) return this.call(chi, this.replies[chi]);
      if (waiting.length) return;
      this.afterClaims();
    }

    call(seat, r) {
      const { seat: from, id } = this.last;
      const t = typeOf(id);
      this.rivers[from].pop();
      this.calls++;
      this.claims = this.replies = null;
      if (r.a === 'chi') {
        const mine = [r.s, r.s + 1, r.s + 2].filter(x => x !== t).map(x => this.take(seat, x, 1)[0]);
        // 吃進來的牌放中間
        this.melds[seat].push({ k: 'chi', t: r.s, ids: [mine[0], id, mine[1]], from, got: id });
      } else {
        const n = r.a === 'pong' ? 2 : 3;
        this.melds[seat].push({ k: r.a, t, ids: this.take(seat, t, n).concat(id), from, got: id });
      }
      this.log(r.a, { seat, tile: id });
      this.track(seat, { call: r.a, t: r.a === 'chi' ? r.s : t, got: t });
      if (r.a === 'kong') return this.draw(seat, true, true);
      this.turn = seat;
      this.drawn = null;
      this.fresh = false;
      this.phase = 'turn';
      this.step++;
    }

    /* ---------- 結算 ---------- */

    finishWin(seats, from, tileId, kind) {
      const { base, tai } = this.opt;
      const dealerTai = 1 + 2 * this.lian;
      const delta = [0, 0, 0, 0];
      const self = from === null;
      const winners = [];

      if (kind === 'rob') {
        const m = this.melds[from].find(x => x.k === 'kakan' && x.ids.includes(tileId));
        m.k = 'pong';
        m.ids = m.ids.filter(x => x !== tileId);
      }

      for (const w of seats) {
        let win = tileId;
        let sc;
        if (kind === 'flower') {
          sc = { items: [MJ.taiItem(self ? 'eightFlower' : 'sevenRob')] };
          sc.tai = sc.items[0].tai;
        } else {
          const untouched = this.calls === 0 && this.fresh;
          const heavenly = kind === 'tsumo' && untouched && w === this.dealer &&
            this.draws[w] === 0 && this.rivers[w].length === 0;
          const earthly = kind === 'tsumo' && untouched && w !== this.dealer && this.draws[w] === 1;
          // 起手就胡沒有「摸進的那張」，取最後一張顯示
          if (win === null) win = this.hands[w][this.hands[w].length - 1];
          const concealed = this.hands[w].map(typeOf);
          if (kind !== 'tsumo') concealed.push(typeOf(win));
          sc = MJ.score({
            concealed,
            melds: this.melds[w].map(m => ({ k: m.k, t: m.t })),
            flowers: this.flowers[w].map(typeOf),
            win: typeOf(win),
            selfDraw: kind === 'tsumo',
            seatWind: this.windOf(w),
            roundWind: this.round,
            robKong: kind === 'rob',
            kongDraw: this.kongDraw,
            lastTile: this.left() <= 0,
            heavenly, earthly
          });
        }
        const items = sc.items.slice();
        const payers = self ? [0, 1, 2, 3].filter(s => s !== w) : [from];
        const dealerShown = w === this.dealer || (!self && from === this.dealer);
        if (dealerShown) {
          items.push(MJ.taiItem('dealer'));
          if (this.lian) items.push({ name: `連${this.lian}拉${this.lian}`, tai: 2 * this.lian });
        }
        for (const p of payers) {
          const t = sc.tai + (w === this.dealer || p === this.dealer ? dealerTai : 0);
          const amount = base + tai * t;
          delta[p] -= amount;
          delta[w] += amount;
        }
        winners.push({
          seat: w,
          tile: win,
          hand: this.hands[w].filter(id => id !== win),
          items,
          tai: items.reduce((x, y) => x + y.tai, 0),
          dealerPaysExtra: self && w !== this.dealer ? dealerTai : 0
        });
      }
      this.finish({ kind, from, winners, delta }, seats.includes(this.dealer));
    }

    finishDraw() {
      this.finish({ kind: 'draw', from: null, winners: [], delta: [0, 0, 0, 0] }, true);
    }

    finish(result, dealerStays) {
      for (let s = 0; s < 4; s++) this.scores[s] += result.delta[s];
      this.result = Object.assign(result, {
        dealer: this.dealer, lian: this.lian, round: this.round, stays: dealerStays
      });
      this.log(result.kind === 'draw' ? 'exhaust' : result.kind === 'tsumo' ? 'tsumo' : 'hu', {
        seat: result.winners.length ? result.winners[0].seat : this.turn,
        seats: result.winners.map(w => w.seat)
      });
      this.phase = 'over';
      this.claims = this.replies = null;
      this.step++;
      if (dealerStays) {
        this.lian++;
      } else {
        this.lian = 0;
        this.dealer = (this.dealer + 1) % 4;
        if (this.dealer === this.firstDealer) {
          this.round++;
          if (this.round >= this.opt.rounds) this.matchOver = true;
        }
      }
    }

    /* ---------- 給玩家看的資料 ---------- */

    /** 只放這個座位看得到的資訊；別人的手牌、暗槓在牌局結束前都不會送出去。 */
    viewFor(seat) {
      const over = this.phase === 'over';
      const r = this.result;
      const dealer = over ? r.dealer : this.dealer;
      return {
        me: seat,
        step: this.step,
        handNo: this.handNo,
        phase: this.phase,
        dealer,
        firstDealer: this.firstDealer,
        lian: over ? r.lian : this.lian,
        round: over ? r.round : this.round,
        rounds: this.opt.rounds,
        base: this.opt.base,
        tai: this.opt.tai,
        left: Math.max(0, this.left()),
        turn: this.turn,
        last: this.last,
        hand: this.hands[seat].slice(),
        drawn: seat === this.turn ? this.drawn : null,
        opts: this.legal(seat),
        players: [0, 1, 2, 3].map(s => ({
          score: this.scores[s],
          wind: (s - dealer + 4) % 4,
          count: this.hands[s].length,
          hand: over ? this.hands[s].slice() : null,
          flowers: this.flowers[s].slice(),
          river: this.rivers[s].slice(),
          trail: this.trail[s].slice(),
          melds: this.melds[s].map(m => (m.k === 'ankan' && s !== seat && !over)
            ? { k: 'ankan', t: null, ids: null }
            : { k: m.k, t: m.t, ids: m.ids.slice(), from: m.from, got: m.got })
        })),
        result: over ? r : null,
        matchOver: this.matchOver,
        events: this.events.slice()
      };
    }
  }

  MJ.Game = Game;
})(window.MJ);
