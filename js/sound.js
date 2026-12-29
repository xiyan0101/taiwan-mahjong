/* 音效用 WebAudio 即時合成，喊牌用瀏覽器內建語音，不需要音檔。 */
(function (MJ) {
  'use strict';

  let ctx = null;
  const KEY = 'mj-sound';
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch (e) { /* 忽略 */ }

  function audio() {
    if (!ctx) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      ctx = new A();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function clack(level, pitch) {
    const a = audio();
    if (!a) return;
    const now = a.currentTime;
    const len = 0.05;
    const buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
    const src = a.createBufferSource();
    src.buffer = buf;
    const f = a.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = pitch;
    f.Q.value = 1.4;
    const g = a.createGain();
    g.gain.value = level;
    src.connect(f).connect(g).connect(a.destination);
    src.start(now);
  }

  function tone(freq, at, len, level) {
    const a = audio();
    if (!a) return;
    const t = a.currentTime + at;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'triangle';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + len);
  }

  function speak(text) {
    const s = window.speechSynthesis;
    if (!s) return;
    const voice = s.getVoices().find(v => /^zh[-_](TW|Hant)/i.test(v.lang));
    if (!voice) return; // 沒有台灣華語語音就不念，免得用別的腔調亂讀
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 1.25;
    s.cancel();
    s.speak(u);
  }

  const play = {
    discard: () => clack(1.4, 2300),
    draw: () => clack(0.35, 3200),
    deal: () => { for (let i = 0; i < 6; i++) setTimeout(() => clack(0.6, 1800 + Math.random() * 1200), i * 70); },
    call: () => { clack(1.6, 1500); tone(520, 0, 0.18, 0.1); },
    turn: () => { tone(660, 0, 0.12, 0.07); tone(880, 0.09, 0.16, 0.07); },
    tick: () => tone(980, 0, 0.06, 0.06),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.45, 0.12)),
    lose: () => [440, 370].forEach((f, i) => tone(f, i * 0.16, 0.35, 0.08))
  };

  MJ.sound = {
    get on() { return on; },
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* 忽略 */ }
      if (!on && window.speechSynthesis) speechSynthesis.cancel();
      return on;
    },
    play(name) { if (on) try { play[name](); } catch (e) { /* 沒有音效裝置 */ } },
    say(text) { if (on) try { speak(text); } catch (e) { /* 忽略 */ } }
  };
})(window.MJ);
