/* 牌面：全部用 SVG 畫，不使用圖片檔。viewBox 60 x 80。 */
(function (MJ) {
  'use strict';

  const R = '#c3272b', G = '#1c7a4c', B = '#1d3f8f', K = '#1f2733', IVORY = '#fdfaf0';

  /* 筒 */
  const dot = (x, y, r, c) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>` +
    `<circle cx="${x}" cy="${y}" r="${r * 0.74}" fill="${IVORY}"/>` +
    `<circle cx="${x}" cy="${y}" r="${r * 0.52}" fill="${c}"/>` +
    `<circle cx="${x}" cy="${y}" r="${r * 0.18}" fill="${IVORY}"/>`;
  function bigDot() {
    let petals = '';
    for (let i = 0; i < 12; i++) {
      petals += `<ellipse cx="30" cy="25.5" rx="2.5" ry="4.6" fill="${i % 2 ? B : G}" transform="rotate(${i * 30} 30 40)"/>`;
    }
    return `<circle cx="30" cy="40" r="23" fill="${G}"/><circle cx="30" cy="40" r="20.6" fill="${IVORY}"/>${petals}` +
      `<circle cx="30" cy="40" r="8.6" fill="${R}"/><circle cx="30" cy="40" r="5.6" fill="${IVORY}"/><circle cx="30" cy="40" r="3.4" fill="${R}"/>`;
  }
  const DOTS = {
    2: [[30, 22, 13, G], [30, 58, 13, B]],
    3: [[15, 17, 10, B], [30, 40, 10, R], [45, 63, 10, G]],
    4: [[17, 21, 11, B], [43, 21, 11, G], [17, 59, 11, G], [43, 59, 11, B]],
    5: [[15, 18, 9.6, B], [45, 18, 9.6, G], [30, 40, 9.6, R], [15, 62, 9.6, G], [45, 62, 9.6, B]],
    6: [[17, 16, 9.6, G], [43, 16, 9.6, G], [17, 42, 9.6, R], [43, 42, 9.6, R], [17, 64, 9.6, R], [43, 64, 9.6, R]],
    7: [[13, 12, 7.8, G], [30, 19, 7.8, G], [47, 26, 7.8, G], [18, 46, 8.6, R], [42, 46, 8.6, R], [18, 66, 8.6, R], [42, 66, 8.6, R]],
    8: [12, 30.7, 49.3, 68].flatMap(y => [[18, y, 8.6, B], [42, y, 8.6, B]]),
    9: [[15, G], [40, R], [65, B]].flatMap(([y, c]) => [12, 30, 48].map(x => [x, y, 8.2, c]))
  };

  /* 條 */
  const stick = (x, y, h, c, rot) =>
    `<g transform="translate(${x} ${y})${rot ? ` rotate(${rot})` : ''}">` +
    `<rect x="-3.1" y="${-h / 2}" width="6.2" height="${h}" rx="3" fill="${c}"/>` +
    `<rect x="-4.7" y="${-h / 2}" width="9.4" height="4" rx="2" fill="${c}"/>` +
    `<rect x="-4.7" y="-2" width="9.4" height="4" rx="2" fill="${c}"/>` +
    `<rect x="-4.7" y="${h / 2 - 4}" width="9.4" height="4" rx="2" fill="${c}"/>` +
    `<rect x="-.6" y="${-h / 2 + 5}" width="1.2" height="${h / 2 - 8}" fill="${IVORY}" opacity=".85"/>` +
    `<rect x="-.6" y="3" width="1.2" height="${h / 2 - 8}" fill="${IVORY}" opacity=".85"/></g>`;
  const STICKS = {
    2: [[30, 22, 32, G], [30, 58, 32, B]],
    3: [[30, 22, 32, B], [16, 58, 32, G], [44, 58, 32, G]],
    4: [[16, 22, 32, B], [44, 22, 32, G], [16, 58, 32, G], [44, 58, 32, B]],
    5: [[14, 22, 32, G], [46, 22, 32, B], [30, 40, 32, R], [14, 58, 32, B], [46, 58, 32, G]],
    6: [12, 30, 48].flatMap(x => [[x, 22, 32, G], [x, 58, 32, B]]),
    7: [[30, 14, 21, R]].concat([12, 30, 48].flatMap(x => [[x, 40, 23, G], [x, 66, 23, B]])),
    8: [[10, 22, 31, G], [50, 22, 31, G], [23, 22, 30, G, 28], [37, 22, 30, G, -28],
      [10, 58, 31, B], [50, 58, 31, B], [23, 58, 30, B, -28], [37, 58, 30, B, 28]],
    9: [[12, G], [30, R], [48, B]].flatMap(([x, c]) => [15, 40, 65].map(y => [x, y, 22, c]))
  };
  const bird =
    `<path d="M27 50C18 56 12 64 10 74c7-3 14-9 19-19z" fill="${G}"/>` +
    `<path d="M31 51c-4 8-6 16-5 25 6-5 10-14 11-23z" fill="${B}"/>` +
    `<path d="M35 49c2 8 6 15 13 20 0-8-3-17-8-23z" fill="${R}"/>` +
    `<circle cx="15" cy="67" r="2" fill="${IVORY}"/><circle cx="29" cy="68" r="2" fill="${IVORY}"/><circle cx="43" cy="61" r="2" fill="${IVORY}"/>` +
    `<path d="M22 20c5 0 8 4 9 9 8 1 14 8 13 16-1 7-8 11-15 10-9-1-13-9-12-18 0-4 1-7 1-10-2-4 0-7 4-7z" fill="${G}"/>` +
    `<path d="M29 34c7 0 12 4 12 11-6 2-12-1-14-6z" fill="${B}"/><path d="M31 38l7 5M30 41l6 4" stroke="${IVORY}" stroke-width="1.2" fill="none"/>` +
    `<path d="M16 24l-8 2 7 4z" fill="${R}"/><path d="M21 20c-3-4-2-8 0-11 1 3 2 5 3 6 0-3 1-5 4-7 0 4 0 8-2 12z" fill="${R}"/>` +
    `<circle cx="21" cy="25.5" r="3.2" fill="${IVORY}"/><circle cx="20.6" cy="25.7" r="2" fill="${K}"/><circle cx="20" cy="25" r=".7" fill="${IVORY}"/>`;

  /* 字：圓體再描一圈邊，筆畫胖一點 */
  const char = (c, y, size, color, x) =>
    `<text x="${x || 30}" y="${y}" font-size="${size}" fill="${color}" stroke="${color}" stroke-width="${(size * 0.045).toFixed(2)}" text-anchor="middle" class="face">${c}</text>`;

  /* 花 */
  function bloom(n, rx, ry, color, core, x, y) {
    let s = '';
    for (let i = 0; i < n; i++) {
      s += `<ellipse cx="${x}" cy="${y - ry}" rx="${rx}" ry="${ry}" fill="${color}" stroke="${IVORY}" stroke-width=".7" transform="rotate(${(i * 360) / n} ${x} ${y})"/>`;
    }
    return s + `<circle cx="${x}" cy="${y}" r="${core[1]}" fill="${core[0]}"/>`;
  }
  const leaf = (rot, len) => `<path d="M30 74C${26 - len / 9} ${74 - len / 2} 28 ${74 - len} 30 ${72 - len}C32 ${74 - len} ${34 + len / 9} ${74 - len / 2} 30 74z" fill="${G}" transform="rotate(${rot} 30 74)"/>`;
  const YELLOW = '#e2a21b';
  const BLOOMS = [
    bloom(5, 5, 6, '#e07a94', [YELLOW, 2.6], 30, 60),
    bloom(8, 3.4, 6.6, R, [YELLOW, 3.6], 30, 60),
    bloom(6, 3.2, 6.8, '#d9772b', [K, 2], 30, 60),
    bloom(6, 2.2, 7, '#4b82c4', [B, 2], 30, 60),
    bloom(5, 5.4, 5.4, R, [YELLOW, 2.6], 30, 60),
    bloom(3, 3.2, 7, '#7b4fa3', [YELLOW, 2.2], 30, 61),
    leaf(-52, 22) + leaf(-18, 26) + leaf(18, 26) + leaf(52, 22),
    bloom(14, 1.9, 6.8, YELLOW, ['#a8650c', 2.8], 30, 60)
  ];

  function face(t) {
    if (t < 9) return char('一二三四五六七八九'[t], 35, 32, K) + char('萬', 70, 34, R);
    if (t === 9) return bigDot();
    if (t < 18) return DOTS[t - 8].map(a => dot(...a)).join('');
    if (t === 18) return bird;
    if (t < 27) return STICKS[t - 17].map(a => stick(...a)).join('');
    if (t < 31) return char('東南西北'[t - 27], 58, 50, B);
    if (t === 31) return char('中', 58, 52, R);
    if (t === 32) return char('發', 58, 50, G);
    if (t === 33) {
      return `<rect x="10" y="12" width="40" height="56" rx="10" fill="none" stroke="${B}" stroke-width="3.4"/>` +
        `<rect x="16.5" y="18.5" width="27" height="43" rx="5" fill="none" stroke="${B}" stroke-width="1.4"/>`;
    }
    const i = t - 34;
    return char('春夏秋冬梅蘭竹菊'[i], 37, 31, i < 4 ? R : B, 25) + BLOOMS[i] +
      char((i % 4) + 1, 19, 15, i < 4 ? R : B, 50);
  }

  MJ.installArt = function () {
    let s = '';
    for (let t = 0; t < 42; t++) s += `<symbol id="t${t}" viewBox="0 0 60 80">${face(t)}</symbol>`;
    // 標題用的四張牌
    '台灣麻將'.split('').forEach((c, i) => {
      s += `<symbol id="h${i}" viewBox="0 0 60 80">${char(c, 57, 48, i % 2 ? K : R)}</symbol>`;
    });
    const box = document.createElement('div');
    box.className = 'sprite';
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0">${s}</svg>`;
    document.body.prepend(box);
  };

  const SVG = 'http://www.w3.org/2000/svg';
  /** 產生一張牌。sym 是 't5' 這類圖案編號，null 代表牌背。 */
  MJ.tileEl = function (sym, tag, label) {
    const e = document.createElement(tag || 'span');
    e.className = 'tile' + (sym ? '' : ' back');
    if (sym) {
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('viewBox', '0 0 60 80');
      svg.setAttribute('aria-hidden', 'true');
      const use = document.createElementNS(SVG, 'use');
      use.setAttribute('href', '#' + sym);
      svg.append(use);
      e.append(svg);
    }
    if (label) {
      e.setAttribute('aria-label', label);
      if (e.tagName !== 'BUTTON') e.setAttribute('role', 'img');
    }
    return e;
  };
})(window.MJ);
