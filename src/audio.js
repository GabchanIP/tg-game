/* audio.js — синтезированные звуковые эффекты (WebAudio, без файлов).
   Пиксельные «бипы»: square/triangle волны + шумовые всплески. */
(function () {
  var ctx = null, master = null, themeGain = null;
  var voices = 0, MAX_VOICES = 12;
  var themeOn = false, themeTimer = null, themeStep = 0;

  /* громкости: music — фоновая тема + фанфары, sfx — игровые эффекты */
  var vols = { music: 0.7, sfx: 0.8, theme: 0.6 };
  try {
    var sv = JSON.parse(localStorage.getItem('pde_volumes') || 'null');
    if (sv) { if (sv.music != null) vols.music = sv.music; if (sv.sfx != null) vols.sfx = sv.sfx; if (sv.theme != null) vols.theme = sv.theme; }
  } catch (e) {}
  function saveVols() { try { localStorage.setItem('pde_volumes', JSON.stringify(vols)); } catch (e) {} }
  function applyVols() { if (master) master.gain.value = vols.sfx; if (themeGain) themeGain.gain.value = vols.theme * 0.5; }
  function setVol(channel, v) { vols[channel] = Math.max(0, Math.min(1, v)); saveVols(); applyVols(); }
  function getVol(channel) { return vols[channel]; }

  function muted() {
    try { return localStorage.getItem('pde_mute') === '1'; } catch (e) { return false; }
  }

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    themeGain = ctx.createGain();
    themeGain.connect(ctx.destination);
    applyVols();
    master.connect(ctx.destination);
    return true;
  }

  /* разблокировка аудио первым жестом пользователя */
  function unlock() { ensure(); }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    addEventListener(ev, unlock, { passive: true });
  });

  function env(gain, t0, vol, dur) {
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }

  /* тон: type, частота старта/конца, длительность, громкость */
  function tone(type, f0, f1, dur, vol) {
    if (muted() || !ensure() || voices >= MAX_VOICES) return;
    voices++;
    var t0 = ctx.currentTime;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    env(g, t0, vol, dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.05);
    o.onended = function () { voices--; };
  }

  /* шумовой всплеск (для взрывов) */
  function noise(dur, vol, lp) {
    if (muted() || !ensure() || voices >= MAX_VOICES) return;
    voices++;
    var t0 = ctx.currentTime;
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp || 1200;
    var g = ctx.createGain();
    env(g, t0, vol, dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
    src.onended = function () { voices--; };
  }

  function arp(type, notes, step, vol, f1mul) {
    if (muted() || !ensure()) return;
    var mv = vols.music; /* торжественные фанфары идут через music-канал */
    for (var i = 0; i < notes.length; i++) {
      (function (i) {
        setTimeout(function () {
          tone(type, notes[i], notes[i] * (f1mul || 1), step * 1.6, vol * mv);
        }, i * step * 1000);
      })(i);
    }
  }

  /* ============================================================
     ФОНОВАЯ ТЕМА — «Тени подземелья»
     Медленная загадочная петля: эолова арфа (пыльное эхо),
     пэды Am → Fmaj7 → Cmaj7 → Em, мягкий суб-бас, редкие блики.
     ============================================================ */
  /* ниже по тональности (на кварту вниз): Em → Cmaj7 → G → Bm */
  var CHORDS = [
    { root: 41.20, notes: [164.81, 196.00, 246.94] },          /* Em:  E3 G3 B3 */
    { root: 32.70, notes: [130.81, 164.81, 196.00, 246.94] },   /* Cmaj7: C3 E3 G3 B3 */
    { root: 49.00, notes: [196.00, 246.94, 293.66, 370.00] },  /* G:   G3 B3 D4 F#4 */
    { root: 30.87, notes: [123.47, 185.00, 246.94] }            /* Bm:  B2 F#3 B3 */
  ];
  var STEP_MS = 340, STEPS_PER_BAR = 16, PAD_STEPS = 32;
  function pluck(freq, t0, dur, vol, bright) {
    /* две расстроенные октавы + фильтр = «эоловая арфа» */
    var o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o1.type = 'triangle'; o1.frequency.value = freq;
    o2.type = 'sine'; o2.frequency.value = freq * 2.003;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(bright ? 2400 : 900, t0);
    f.frequency.exponentialRampToValueAtTime(500, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(themeGain);
    o1.start(t0); o1.stop(t0 + dur + 0.1);
    o2.start(t0); o2.stop(t0 + dur + 0.1);
  }
  function padStep(freq, t0, dur, vol) {
    var o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = freq;
    f.type = 'lowpass'; f.frequency.value = 620; f.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    o.connect(f); f.connect(g); g.connect(themeGain);
    o.start(t0); o.stop(t0 + dur + 0.1);
  }
  function subStep(t0, dur, vol, root) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = root || 55;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(themeGain);
    o.start(t0); o.stop(t0 + dur + 0.1);
  }
  function themeTick() {
    if (!themeOn || !ctx) return;
    var chord = CHORDS[Math.floor(themeStep / STEPS_PER_BAR) % CHORDS.length];
    var inBar = themeStep % STEPS_PER_BAR;
    var t0 = ctx.currentTime + 0.06;
    /* арфа: разреженный рисунок, иногда блик октавой выше */
    var density = 0.34;
    if (Math.random() < density) {
      var n = chord.notes[Math.floor(Math.random() * chord.notes.length)];
      if (Math.random() < 0.12) n *= 2;
      pluck(n, t0, 2.2, 0.10, Math.random() < 0.3);
    }
    /* пэды: мягкая смена аккорда */
    if (themeStep % PAD_STEPS === 0) {
      for (var i = 0; i < chord.notes.length; i++) padStep(chord.notes[i], t0, STEP_MS * PAD_STEPS / 1000 * 1.05, 0.028);
    }
    /* суб-бас на сильную долю такта — корень текущего аккорда */
    if (inBar === 0) subStep(t0, STEP_MS * STEPS_PER_BAR / 1000, 0.18, chord.root);
    themeStep++;
  }
  function themeStart() {
    if (!ensure() || themeOn) return;
    themeOn = true;
    themeStep = 0;
    themeTimer = setInterval(themeTick, STEP_MS);
  }
  function themeStop() {
    themeOn = false;
    if (themeTimer) { clearInterval(themeTimer); themeTimer = null; }
  }

  /* шаги монстров: type + громкость по дистанции */
  var STEP_CFG = {
    spider:   { type: 'triangle', f0: 2100, f1: 1600, dur: 0.03, vol: 0.10 }, /* лёгкое поскрипывание лап */
    skeleton: { type: 'square',   f0: 480,  f1: 300,  dur: 0.05, vol: 0.12 }, /* костяной стук */
    armor:    { type: 'square',   f0: 210,  f1: 130,  dur: 0.09, vol: 0.20 }, /* лязг металла */
    knight:   { type: 'square',   f0: 150,  f1: 90,   dur: 0.11, vol: 0.24 }  /* тяжёлый металл */
  };
  function step(type, distVol) {
    var c = STEP_CFG[type];
    if (!c || distVol <= 0.02) return;
    tone(c.type, c.f0, c.f1, c.dur, c.vol * distVol);
  }

  window.sfx = {
    unlock: ensure,
    setVolume: setVol,
    getVolume: getVol,
    themeStart: themeStart,
    themeStop: themeStop,
    themeIsOn: function () { return themeOn; },
    step: step,
    /* выстрел магическим шаром */
    shoot:    function () { tone('square', 620, 240, 0.09, 0.10); },
    /* взрыв пламенного шара: шум + низкий удар + отзвук */
    boom:     function () {
      noise(0.3, 0.5, 800);
      tone('sine', 190, 48, 0.32, 0.5);
      tone('triangle', 420, 90, 0.22, 0.18);
    },
    /* убийство врага */
    kill:     function () { tone('square', 340, 720, 0.07, 0.12); },
    /* урон герою */
    hurt:     function () { tone('sawtooth', 190, 70, 0.22, 0.4); noise(0.12, 0.25, 500); },
    /* подбор кристалла опыта */
    pickup:   function () { tone('sine', 880, 1400, 0.07, 0.14); },
    /* зелье лечения */
    potion:   function () { arp('triangle', [523, 659], 0.09, 0.18, 1.2); },
    /* ключ найден */
    key:      function () { arp('triangle', [784, 988, 1175, 1568], 0.08, 0.2, 1.1); },
    /* победа */
    win:      function () { arp('square', [523, 659, 784, 1047, 1319, 1568], 0.12, 0.2, 1.0); },
    /* поражение */
    lose:     function () { arp('sawtooth', [392, 330, 262, 196], 0.16, 0.22, 0.8); },
    /* тревога: паучья волна / рыцарь — гнетущая сирена */
    alarm:    function () { arp('sawtooth', [233, 185, 233, 185], 0.14, 0.25, 0.95); },
    /* зажигание огненной земли */
    ignite:   function () { noise(0.25, 0.15, 700); tone('triangle', 150, 90, 0.2, 0.1); },
    /* выбор улучшения */
    select:   function () { tone('square', 520, 780, 0.08, 0.15); },
    /* клик в меню */
    click:    function () { tone('square', 700, 900, 0.05, 0.12); },
    /* торжественный фанфар: дверь открыта (ключ найден) */
    door:     function () { arp('triangle', [392, 523, 659, 784], 0.14, 0.22, 1.0); tone('sine', 1568, 1568, 0.5, 0.1); },
    /* торжественный левел-ап: фанфары + барабанный удар */
    levelup:  function () { arp('square', [392, 523, 659, 784, 1047], 0.1, 0.16, 1.0); noise(0.08, 0.2, 2500); }
  };
})();
