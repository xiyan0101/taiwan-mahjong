/*
 * 牌桌：把牌局、四個座位（真人或電腦）與計時接在一起。只在房主的瀏覽器執行。
 *
 * seats[i] = { name, kind: 'human' | 'ai', online, auto, send(view) }
 */
(function (MJ) {
  'use strict';

  const rnd = (a, b) => a + Math.random() * (b - a);
  const RESULT_SECONDS = 25;

  class Table {
    constructor(seats, opt) {
      this.seats = seats;
      for (const s of seats) Object.assign(s, { online: s.online !== false, auto: false, misses: 0 });
      this.opt = opt;
      this.id = Math.random().toString(36).slice(2, 10);
      this.timers = new Set();
      this.armed = [null, null, null, null];
      this.deadline = [0, 0, 0, 0];
      this.total = [0, 0, 0, 0];
      this.ready = new Set();
    }

    start() {
      this.game = new MJ.Game({ rounds: this.opt.rounds, base: this.opt.base, tai: this.opt.tai });
      this.game.deal();
      this.changed(1600);
    }

    destroy() { this.clear(); this.dead = true; }

    clear() {
      for (const t of this.timers) clearTimeout(t);
      this.timers.clear();
    }

    later(ms, fn) {
      const t = setTimeout(() => {
        this.timers.delete(t);
        if (!this.dead) fn();
      }, ms);
      this.timers.add(t);
      return t;
    }

    isBot(s) {
      const p = this.seats[s];
      return p.kind === 'ai' || p.auto || !p.online;
    }

    /** 牌局進到新的決定點：重設所有計時並通知大家。 */
    changed(extra) {
      this.clear();
      const g = this.game;
      this.deadline = [0, 0, 0, 0];
      this.ready.clear();
      this.resultUntil = 0;
      if (g.phase === 'over') {
        if (!g.matchOver) {
          this.resultUntil = Date.now() + RESULT_SECONDS * 1000;
          this.later(RESULT_SECONDS * 1000, () => this.next());
        }
      } else {
        for (let s = 0; s < 4; s++) if (g.legal(s)) this.arm(s, extra || 0);
      }
      this.broadcast();
    }

    arm(s, extra) {
      const g = this.game;
      const step = g.step;
      const turn = g.phase === 'turn';
      clearTimeout(this.armed[s]);
      this.timers.delete(this.armed[s]);
      if (this.isBot(s)) {
        this.armed[s] = this.later(extra + (turn ? rnd(650, 1250) : rnd(450, 850)), () => {
          if (g.step === step && g.legal(s) && this.isBot(s)) this.apply(s, MJ.decide(g.viewFor(s)));
        });
        return;
      }
      const ms = extra + (turn ? this.opt.turnSeconds : this.opt.claimSeconds) * 1000;
      this.total[s] = ms;
      this.deadline[s] = Date.now() + ms;
      // 留一點時間給網路延遲
      this.armed[s] = this.later(ms + 1200, () => {
        if (g.step === step && g.legal(s)) this.timeout(s);
      });
    }

    timeout(s) {
      const g = this.game;
      const p = this.seats[s];
      const o = g.legal(s);
      p.misses++;
      // 連續兩次沒反應就交給電腦代打，直到本人取消
      if (p.misses >= 2) p.auto = true;
      if (o.hu) this.apply(s, { a: 'hu' });
      else if (o.discard) {
        const hand = g.hands[s];
        this.apply(s, { a: 'discard', tile: g.drawn !== null ? g.drawn : hand[hand.length - 1] });
      } else this.apply(s, { a: 'pass' });
    }

    apply(s, a) {
      const g = this.game;
      const step = g.step;
      if (!g.act(s, a)) { this.sendTo(s); return false; }
      if (g.step !== step) this.changed();
      else this.sendTo(s); // 已回應，但還在等別人
      return true;
    }

    /** 真人送來的動作。step 對不上代表牌局已經往前走，直接忽略。 */
    input(s, step, a) {
      if (!this.game || this.game.phase === 'over' || step !== this.game.step) return this.sendTo(s);
      this.seats[s].misses = 0;
      this.apply(s, a);
    }

    setReady(s) {
      if (!this.game || this.game.phase !== 'over' || this.game.matchOver) return;
      this.ready.add(s);
      const all = [0, 1, 2, 3].every(i => this.isBot(i) || this.ready.has(i));
      if (all) this.next(); else this.broadcast();
    }

    next() {
      if (this.game.nextHand()) this.changed(1600);
    }

    setAuto(s, on) {
      this.seats[s].auto = !!on;
      this.seats[s].misses = 0;
      this.rearm(s);
    }

    setOnline(s, on) {
      if (this.seats[s].online === on) return;
      this.seats[s].online = on;
      if (on) { this.seats[s].auto = false; this.seats[s].misses = 0; }
      this.rearm(s);
    }

    /** 真人與電腦代打互換時，若正輪到他就重新計時。 */
    rearm(s) {
      const g = this.game;
      if (!g) return;
      if (g.phase === 'over') {
        if (!g.matchOver && [0, 1, 2, 3].every(i => this.isBot(i) || this.ready.has(i)) &&
            [0, 1, 2, 3].some(i => !this.isBot(i))) return this.next();
      } else if (g.legal(s)) {
        this.deadline[s] = 0;
        this.arm(s, 0);
      }
      this.broadcast();
    }

    viewFor(s) {
      const v = this.game.viewFor(s);
      const now = Date.now();
      v.table = this.id;
      v.players.forEach((p, i) => {
        const seat = this.seats[i];
        p.name = seat.name;
        p.ai = seat.kind === 'ai';
        p.online = seat.online;
        p.auto = seat.auto;
        p.ready = v.phase === 'over' && (this.isBot(i) || this.ready.has(i));
      });
      v.timer = v.opts && this.deadline[s]
        ? { ms: Math.max(0, this.deadline[s] - now), total: this.total[s] } : null;
      v.nextIn = this.resultUntil ? Math.max(0, this.resultUntil - now) : 0;
      return v;
    }

    sendTo(s) {
      const p = this.seats[s];
      if (p.kind === 'human' && p.online && p.send && this.game) p.send(this.viewFor(s));
    }

    broadcast() { for (let s = 0; s < 4; s++) this.sendTo(s); }
  }

  MJ.Table = Table;
})(window.MJ);
