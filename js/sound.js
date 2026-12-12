/* =========================================================
   효과음 — 실제 녹음 파일(sounds/ 폴더, Kenney CC0) 재생
   - 같은 소리도 매번 버전/음높이를 살짝 바꿔서 덜 반복적으로 들리게 함
   - 브라우저 정책상 첫 터치/클릭 뒤에야 소리가 납니다.
   - 사용법: Sfx.play('hit', { big: true })
   ========================================================= */
(function (global) {
  'use strict';

  // 이름: [파일들, 볼륨, 음높이 흔들림 정도]
  const BANK = {
    tap:     [['tap'], 0.5, 0.05],
    select:  [['select1', 'select2'], 0.7, 0.08],
    deal:    [['deal'], 0.7, 0],
    pray:    [['pray'], 0.8, 0.05],
    throw:   [['throw1', 'throw2'], 0.7, 0.1],
    swing:   [['slash1', 'slash2', 'slash3'], 0.8, 0.1],
    zap:     [['magic'], 0.6, 0.08],
    hit:     [['hit1', 'hit2', 'hit3'], 0.9, 0.1],
    bighit:  [['bighit1', 'bighit2', 'bighit3'], 1.0, 0.08],
    block:   [['block1', 'block2'], 0.8, 0.08],
    evade:   [['evade'], 0.9, 0.12],
    reflect: [['reflect'], 0.7, 0.05],
    heal:    [['heal'], 0.6, 0.03],
    mana:    [['mana'], 0.6, 0.05],
    steal:   [['steal'], 0.8, 0.05],
    curse:   [['curse'], 0.6, 0.05],
    myTurn:  [['myturn'], 0.6, 0],
    alarm:   [['alarm'], 0.6, 0],
    dead:    [['dead'], 0.7, 0],
    quake:   [['quake'], 1.0, 0.05],
    win:     [['win'], 0.7, 0],
    lose:    [['lose'], 0.6, 0],
  };

  let ctx = null;
  let master = null;
  const buffers = {};     // 파일 이름 -> AudioBuffer
  let loading = null;
  let muted = false;
  let volume = 0.8; // 0~1
  try {
    muted = localStorage.getItem('uf_muted') === '1';
    const v = parseFloat(localStorage.getItem('uf_volume'));
    if (!isNaN(v)) volume = Math.min(1, Math.max(0, v));
  } catch (e) { /* ignore */ }

  function ensure() {
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    if (!loading) loading = loadAll();
    return ctx;
  }

  function loadAll() {
    const files = new Set();
    Object.values(BANK).forEach(([list]) => list.forEach((f) => files.add(f)));
    return Promise.all([...files].map((f) =>
      fetch(`sounds/${f}.ogg`)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((ab) => new Promise((ok, bad) => ctx.decodeAudioData(ab, ok, bad)))
        .then((buf) => { buffers[f] = buf; })
        .catch(() => { /* 이 기기에서 못 읽는 파일은 조용히 건너뜀 */ })
    ));
  }

  // 첫 사용자 입력 때 오디오 잠금 해제 + 파일 불러오기
  const unlock = () => ensure();
  global.addEventListener('pointerdown', unlock, { passive: true });
  global.addEventListener('keydown', unlock);

  function playBuffer(file, vol, wobble, delay) {
    const buf = buffers[file];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * wobble;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(master);
    src.start(ctx.currentTime + delay);
  }

  function play(name, opt = {}, delay = 0) {
    if (muted || volume <= 0) return;
    const entry = BANK[name];
    if (!entry || !ensure() || ctx.state !== 'running') return;
    const [list, vol, wobble] = entry;
    const file = list[(Math.random() * list.length) | 0];
    playBuffer(file, vol * (opt.vol || 1), wobble, delay);
  }

  global.Sfx = {
    play(name, opt = {}, delay = 0) {
      try {
        // 맞는 소리는 세기에 따라 다르게 + 내가 맞으면 묵직한 소리를 겹침
        if (name === 'hit') {
          play(opt.big ? 'bighit' : 'hit', {}, delay);
          if (opt.me && !opt.big) play('bighit', { vol: 0.5 }, delay + 0.02);
          return;
        }
        play(name, opt, delay);
      } catch (e) { console.warn(e); }
    },
    get muted() { return muted; },
    get loaded() { return Object.keys(buffers).length; },
    get volume() { return volume; },
    setVolume(v) {
      volume = Math.min(1, Math.max(0, v));
      if (master) master.gain.value = volume;
      try { localStorage.setItem('uf_volume', String(volume)); } catch (e) { /* ignore */ }
    },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('uf_muted', muted ? '1' : '0'); } catch (e) { /* ignore */ }
      if (!muted) play('tap');
      return muted;
    },
  };
})(window);
