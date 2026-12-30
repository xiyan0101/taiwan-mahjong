/* 首頁操作，以及把連線（session）與畫面接起來。 */
(function (MJ) {
  'use strict';

  const $ = id => document.getElementById(id);
  const ui = MJ.ui;
  let session = null;
  let attempt = 0; // 每次開始或取消都加一，讓過期的非同步流程自行停止

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 忽略 */ } }
  };

  function myName() {
    const raw = $('nick').value.trim();
    const name = raw ? MJ.cleanName(raw) : '玩家' + Math.floor(100 + Math.random() * 900);
    $('nick').value = name;
    store.set('mj-name', name);
    return name;
  }
  function message(text) { $('home-msg').textContent = text || ''; }

  function setSession(s) {
    session = s;
    ui.use(s);
  }

  /** 每個 session 各自一組 callback，換桌之後舊的就失效。 */
  function callbacks(id) {
    const live = fn => (...a) => { if (id === attempt) fn(...a); };
    return {
      lobby: live(info => ui.renderWait(info)),
      view: live(v => ui.render(v)),
      say: live((s, i) => ui.talk(s, i)),
      link: live(ok => ui.link(ok)),
      end: live(text => goHome(text)),
      moved: live(guest => setSession(guest))
    };
  }

  function goHome(text) {
    attempt++;
    if (session) session.leave();
    setSession(null);
    ui.reset();
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    message(text);
    ui.show('home');
  }

  /** 執行一段連線流程；失敗就回首頁並說明原因。 */
  async function connect(title, note, run) {
    const name = myName();
    message('');
    const id = ++attempt;
    ui.use(null);
    ui.reset();
    ui.renderWait({ title, note, players: [{ name }], you: 0 });
    try {
      const s = await run(name, callbacks(id), () => id !== attempt);
      if (id !== attempt) { if (s) s.leave(); return; }
      if (s) setSession(s);
      if (s && s.isHost) s.tell();
    } catch (e) {
      if (id !== attempt) return;
      if (!(e instanceof MJ.NetError)) console.error(e);
      goHome(e instanceof MJ.NetError ? e.message : '發生錯誤，請重新整理後再試。');
    }
  }

  /** 開房與單機共用的設定。 */
  function roomOptions() {
    const lineup = $('lineup').value;
    store.set('mj-lineup', lineup);
    return { rounds: Number($('rounds').value) || 1, lineup };
  }

  function solo() {
    const name = myName();
    message('');
    const id = ++attempt;
    ui.reset();
    const host = new MJ.Host(name, roomOptions(), callbacks(id));
    setSession(host);
    host.start();
  }

  const match = () => connect('隨機配對', '正在找人…', (name, cb, stopped) => MJ.quickMatch(name, cb, stopped));

  const openRoom = () => connect('好友房', '正在開房…', async (name, cb) => {
    const host = new MJ.Host(name, roomOptions(), cb);
    await host.open();
    return host;
  });

  function joinRoom(code, title) {
    return connect(title || `加入 ${code}`, '正在連到房主…', async (name, cb) => {
      const g = new MJ.Guest(name, cb);
      setSession(g);
      await g.join(code);
      return g;
    });
  }

  function askLeave() {
    const d = $('ask-leave');
    const over = session && session.isHost && session.table && session.table.game.matchOver;
    if (over) return goHome();
    $('leave-text').textContent = session && session.isHost
      ? (session.hasGuests() ? '你是房主，離開後整桌都會結束。' : '這一場不會保留。')
      : '你的位子會交給電腦代打。';
    d.returnValue = '';
    d.showModal();
  }

  function hero() {
    const h1 = document.querySelector('.hero-tiles');
    for (let i = 0; i < 4; i++) h1.append(MJ.tileEl('h' + i));
    const row = document.querySelector('.hero-row');
    // 大三元碰碰胡的牌面
    for (const t of [31, 31, 31, 32, 32, 32, 33, 33, 33, 9, 9, 9, 18, 18, 18, 0, 0]) row.append(MJ.tileEl('t' + t));
  }

  function init() {
    ui.init();
    hero();
    $('nick').value = store.get('mj-name') || '';
    const lineup = store.get('mj-lineup');
    if (lineup && MJ.LINEUPS[lineup]) $('lineup').value = lineup;

    $('home-form').addEventListener('submit', e => { e.preventDefault(); match(); });
    $('go-solo').addEventListener('click', solo);
    $('go-room').addEventListener('click', openRoom);
    $('code').addEventListener('input', e => { e.target.value = MJ.cleanCode(e.target.value); });
    $('join-form').addEventListener('submit', e => {
      e.preventDefault();
      const code = MJ.cleanCode($('code').value);
      if (code.length !== 5) { message('房號是 5 個英文字母或數字。'); $('code').focus(); return; }
      joinRoom(code);
    });
    $('wait-leave').addEventListener('click', () => goHome());
    $('wait-start').addEventListener('click', () => session && session.isHost && session.start());
    $('copy-link').addEventListener('click', async () => {
      const link = location.href.split(/[?#]/)[0] + '#room=' + $('wait-code-text').textContent;
      const b = $('copy-link');
      try {
        await navigator.clipboard.writeText(link);
        b.textContent = '已複製';
      } catch (e) {
        window.prompt('複製這個連結：', link);
      }
      setTimeout(() => { b.textContent = '複製邀請連結'; }, 1800);
    });
    $('t-leave').addEventListener('click', askLeave);
    $('ask-leave').addEventListener('close', () => { if ($('ask-leave').returnValue === 'go') goHome(); });
    for (const b of document.querySelectorAll('[data-open]')) {
      b.addEventListener('click', () => {
        if (b.dataset.open === 'memory') ui.drawMemory(MJ.Reader.load());
        $(b.dataset.open).showModal();
      });
    }
    // 清掉就救不回來，所以要按兩次
    const forget = $('forget');
    const ask = on => { forget.textContent = on ? '再按一次就清除' : '清除記憶'; };
    forget.addEventListener('click', () => {
      if (forget.textContent === '清除記憶') return ask(true);
      MJ.Reader.forget();
      ui.drawMemory(new MJ.Reader());
      ask(false);
    });
    $('memory').addEventListener('close', () => ask(false));
    window.addEventListener('beforeunload', e => {
      if (session && session.isHost && session.table && session.hasGuests()) e.preventDefault();
    });

    ui.show('home');

    const seat = MJ.savedSeat.get();
    const invited = /^#room=([A-Za-z0-9]{5})$/.exec(location.hash);
    if (seat) {
      MJ.savedSeat.clear();
      joinRoom(seat, '回到牌桌');
    } else if (invited) {
      $('code').value = MJ.cleanCode(invited[1]);
      message(`朋友邀你加入 ${$('code').value}。取好暱稱後按「加入」。`);
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  MJ.app = { goHome, get session() { return session; } };
  init();
})(window.MJ);
