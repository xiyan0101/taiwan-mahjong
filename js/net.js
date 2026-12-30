/*
 * 連線：用 WebRTC（PeerJS）讓四個瀏覽器直接互連，不需要自己的伺服器。
 *
 * 房主（Host）的瀏覽器負責洗牌、判定與計時，其他人（Guest）只收到自己看得到的資料。
 *
 * 隨機配對：
 *   大廳有幾個固定的識別碼（大廳格）。按下配對時先搶第 0 格——
 *     搶到   → 自己開房，並在這一格回答「房號是多少」。
 *     被占用 → 向占用的人問房號，然後加入。
 *   湊滿四人或開打後，房主就放開那一格，讓下一批人使用。
 */
(function (MJ) {
  'use strict';

  const CFG = MJ.CONFIG;
  const PREFIX = `${CFG.prefix}-${CFG.protocol}-`;
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const BOT_NAMES = ['滷肉飯', '珍珠奶茶', '蚵仔煎', '臭豆腐', '刈包', '芒果冰', '鹽酥雞', '豆花'];
  const HEARTBEAT = 4000;
  const SILENCE = 15000;
  const FILL_AFTER = 45000;

  MJ.SAYINGS = ['快一點啦！', '好牌！', '差一張…', '歹勢歹勢', '謝謝老闆', '再來再來'];

  MJ.cleanName = function (s) {
    const t = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, '')
      .replace(/\s+/g, ' ').trim();
    return Array.from(t).slice(0, 8).join('') || '無名氏';
  };
  MJ.cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

  const wait = ms => new Promise(r => setTimeout(r, ms));
  const randomCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(MJ.cryptoRand() * CODE_CHARS.length)]).join('');
  const isObj = m => m !== null && typeof m === 'object' && !Array.isArray(m);

  class NetError extends Error {
    constructor(code, text) { super(text); this.code = code; }
  }
  MJ.NetError = NetError;

  /* ---------- PeerJS 包裝 ---------- */

  // 固定版本並驗證雜湊，CDN 上的檔案若被改過瀏覽器會拒絕執行
  const LIB_HASH = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
  const LIB_URLS = [
    'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
    'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'
  ];

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.integrity = LIB_HASH;
      s.crossOrigin = 'anonymous';
      s.onload = resolve;
      s.onerror = () => { s.remove(); reject(); };
      document.head.append(s);
    });
  }

  let loading = null;
  /** 要連線時才載入，單機練習不需要。 */
  function loadLib() {
    if (typeof window.Peer === 'function') return Promise.resolve();
    if (!loading) {
      loading = loadScript(LIB_URLS[0]).catch(() => loadScript(LIB_URLS[1])).catch(() => {
        loading = null;
        throw new NetError('lib', '連線元件沒有載入，請檢查網路後再試一次。');
      });
    }
    return loading;
  }

  async function openPeer(id) {
    await loadLib();
    return new Promise((resolve, reject) => {
      const peer = id ? new Peer(id, CFG.peer) : new Peer(CFG.peer);
      const timer = setTimeout(() => done(new NetError('network', '連不上配對伺服器，請稍後再試。')), 12000);
      let settled = false;
      function done(err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) { peer.destroy(); reject(err); } else resolve(peer);
      }
      peer.on('open', () => done());
      peer.on('error', e => done(e.type === 'unavailable-id'
        ? new NetError('taken', '識別碼已被使用')
        : new NetError('network', '連不上配對伺服器，請稍後再試。')));
    });
  }

  function dial(peer, id, ms) {
    return new Promise((resolve, reject) => {
      const conn = peer.connect(id, { reliable: true, serialization: 'json' });
      if (!conn) return reject(new NetError('network', '連線中斷'));
      const onPeerError = e => {
        if (e.type !== 'peer-unavailable' || String(e.message).includes(id)) done(new NetError('gone', '找不到這個房間，請確認房號，或請房主重新開房。'));
      };
      const timer = setTimeout(() => done(new NetError('timeout', '對方沒有回應')), ms);
      let settled = false;
      function done(err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        peer.off('error', onPeerError);
        if (err) { conn.close(); reject(err); } else resolve(conn);
      }
      peer.on('error', onPeerError);
      conn.on('open', () => done());
      conn.on('error', () => done(new NetError('gone', '連線失敗')));
      conn.on('close', () => done(new NetError('gone', '連線失敗')));
    });
  }

  /** 等對方的第一則訊息。 */
  function firstMessage(conn, ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new NetError('timeout', '對方沒有回應')), ms);
      conn.once('data', m => { clearTimeout(timer); resolve(isObj(m) ? m : {}); });
      conn.once('close', () => { clearTimeout(timer); reject(new NetError('gone', '連線中斷')); });
    });
  }

  /** 與配對伺服器的連線斷掉時自動接回；已建立的玩家連線不受影響。 */
  function keepRegistered(peer) {
    let delay = 1500;
    peer.on('open', () => { delay = 1500; });
    peer.on('disconnected', () => {
      if (peer.destroyed) return;
      setTimeout(() => {
        if (!peer.destroyed && peer.disconnected) peer.reconnect();
      }, delay);
      delay = Math.min(delay * 2, 30000);
    });
  }

  const send = (conn, m) => { if (conn && conn.open) try { conn.send(m); } catch (e) { /* 斷線由 close 處理 */ } };

  /* ---------- 房主 ---------- */

  /*
   * cb: { lobby(info), view(view), say(seat, i), moved(guestSession) }
   */
  class Host {
    constructor(name, opt, cb) {
      this.isHost = true;
      this.cb = cb;
      this.opt = Object.assign({
        open: false, rounds: 1, lineup: 'expert', turnSeconds: CFG.turnSeconds, claimSeconds: CFG.claimSeconds,
        base: CFG.base, tai: CFG.tai
      }, opt);
      this.opt.reader = MJ.Reader.load();
      this.members = [{ name: MJ.cleanName(name), local: true, online: true }];
      this.code = null;
      this.opened = new Promise(r => { this.markOpened = r; });
      this.startAt = 0;
      this.table = null;
    }

    /* 開房 */

    async open() {
      for (let i = 0; ; i++) {
        const code = randomCode();
        try {
          this.peer = await openPeer(PREFIX + 'room-' + code);
          this.code = code;
          break;
        } catch (e) {
          if (e.code !== 'taken' || i > 4) throw e;
        }
      }
      if (this.closed) { this.peer.destroy(); return; }
      keepRegistered(this.peer);
      this.peer.on('connection', c => this.incoming(c));
      this.markOpened();
      this.beat = setInterval(() => this.heartbeat(), HEARTBEAT);
      this.tell();
    }

    /** 在大廳格回答詢問，讓別人找得到這個房間。 */
    attachBeacon(peer, slot) {
      this.dropBeacon();
      this.beacon = peer;
      this.slot = slot;
      keepRegistered(peer);
      peer.on('connection', c => {
        c.on('open', async () => {
          await this.opened; // 剛搶到大廳格時房號可能還沒準備好
          send(c, this.joinable() ? { t: 'room', code: this.code } : { t: 'busy' });
          setTimeout(() => c.close(), 3000);
        });
      });
      if (slot > 0) this.settleDown();
    }

    dropBeacon() {
      if (this.beacon) this.beacon.destroy();
      this.beacon = null;
      clearTimeout(this.settleTimer);
    }

    joinable() { return !this.closed && !this.table && this.members.length < 4; }

    /** 占到後面的大廳格時，定期往前面的格子靠，避免大家分散在不同格等人。 */
    settleDown() {
      clearTimeout(this.settleTimer);
      this.settleTimer = setTimeout(async () => {
        if (!this.beacon || !this.joinable()) return;
        for (let s = 0; s < this.slot; s++) {
          let peer = null;
          try { peer = await openPeer(PREFIX + 'lobby-' + s); } catch (e) { if (e.code !== 'taken') break; }
          if (!this.beacon || !this.joinable()) { if (peer) peer.destroy(); return; }
          if (peer) return this.attachBeacon(peer, s);
          if (this.members.length > 1) continue;
          const guest = await askAndJoin(s, this.members[0].name, this.cb).catch(() => null);
          if (!guest) continue;
          if (this.members.length > 1 || this.closed) { guest.leave(); this.tell(); return; }
          this.leave();
          this.cb.moved(guest);
          return;
        }
        if (this.beacon) this.settleDown();
      }, 7000 + Math.random() * 4000);
    }

    async ensureBeacon() {
      if (!this.opt.open || this.beacon || !this.joinable() || this.seeking) return;
      this.seeking = true;
      for (let s = 0; s < CFG.lobbySlots; s++) {
        try {
          const peer = await openPeer(PREFIX + 'lobby-' + s);
          if (this.joinable()) this.attachBeacon(peer, s); else peer.destroy();
          break;
        } catch (e) { if (e.code !== 'taken') break; }
      }
      this.seeking = false;
    }

    /* 玩家進出 */

    incoming(conn) {
      let member = null;
      const greet = setTimeout(() => { if (!member) conn.close(); }, 10000);
      conn.on('data', m => {
        if (!isObj(m) || this.closed) return;
        if (!member) {
          if (m.t !== 'join') return;
          clearTimeout(greet);
          member = this.admit(conn, m);
          return;
        }
        if (member.conn !== conn) return;
        member.seen = Date.now();
        this.receive(member, m);
      });
      conn.on('close', () => { if (member && member.conn === conn) this.lost(member); });
    }

    admit(conn, m) {
      const refuse = why => { send(conn, { t: 'no', why }); setTimeout(() => conn.close(), 1500); return null; };
      if (m.v !== CFG.protocol) return refuse('version');
      if (typeof m.token !== 'string' || !/^[0-9a-f]{32}$/.test(m.token)) return refuse('bad');
      const back = this.members.find(x => x.token === m.token);
      if (back) {
        const old = back.conn;
        back.conn = conn;
        back.seen = Date.now();
        back.online = true;
        if (old && old !== conn) {
          send(old, { t: 'moved' });
          setTimeout(() => old.close(), 800);
        }
        send(conn, { t: 'joined', code: this.code });
        if (this.table && back.seat !== undefined) {
          this.table.setOnline(back.seat, true);
          this.table.sendTo(back.seat);
        } else this.tell();
        return back;
      }
      if (this.table) return refuse('started');
      if (this.members.length >= 4) return refuse('full');
      const member = { name: MJ.cleanName(m.name), token: m.token, conn, online: true, seen: Date.now() };
      this.members.push(member);
      send(conn, { t: 'joined', code: this.code });
      this.headcount();
      return member;
    }

    lost(member) {
      member.online = false;
      member.conn = null;
      if (this.table) {
        if (member.seat !== undefined) this.table.setOnline(member.seat, false);
      } else {
        this.members = this.members.filter(x => x !== member);
        this.headcount();
      }
    }

    receive(member, m) {
      const s = member.seat;
      if (m.t === 'leave') {
        const c = member.conn;
        this.lost(member);
        if (c) c.close();
      } else if (this.table && s !== undefined) {
        if (m.t === 'act' && isObj(m.a) && Number.isInteger(m.n)) this.table.input(s, m.n, m.a);
        else if (m.t === 'ready') this.table.setReady(s);
        else if (m.t === 'auto') this.table.setAuto(s, m.on === true);
        else if (m.t === 'say') this.relaySay(member, m.i);
      }
    }

    relaySay(member, i) {
      if (!Number.isInteger(i) || !MJ.SAYINGS[i]) return;
      const now = Date.now();
      if (now - (member.said || 0) < 1500) return;
      member.said = now;
      this.cb.say(member.seat, i);
      for (const x of this.members) if (x.conn) send(x.conn, { t: 'say', s: member.seat, i });
    }

    heartbeat() {
      const now = Date.now();
      for (const m of this.members.slice()) {
        if (m.local || !m.conn) continue;
        if (now - m.seen > SILENCE) {
          const c = m.conn;
          this.lost(m);
          c.close();
        } else send(m.conn, { t: 'hb' });
      }
    }

    /** 人數變動時調整自動開打的時間。只有房主一人時會一直等。 */
    headcount() {
      if (this.opt.open) {
        const n = this.members.length;
        const now = Date.now();
        if (n === 4) this.startAt = now + 3000;
        else if (n === 1) this.startAt = 0;
        else if (!this.startAt || this.startAt - now < 20000) this.startAt = now + (this.startAt ? 20000 : FILL_AFTER);
        clearTimeout(this.startTimer);
        if (this.startAt) this.startTimer = setTimeout(() => this.start(), this.startAt - now);
        if (n === 4) this.dropBeacon(); else this.ensureBeacon();
      }
      this.tell();
    }

    tell() {
      if (this.table || this.closed) return;
      const info = you => ({
        code: this.code,
        open: this.opt.open,
        rounds: this.opt.rounds,
        you,
        players: this.members.map(m => ({ name: m.name, host: !!m.local })),
        startIn: this.startAt ? Math.max(0, this.startAt - Date.now()) : 0
      });
      this.members.forEach((m, i) => (m.local ? this.cb.lobby(info(i)) : send(m.conn, { t: 'lobby', info: info(i) })));
    }

    /* 開打 */

    /** 不足四人由電腦補位，座位隨機。 */
    start() {
      if (this.table || this.closed) return;
      clearTimeout(this.startTimer);
      this.dropBeacon();
      const bots = MJ.shuffle(BOT_NAMES.slice());
      const seats = this.members.map(m => ({
        name: m.name, kind: 'human', online: m.online, member: m, learn: !!m.local,
        send: m.local ? v => this.cb.view(v) : view => send(m.conn, { t: 'view', view })
      }));
      const styles = MJ.LINEUPS[this.opt.lineup] || MJ.LINEUPS.expert;
      for (let i = 0; seats.length < 4; i++) seats.push({ name: bots.pop(), kind: 'ai', bot: { style: styles[i] } });
      MJ.shuffle(seats);
      seats.forEach((s, i) => { if (s.member) s.member.seat = i; });
      this.table = new MJ.Table(seats, this.opt);
      this.table.start();
    }

    /* 房主自己的操作，介面與 Guest 相同 */

    get me() { return this.members[0].seat; }
    get minds() { return this.table ? this.table.minds : null; }
    act(n, a) { this.table.input(this.me, n, a); }
    ready() { this.table.setReady(this.me); }
    auto(on) { this.table.setAuto(this.me, on); }
    say(i) { this.relaySay(this.members[0], i); }

    rematch() {
      if (!this.table || !this.table.game.matchOver) return;
      this.table.destroy();
      this.table = null;
      this.members = this.members.filter(m => m.online);
      this.start();
    }

    hasGuests() { return this.members.some(m => m.conn); }

    leave() {
      if (this.closed) return;
      for (const m of this.members) send(m.conn, { t: 'bye' });
      this.closed = true;
      clearInterval(this.beat);
      clearTimeout(this.startTimer);
      this.dropBeacon();
      if (this.table) this.table.destroy();
      const p = this.peer;
      if (p) setTimeout(() => p.destroy(), 400); // 留時間把 bye 送出去
    }
  }

  /* ---------- 加入的玩家 ---------- */

  const WHY = {
    version: '遊戲版本不同，請重新整理網頁後再試。',
    started: '這一桌已經開打了。',
    full: '這一桌已經滿了。',
    bad: '無法加入這個房間。'
  };

  function myToken() {
    const KEY = 'mj-token';
    let t = null;
    try { t = sessionStorage.getItem(KEY); } catch (e) { /* 無法使用儲存空間時每次產生新的 */ }
    if (!t || !/^[0-9a-f]{32}$/.test(t)) {
      t = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      try { sessionStorage.setItem(KEY, t); } catch (e) { /* 同上 */ }
    }
    return t;
  }

  const SEAT_KEY = 'mj-seat';
  /** 重新整理網頁後，用來回到原本的牌桌。 */
  MJ.savedSeat = {
    get() { try { return MJ.cleanCode(sessionStorage.getItem(SEAT_KEY)) || null; } catch (e) { return null; } },
    set(code) { try { sessionStorage.setItem(SEAT_KEY, code); } catch (e) { /* 忽略 */ } },
    clear() { try { sessionStorage.removeItem(SEAT_KEY); } catch (e) { /* 忽略 */ } }
  };

  /*
   * cb: { lobby(info), view(view), say(seat, i), link(ok), end(text) }
   */
  class Guest {
    constructor(name, cb) {
      this.isHost = false;
      this.name = MJ.cleanName(name);
      this.cb = cb;
    }

    async join(code, peer) {
      this.code = MJ.cleanCode(code);
      if (this.code.length !== 5) throw new NetError('code', '房號是 5 個英文字母或數字。');
      this.peer = peer || await openPeer();
      try { await this.connect(); } catch (e) {
        this.peer.destroy();
        throw e;
      }
      if (this.closed) return this.peer.destroy();
      this.beat = setInterval(() => {
        send(this.conn, { t: 'hb' });
        if (this.conn && Date.now() - this.seen > SILENCE) this.conn.close();
      }, HEARTBEAT);
    }

    async connect() {
      const conn = await dial(this.peer, PREFIX + 'room-' + this.code, 12000);
      const first = firstMessage(conn, 8000);
      send(conn, { t: 'join', v: CFG.protocol, name: this.name, token: myToken() });
      const m = await first;
      if (m.t !== 'joined') {
        conn.close();
        throw new NetError(m.why || 'bad', WHY[m.why] || WHY.bad);
      }
      this.conn = conn;
      this.seen = Date.now();
      MJ.savedSeat.set(this.code);
      conn.on('data', x => { if (this.conn === conn) this.receive(x); });
      conn.on('close', () => { if (this.conn === conn) this.dropped(); });
    }

    receive(m) {
      this.seen = Date.now();
      if (!isObj(m) || this.closed) return;
      if (m.t === 'lobby' && isObj(m.info)) this.cb.lobby(m.info);
      else if (m.t === 'view' && isObj(m.view)) this.cb.view(m.view);
      else if (m.t === 'say' && Number.isInteger(m.s) && Number.isInteger(m.i)) this.cb.say(m.s, m.i);
      else if (m.t === 'bye') this.finish('房主離開了，牌局結束。');
      else if (m.t === 'moved') this.finish('你已經在另一個分頁加入這一桌。');
    }

    async dropped() {
      this.conn = null;
      if (this.closed) return;
      this.cb.link(false);
      const until = Date.now() + 60000;
      while (!this.closed && Date.now() < until) {
        await wait(1500);
        if (this.closed) return;
        try {
          if (!this.peer || this.peer.destroyed || this.peer.disconnected) {
            if (this.peer) this.peer.destroy();
            this.peer = await openPeer();
          }
          await this.connect();
          if (this.closed) return this.peer.destroy();
          this.cb.link(true);
          return;
        } catch (e) {
          if (e.code === 'started' || e.code === 'full' || e.code === 'version') break;
        }
      }
      this.finish('和房主的連線中斷，無法接回牌局。');
    }

    finish(text) {
      if (this.closed) return;
      this.leave();
      this.cb.end(text);
    }

    act(n, a) { send(this.conn, { t: 'act', n, a }); }
    ready() { send(this.conn, { t: 'ready' }); }
    auto(on) { send(this.conn, { t: 'auto', on }); }
    say(i) { send(this.conn, { t: 'say', i }); }

    leave() {
      if (this.closed) return;
      this.closed = true;
      clearInterval(this.beat);
      MJ.savedSeat.clear();
      send(this.conn, { t: 'leave' });
      const p = this.peer;
      if (p) setTimeout(() => p.destroy(), 400);
    }
  }

  /* ---------- 隨機配對 ---------- */

  async function askAndJoin(slot, name, cb) {
    const peer = await openPeer();
    try {
      const conn = await dial(peer, PREFIX + 'lobby-' + slot, 9000);
      const m = await firstMessage(conn, 5000);
      conn.close();
      if (m.t !== 'room') throw new NetError('busy', '這一桌滿了');
      const guest = new Guest(name, cb);
      await guest.join(m.code, peer);
      return guest;
    } catch (e) {
      peer.destroy();
      throw e;
    }
  }

  /** 回傳 Host 或 Guest。stopped() 為真時中止。 */
  MJ.quickMatch = async function (name, cb, stopped) {
    for (let round = 0; round < 2; round++) {
      for (let slot = 0; slot < CFG.lobbySlots; slot++) {
        if (stopped()) return null;
        let peer = null;
        try { peer = await openPeer(PREFIX + 'lobby-' + slot); } catch (e) { if (e.code !== 'taken') throw e; }
        if (stopped()) { if (peer) peer.destroy(); return null; }
        if (peer) {
          const host = new Host(name, { open: true }, cb);
          host.attachBeacon(peer, slot);
          try { await host.open(); } catch (e) { host.leave(); throw e; }
          if (stopped()) { host.leave(); return null; }
          return host;
        }
        try {
          const guest = await askAndJoin(slot, name, cb);
          if (stopped()) { guest.leave(); return null; }
          return guest;
        } catch (e) {
          if (e.code === 'network' || e.code === 'lib') throw e;
        }
      }
    }
    throw new NetError('crowded', '目前配對的人太多，請再按一次。');
  };

  MJ.Host = Host;
  MJ.Guest = Guest;
})(window.MJ);
