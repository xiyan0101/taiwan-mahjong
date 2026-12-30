/* 在瀏覽器開啟 tests/index.html 就會執行。 */
(function (MJ) {
  'use strict';
  let pass = 0, fail = 0;
  const logBox = document.getElementById('log');
  function line(ok, text) {
    ok ? pass++ : fail++;
    const p = document.createElement('pre');
    p.className = ok ? 'ok' : 'bad';
    p.textContent = (ok ? '通過 ' : '失敗 ') + text;
    logBox.append(p);
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function eq(name, got, want) {
    const ok = same(got, want);
    line(ok, ok ? name : `${name}\n  得到 ${JSON.stringify(got)}\n  應為 ${JSON.stringify(want)}`);
  }

  /** '123m 55p 777s 東東東' → type 陣列（m 萬 p 筒 s 條） */
  function T(str) {
    const out = [];
    for (const part of str.trim().split(/\s+/)) {
      const m = part.match(/^(\d+)([mps])$/);
      if (m) for (const d of m[1]) out.push('mps'.indexOf(m[2]) * 9 + Number(d) - 1);
      else for (const ch of part) {
        const h = '東南西北中發白'.indexOf(ch);
        out.push(h >= 0 ? 27 + h : 34 + '春夏秋冬梅蘭竹菊'.indexOf(ch));
      }
    }
    return out;
  }
  const one = s => T(s)[0];
  const meld = s => {
    const [k, tiles] = s.split(':');
    return { k, t: Math.min(...T(tiles)) };
  };
  function score(hand, win, opt) {
    const o = Object.assign({ melds: [], flowers: '', seatWind: 1, roundWind: 0, selfDraw: false }, opt);
    const r = MJ.score(Object.assign(o, {
      concealed: T(hand), win: one(win), melds: o.melds.map(meld), flowers: o.flowers ? T(o.flowers) : []
    }));
    return r && { tai: r.tai, names: r.items.map(i => i.name).sort() };
  }
  function tai(name, hand, win, opt, want, names) {
    const r = score(hand, win, opt);
    if (!r) return line(false, name + '：判定為沒胡');
    eq(`${name} = ${want} 台`, { tai: r.tai, names: r.names }, { tai: want, names: names.slice().sort() });
  }

  function mulberry(a) {
    return () => {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ---------- 胡牌與聽牌 ---------- */
  const win = s => MJ.isWin(MJ.countTypes(T(s)), 5);
  eq('五組順子加一對可以胡', win('123m 456m 789m 123p 456p 99s'), true);
  eq('差一張不能胡', win('123m 456m 789m 123p 457p 99s'), false);
  eq('七對不算胡', win('1122m 3344p 5566s 東東南南 西'), false);
  eq('張數不對不算胡', win('123m 456m 99s'), false);
  eq('字牌不能組順子', win('東南西 123m 456m 789m 123p 99s'), false);
  eq('不能跨花色組順子', win('89m1p 123m 456m 789m 123p 99s'), false);
  const waits = s => MJ.waits(MJ.countTypes(T(s)), 5).map(MJ.tileName);
  eq('兩面聽', waits('123m 456m 789m 123p 45p 99s'), ['三筒', '六筒']);
  eq('單吊', waits('123m 456m 789m 123p 456p 東'), ['東風']);
  eq('兩碰', waits('123m 456m 789m 123p 99s 東東'), ['九條', '東風']);
  eq('多面聽', waits('2345678m 123p 456p 789p'), ['二萬', '五萬', '八萬']);

  /* ---------- 台數 ---------- */
  tai('平胡', '99s 678s', '6s', { melds: ['chi:123m', 'chi:456m', 'chi:789m', 'chi:123p'] }, 2, ['平胡']);
  tai('門清平胡', '123m 456m 789m 123p 456p 99s', '6p', {}, 3, ['門清', '平胡']);
  tai('嵌張不是平胡', '99s 678s', '7s', { melds: ['chi:123m', 'chi:456m', 'chi:789m', 'chi:123p'] }, 1, ['獨聽']);
  tai('有花就沒有平胡', '99s 678s', '6s',
    { melds: ['chi:123m', 'chi:456m', 'chi:789m', 'chi:123p'], flowers: '春' }, 0, []);
  tai('門清一摸三', '123m 456m 789m 123p 456p 99s', '6p', { selfDraw: true }, 3, ['門清自摸']);
  tai('暗槓仍算門清', '456m 789m 123p 456p 99s', '6p', { selfDraw: true, melds: ['ankan:1111m'] }, 3, ['門清自摸']);
  tai('全求人', '99s', '9s', { melds: ['chi:123m', 'chi:456m', 'pong:777m', 'chi:123p', 'chi:456p'] }, 2, ['全求人']);
  tai('半求人', '99s', '9s',
    { selfDraw: true, melds: ['chi:123m', 'chi:456m', 'pong:777m', 'chi:123p', 'chi:456p'] }, 2, ['自摸', '半求人']);
  tai('南家門風', '456p 99s', '6p', { melds: ['pong:南南南', 'chi:456m', 'chi:789m', 'chi:123p'] }, 1, ['門風・南']);
  tai('東風圈東家雙風', '456p 99s', '6p',
    { seatWind: 0, melds: ['pong:東東東', 'chi:456m', 'chi:789m', 'chi:123p'] }, 2, ['門風・東', '圈風・東']);
  tai('紅中', '456p 99s', '6p', { melds: ['kong:中中中中', 'chi:456m', 'chi:789m', 'chi:123p'] }, 1, ['紅中']);
  tai('正花', '456p 99s', '6p', { melds: ['pong:222m', 'chi:456m', 'chi:789m', 'chi:123p'], flowers: '夏蘭春' }, 2,
    ['正花・夏', '正花・蘭']);
  tai('花槓不另計該組正花', '456p 99s', '6p',
    { melds: ['pong:222m', 'chi:456m', 'chi:789m', 'chi:123p'], flowers: '春夏秋冬蘭' }, 3, ['花槓', '正花・蘭']);
  tai('碰碰胡', '333s 99p', '3s', { melds: ['pong:222m', 'pong:444m', 'pong:888m', 'kakan:111p'] }, 4, ['碰碰胡']);
  tai('胡別人湊成的刻子不算暗刻', '222m 444m 888p 99p', '8p', { melds: ['chi:123s', 'chi:456s'] }, 0, []);
  tai('自摸湊成的刻子算暗刻', '222m 444m 888p 99p', '8p', { selfDraw: true, melds: ['chi:123s', 'chi:456s'] }, 3,
    ['自摸', '三暗刻']);
  tai('四暗刻', '222m 444m 555p 777s 99p', '9p', { melds: ['chi:123s'] }, 6, ['四暗刻', '獨聽']);
  tai('五暗刻', '222m 444m 888p 666s 111s 99p', '1s', { selfDraw: true }, 15, ['門清自摸', '五暗刻', '碰碰胡']);
  tai('混一色', '456m 99m', '6m', { melds: ['chi:123m', 'pong:西西西', 'chi:789m', 'chi:234m'] }, 4, ['混一色']);
  tai('清一色', '456m 99m', '6m', { melds: ['chi:123m', 'chi:123m', 'chi:678m', 'chi:234m'] }, 10, ['清一色', '平胡']);
  tai('小三元', '456p 白白', '6p', { melds: ['pong:中中中', 'pong:發發發', 'chi:123m', 'chi:789s'] }, 4, ['小三元']);
  tai('大三元', '456p 99s', '6p', { melds: ['pong:中中中', 'pong:發發發', 'pong:白白白', 'chi:789s'] }, 8, ['大三元']);
  tai('小四喜', '456p 北北', '6p', { melds: ['pong:東東東', 'pong:南南南', 'pong:西西西', 'chi:789s'] }, 8, ['小四喜']);
  tai('大四喜', '456p 99s', '6p', { melds: ['pong:東東東', 'pong:南南南', 'pong:西西西', 'pong:北北北'] }, 16, ['大四喜']);
  tai('字一色加大三元', '東東東 南南', '東',
    { seatWind: 3, roundWind: 3, melds: ['pong:中中中', 'pong:發發發', 'pong:白白白', 'pong:西西西'] }, 24, ['大三元', '字一色']);
  tai('海底撈月', '456p 99s', '6p',
    { selfDraw: true, lastTile: true, melds: ['pong:222m', 'chi:456m', 'chi:789m', 'chi:123p'] }, 2, ['海底撈月', '自摸']);
  tai('槓上開花', '456p 99s', '6p',
    { selfDraw: true, kongDraw: true, melds: ['kong:222m', 'chi:456m', 'chi:789m', 'chi:123p'] }, 2, ['槓上開花', '自摸']);
  tai('天胡不另計門清自摸', '123m 456m 789m 123p 456p 99s', '6p', { selfDraw: true, heavenly: true }, 16, ['天胡']);
  tai('取台數最高的拆法', '111222333m 456p 789s 99s', '9s', { selfDraw: true }, 5, ['三暗刻', '門清自摸']);

  /* ---------- 牌局流程：用排好的牌牆 ---------- */

  /** hands[k] 是從莊家起算第 k 家的牌，front 是接著依序摸的牌。其餘的牌自動補在中間。 */
  function rigged(hands, front, back) {
    const used = new Set();
    const pick = t => {
      for (let id = 0; id < 144; id++) if (!used.has(id) && MJ.typeOf(id) === t) { used.add(id); return id; }
      throw new Error('牌不夠：' + MJ.tileName(t));
    };
    const hs = hands.map(h => T(h).map(pick));
    const f = T(front || '').map(pick);
    const b = back ? T(back).map(pick) : [];
    const rest = [];
    for (let id = 0; id < 144; id++) if (!used.has(id)) rest.push(id);
    // 花牌放到牌牆正中間，測試只會摸到前後幾張，不會碰到
    const plain = rest.filter(id => !MJ.isFlower(id));
    const mid = plain.length >> 1;
    rest.splice(0, rest.length, ...plain.slice(0, mid), ...rest.filter(MJ.isFlower), ...plain.slice(mid));
    const wall = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) wall.push(...hs[k].slice(r * 4, r * 4 + 4));
    wall.push(hs[0][16]);
    return wall.concat(f, rest, b.reverse());
  }
  const junk = ['247m 258p 369s 東南西北 中發白', '258m 147p 258s 東南西北 中發白', '369m 369p 147s 東南西北 中發白'];
  function game(hands, front, back) {
    const g = new MJ.Game({ rand: () => 0 });
    g.deal(rigged(hands, front, back));
    return g;
  }
  const idOf = (g, s, name) => g.hands[s].find(id => MJ.typeOf(id) === one(name));
  const names = ids => ids.map(MJ.typeOf).sort((a, b) => a - b).map(MJ.tileName).join('');

  {
    // 0 是莊家；1 下家可吃、2 可碰，3 也可胡
    const g = game([
      '5m 111222333p 1234s 東南西',
      '46m 459p 258s 678s 東南西北 中',
      '55m 459p 147s 556s 東南西 中發',
      '34m 666777888p 789s 99s'
    ]);
    eq('配牌張數', g.hands.map(h => h.length), [17, 16, 16, 16]);
    g.act(0, { a: 'discard', tile: idOf(g, 0, '5m') });
    eq('吃、碰、胡的權利', [g.legal(1), g.legal(2), g.legal(3)], [{ chi: [3] }, { pong: true }, { hu: true }]);
    eq('沒有權利的動作會被拒絕', g.act(1, { a: 'pong' }), false);
    g.act(1, { a: 'chi', s: 3 });
    g.act(2, { a: 'pong' });
    eq('要等能胡的人先決定', g.phase, 'claim');
    g.act(3, { a: 'pass' });
    eq('碰優先於吃', [g.turn, g.melds[2][0].k, g.melds[1].length, g.rivers[0].length], [2, 'pong', 0, 0]);
    eq('碰完只能打牌', g.legal(2), { discard: true });
    eq('放掉胡牌後過水', g.passed[3], true);
  }
  {
    // 過水不碰：2 家有一對五萬，0 家打五萬沒碰，接著 1 家也打五萬
    const hands = [
      '5m 111222333p 1234s 東南西',
      '5m 459p 258s 678s 東南西北 中發',
      '55m 99p 147s 369s 東西北 中發白',
      '147m 258p 369s 東南西北 中發白'
    ];
    const start = () => {
      const g = game(hands, '1m 8m');
      g.act(0, { a: 'discard', tile: idOf(g, 0, '5m') });
      return g;
    };
    const g = start();
    eq('第一次可以碰', g.legal(2), { pong: true });
    g.act(2, { a: 'pass' });
    g.act(1, { a: 'discard', tile: idOf(g, 1, '5m') });
    eq('過水不碰：自己摸牌前，下一個人打同一張也不能碰', [g.phase, g.turn, g.melds[2].length], ['turn', 2, 0]);
    const other = start();
    other.act(2, { a: 'pass' });
    other.act(1, { a: 'discard', tile: idOf(other, 1, '9p') });
    eq('放掉五萬後，別的牌還是可以碰', other.legal(2), { pong: true });
    other.act(2, { a: 'pass' });
    eq('自己摸過牌後，過水不碰就解除', [other.turn, other.missed && other.missed[2]], [2, []]);
  }
  {
    // 過水不胡：3 家聽二五萬，放掉 0 家的五萬後碰九條，還沒摸牌前 1 家又打五萬
    const g = game([
      '5m 111222333p 1234s 東南西',
      '5m 9s 45p 258s 147p 東南西北 中發',
      '147m 258p 36s 東南西北 中發白白',
      '34m 666777888p 789s 99s'
    ], '1m 北 9m 8m 6m');
    g.act(0, { a: 'discard', tile: idOf(g, 0, '5m') });
    g.act(3, { a: 'pass' });
    g.act(1, { a: 'discard', tile: idOf(g, 1, '9s') });
    g.act(3, { a: 'pong' });
    g.act(3, { a: 'discard', tile: idOf(g, 3, '8p') });
    g.act(0, { a: 'discard', tile: g.drawn });
    g.act(1, { a: 'discard', tile: idOf(g, 1, '5m') });
    eq('過水不胡：自己摸牌前不能胡，吃碰過也一樣', [g.phase, g.turn, g.passed[3]], ['turn', 2, true]);
    g.act(2, { a: 'discard', tile: g.drawn });
    eq('自己摸過牌後，過水就解除', [g.phase, g.turn, g.passed[3]], ['turn', 3, false]);
  }
  {
    const g = game([
      '5m 111222333p 1234s 東南西',
      '34m 444555p 456s 789s 白白',
      '147m 99p 258s 138s 東南西 中發',
      '34m 666777888p 789s 99s'
    ], '1s');
    g.act(0, { a: 'discard', tile: idOf(g, 0, '5m') });
    g.act(1, { a: 'hu' });
    g.act(3, { a: 'hu' });
    eq('一炮雙響', [g.phase, g.result.winners.map(w => w.seat)], ['over', [1, 3]]);
    eq('結算總和為零', g.result.delta.reduce((a, b) => a + b), 0);
    eq('莊家放槍下莊', [g.dealer, g.lian], [1, 0]);
    const w = g.result.winners[0];
    eq('放槍者是莊家要加莊家台', w.items.some(i => i.name === '莊家'), true);
    eq('放槍者付 (底 + 台)', g.result.delta[1], 100 + 20 * w.tai);
  }
  {
    // 莊家碰過 5m 後加槓，3 家聽 5m → 搶槓
    const g = game([
      '55m 9m 111222333p 123s 東南',
      '5m 459p 258s 678s 東南西北 中發',
      '147m 459p 147s 556s 東南西 中',
      '34m 666777888p 789s 99s'
    ], '1s 北北北 5m');
    g.act(0, { a: 'discard', tile: idOf(g, 0, '東') });
    if (g.phase === 'claim') for (const s of [1, 2, 3]) if (g.legal(s)) g.act(s, { a: 'pass' });
    g.act(1, { a: 'discard', tile: idOf(g, 1, '5m') });
    g.act(3, { a: 'pass' });
    g.act(0, { a: 'pong' });
    g.act(0, { a: 'discard', tile: idOf(g, 0, '南') });
    for (let guard = 0; guard < 12 && !(g.turn === 0 && g.phase === 'turn'); guard++) {
      if (g.phase === 'claim') { for (const s of [0, 1, 2, 3]) if (g.phase === 'claim' && g.legal(s)) g.act(s, { a: 'pass' }); }
      else g.act(g.turn, { a: 'discard', tile: g.drawn });
    }
    eq('摸到第四張可以加槓', g.legal(0).kakan, [4]);
    g.act(0, { a: 'kakan', t: 4 });
    eq('搶槓的權利', g.legal(3), { hu: true });
    g.act(3, { a: 'hu' });
    eq('搶槓成立', g.result.winners[0].items.some(i => i.name === '搶槓'), true);
    eq('被搶的槓退回碰', [g.melds[0][0].k, g.melds[0][0].ids.length], ['pong', 3]);
  }
  {
    const g = game(['123m 456m 789m 123p 456p 99s', ...junk]);
    eq('莊家起手胡牌為天胡', g.legal(0).hu, true);
    g.act(0, { a: 'hu' });
    eq('天胡加莊家共 17 台、三家付', [g.result.winners[0].tai, g.result.delta], [17, [1320, -440, -440, -440]]);
    eq('莊家胡牌連莊', [g.dealer, g.lian], [0, 1]);
  }
  {
    const g = game([
      '111m 春 456m 789m 123p 456p 9s', ...junk
    ], '', '1m');
    eq('起手花牌從牌尾補牌', [names(g.flowers[0]), g.hands[0].length, g.legal(0).ankan], ['春', 17, [0]]);
    const left = g.left();
    g.act(0, { a: 'ankan', t: 0 });
    eq('暗槓補一張、少一張可摸', [g.left(), g.kongDraw], [left - 1, true]);
    const v = g.viewFor(1);
    eq('別人看不到暗槓是什麼', v.players[0].melds[0], { k: 'ankan', t: null, ids: null });
    eq('別人看不到手牌與摸牌', [v.players[0].hand, v.drawn], [null, null]);
    eq('資料中沒有牌牆', JSON.stringify(v).includes('wall'), false);
    eq('進出張紀錄不會洩漏暗槓', v.players[0].trail.map(e => [e.call, e.t, e.out]), [['ankan', undefined, undefined]]);
  }
  {
    const g = game([
      '春夏秋冬梅蘭竹 123456789m 9s',
      '菊 147m 258p 369s 東南西北 中發',
      '258m 147p 258s 東南西北 中發白',
      '369m 369p 147s 東南西北 中發白'
    ]);
    eq('七搶一：由拿第八張花的人付',
      [g.phase, g.result.winners[0].seat, g.result.from, g.result.winners[0].items[0].name, g.result.delta],
      ['over', 0, 1, '七搶一', [280, -280, 0, 0]]);
  }

  /* ---------- 向聽數與胡牌判斷互相核對 ---------- */
  {
    let bad = 0;
    for (let n = 0; n < 3000; n++) {
      const suit = Math.floor(Math.random() * 3) * 9;
      const pool = [];
      for (let t = suit; t < suit + 9; t++) pool.push(t, t, t, t);
      pool.push(27, 27, 27, 31, 31, 31);
      MJ.shuffle(pool);
      const c = MJ.countTypes(pool.slice(0, 17));
      if ((MJ.shanten(c, 5) === -1) !== MJ.isWin(c, 5)) bad++;
    }
    eq('3000 組隨機牌：向聽 -1 等同於胡牌', bad, 0);
  }

  /* ---------- 高手電腦：吃碰槓與防守 ---------- */
  const FAR = ['1479m 258p 369s 東南西北 中發白', '258m 147p 147s 東南西北 中發白', '147m 258p 258s 東南西北 中發白', '369m 369p 369s 東南西北 中發白'];
  const asExpert = v => MJ.decide(v, { style: 'expert' });
  {
    // 1 家的牌很散，0 家打一萬
    const g = game(['1m 222333p 123s 777s 99s 9p 南', '11m 58m 26p 49p 369s 西西北 發白', junk[1], junk[2]]);
    g.act(0, { a: 'discard', tile: idOf(g, 0, '1m') });
    eq('牌很散時不碰沒有台的牌', [g.legal(1).pong, asExpert(g.viewFor(1)).a], [true, 'pass']);
    eq('新手型常常照碰', Array.from({ length: 60 }, () => MJ.decide(g.viewFor(1), { style: 'rookie' }).a)
      .filter(a => a === 'pong').length > 30, true);
  }
  {
    const g = game(['中 222333p 123s 777s 555s 南', '中中 123m 456m 789m 45p 99s 2s', junk[1], '2568m 147p 369s 東南西北 發白']);
    g.act(0, { a: 'discard', tile: idOf(g, 0, '中') });
    eq('碰了就聽牌、又有台，會碰', asExpert(g.viewFor(1)).a, 'pong');
  }
  {
    // 1 家的五筒要拿來組四五六筒和當眼，槓下去會少一組順子
    const g = game(['5p 222333s 777s 東東東 南 888p', '123m 456m 789m 45556p 19s', '247m 147p 369s 東南西北 中發白', '258m 147p 169s 西西西北北 白白']);
    g.act(0, { a: 'discard', tile: idOf(g, 0, '5p') });
    eq('槓了會弄壞牌型就不槓', [g.legal(1).kong, asExpert(g.viewFor(1)).a === 'kong'], [true, false]);
  }
  {
    // 2 家看起來聽牌了，剩沒幾張可摸，自己的牌還很遠
    const g = game(FAR);
    const v = g.viewFor(0);
    v.left = 6;
    v.players[2].trail = T('4m 7m 6s').map((out, i) => ({ out, how: 'hand', ms: 0, n: 900 + i }));
    const reads = [0, 1, 2, 3].map(s => ({ ting: s === 2 ? 0.95 : 0, big: 0, fold: 0, suit: 0 }));
    const out = MJ.typeOf(MJ.expert(v, reads).tile);
    eq('胡不了又有人聽牌時，打他打過的安全牌', T('4m 7m 6s').includes(out), true);
  }

  /* ---------- 讀進出張 ---------- */
  {
    /** '手東 摸5m' → 2 家依序從手裡打東風、摸五萬就打 */
    const read = (moves, mind) => {
      const v = game(FAR).viewFor(0);
      v.players[2].trail = moves.trim().split(/\s+/).map((m, i) => ({ out: one(m.slice(1)), how: m[0] === '摸' ? 'drawn' : 'hand', ms: 900, n: 10 + i }));
      return MJ.readTable(v, mind)[2];
    };
    const has = (r, ...keys) => keys.map(k => !!r.x[k]);
    eq('看得出拆對子與拆搭子', [has(read('手東 手9s 手9s'), 'pairOut', 'partOut'), has(read('手東 手4p 手5p'), 'pairOut', 'partOut')],
      [[true, false], [false, true]]);
    eq('看得出連續摸打', [has(read('手東 摸9s 摸1m'), 'still3'), has(read('手東 摸9s 摸1m 摸西'), 'still3')], [[false], [true]]);
    const plainRow = '手東 手9s 手1m 手西 手1p 手9m 手1s 手北 手8p';
    const calm = read(plainRow);
    const still = read('手東 手9s 手5m 手4p 手5s 摸9m 摸1s 摸北 摸8p');
    eq('摸什麼打什麼的人，聽牌機率比較高', still.ting > calm.ting * 2, true);
    eq('才打兩張時不下判斷', MJ.explain(read('手東 手9s')).mood, '還看不出來');
    const e = MJ.explain(read('手東 手9s 手5m 手4p 手5s 手6s 摸1s 摸北 摸8p 摸4m 摸2p 摸南 摸3s'));
    eq('會說明理由', [e.state, e.why.length > 0], ['ting', true]);

    // 從真人紀錄整理的習慣：中後段還在從手裡換牌，多半還沒聽
    const swap = '手東 手9s 手1m 手西 摸1p 手5m';
    const mind = [null, null, MJ.START, null];
    eq('中後段手打看得出是在換牌，摸打或前四張不算', [has(read(swap), 'lateSwap'), has(read(swap + ' 摸9p'), 'lateSwap'), has(read('手東 手9s 手1m 手西'), 'lateSwap')],
      [[true], [false], [false]]);
    eq('看玩家本人時，還在換牌的聽牌機率會調低', read(swap, mind).ting < read(swap).ting * 0.6, true);
    eq('玩家本人摸打時，判斷和原本一樣', read(swap + ' 摸9p', mind).ting, read(swap + ' 摸9p').ting);
    eq('電腦看電腦不受影響', [MJ.PRIOR.ting.lateSwap, MJ.PLAIN.ting.lateSwap, MJ.PRIOR.ting.quickCall], [undefined, undefined, -0.2]);
    const early = (at, who) => {
      const v = game(FAR).viewFor(0);
      const t = T('東 9s 1m 西 1p 9m 1s').map(out => ({ out, how: 'drawn', ms: 900 }));
      t.splice(at, 0, { call: 'pong', t: one('5m') });
      v.players[2].trail = t.map((e, i) => Object.assign(e, { n: 10 + i }));
      return MJ.readTable(v, who)[2];
    };
    eq('玩家本人一開局就吃碰，聽牌機率調低；晚一點才吃碰就不變',
      [early(1, mind).ting < early(1).ting * 0.8, early(6, mind).ting === early(6).ting], [true, true]);
    eq('會說出「還在換牌」', [MJ.explain(read(swap, mind), MJ.START).mood, MJ.explain(read(swap)).mood], ['還在換牌，應該還沒聽牌', '正常整理牌']);

    /* ---------- 學習：對答案後才調整，而且不會越學越差 ---------- */
    const rand = mulberry(7);
    const sample = habit => {
      const r = read(Array.from({ length: 6 + Math.floor(rand() * 8) }, () => (rand() < 0.5 ? '手' : '摸') + ['東', '9s', '5m', '4p', '2s', '7m'][Math.floor(rand() * 6)]).join(' '));
      return { x: r.x, y: { ting: rand() < habit(r.x) ? 1 : 0, big: 0, fold: 0 } };
    };
    const loss = (mind, list) => list.reduce((a, s) => {
      let z = 0;
      for (const k in s.x) z += (mind.ting[k] || 0) * s.x[k];
      const p = 1 / (1 + Math.exp(-z));
      return a - Math.log(Math.max(1e-6, s.y.ting ? p : 1 - p));
    }, 0) / list.length;
    // 這位玩家的習慣和一般人相反：摸打代表牌很爛，拆搭子才是聽牌
    const odd = x => (x.partOut ? 0.85 : x.still3 ? 0.03 : 0.1);
    const reader = new MJ.Reader();
    reader.learn(Array.from({ length: 20 }, () => sample(odd)));
    eq('看得不夠多時先用起始判斷', same(reader.mind, MJ.START), true);
    for (let i = 0; i < 40; i++) reader.learn(Array.from({ length: 10 }, () => sample(odd)));
    const exam = Array.from({ length: 400 }, () => sample(odd));
    eq('看了四十局後，比起始判斷更懂這位玩家', [reader.trusted('ting'), loss(reader.mind, exam) < loss(MJ.START, exam)], [true, true]);
    const again = new MJ.Reader(JSON.parse(JSON.stringify(reader)));
    eq('記憶存檔後可以完整讀回', same(again.mind, reader.mind) && again.hands === reader.hands, true);
    eq('壞掉的存檔不會影響判斷', same(new MJ.Reader({ v: 1, mine: { ting: { one: 'x', junk: 9 } }, score: { ting: { n: 'a' } } }).mind, MJ.START), true);
    let worse = 0;
    for (let k = 0; k < 20; k++) { // 照一般習慣打的人：學習後不該明顯變差
      const usual = x => { let z = 0; for (const f in x) z += (MJ.START.ting[f] || 0) * x[f]; return 1 / (1 + Math.exp(-z)); };
      const one2 = new MJ.Reader();
      for (let i = 0; i < 20; i++) one2.learn(Array.from({ length: 10 }, () => sample(usual)));
      const test = Array.from({ length: 300 }, () => sample(usual));
      worse = Math.max(worse, loss(one2.mind, test) - loss(MJ.START, test));
    }
    eq('遇到一般玩家，學習後的判斷誤差最多只差 0.03', worse <= 0.03, true);
  }

  /* ---------- 四個電腦打完整場 ---------- */  function census(g) {
    const all = g.wall.concat(...g.hands, ...g.flowers, ...g.rivers, ...g.melds.map(ms => ms.flatMap(m => m.ids)));
    // 搶槓的那張牌退出面子後暫時只記在結果裡
    if (g.phase === 'over' && g.result.kind === 'rob') all.push(g.last.id);
    return all.length === 144 && new Set(all).size === 144;
  }
  MJ.simulate = function (matches, seed, styles) {
    const st = { hands: 0, draw: 0, tsumo: 0, ron: 0, rob: 0, flower: 0, multi: 0, tai: 0, wins: 0, maxTai: 0,
      problems: [], items: {}, steps: 0, longestRiver: 0 };
    for (let m = 0; m < matches; m++) {
      const g = new MJ.Game({ rounds: 1, rand: mulberry(seed + m) });
      const bots = (styles || ['expert', 'expert', 'expert', 'expert']).map(style => ({ style }));
      g.deal();
      for (let guard = 0; guard < 60000; guard++) {
        if (!census(g)) { st.problems.push(`第 ${m} 場牌數不對`); break; }
        if (g.phase === 'over') {
          const r = g.result;
          st.hands++; st[r.kind]++;
          if (r.winners.length > 1) st.multi++;
          for (const w of r.winners) {
            st.wins++; st.tai += w.tai; st.maxTai = Math.max(st.maxTai, w.tai);
            for (const i of w.items) st.items[i.name] = (st.items[i.name] || 0) + 1;
          }
          if (r.delta.reduce((a, b) => a + b, 0)) st.problems.push('單局結算不為零');
          if (g.scores.reduce((a, b) => a + b, 0)) st.problems.push('總分不為零');
          st.longestRiver = Math.max(st.longestRiver, ...g.rivers.map(x => x.length));
          if (g.matchOver) break;
          g.nextHand();
          continue;
        }
        let acted = false;
        for (let s = 0; s < 4 && !acted; s++) {
          const v = g.viewFor(s);
          if (!v.opts) continue;
          const size = g.hands[s].length + 3 * g.melds[s].length;
          if (size !== (g.phase === 'turn' ? 17 : 16)) st.problems.push(`手牌張數錯誤 ${size}`);
          acted = g.act(s, MJ.decide(v, bots[s]));
          if (!acted) st.problems.push('電腦做了不合法的動作');
          st.steps++;
        }
        if (!acted) { st.problems.push('牌局卡住 ' + g.phase); break; }
        if (st.problems.length > 5) return st;
      }
      if (!g.matchOver) { st.problems.push(`第 ${m} 場沒有打完`); break; }
    }
    return st;
  };
  setTimeout(() => {
    const t0 = performance.now();
    const st = MJ.simulate(60, 20261230);
    const ms = performance.now() - t0;
    eq('四個電腦打完 60 場，牌數、分數、流程都正確', st.problems, []);
    for (const k in MJ.LINEUPS) {
      const styles = MJ.LINEUPS[k].concat('reader');
      eq(`對手組合「${k}」打完 8 場都合法`, MJ.simulate(8, 77, styles).problems, []);
    }
    st.avgTai = +(st.tai / st.wins).toFixed(2);
    st.msPerDecision = +(ms / st.steps).toFixed(2);
    const p = document.createElement('pre');
    p.id = 'stats';
    p.textContent = JSON.stringify(st, null, 1);
    logBox.append(p);
    document.getElementById('sum').textContent = `完成：${pass} 項通過，${fail} 項失敗`;
    document.getElementById('sum').className = fail ? 'bad' : 'ok';
  }, 30);
})(window.MJ);
