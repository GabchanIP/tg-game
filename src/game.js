/* Pixel Survivors — полный прототип: мир, бой, враги, спавн, прокачка, ключ и дверь, ивенты */
(function () {
  'use strict';

  var TILE = 16;

  /* ---------- спрайты ---------- */
  var PAL = SPRITE_DATA.palette;
  function spriteCanvas(rows) {
    var c = document.createElement('canvas');
    c.width = rows[0].length; c.height = rows.length;
    var ctx = c.getContext('2d');
    for (var y = 0; y < rows.length; y++) {
      for (var x = 0; x < rows[y].length; x++) {
        var col = PAL[rows[y][x]];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return c;
  }
  function flipCanvas(c) {
    var f = document.createElement('canvas');
    f.width = c.width; f.height = c.height;
    var ctx = f.getContext('2d');
    ctx.translate(c.width, 0); ctx.scale(-1, 1);
    ctx.drawImage(c, 0, 0);
    return f;
  }
  var img = {
    hero: spriteCanvas(SPRITE_DATA.sprites.hero.rows),
    spider: spriteCanvas(SPRITE_DATA.sprites.spider.rows),
    skeleton: spriteCanvas(SPRITE_DATA.sprites.skeleton.rows),
    armor: spriteCanvas(SPRITE_DATA.sprites.armor.rows),
    knight: spriteCanvas(SPRITE_DATA.sprites['gold-armor'].rows),
    arrow: spriteCanvas(SPRITE_DATA.sprites.arrow.rows),
    ball: spriteCanvas(SPRITE_DATA.sprites.ball.rows),
    key: spriteCanvas(SPRITE_DATA.sprites.key.rows),
    potion: spriteCanvas(SPRITE_DATA.sprites.potion.rows),
    boom: SPRITE_DATA.boomFrames.map(spriteCanvas),
    bg: SPRITE_DATA.bgTiles.map(spriteCanvas)
  };
  img.heroFlip = flipCanvas(img.hero);
  img.spiderFlip = flipCanvas(img.spider);
  img.skeletonFlip = flipCanvas(img.skeleton);
  img.armorFlip = flipCanvas(img.armor);
  img.knightFlip = flipCanvas(img.knight);
  img.arrowFlip = flipCanvas(img.arrow);
  /* кристалл опыта — рисуем процедурно */
  img.crystal = (function () {
    var c = document.createElement('canvas'); c.width = 6; c.height = 6;
    var x = c.getContext('2d');
    x.fillStyle = '#7fe7ff';
    x.fillRect(2, 0, 2, 1); x.fillRect(1, 1, 4, 1); x.fillRect(0, 2, 6, 2);
    x.fillRect(1, 4, 4, 1); x.fillRect(2, 5, 2, 1);
    x.fillStyle = '#d6f6ff'; x.fillRect(2, 1, 2, 2);
    return c;
  })();
  /* бонусный кристалл (5 опыта) — крупнее и золотой, чтобы отличался от обычного */
  img.crystalBig = (function () {
    var rows = [
      "....kk....",
      "...kyyk...",
      "..kywwyk..",
      ".kywwwyok.",
      "kyywwyyook",
      "kyyywyyook",
      ".kyyyyook.",
      "..kyyook..",
      "...kyok...",
      "....kk...."
    ];
    var pal = { k: '#7a5a12', y: '#ffd94e', w: '#fff3b0', o: '#c9962e' };
    var c = document.createElement('canvas'); c.width = 10; c.height = 10;
    var x = c.getContext('2d');
    for (var y = 0; y < 10; y++) {
      for (var px = 0; px < 10; px++) {
        var col = pal[rows[y][px]];
        if (!col) continue;
        x.fillStyle = col;
        x.fillRect(px, y, 1, 1);
      }
    }
    return c;
  })();
  /* золотая дверь 16×16 */
  img.door = (function () {
    var c = document.createElement('canvas'); c.width = 16; c.height = 16;
    var x = c.getContext('2d');
    x.fillStyle = '#14101f'; x.fillRect(0, 0, 16, 16);
    x.fillStyle = '#e8be5c'; x.fillRect(1, 1, 14, 14);
    x.fillStyle = '#aa8c3c'; x.fillRect(2, 2, 12, 13);
    x.fillStyle = '#e8be5c'; x.fillRect(4, 3, 8, 12);
    x.fillStyle = '#14101f'; x.fillRect(7, 7, 3, 3); x.fillRect(8, 10, 1, 3);
    return c;
  })();

  /* ---------- карта (генерация по seed) ---------- */
  var seedParam = null;
  try {
    var qs = new URLSearchParams(location.search);
    if (qs.get('seed')) seedParam = parseInt(qs.get('seed'), 10);
  } catch (e) {}
  var map = window.generateMap(seedParam);
  if (!map) { document.body.innerHTML = '<p style="color:#fff;padding:40px">Не удалось сгенерировать карту — обнови страницу</p>'; throw new Error('gen failed'); }
  var MW = map.w, MH = map.h;
  function tileAt(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= MW || ty >= MH) return 0;
    return map.tiles[ty][tx];
  }
  function solidAtPx(px, py) { return tileAt(Math.floor(px / TILE), Math.floor(py / TILE)) === 0; }
  function losClear(x0, y0, x1, y1) {
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    var n = Math.ceil(Math.max(dx, dy) / 6);
    for (var i = 1; i < n; i++) {
      if (solidAtPx(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
    }
    return true;
  }
  /* ---------- flow field: направления к герою ---------- */
  var flow = new Int8Array(MW * MH);   /* -1 недостижимо, 0..3 направление (0:+x 1:-x 2:+y 3:-y) */
  var flowT = 1;                        /* пересчитать на первом кадре */
  var FF_DX = [1, -1, 0, 0], FF_DY = [0, 0, 1, -1];
  function rebuildFlow() {
    flow.fill(-1);
    var hx = Math.floor(hero.x / TILE), hy = Math.floor(hero.y / TILE);
    if (tileAt(hx, hy) === 0) return;
    var dist = new Int32Array(MW * MH).fill(-1);
    var qx = new Int32Array(MW * MH), qy = new Int32Array(MW * MH);
    var qh = 0, qt = 0;
    qx[qt] = hx; qy[qt] = hy; qt++;
    dist[hy * MW + hx] = 0;
    while (qh < qt) {
      var cx = qx[qh], cy = qy[qh]; qh++;
      var cd = dist[cy * MW + cx];
      for (var d = 0; d < 4; d++) {
        var nx2 = cx + FF_DX[d], ny2 = cy + FF_DY[d];
        if (tileAt(nx2, ny2) === 0) continue;
        var ni = ny2 * MW + nx2;
        if (dist[ni] !== -1) continue;
        dist[ni] = cd + 1;
        qx[qt] = nx2; qy[qt] = ny2; qt++;
      }
    }
    /* направление: в соседа с меньшей дистанцией */
    for (var y = 0; y < MH; y++) {
      for (var x = 0; x < MW; x++) {
        var i0 = y * MW + x;
        if (dist[i0] < 0) { flow[i0] = -1; continue; }
        if (dist[i0] === 0) { flow[i0] = 4; continue; } /* сам герой */
        var bestD = dist[i0], bestDir = -1;
        for (var d2 = 0; d2 < 4; d2++) {
          var ax = x + FF_DX[d2], ay = y + FF_DY[d2];
          if (ax < 0 || ay < 0 || ax >= MW || ay >= MH) continue;
          var ad = dist[ay * MW + ax];
          if (ad >= 0 && ad < bestD) { bestD = ad; bestDir = d2; }
        }
        flow[i0] = bestDir;
      }
    }
  }
  /* направление движения для врага в пиксельной позиции */
  function flowDir(px, py) {
    var tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
    if (tx < 0 || ty < 0 || tx >= MW || ty >= MH) return null;
    var d = flow[ty * MW + tx];
    if (d < 0) return null;
    if (d === 4) return { x: 0, y: 0 };
    /* двигаемся строго по оси направления поля, предварительно центрируясь на тайле */
    var mx = FF_DX[d], my = FF_DY[d];
    var tcx = tx * TILE + TILE / 2, tcy = ty * TILE + TILE / 2;
    var offX = Math.abs(px - tcx), offY = Math.abs(py - tcy);
    var res;
    if (mx !== 0) {
      if (offY > 1) res = { x: 0, y: py > tcy ? -1 : 1 };   /* сначала центрируемся по Y */
      else res = { x: mx, y: 0 };
    } else {
      if (offX > 1) res = { x: px > tcx ? -1 : 1, y: 0 };   /* сначала центрируемся по X */
      else res = { x: 0, y: my };
    }
    return res;
  }

  function randomFloor(minDist) {
    for (var i = 0; i < 500; i++) {
      var tx = Math.floor(Math.random() * MW), ty = Math.floor(Math.random() * MH);
      if (map.tiles[ty][tx] === 0) continue;
      var px = tx * TILE + TILE / 2, py = ty * TILE + TILE / 2;
      if (Math.hypot(px - hero.x, py - hero.y) < minDist) continue;
      return { x: px, y: py };
    }
    return null;
  }

  /* мир рисуется только видимыми тайлами: цельный предрендер 4800×3584 px
     не влезает в лимиты canvas на мобильных браузерах (и ест десятки МБ) */
  function drawWorld() {
    var x0 = Math.max(0, Math.floor(cam.x / TILE));
    var y0 = Math.max(0, Math.floor(cam.y / TILE));
    var x1 = Math.min(MW - 1, Math.floor((cam.x + canvas.width) / TILE));
    var y1 = Math.min(MH - 1, Math.floor((cam.y + canvas.height) / TILE));
    for (var y = y0; y <= y1; y++) {
      for (var x = x0; x <= x1; x++) {
        /* округляем: дробный сдвиг камеры давал бы швы между тайлами */
        var sx = Math.round(x * TILE - cam.x), sy = Math.round(y * TILE - cam.y);
        if (map.tiles[y][x] !== 0) {
          var v = ((x * 31 + y * 17) % 13 === 0) ? 2 : (((x * 7 + y * 13) % 11 === 0) ? 1 : 0);
          g.drawImage(img.bg[v], sx, sy, TILE, TILE);
        } else {
          var below = tileAt(x, y + 1) !== 0;
          g.fillStyle = below ? '#332c4a' : '#221d33';
          g.fillRect(sx, sy, TILE, TILE);
          if (below) {
            g.fillStyle = '#4a4366';
            g.fillRect(sx, sy, TILE, 4);
            g.fillStyle = '#221d33';
            g.fillRect(sx, sy + TILE - 3, TILE, 3);
          }
        }
      }
    }
  }

  /* ---------- герой ---------- */
  var hero = {
    x: map.start[0] * TILE + TILE / 2,
    y: map.start[1] * TILE + TILE / 2,
    w: 10, h: 10,
    speed: 90,
    dir: 1,
    hp: 5, maxHp: 5,
    bob: 0,
    level: 1, xp: 0
  };
  var XP_TABLE = (function () { /* 10, 15, 20, 30, 45, 65 ... — ×1.5, округление до 5 */
    var t = [0, 10];
    for (var i = 2; i < 40; i++) t.push(Math.round((t[i - 1] * 1.5 - 0.1) / 5) * 5);
    return t;
  })();
  function xpNeed(lvl) { return XP_TABLE[Math.min(lvl, XP_TABLE.length - 1)]; }

  /* прокачка */
  var upg = { rate: 0, radius: 0, fire: 0, speed: 0, balls: 0, magnet: 0, power: 0, vitality: 0 };
  function shootDelay() { return 1.5 - upg.rate * 0.1; }              /* 1.5 → 0.5 */
  function boomRadius() { return 5 + Math.round(upg.radius * 3.25); }  /* половина стороны: 10×10 → ~70×70 */
  function heroSpeed() { return 90 + upg.speed * 5; }                  /* 90 → 135 */
  function ballCount() { return 1 + (upg.balls >= 4 ? 1 : 0) + (upg.balls >= 8 ? 1 : 0); } /* 1 → 3 */
  function boomDamage() { return 1 + (upg.power >= 5 ? 1 : 0) + (upg.power >= 10 ? 1 : 0); } /* 1 → 3 */
  function magnetRange() { return 48 + upg.magnet * 9.2; }             /* 48 → ~140 */
  function fireSpec() {
    var l = upg.fire;
    if (l === 0) return null;
    return {
      chance: l >= 10 ? 1 : (l >= 5 ? 0.75 : 0.5),
      size: l >= 9 ? 32 : (l >= 4 ? 26 : 20),
      dmg: l >= 6 ? 2 : 1,
      dur: 2 + (l >= 2 ? 1 : 0) + (l >= 3 ? 1 : 0) + (l >= 7 ? 1 : 0) + (l >= 8 ? 1 : 0)
    };
  }

  /* ---------- враги ---------- */
  var ENEMY_TYPES = {
    spider:   { img: 'spider',   hp: 1,  speed: 46, w: 10, h: 8,  sw: 18, sh: 16, crystals: 1 },
    skeleton: { img: 'skeleton', hp: 2,  speed: 30, w: 10, h: 10, sw: 16, sh: 16, crystals: 1, ranged: true },
    armor:    { img: 'armor',    hp: 5,  speed: 20, w: 10, h: 10, sw: 16, sh: 16, crystals: 1 },
    knight:   { img: 'knight',   hp: 10, speed: 18, w: 10, h: 10, sw: 16, sh: 16, crystals: 10 }
  };
  var enemies = [];
  var spiderKills = 0, wavesDone = 0;
  var killCounts = { spider: 0, skeleton: 0, armor: 0, knight: 0 };
  var ENEMY_NAMES = { spider: 'Пауки', skeleton: 'Скелеты-лучники', armor: 'Живые доспехи', knight: 'Золотые рыцари' };
  /* период шагов по типу (сек): скелет тяжелее паука, броня медленная */
  var STEP_INT = { spider: 0.26, skeleton: 0.4, armor: 0.55, knight: 0.7 };
  function spawnEnemy(type, x, y) {
    var t = ENEMY_TYPES[type];
    enemies.push({ type: type, x: x, y: y, hp: t.hp, w: t.w, h: t.h, speed: t.speed,
                   dir: 1, anim: Math.random() * 10, flash: 0, shootCd: 2 + Math.random(), burnT: 0,
                   stepT: Math.random() * (STEP_INT[type] || 0.4),
                   txSeed: Math.floor(Math.random() * 2) });
  }
  function enemyCollide(nx, ny, e) {
    var hw = e.w / 2, hh = e.h / 2;
    return solidAtPx(nx - hw, ny - hh) || solidAtPx(nx + hw, ny - hh) ||
           solidAtPx(nx - hw, ny + hh) || solidAtPx(nx + hw, ny + hh);
  }
  /* движение с пошаговым скольжением: не цепляемся за углы тайлов */
  function enemyStep(e, mx, my, len) {
    var steps = Math.max(1, Math.ceil(len / 2));
    for (var i = 0; i < steps; i++) {
      var sx = mx * len / steps, sy = my * len / steps;
      if (!enemyCollide(e.x + sx, e.y, e)) e.x += sx;
      if (!enemyCollide(e.x, e.y + sy, e)) e.y += sy;
    }
  }
  function killEnemy(i) {
    var e = enemies[i];
    var t = ENEMY_TYPES[e.type];
    killCounts[e.type]++;
    for (var k = 0; k < t.crystals; k++) {
      crystals.push({ x: e.x + (Math.random() * 14 - 7), y: e.y + (Math.random() * 14 - 7), t: Math.random() * 6, v: 1 });
    }
    /* редкий бонусный кристалл: +5 опыта, выпадает поверх обычных с шансом 15% */
    if (Math.random() < 0.15) {
      crystals.push({ x: e.x + (Math.random() * 10 - 5), y: e.y + (Math.random() * 10 - 5), t: Math.random() * 6, v: 5, big: true });
    }
    if (e.type !== 'knight' && Math.random() < 0.05) potions.push({ x: e.x, y: e.y });
    window.sfx.kill();
    if (e.type === 'spider') {
      spiderKills++;
      if (spiderKills % 100 === 0) spiderWave();
    }
    enemies.splice(i, 1);
  }
  function spiderWave() {
    wavesDone++;
    var placed = 0;
    for (var a = 0; a < 360 && placed < 10; a += 36) {
      var ang = a * Math.PI / 180;
      var x = hero.x + Math.cos(ang) * 90, y = hero.y + Math.sin(ang) * 90;
      if (solidAtPx(x, y)) continue;
      spawnEnemy('spider', x, y);
      placed++;
    }
    while (placed < 10) {
      var p = randomFloor(80);
      if (!p) break;
      spawnEnemy('spider', p.x, p.y);
      placed++;
    }
    showToast('ПАУЧЬЯ ВОЛНА!');
    window.sfx.alarm();
  }

  /* ---------- спавн ---------- */
  var ENEMY_TARGET_BASE = 40;  /* стартовый пул: было 16, ×2.5 */
  var ENEMY_TARGET_STEP = 5;   /* прирост цели каждые 30 с: было 2 */
  var elapsed = 0;
  var spawnT = 0;
  var knightT = 240;
  for (var si = 0; si < ENEMY_TARGET_BASE; si++) {
    var sp = randomFloor(200);
    if (sp) spawnEnemy('spider', sp.x, sp.y);
  }
  function spawnTick() {
    var target = ENEMY_TARGET_BASE + Math.floor(elapsed / 30) * ENEMY_TARGET_STEP;
    if (enemies.length >= target) return;
    var p = randomFloor(180);
    if (!p) return;
    var type = 'spider';
    if (elapsed >= 180) {
      var r = Math.random();
      type = r < 0.55 ? 'spider' : (r < 0.8 ? 'skeleton' : 'armor');
    } else if (elapsed >= 120) {
      type = Math.random() < 0.7 ? 'spider' : 'skeleton';
    }
    spawnEnemy(type, p.x, p.y);
  }

  /* ---------- снаряды, взрывы, огонь ---------- */
  var balls = [], booms = [], arrows = [], fires = [], crystals = [], potions = [];
  var shootCd = 0.8, heroHitCd = 0, hurtFlash = 0;

  /* ---------- ключ и дверь ---------- */
  var keyPos = randomFloor(400);
  if (!keyPos) keyPos = randomFloor(200);
  var keyTaken = false;
  var door = { x: map.exit[0] * TILE + TILE / 2, y: map.exit[1] * TILE + TILE / 2 };

  /* ---------- состояние игры ---------- */
  var state = 'play'; /* play | levelup | win | lose */

  /* ---------- ввод ---------- */
  var keys = {};
  /* атмосферная тема в игре: стартует при первом жесте (требование браузера к аудио) */
  (function () {
    var started = false;
    function startTheme() {
      if (started) return;
      started = true;
      try {
        var off = false;
        try { off = localStorage.getItem('pde_theme') === '0'; } catch (e) {}
        if (!off && window.sfx) window.sfx.themeStart();
      } catch (e) {}
    }
    ['pointerdown', 'keydown'].forEach(function (ev) {
      addEventListener(ev, startTheme, { once: true });
    });
  })();
  addEventListener('blur', function () { keys = {}; }); /* потеряли фокус — сброс нажатых клавиш */
  addEventListener('keydown', function (e) {
    keys[e.key.toLowerCase()] = true;
    if (['arrowup','arrowdown','arrowleft','arrowright',' '].indexOf(e.key.toLowerCase()) >= 0) e.preventDefault();
  });
  addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });

  var joy = document.getElementById('joy');
  var knob = document.getElementById('joy-knob');
  var joyVec = { x: 0, y: 0 };
  var joyId = null, joyCx = 0, joyCy = 0;
  function joyStart(t) {
    joyId = t.identifier;
    var r = joy.getBoundingClientRect();
    var dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
    if (Math.hypot(dx, dy) > 90) {
      joy.style.left = (t.clientX - 60) + 'px';
      joy.style.top = (t.clientY - 60) + 'px';
      joy.style.bottom = 'auto';
      r = joy.getBoundingClientRect();
    }
    joyCx = r.left + r.width / 2; joyCy = r.top + r.height / 2;
    joyMove(t);
  }
  function joyMove(t) {
    var dx = t.clientX - joyCx, dy = t.clientY - joyCy;
    var d = Math.hypot(dx, dy), max = 44;
    if (d > max) { dx = dx / d * max; dy = dy / d * max; }
    knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
    joyVec.x = dx / max; joyVec.y = dy / max;
  }
  function joyEnd() {
    joyId = null; joyVec.x = 0; joyVec.y = 0;
    knob.style.transform = 'translate(-50%,-50%)';
  }
  addEventListener('touchstart', function (e) {
    /* касания внутри модалки — это UI, а не движение: не перехватываем их,
       иначе preventDefault() съедает click по карточке улучшения */
    if (state !== 'play') return;
    for (var n = e.target; n && n !== document.body; n = n.parentNode) {
      if (n.id === 'modal') return;
    }
    /* на сенсорных экранах без мыши (телефоны/планшеты) джойстик;
       на ноутбуках с тачпадом (есть мышь) прикосновения НЕ перехватываем —
       иначе тапы тачпадом съедали бы фокус клавиатуры и WASD переставали работать */
    if (matchMedia('(pointer: coarse)').matches || e.touches.length > 1) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (joyId === null) joyStart(t);
      }
      e.preventDefault();
    }
  }, { passive: false });
  addEventListener('touchmove', function (e) {
    if (joyId === null) return; /* джойстик не активен — не мешаем скроллу/тачпаду */
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyId) joyMove(e.changedTouches[i]);
    }
    e.preventDefault();
  }, { passive: false });
  addEventListener('touchend', function (e) {
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyId) joyEnd();
    }
  });
  addEventListener('touchcancel', joyEnd);

  /* ---------- HUD ---------- */
  var heartsEl = document.getElementById('hearts');
  var heartSVG = '<svg class="heart" viewBox="0 0 10 9" shape-rendering="crispEdges"><path d="M1 0h3v1h1v1h1V1h1V0h3v3h-1v2H8v1H7v1H6v1H5v1H4V8H3V7H2V6H1V4H0V0h1z" fill="FILL"/></svg>';
  function renderHearts() {
    var s = '';
    for (var i = 0; i < hero.maxHp; i++) {
      s += heartSVG.replace('FILL', i < hero.hp ? '#ff5c5c' : '#3a3448');
    }
    heartsEl.innerHTML = s;
  }
  renderHearts();
  var timerEl = document.getElementById('timer');
  var lvlEl = document.getElementById('lvl');
  var xpFillEl = document.getElementById('xp-fill');
  var toastEl = document.getElementById('toast');
  var toastT = 0;
  function showToast(txt) {
    toastEl.textContent = txt;
    toastEl.style.opacity = '1';
    toastT = 2.5;
  }
  function renderXp() {
    lvlEl.textContent = 'УР ' + hero.level + (keyTaken ? ' · КЛЮЧ ✓' : '');
    xpFillEl.style.width = Math.min(100, hero.xp / xpNeed(hero.level) * 100) + '%';
  }
  renderXp();

  /* ---------- модалки ---------- */
  var modal = document.getElementById('modal');
  var modalTitle = document.getElementById('modal-title');
  var modalCards = document.getElementById('modal-cards');
  var modalFoot = document.getElementById('modal-foot');

  /* ---------- иконки улучшений (пиксель-арт 16×16) ---------- */
  var ICON_PAL = { y:'#ffd94e', w:'#f0f0fa', o:'#e09e2c', O:'#d85a24', f:'#ff5c5c', s:'#e8e4d4', k:'#14101f', b:'#7fe7ff', B:'#5596ff' };
  var ICON_MAPS = {
    rate: [
      "................","................","...y...y...y....","..y.y.y.y.y.y...",
      "...y...y...y....","...y...y...y....","................","................",
      "................",".......OO.......","......OooO......","......owwO......",
      "......Oyyo......","......OooO......",".......OO.......","................"],
    radius: [
      "......ooo.......",".......o........",".......o........",".......o........",
      "................","................","o......yy......o","oooo..ywwy..oooo",
      "o.....ywwy.....o",".......yy.......","................","................",
      ".......o........",".......o........",".......o........","......ooo......."],
    fire: [
      "................","......ssss......","......skks......","......sk.s......",
      "......ssss......",".......ss.......",".....s.ss.s.....",".......ss.......",
      ".......ss.......","......s..s......","......s..s......","................",
      "...f..fy.fy.f...","..O.fy.fO.fO.O..",".OOfyfOyyfOfyfO.",".OOOOOOOOOOOOOO."]
  };
  function iconCanvas(id) {
    var c = document.createElement('canvas');
    c.width = 16; c.height = 16;
    c.className = 'upg-icon';
    var x = c.getContext('2d');
    var rows = ICON_MAPS[id];
    if (!rows) return null;
    for (var y = 0; y < 16; y++)
      for (var px2 = 0; px2 < 16; px2++) {
        var col = ICON_PAL[rows[y][px2]];
        if (col) { x.fillStyle = col; x.fillRect(px2, y, 1, 1); }
      }
    return c;
  }

  var UPGRADES = [
    { id: 'rate',   name: 'СКОРОСТРЕЛЬНОСТЬ', desc: function () { return 'Перезарядка: ' + shootDelay().toFixed(1) + ' с → ' + (shootDelay() - 0.1).toFixed(1) + ' с'; } },
    { id: 'radius', name: 'РАДИУС ВЗРЫВА',    desc: function () { return 'Зона взрыва: ' + boomRadius() * 2 + '×' + boomRadius() * 2 + ' → ' + (boomRadius() + 3) * 2 + '×' + (boomRadius() + 3) * 2; } },
    { id: 'fire',   name: 'ОГНЕННАЯ ЗЕМЛЯ',   desc: function () {
        var f = fireSpec();
        if (!f) return 'После взрыва: 50% шанс поджечь землю (круг ⌀20, 1 ур./2с, 2 с)';
        var nl = upg.fire + 1;
        return 'Ур.' + nl + ': ' + (nl >= 10 ? 100 : (nl >= 5 ? 75 : 50)) + '% шанс, круг ⌀' +
               (nl >= 9 ? 32 : (nl >= 4 ? 26 : 20)) + ', урон ' + (nl >= 6 ? 2 : 1) + '/2с';
      } }
  ];
  function openLevelUp() {
    state = 'levelup';
    joyEnd();                 /* сброс зажатого джойстика: после выбора герой не должен ехать сам */
    window.sfx.levelup();
    var pool = UPGRADES.filter(function (u) { return upg[u.id] < 10; });
    var cards = [];
    pool = pool.slice();
    while (cards.length < 3 && pool.length > 0) {
      cards.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    while (cards.length < 3) {
      cards.push({ id: 'heal', name: 'ЛЕЧЕНИЕ', desc: function () { return '+1 ХП (макс. ' + hero.maxHp + ')'; } });
    }
    modalTitle.textContent = 'УРОВЕНЬ ' + hero.level + '!';
    modalCards.innerHTML = '';
    modalFoot.textContent = 'Выбери улучшение';
    cards.forEach(function (u) {
      var el = document.createElement('button');
      el.className = 'upg-card';
      var ic = iconCanvas(u.id);
      if (ic) el.appendChild(ic);
      else {
        var ht = document.createElement('i');
        ht.className = 'upg-icon upg-heal';
        ht.textContent = 'HP+1';
        el.appendChild(ht);
      }
      var txt = document.createElement('div');
      txt.innerHTML = '<b>' + u.name + '</b><span>' + u.desc() + '</span>' +
                     (u.id === 'heal' ? '' : '<em>ур. ' + (upg[u.id] + 1) + '/10</em>');
      el.appendChild(txt);
      el.onclick = function () {
        window.sfx.select();
        if (u.id === 'heal') hero.hp = Math.min(hero.maxHp, hero.hp + 1);
        else upg[u.id]++;
        renderHearts();
        modal.style.display = 'none';
        state = 'play';
      };
      modalCards.appendChild(el);
    });
    modal.style.display = 'flex';
  }
  function openEnd(win) {
    window.sfx.themeStop();
    if (!win) window.sfx.lose();
    state = win ? 'win' : 'lose';
    modalTitle.textContent = win ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ';
    var statLines = Object.keys(killCounts).map(function (k) {
      return ENEMY_NAMES[k] + ': ' + killCounts[k];
    }).join('<br>');
    modalCards.innerHTML = '<div class="end-stats">Время: ' + timerEl.textContent +
      ' · Уровень: ' + hero.level + '<br><br>ПОБЕЖДЕНО ПРОТИВНИКОВ<br>' + statLines + '</div>';
    modalFoot.innerHTML = '';
    var btn = document.createElement('button');
    btn.className = 'upg-card';
    btn.innerHTML = '<b>ЗАНОВО</b>';
    btn.onclick = function () { location.reload(); };
    modalFoot.appendChild(btn);
    var btnMenu = document.createElement('button');
    btnMenu.className = 'upg-card';
    btnMenu.innerHTML = '<b>ГЛАВНОЕ МЕНЮ</b>';
    btnMenu.onclick = function () { location.href = 'index.html'; };
    modalFoot.appendChild(btnMenu);
    modal.style.display = 'flex';
  }

  function gainXp(n) {
    hero.xp += n;
    var leveled = false;
    while (hero.xp >= xpNeed(hero.level)) {
      hero.xp -= xpNeed(hero.level);
      hero.level++;
      leveled = true;
    }
    renderXp();
    if (leveled && state === 'play') openLevelUp();
  }

  /* ---------- рендер ---------- */
  var canvas = document.getElementById('game');
  var g = canvas.getContext('2d');
  function resize() {
    var s = Math.min(innerWidth / 384, innerHeight / 216);
    var scale = Math.max(1, Math.floor(s * 2) / 2);
    canvas.width = Math.ceil(innerWidth / scale);
    canvas.height = Math.ceil(innerHeight / scale);
    g.imageSmoothingEnabled = false;
  }
  addEventListener('resize', resize);
  resize();
  var cam = { x: 0, y: 0 };

  /* ---------- главный цикл ---------- */
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state === 'play') update(dt);
    render();
    requestAnimationFrame(frame);
  }

  function update(dt) {
    elapsed += dt;

    /* таймер */
    var mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
    var ss = String(Math.floor(elapsed % 60)).padStart(2, '0');
    timerEl.textContent = mm + ':' + ss;

    /* тост */
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.style.opacity = '0'; }

    /* flow field — пересчёт 2 раза в секунду */
    flowT += dt;
    if (flowT >= 0.5) { flowT = 0; rebuildFlow(); }

    /* спавн */
    spawnT += dt;
    if (spawnT >= 2) { spawnT = 0; spawnTick(); }
    if (elapsed >= knightT) {
      knightT += 90;
      var kp = randomFloor(180);
      if (kp) { spawnEnemy('knight', kp.x, kp.y); showToast('ЗОЛОТОЙ РЫЦАРЬ!'); window.sfx.alarm(); }
    }

    /* движение героя */
    var ix = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0) + joyVec.x;
    var iy = (keys['s'] || keys['arrowdown'] ? 1 : 0) - (keys['w'] || keys['arrowup'] ? 1 : 0) + joyVec.y;
    var il = Math.hypot(ix, iy);
    if (il > 1) { ix /= il; iy /= il; }
    if (Math.abs(ix) > 0.05) hero.dir = ix > 0 ? 1 : -1;
    var nx = hero.x + ix * hero.speed * dt;
    if (!collideHero(nx, hero.y)) hero.x = nx;
    var ny = hero.y + iy * hero.speed * dt;
    if (!collideHero(hero.x, ny)) hero.y = ny;
    if (il > 0.05) hero.bob += dt * 10;
    if (heroHitCd > 0) heroHitCd -= dt;
    if (hurtFlash > 0) hurtFlash -= dt;

    /* ключ — дверь открыта */
    if (!keyTaken && keyPos && Math.hypot(hero.x - keyPos.x, hero.y - keyPos.y) < 12) {
      keyTaken = true;
      showToast('КЛЮЧ НАЙДЕН! ДВЕРЬ ОТКРЫТА!');
      window.sfx.door();
      renderXp();
    }
    /* дверь */
    if (keyTaken && Math.hypot(hero.x - door.x, hero.y - door.y) < 14) {
      window.sfx.win();
      openEnd(true);
      return;
    }

    /* стрельба */
    shootCd -= dt;
    if (shootCd <= 0 && enemies.length > 0) {
      var best = null, bestD = 1e9;
      for (var ti = 0; ti < enemies.length; ti++) {
        var e2 = enemies[ti];
        var d = Math.hypot(e2.x - hero.x, e2.y - hero.y);
        if (d < bestD) { bestD = d; best = e2; }
      }
      if (best && losClear(hero.x, hero.y, best.x, best.y)) {
        balls.push({ x: hero.x, y: hero.y - 4, vx: (best.x - hero.x) / bestD, vy: (best.y - hero.y) / bestD });
        shootCd = shootDelay();
        window.sfx.shoot();
      }
    }

    /* шары */
    for (var bi = balls.length - 1; bi >= 0; bi--) {
      var b = balls[bi];
      var steps = Math.ceil(150 * dt / 4);
      var dead = false;
      for (var st = 0; st < steps && !dead; st++) {
        b.x += b.vx * 150 * dt / steps;
        b.y += b.vy * 150 * dt / steps;
        var hitWall = solidAtPx(b.x, b.y);
        var hitEnemy = false, hitTarget = null;
        if (!hitWall) {
          for (var hi = 0; hi < enemies.length; hi++) {
            var e3 = enemies[hi];
            if (Math.abs(b.x - e3.x) < 12 && Math.abs(b.y - e3.y) < 11) { hitEnemy = true; hitTarget = e3; break; }
          }
        }
        if (hitWall || hitEnemy) {
          explode(b.x, b.y, hitTarget);
          dead = true;
        }
      }
      if (dead) balls.splice(bi, 1);
    }

    /* взрывы */
    for (var xi = booms.length - 1; xi >= 0; xi--) {
      booms[xi].t += dt;
      if (booms[xi].t > 0.36) booms.splice(xi, 1);
    }

    /* огненная земля */
    for (var fi = fires.length - 1; fi >= 0; fi--) {
      var f = fires[fi];
      f.t += dt;
      f.tick += dt;
      if (f.tick >= 2) {
        f.tick = 0;
        var burned = false;
        for (var ci = enemies.length - 1; ci >= 0; ci--) {
          var e4 = enemies[ci];
          var fdx = e4.x - f.x, fdy = e4.y - f.y;
          if (fdx * fdx + fdy * fdy < (f.size / 2 + 4) * (f.size / 2 + 4)) {
            burned = true;
            e4.hp -= f.dmg; e4.flash = 0.15;
            if (e4.hp <= 0) killEnemy(ci);
          }
        }
        if (burned) window.sfx.ignite();
      }
      if (f.t > f.dur) fires.splice(fi, 1);
    }

    /* враги */
    for (var pi = enemies.length - 1; pi >= 0; pi--) {
      var e = enemies[pi];
      var pdx = hero.x - e.x, pdy = hero.y - e.y;
      var pd = Math.hypot(pdx, pdy) || 1;
      e.dir = pdx > 0 ? 1 : -1;
      e.anim += dt * 8;
      if (e.flash > 0) e.flash -= dt;
      var t5 = ENEMY_TYPES[e.type];

      /* шаги: громкость затухает с дистанцией до героя */
      e.stepT += dt;
      var si2 = STEP_INT[e.type] || 0.4;
      if (e.stepT >= si2) {
        e.stepT = 0;
        var dv = 1 - pd / 280;
        window.sfx.step(e.type, dv > 0 ? dv * dv : 0);
      }

      var fd = flowDir(e.x, e.y);
      if (t5.ranged) {
        /* скелет: приближается по полю до дистанции ~90, стреляет */
        var want = 90;
        var mvx = 0, mvy = 0;
        if (pd > want + 12) {
          if (fd) { mvx = fd.x; mvy = fd.y; }
          else { mvx = pdx / pd; mvy = pdy / pd; }
        } else if (pd < want - 12) { mvx = -pdx / pd; mvy = -pdy / pd; }
        var snx = e.x + mvx * e.speed * dt;
        if (!enemyCollide(snx, e.y, e)) e.x = snx;
        var sny = e.y + mvy * e.speed * dt;
        if (!enemyCollide(e.x, sny, e)) e.y = sny;
        e.shootCd -= dt;
        if (e.shootCd <= 0 && pd < 220 && losClear(e.x, e.y, hero.x, hero.y)) {
          arrows.push({ x: e.x, y: e.y, vx: pdx / pd, vy: pdy / pd });
          e.shootCd = 2.5;
        }
      } else {
        /* ближний бой: в одном тайле с героем — строго напрямик,
           иначе по flow field (он пересчитывается реже и может отставать) */
        var mvx2, mvy2;
        var sameTile = Math.floor(e.x / TILE) === Math.floor(hero.x / TILE) &&
                       Math.floor(e.y / TILE) === Math.floor(hero.y / TILE);
        if (sameTile) { mvx2 = pdx / pd; mvy2 = pdy / pd; }
        else if (fd && (fd.x !== 0 || fd.y !== 0)) { mvx2 = fd.x; mvy2 = fd.y; }
        else { mvx2 = pdx / pd; mvy2 = pdy / pd; }
        enemyStep(e, mvx2, mvy2, e.speed * dt);
      }
      /* контактный урон */
      if (pd < 11 && heroHitCd <= 0) {
        hero.hp -= 1; heroHitCd = 1.0; hurtFlash = 0.5;
        window.sfx.hurt();
        renderHearts();
        if (hero.hp <= 0) { openEnd(false); return; }
      }
    }

    /* стрелы скелетов */
    for (var ai = arrows.length - 1; ai >= 0; ai--) {
      var a2 = arrows[ai];
      a2.x += a2.vx * 90 * dt;
      a2.y += a2.vy * 90 * dt;
      if (solidAtPx(a2.x, a2.y)) { arrows.splice(ai, 1); continue; }
      if (Math.abs(a2.x - hero.x) < 8 && Math.abs(a2.y - hero.y) < 8 && heroHitCd <= 0) {
        arrows.splice(ai, 1);
        hero.hp -= 1; heroHitCd = 1.0; hurtFlash = 0.5;
        window.sfx.hurt();
        renderHearts();
        if (hero.hp <= 0) { openEnd(false); return; }
      }
    }

    /* кристаллы: притяжение и сбор */
    for (var ci2 = crystals.length - 1; ci2 >= 0; ci2--) {
      var c = crystals[ci2];
      c.t += dt;
      var cdx = hero.x - c.x, cdy = hero.y - c.y;
      var cd = Math.hypot(cdx, cdy);
      if (cd < 48 && cd > 0.01) { c.x += cdx / cd * 120 * dt; c.y += cdy / cd * 120 * dt; }
      if (cd < 9) {
        crystals.splice(ci2, 1);
        window.sfx.pickup();
        gainXp(c.v || 1);
        if (state !== 'play') return;
      }
    }

    /* зелья */
    for (var pi2 = potions.length - 1; pi2 >= 0; pi2--) {
      var po = potions[pi2];
      if (Math.hypot(hero.x - po.x, hero.y - po.y) < 10) {
        potions.splice(pi2, 1);
        if (hero.hp < hero.maxHp) {
          hero.hp++;
          window.sfx.potion();
          renderHearts();
          showToast('+1 ХП');
        }
      }
    }
  }

  function collideHero(nx, ny) {
    var hw = hero.w / 2, hh = hero.h / 2;
    return solidAtPx(nx - hw, ny - hh) || solidAtPx(nx + hw, ny - hh) ||
           solidAtPx(nx - hw, ny + hh) || solidAtPx(nx + hw, ny + hh);
  }

  function explode(x, y, direct) {
    var r = boomRadius();
    booms.push({ x: x, y: y, t: 0, r: r });
    for (var i = enemies.length - 1; i >= 0; i--) {
      var e = enemies[i];
      /* враг, в которого попали, получает урон всегда; остальные — по зоне взрыва */
      if (e === direct || (Math.abs(e.x - x) < r + 6 && Math.abs(e.y - y) < r + 6)) {
        e.hp -= 1; e.flash = 0.15;
        if (e.hp <= 0) killEnemy(i);
      }
    }
    var fs = fireSpec();
    if (fs && Math.random() < fs.chance && !solidAtPx(x, y)) {
      fires.push({ x: x, y: y, size: fs.size, dmg: fs.dmg, dur: fs.dur, t: 0, tick: 0 });
    }
  }

  function render() {
    cam.x = Math.max(0, Math.min(MW * TILE - canvas.width, hero.x - canvas.width / 2));
    cam.y = Math.max(0, Math.min(MH * TILE - canvas.height, hero.y - canvas.height / 2));

    g.fillStyle = '#14101f';
    g.fillRect(0, 0, canvas.width, canvas.height);
    drawWorld();

    /* огненная земля */
    for (var i = 0; i < fires.length; i++) {
      var f = fires[i];
      g.globalAlpha = 0.4 + Math.sin(f.t * 12) * 0.1;
      g.fillStyle = '#d85a24';
      g.beginPath();
      g.arc(f.x - cam.x, f.y - cam.y, f.size / 2, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }

    /* ключ */
    if (!keyTaken && keyPos) {
      g.drawImage(img.key, Math.round(keyPos.x - 8 - cam.x), Math.round(keyPos.y - 4 - cam.y));
    }
    /* дверь */
    g.drawImage(img.door, Math.round(door.x - 8 - cam.x), Math.round(door.y - 8 - cam.y));

    /* кристаллы */
    for (var ci = 0; ci < crystals.length; ci++) {
      var c = crystals[ci];
      var cy = Math.sin(c.t * 4) * 1.5;
      var spr = c.big ? img.crystalBig : img.crystal;
      var half = c.big ? 5 : 3;
      g.drawImage(spr, Math.round(c.x - half - cam.x), Math.round(c.y - half + cy - cam.y));
    }
    /* зелья */
    for (var pi = 0; pi < potions.length; pi++) {
      g.drawImage(img.potion, Math.round(potions[pi].x - 4 - cam.x), Math.round(potions[pi].y - 5 - cam.y));
    }

    /* враги */
    for (var ri = 0; ri < enemies.length; ri++) {
      var e = enemies[ri];
      var t = ENEMY_TYPES[e.type];
      var spr = img[t.img + (e.dir > 0 ? '' : 'Flip')] || img[t.img];
      var bob = Math.round(Math.sin(e.anim) * 1);
      var sx = Math.round(e.x - t.sw / 2 - cam.x), sy = Math.round(e.y - t.sh / 2 + bob - cam.y);
      g.drawImage(spr, sx, sy);
      if (e.flash > 0) {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.7;
        g.drawImage(spr, sx, sy);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }
    }

    /* стрелы */
    for (var ai = 0; ai < arrows.length; ai++) {
      var a = arrows[ai];
      var aspr = a.vx >= 0 ? img.arrow : img.arrowFlip;
      g.drawImage(aspr, Math.round(a.x - 6 - cam.x), Math.round(a.y - 2 - cam.y));
    }
    /* шары */
    for (var bi = 0; bi < balls.length; bi++) {
      g.drawImage(img.ball, Math.round(balls[bi].x - 4 - cam.x), Math.round(balls[bi].y - 4 - cam.y));
    }
    /* взрывы (масштаб под радиус) */
    for (var xi = 0; xi < booms.length; xi++) {
      var bo = booms[xi];
      var fr = Math.min(3, Math.floor(bo.t / 0.09));
      var sz = bo.r * 2;
      g.drawImage(img.boom[fr], Math.round(bo.x - bo.r - cam.x), Math.round(bo.y - bo.r - cam.y), sz, sz);
    }

    /* герой */
    var bobY = Math.round(Math.sin(hero.bob) * 1.5);
    var hsx = Math.round(hero.x - 9 - cam.x), hsy = Math.round(hero.y - 15 + bobY - cam.y);
    var heroSpr = hero.dir > 0 ? img.hero : img.heroFlip;
    g.drawImage(heroSpr, hsx, hsy);

    /* визуал полученного урона: красная вспышка героя + красная пелена */
    if (hurtFlash > 0) {
      var ha = Math.min(1, hurtFlash / 0.5);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.9 * ha;
      g.drawImage(heroSpr, hsx, hsy);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(255,45,45,' + (0.20 * ha).toFixed(3) + ')';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.strokeStyle = 'rgba(255,45,45,' + (0.85 * ha).toFixed(3) + ')';
      g.lineWidth = 10;
      g.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
    }
  }

  requestAnimationFrame(frame);
  window.__dbg = { hero: hero, cam: cam, map: map, solid: solidAtPx, tileAt: tileAt, TILE: TILE,
                   enemies: enemies, balls: balls, booms: booms, arrows: arrows, fires: fires,
                   crystals: crystals, potions: potions, upg: upg, spawnEnemy: spawnEnemy, killCounts: killCounts, hurt: function () { return hurtFlash; }, flow: function(){return flow;}, rebuildFlow: rebuildFlow,
                   gainXp: gainXp, getKey: function () { return { pos: keyPos, taken: keyTaken }; },
                   takeKey: function () { keyTaken = true; }, door: door,
                   state: function () { return state; }, kills: function () { return spiderKills; },
                   setKills: function (n) { spiderKills = n; }, waves: function () { return wavesDone; },
                   xpNeed: xpNeed, fireSpec: fireSpec, shootDelay: shootDelay, boomRadius: boomRadius,
                   setTime: function (t) { elapsed = t; } };
})();
