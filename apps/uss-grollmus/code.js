/*
 * USS Grollmus - Weltraum-Expedition
 * Custom Web Control (CWC) fuer SIMATIC WinCC Unified
 *
 * Die USS Grollmus erkundet unbekannte Planeten (in der Naehe bleiben = scannen)
 * und verteidigt sich gegen Drohnen, Kanonenboote, Mutterschiffe und Asteroiden.
 *
 * Laeuft auch ohne WinCC (Standalone): index.html direkt im Browser oeffnen.
 */
(function () {
  'use strict';

  // ======================================================================
  // Hilfsfunktionen
  // ======================================================================
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mod = (a, n) => ((a % n) + n) % n;
  const hyp = Math.hypot;
  function angDiff(a, b) {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hsl = (h, s, l, a) => `hsla(${h},${s}%,${l}%,${a === undefined ? 1 : a})`;
  const FONT = '"Siemens Sans", "Segoe UI", Arial, sans-serif';
  const MONO = 'Consolas, "Courier New", monospace';
  const fmt = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  // ======================================================================
  // WinCC-Schnittstelle (Properties / Events / Methods)
  // ======================================================================
  const DEFAULTS = {
    ShipName: 'USS Grollmus',
    Difficulty: 2,
    SoundEnabled: true,
    AutoFire: true,
    Paused: false,
    HighScore: 0,
    Score: 0,
    Level: 1,
    Shield: 100,
    PlanetsDiscovered: 0,
    GameState: 'Ready'
  };
  const OUTPUTS = ['Score', 'Level', 'Shield', 'PlanetsDiscovered', 'GameState'];
  const P = Object.assign({}, DEFAULTS);
  let connected = false;
  let designMode = false;
  let highScore = loadLocalHigh();
  // Verbindungsstatus (wird im Titelbild angezeigt, hilft bei der Inbetriebnahme)
  let linkState = (typeof WebCC !== 'undefined' && WebCC && typeof WebCC.start === 'function')
    ? 'WinCC: verbinde …' : 'Standalone: webcc.min.js nicht geladen';
  let writeErrors = 0;

  function setOut(key, value) {
    if (P[key] === value) return;
    P[key] = value;
    if (connected && !designMode) {
      try { WebCC.Properties[key] = value; } catch (e) { writeErrors++; console.warn('USS Grollmus: Schreiben fehlgeschlagen', key, e); }
    }
  }

  function fireEvent(name) {
    if (!connected || designMode) return;
    const args = Array.prototype.slice.call(arguments);
    try { WebCC.Events.fire.apply(WebCC.Events, args); } catch (e) { console.warn('USS Grollmus: Event fehlgeschlagen', name, e); }
  }

  function onPropertyChanged(data) {
    const v = data.value;
    switch (data.key) {
      case 'ShipName': P.ShipName = (v === undefined || v === null || String(v).trim() === '') ? DEFAULTS.ShipName : String(v); break;
      case 'Difficulty': P.Difficulty = clamp(Math.round(Number(v)) || 2, 1, 3); break;
      case 'SoundEnabled': P.SoundEnabled = !!v; break;
      case 'AutoFire': P.AutoFire = !!v; break;
      case 'HighScore': {
        const n = Number(v) || 0;
        P.HighScore = n;
        if (n > highScore) highScore = n;
        break;
      }
      case 'Paused':
        P.Paused = !!v;
        if (P.Paused) pauseGame(); else resumeGame();
        break;
      default: break; // Ausgaben (Score, Level ...) werden nur geschrieben
    }
  }

  function onConnected() {
    connected = true;
    designMode = !!WebCC.isDesignMode;
    linkState = 'WinCC: verbunden';
    Object.keys(DEFAULTS).forEach((k) => {
      if (OUTPUTS.indexOf(k) >= 0) return;
      const v = WebCC.Properties[k];
      if (v !== undefined) onPropertyChanged({ key: k, value: v });
    });
    WebCC.onPropertyChanged.subscribe(onPropertyChanged);
    if (designMode) {
      // Im TIA-Portal-Editor nur eine statische Vorschau zeichnen
      G.state = 'title';
      resize();
      return;
    }
    OUTPUTS.forEach((k) => { try { WebCC.Properties[k] = P[k]; } catch (e) { writeErrors++; console.warn('USS Grollmus: Schreiben fehlgeschlagen', k, e); } });
    if (highScore > P.HighScore) setOut('HighScore', highScore);
  }

  function loadLocalHigh() {
    try { return Number(window.localStorage.getItem('ussGrollmusHighScore')) || 0; } catch (e) { return 0; }
  }
  function saveLocalHigh() {
    try { window.localStorage.setItem('ussGrollmusHighScore', String(highScore)); } catch (e) { /* ignorieren */ }
  }

  // ======================================================================
  // Sound (WebAudio-Synthese, keine Dateien noetig)
  // ======================================================================
  const Sfx = (function () {
    let ac = null, master = null, noiseBuf = null, lastShot = 0, lastTick = 0;
    function unlock() {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
          ac = new AC();
          master = ac.createGain();
          master.gain.value = 0.22;
          master.connect(ac.destination);
        } catch (e) { ac = null; return; }
      }
      if (ac.state === 'suspended') ac.resume();
    }
    function ok() { return P.SoundEnabled && ac && ac.state === 'running'; }
    function tone(type, f0, f1, dur, vol, delay) {
      if (!ok()) return;
      const t = ac.currentTime + (delay || 0);
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + dur + 0.02);
    }
    function noise(dur, vol, lp) {
      if (!ok()) return;
      if (!noiseBuf) {
        noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      const t = ac.currentTime;
      s.buffer = noiseBuf;
      f.type = 'lowpass'; f.frequency.value = lp;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(t); s.stop(t + dur);
    }
    return {
      unlock,
      shoot() { if (!ac || ac.currentTime - lastShot < 0.06) return; lastShot = ac.currentTime; tone('square', 900, 240, 0.08, 0.1); },
      enemyShoot() { tone('sawtooth', 320, 110, 0.13, 0.05); },
      boom(big) { noise(big ? 1.1 : 0.35, big ? 0.8 : 0.4, big ? 800 : 1500); },
      hit() { tone('triangle', 170, 55, 0.28, 0.45); noise(0.2, 0.3, 600); },
      pickup() { tone('sine', 520, 1040, 0.12, 0.25); tone('sine', 780, 1560, 0.14, 0.2, 0.08); },
      discover() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.22, 0.25, i * 0.1)); },
      warp() { tone('sawtooth', 60, 1400, 1.4, 0.12); tone('sine', 120, 2400, 1.6, 0.08); },
      scanTick() { if (!ac || ac.currentTime - lastTick < 0.22) return; lastTick = ac.currentTime; tone('sine', 1300, 1300, 0.035, 0.05); },
      alarm() { tone('square', 440, 330, 0.25, 0.08); tone('square', 440, 330, 0.25, 0.08, 0.3); }
    };
  })();

  // ======================================================================
  // Canvas & Skalierung
  // ======================================================================
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let W = 800, H = 500, DPR = 1, ZOOM = 1, UI = 1;

  function resize() {
    W = Math.max(120, window.innerWidth || document.documentElement.clientWidth || 800);
    H = Math.max(90, window.innerHeight || document.documentElement.clientHeight || 500);
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ZOOM = clamp(Math.min(W, H) / 640, 0.42, 1.3);
    UI = clamp(Math.min(W, H) / 520, 0.62, 1.5);
    if (designMode) render();
  }
  window.addEventListener('resize', resize);

  // ======================================================================
  // Hintergrund: Sterne (Parallaxe) und Nebel
  // ======================================================================
  const STAR_TILE = 512;
  const starLayers = [0.08, 0.22, 0.45].map((f, li) => {
    const stars = [];
    for (let i = 0; i < 46; i++) {
      stars.push({ x: Math.random() * STAR_TILE, y: Math.random() * STAR_TILE, s: rand(0.6, 1.2) + li * 0.45, a: rand(0.35, 1) });
    }
    return { f, stars };
  });
  const NEB_TILE = 2600;
  const nebulae = [[200, 'rgba(130,60,200,'], [190, 'rgba(30,140,190,'], [330, 'rgba(200,70,120,'], [160, 'rgba(40,90,220,']].map((n, i) => {
    const size = 520;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gr.addColorStop(0, n[1] + '0.20)');
    gr.addColorStop(0.5, n[1] + '0.07)');
    gr.addColorStop(1, n[1] + '0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
    return { img: c, x: (i * 1370) % NEB_TILE, y: (i * 830 + 400) % NEB_TILE, scale: 1 + (i % 2) * 0.6 };
  });

  // ======================================================================
  // Planeten (prozedural, vorgerendert)
  // ======================================================================
  const KINDS = [
    { name: 'Gesteinsplanet', hue: [20, 40], sat: 22, light: 42, feat: 'craters', atm: 30 },
    { name: 'Gasriese', hue: [18, 48], sat: 55, light: 55, feat: 'bands', atm: 35, ring: 0.65 },
    { name: 'Gasriese', hue: [190, 225], sat: 45, light: 55, feat: 'bands', atm: 205, ring: 0.65 },
    { name: 'Eiswelt', hue: [185, 205], sat: 40, light: 78, feat: 'ice', atm: 190 },
    { name: 'Lavaplanet', hue: [0, 12], sat: 40, light: 16, feat: 'lava', atm: 15 },
    { name: 'Ozeanwelt', hue: [200, 218], sat: 65, light: 40, feat: 'continents', atm: 200 },
    { name: 'Kristallwelt', hue: [268, 300], sat: 50, light: 45, feat: 'crystal', atm: 285, ring: 0.4 },
    { name: 'Dschungelwelt', hue: [95, 130], sat: 45, light: 32, feat: 'jungle', atm: 110 }
  ];
  const SYL = ['Ka', 'ro', 'Zen', 'thar', 'Vel', 'ix', 'Mor', 'a', 'Ny', 'lus', 'Ter', 'ion', 'Qua', 'sar', 'Eph', 'ra',
    'Lyr', 'on', 'Xe', 'Dra', 'mi', 'Kal', 'ta', 'Sol', 'O', 'ri', 'ex', 'Bel', 'un', 'Cy', 'gor', 'Ze', 'pha'];
  const SUFFIX = ['', '', ' Prime', ' II', ' III', ' IV', ' VII', ' b', ' c', '-7', '-12', ' Major', ' Minor'];
  function planetName(rnd) {
    const n = 2 + Math.floor(rnd() * 2);
    let s = '';
    for (let i = 0; i < n; i++) s += SYL[Math.floor(rnd() * SYL.length)];
    s = s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    return s + SUFFIX[Math.floor(rnd() * SUFFIX.length)];
  }

  function makePlanet(x, y, r, seed, forcedName) {
    const rnd = mulberry32(seed);
    const kind = KINDS[Math.floor(rnd() * KINDS.length)];
    const p = {
      x, y, r, seed, kind,
      hue: kind.hue[0] + rnd() * (kind.hue[1] - kind.hue[0]),
      name: forcedName || planetName(rnd),
      discovered: false, scan: 0,
      ring: rnd() < (kind.ring || 0.15),
      ringTilt: rand(-0.6, 0.6),
      ringHue: rnd() * 360,
      moons: []
    };
    const nm = rnd() < 0.5 ? Math.floor(rnd() * 3) : 0;
    for (let i = 0; i < nm; i++) p.moons.push({ d: r * (1.5 + i * 0.45 + rnd() * 0.2), s: 3 + rnd() * 6, w: (0.2 + rnd() * 0.35) * (rnd() < 0.5 ? -1 : 1), a: rnd() * TAU });
    renderPlanet(p, rnd);
    return p;
  }

  function blob(g, rnd, x, y, size, color, n) {
    g.fillStyle = color;
    for (let i = 0; i < n; i++) {
      g.beginPath();
      g.arc(x + (rnd() - 0.5) * size * 1.6, y + (rnd() - 0.5) * size, size * (0.3 + rnd() * 0.5), 0, TAU);
      g.fill();
    }
  }

  function renderPlanet(p, rnd) {
    const R = p.r, pad = Math.ceil(R * 0.28), half = Math.ceil(R + pad), size = half * 2;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const cx = half, cy = half, h = p.hue, k = p.kind;
    // Atmosphaerenleuchten
    const atm = g.createRadialGradient(cx, cy, R * 0.92, cx, cy, R + pad);
    atm.addColorStop(0, hsl(k.atm, 80, 65, 0.45));
    atm.addColorStop(1, hsl(k.atm, 80, 65, 0));
    g.fillStyle = atm;
    g.beginPath(); g.arc(cx, cy, R + pad, 0, TAU); g.fill();

    g.save();
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.clip();
    g.fillStyle = hsl(h, k.sat, k.light);
    g.fillRect(cx - R, cy - R, R * 2, R * 2);

    switch (k.feat) {
      case 'craters':
        for (let i = 0; i < 9; i++) blob(g, rnd, cx + (rnd() - 0.5) * R * 1.8, cy + (rnd() - 0.5) * R * 1.8, R * 0.35, hsl(h, k.sat, k.light + 8, 0.25), 3);
        for (let i = 0; i < 16; i++) {
          const x = cx + (rnd() - 0.5) * R * 1.9, y = cy + (rnd() - 0.5) * R * 1.9, cr = R * (0.04 + rnd() * 0.12);
          g.fillStyle = hsl(h, k.sat, k.light - 14, 0.8); g.beginPath(); g.arc(x, y, cr, 0, TAU); g.fill();
          g.strokeStyle = hsl(h, k.sat, k.light + 14, 0.5); g.lineWidth = Math.max(1, cr * 0.18);
          g.beginPath(); g.arc(x - cr * 0.1, y - cr * 0.1, cr, Math.PI * 0.9, Math.PI * 1.9); g.stroke();
        }
        break;
      case 'bands': {
        let y = cy - R;
        while (y < cy + R) {
          const bh = R * (0.06 + rnd() * 0.16);
          g.fillStyle = hsl(h + (rnd() - 0.5) * 18, k.sat + (rnd() - 0.5) * 15, k.light + (rnd() - 0.5) * 26, 0.85);
          g.fillRect(cx - R, y, R * 2, bh);
          y += bh;
        }
        g.fillStyle = hsl(h + 10, k.sat + 15, k.light - 12, 0.85);
        g.beginPath(); g.ellipse(cx + (rnd() - 0.5) * R, cy + (rnd() - 0.2) * R * 0.6, R * 0.22, R * 0.11, 0, 0, TAU); g.fill();
        break;
      }
      case 'ice':
        for (let i = 0; i < 10; i++) blob(g, rnd, cx + (rnd() - 0.5) * R * 1.8, cy + (rnd() - 0.5) * R * 1.8, R * 0.3, 'rgba(255,255,255,0.35)', 3);
        g.strokeStyle = hsl(h, 60, 55, 0.6); g.lineWidth = Math.max(1, R * 0.02);
        for (let i = 0; i < 10; i++) {
          g.beginPath();
          let x = cx + (rnd() - 0.5) * R * 2, y = cy + (rnd() - 0.5) * R * 2;
          g.moveTo(x, y);
          for (let j = 0; j < 4; j++) { x += (rnd() - 0.5) * R * 0.6; y += (rnd() - 0.5) * R * 0.6; g.lineTo(x, y); }
          g.stroke();
        }
        break;
      case 'lava':
        for (let i = 0; i < 14; i++) {
          g.strokeStyle = hsl(18 + rnd() * 25, 100, 50 + rnd() * 15, 0.9);
          g.lineWidth = Math.max(1.2, R * (0.015 + rnd() * 0.03));
          g.beginPath();
          let x = cx + (rnd() - 0.5) * R * 2, y = cy + (rnd() - 0.5) * R * 2;
          g.moveTo(x, y);
          for (let j = 0; j < 5; j++) { x += (rnd() - 0.5) * R * 0.5; y += (rnd() - 0.5) * R * 0.5; g.lineTo(x, y); }
          g.stroke();
        }
        for (let i = 0; i < 5; i++) blob(g, rnd, cx + (rnd() - 0.5) * R * 1.6, cy + (rnd() - 0.5) * R * 1.6, R * 0.12, 'rgba(255,140,40,0.55)', 2);
        break;
      case 'continents':
        for (let i = 0; i < 7; i++) blob(g, rnd, cx + (rnd() - 0.5) * R * 1.8, cy + (rnd() - 0.5) * R * 1.4, R * 0.32, hsl(80 + rnd() * 50, 40, 32 + rnd() * 12, 0.95), 5);
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.beginPath(); g.ellipse(cx, cy - R, R * 0.7, R * 0.22, 0, 0, TAU); g.fill();
        g.beginPath(); g.ellipse(cx, cy + R, R * 0.6, R * 0.18, 0, 0, TAU); g.fill();
        for (let i = 0; i < 8; i++) blob(g, rnd, cx + (rnd() - 0.5) * R * 2, cy + (rnd() - 0.5) * R * 1.6, R * 0.2, 'rgba(255,255,255,0.22)', 2);
        break;
      case 'jungle':
        for (let i = 0; i < 9; i++) blob(g, rnd, cx + (rnd() - 0.5) * R * 1.8, cy + (rnd() - 0.5) * R * 1.8, R * 0.25, hsl(h + 20 + rnd() * 20, 50, 42, 0.8), 4);
        for (let i = 0; i < 5; i++) blob(g, rnd, cx + (rnd() - 0.5) * R * 1.6, cy + (rnd() - 0.5) * R * 1.6, R * 0.14, hsl(195, 60, 40, 0.85), 3);
        break;
      case 'crystal':
        for (let i = 0; i < 22; i++) {
          const x = cx + (rnd() - 0.5) * R * 2, y = cy + (rnd() - 0.5) * R * 2, s = R * (0.08 + rnd() * 0.22);
          g.fillStyle = hsl(h + (rnd() - 0.5) * 50, 70, 45 + rnd() * 30, 0.6);
          g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * 0.6, y); g.lineTo(x, y + s); g.lineTo(x - s * 0.6, y); g.closePath(); g.fill();
        }
        break;
      default: break;
    }
    // Licht und Schatten (Lichtquelle oben links)
    const sh = g.createRadialGradient(cx - R * 0.45, cy - R * 0.45, R * 0.05, cx, cy, R * 1.05);
    sh.addColorStop(0, 'rgba(255,255,255,0.20)');
    sh.addColorStop(0.45, 'rgba(0,0,0,0)');
    sh.addColorStop(1, 'rgba(0,0,0,0.78)');
    g.fillStyle = sh;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    g.restore();
    p.img = c;
    p.half = half;
  }

  // ======================================================================
  // Spielzustand
  // ======================================================================
  const G = {
    state: 'title',  // title | running | paused | warp | dying | gameover
    prevState: 'running',
    t: 0, level: 1, score: 0, discovered: 0, kills: 0, size: 2600,
    ship: null, planets: [], enemies: [], rocks: [], bullets: [], ebullets: [], pickups: [], particles: [], texts: [],
    cam: { x: 0, y: 0 }, shake: 0, spawnTimer: 0, warpT: 0, warpPending: 0, dieT: 0, overT: 0,
    banner: null, newHigh: false, primeUsed: false, buttons: [], touchUsed: false, scanning: null,
    cruiserWarned: false
  };

  const DIFF = {
    1: { dmg: 0.6, spd: 0.85, cnt: 0.7, fire: 0.7, hp: 0.8, label: 'Leicht' },
    2: { dmg: 1.0, spd: 1.0, cnt: 1.0, fire: 1.0, hp: 1.0, label: 'Normal' },
    3: { dmg: 1.4, spd: 1.15, cnt: 1.3, fire: 1.3, hp: 1.25, label: 'Schwer' }
  };
  const diff = () => DIFF[P.Difficulty] || DIFF[2];

  function publishState() {
    const map = { title: 'Ready', running: 'Running', dying: 'Running', paused: 'Paused', warp: 'Warp', gameover: 'GameOver' };
    setOut('GameState', map[G.state] || 'Ready');
  }

  function makeShip() {
    return { x: 0, y: 0, vx: 0, vy: 0, a: -Math.PI / 2, r: 15, shield: 100, inv: 2, cd: 0, triple: 0, rapid: 0, lastHit: 99, thrust: 0, alive: true };
  }

  function banner(title, sub, dur, color) {
    G.banner = { title, sub: sub || '', t: 0, dur: dur || 3, color: color || '#7fe3ff' };
  }

  function floatText(x, y, text, color) {
    G.texts.push({ x, y, text, color: color || '#fff', life: 1.4, max: 1.4 });
  }

  function addScore(n, x, y) {
    G.score += n;
    setOut('Score', G.score);
    if (x !== undefined) floatText(x, y, '+' + fmt(n), '#ffd166');
  }

  // ----------------------------------------------------------------------
  function newGame() {
    Sfx.unlock();
    G.level = 1; G.score = 0; G.discovered = 0; G.kills = 0; G.newHigh = false; G.primeUsed = false;
    G.particles = []; G.texts = [];
    G.ship = makeShip();
    setupSector(1);
    G.state = 'running';
    publishState();
    setOut('Score', 0); setOut('Level', 1); setOut('Shield', 100); setOut('PlanetsDiscovered', 0); setOut('Paused', false);
    banner('MISSION START', 'Sektor 1: Finde und scanne alle unbekannten Planeten!', 3.5);
    fireEvent('GameStarted');
  }

  function toTitle() {
    G.state = 'title';
    G.ship = null;
    G.enemies = []; G.bullets = []; G.ebullets = []; G.particles = []; G.texts = []; G.banner = null;
    publishState();
    setOut('Paused', false);
  }

  function setupSector(level) {
    const S = Math.min(2300 + level * 260, 4200), half = S / 2;
    G.size = S;
    G.planets = []; G.enemies = []; G.rocks = []; G.bullets = []; G.ebullets = []; G.pickups = [];
    G.cruiserWarned = false; G.warpPending = 0; G.scanning = null;
    const n = Math.min(3 + level, 8);
    let tries = 0;
    while (G.planets.length < n && tries++ < 800) {
      const r = rand(50, 115);
      const x = rand(-half + r + 120, half - r - 120), y = rand(-half + r + 120, half - r - 120);
      if (hyp(x, y) < 420) continue;
      if (G.planets.some((p) => hyp(p.x - x, p.y - y) < p.r + r + 380)) continue;
      const name = (!G.primeUsed && G.planets.length === 0) ? 'Grollmus Prime' : null;
      if (name) G.primeUsed = true;
      G.planets.push(makePlanet(x, y, r, (Math.random() * 1e9) | 0, name));
    }
    const nr = Math.min(3 + level, 10);
    for (let i = 0; i < nr; i++) {
      let x, y, k = 0;
      do { x = rand(-half, half); y = rand(-half, half); } while (hyp(x, y) < 500 && k++ < 30);
      spawnRock(x, y, 3);
    }
    if (level >= 3) {
      // Mutterschiff bewacht den am weitesten entfernten Planeten
      let far = G.planets[0];
      G.planets.forEach((p) => { if (hyp(p.x, p.y) > hyp(far.x, far.y)) far = p; });
      if (far) spawnEnemy('cruiser', far.x + far.r + 160, far.y);
    }
    const s = G.ship;
    if (s) { s.x = 0; s.y = 0; s.vx = 0; s.vy = 0; s.inv = Math.max(s.inv, 2); }
    G.cam.x = 0; G.cam.y = 0;
    G.spawnTimer = 4;
  }

  // ----------------------------------------------------------------------
  function spawnRock(x, y, size, vx, vy) {
    const r = [0, 14, 24, 40][size];
    const pts = [];
    const n = 9 + size * 2;
    for (let i = 0; i < n; i++) pts.push(0.72 + Math.random() * 0.32);
    G.rocks.push({
      x, y, r, size, hp: size, pts, a: rand(0, TAU), va: rand(-1, 1),
      vx: vx !== undefined ? vx : rand(-40, 40), vy: vy !== undefined ? vy : rand(-40, 40), flash: 0
    });
  }

  function spawnEnemy(type, x, y) {
    const L = G.level, D = diff();
    const e = { type, x, y, vx: 0, vy: 0, a: 0, flash: 0, t: rand(0, 10), orbit: Math.random() < 0.5 ? 1 : -1 };
    if (type === 'drone') Object.assign(e, { r: 12, hp: 1, speed: (150 + L * 12) * D.spd, score: 100 });
    else if (type === 'gunner') Object.assign(e, { r: 16, hp: Math.round(3 * D.hp), speed: (120 + L * 8) * D.spd, score: 250, cd: rand(1.2, 2.2) });
    else Object.assign(e, { r: 38, hp: Math.round((24 + L * 4) * D.hp), speed: 55 * D.spd, score: 2000, cd: 2.5, spawnCd: 7 });
    e.maxhp = e.hp;
    G.enemies.push(e);
    return e;
  }

  function spawnWaveEnemy() {
    const s = G.ship, half = G.size / 2;
    const view = hyp(W, H) / 2 / ZOOM + 60;
    const a = rand(0, TAU), d = view + rand(40, 260);
    const x = clamp(s.x + Math.cos(a) * d, -half, half), y = clamp(s.y + Math.sin(a) * d, -half, half);
    const pg = Math.min(0.5, 0.08 + G.level * 0.08);
    spawnEnemy(Math.random() < pg ? 'gunner' : 'drone', x, y);
  }

  function explode(x, y, color, count, speed, size) {
    for (let i = 0; i < count && G.particles.length < 700; i++) {
      const a = rand(0, TAU), v = rand(0.2, 1) * speed;
      G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.4, 1.1), max: 1.1, color, size: rand(1.5, size || 3.5) });
    }
  }

  // ----------------------------------------------------------------------
  function damageShip(amount) {
    const s = G.ship;
    if (!s || !s.alive || s.inv > 0 || G.state !== 'running') return;
    s.shield -= amount * diff().dmg;
    s.inv = 0.7;
    s.lastHit = 0;
    G.shake = 12;
    Sfx.hit();
    explode(s.x, s.y, '#7fe3ff', 14, 160, 3);
    const sh = Math.max(0, Math.round(s.shield));
    setOut('Shield', sh);
    fireEvent('ShipHit', sh);
    if (s.shield <= 0) {
      s.shield = 0;
      s.alive = false;
      G.state = 'dying';
      G.dieT = 2.4;
      G.shake = 25;
      Sfx.boom(true);
      explode(s.x, s.y, '#ffb347', 90, 380, 5);
      explode(s.x, s.y, '#ffffff', 40, 220, 3);
      explode(s.x, s.y, '#7fe3ff', 40, 300, 3);
    } else if (s.shield < 30) {
      Sfx.alarm();
    }
  }

  function gameOver() {
    G.state = 'gameover';
    G.overT = 0;
    if (G.score > highScore) {
      highScore = G.score;
      G.newHigh = true;
      saveLocalHigh();
      setOut('HighScore', highScore);
      fireEvent('NewHighScore', highScore);
    }
    publishState();
    fireEvent('GameOver', G.score, G.discovered);
  }

  function pauseGame() {
    if (G.state === 'running' || G.state === 'warp') {
      G.prevState = G.state;
      G.state = 'paused';
      clearInputs();
      publishState();
      setOut('Paused', true);
    }
  }

  function resumeGame() {
    if (G.state === 'paused') {
      G.state = G.prevState || 'running';
      publishState();
      setOut('Paused', false);
    }
  }

  function discoverPlanet(p) {
    p.discovered = true;
    p.scan = 1;
    G.discovered++;
    const pts = 500 + 150 * G.level;
    addScore(pts, p.x, p.y - p.r - 20);
    const s = G.ship;
    s.shield = Math.min(100, s.shield + 15);
    explode(p.x, p.y, hsl(p.kind.atm, 90, 70), 50, 260, 4);
    Sfx.discover();
    setOut('PlanetsDiscovered', G.discovered);
    fireEvent('PlanetDiscovered', p.name, G.discovered);
    const left = G.planets.filter((q) => !q.discovered).length;
    if (left === 0) {
      const bonus = 1000 * G.level + Math.round(s.shield) * 10;
      addScore(bonus);
      banner('SEKTOR ERKUNDET!', 'Bonus +' + fmt(bonus) + ' · Warp-Antrieb lädt ...', 3, '#9dff9d');
      fireEvent('LevelCompleted', G.level);
      G.warpPending = 2.6;
    } else {
      banner('PLANET ENTDECKT: ' + p.name.toUpperCase(), p.kind.name + ' · +15 % Schild · noch ' + left + ' unbekannt', 3);
    }
  }

  function enemyKilled(e) {
    G.kills++;
    addScore(e.score, e.x, e.y - e.r);
    const big = e.type === 'cruiser';
    Sfx.boom(big);
    explode(e.x, e.y, e.type === 'drone' ? '#ff5d6c' : e.type === 'gunner' ? '#c08bff' : '#ff9a3c', big ? 110 : 26, big ? 340 : 200, big ? 6 : 3.5);
    if (big) { G.shake = 18; banner('MUTTERSCHIFF ZERSTÖRT!', '+' + fmt(e.score) + ' Punkte', 2.5, '#ffd166'); }
    const chance = e.type === 'drone' ? 0.08 : e.type === 'gunner' ? 0.22 : 1;
    if (Math.random() < chance) dropPickup(e.x, e.y);
    if (big) dropPickup(e.x + 30, e.y + 10);
  }

  function dropPickup(x, y) {
    const kinds = ['shield', 'shield', 'triple', 'rapid'];
    G.pickups.push({ x, y, vx: rand(-30, 30), vy: rand(-30, 30), kind: kinds[Math.floor(Math.random() * kinds.length)], life: 14, t: 0 });
  }

  function rockDestroyed(rk) {
    addScore([0, 100, 75, 50][rk.size], rk.x, rk.y);
    explode(rk.x, rk.y, '#b8a48f', 10 + rk.size * 6, 150, 3);
    Sfx.boom(false);
    if (rk.size > 1) {
      for (let i = 0; i < 2; i++) spawnRock(rk.x + rand(-8, 8), rk.y + rand(-8, 8), rk.size - 1, rk.vx + rand(-70, 70), rk.vy + rand(-70, 70));
    } else if (Math.random() < 0.06) {
      dropPickup(rk.x, rk.y);
    }
  }

  // ======================================================================
  // Eingabe (Tastatur, Maus, Touch)
  // ======================================================================
  const keys = {};
  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    Space: 'fire', ControlLeft: 'fire', ControlRight: 'fire'
  };
  const pointer = { id: null, x: 0, y: 0, steer: false, fire: false, fireId: null };

  function clearInputs() {
    Object.keys(keys).forEach((k) => { keys[k] = false; });
    pointer.steer = false; pointer.fire = false; pointer.id = null; pointer.fireId = null;
  }

  window.addEventListener('keydown', (e) => {
    Sfx.unlock();
    const k = KEYMAP[e.code];
    if (k) { keys[k] = true; e.preventDefault(); }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (G.state === 'title' || (G.state === 'gameover' && G.overT > 1)) newGame();
      else if (G.state === 'paused') resumeGame();
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      if (G.state === 'paused') resumeGame(); else pauseGame();
    } else if (e.code === 'KeyM') {
      setOut('SoundEnabled', !P.SoundEnabled);
    }
  });
  window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
  window.addEventListener('blur', clearInputs);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  function hitButton(x, y) {
    for (let i = 0; i < G.buttons.length; i++) {
      const b = G.buttons[i];
      if (b.round) { if (hyp(x - b.x, y - b.y) <= b.r) return b; }
      else if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    }
    return null;
  }

  function localPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / (r.width || W)), y: (e.clientY - r.top) * (H / (r.height || H)) };
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { canvas.focus(); } catch (err) { /* ignorieren */ }
    Sfx.unlock();
    if (e.pointerType === 'touch' || e.pointerType === 'pen') G.touchUsed = true;
    const pos = localPos(e);
    const b = hitButton(pos.x, pos.y);
    if (b) {
      if (b.id === 'fire') { pointer.fire = true; pointer.fireId = e.pointerId; }
      else if (b.id === 'pause') { if (G.state === 'paused') resumeGame(); else pauseGame(); }
      else if (b.id === 'sound') setOut('SoundEnabled', !P.SoundEnabled);
      else if (b.id === 'auto') setOut('AutoFire', !P.AutoFire);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignorieren */ }
      return;
    }
    if (G.state === 'title') { newGame(); return; }
    if (G.state === 'gameover') { if (G.overT > 1) newGame(); return; }
    if (G.state === 'paused') { resumeGame(); return; }
    if (G.state === 'running' || G.state === 'warp') {
      pointer.steer = true; pointer.id = e.pointerId; pointer.x = pos.x; pointer.y = pos.y;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignorieren */ }
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === pointer.id) { const pos = localPos(e); pointer.x = pos.x; pointer.y = pos.y; }
  });
  function pointerEnd(e) {
    if (e.pointerId === pointer.id) { pointer.steer = false; pointer.id = null; }
    if (e.pointerId === pointer.fireId) { pointer.fire = false; pointer.fireId = null; }
  }
  canvas.addEventListener('pointerup', pointerEnd);
  canvas.addEventListener('pointercancel', pointerEnd);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ======================================================================
  // Update
  // ======================================================================
  function update(dt) {
    G.t += dt;
    if (G.banner) { G.banner.t += dt; if (G.banner.t > G.banner.dur) G.banner = null; }
    G.shake = Math.max(0, G.shake - dt * 40);

    if (G.state === 'title') {
      G.cam.x += 40 * dt; G.cam.y += 12 * dt;
      return;
    }
    if (G.state === 'paused') return;
    if (G.state === 'gameover') {
      G.overT += dt;
      updateParticles(dt);
      return;
    }

    if (G.state === 'warp') { updateWarp(dt); updateParticles(dt); return; }

    updateShip(dt);
    updateEnemies(dt);
    updateRocks(dt);
    updateBullets(dt);
    updatePickups(dt);
    updatePlanets(dt);
    updateParticles(dt);
    updateCamera(dt);

    if (G.state === 'running') {
      G.spawnTimer -= dt;
      const D = diff();
      const maxE = Math.min(14, Math.round((2 + G.level * 1.3) * D.cnt));
      const normal = G.enemies.filter((e) => e.type !== 'cruiser').length;
      if (G.spawnTimer <= 0 && normal < maxE && G.warpPending <= 0) {
        spawnWaveEnemy();
        G.spawnTimer = rand(2.2, 4.2) / D.cnt / (1 + G.level * 0.08);
      }
      if (G.warpPending > 0) {
        G.warpPending -= dt;
        if (G.warpPending <= 0) startWarp();
      }
    }
    if (G.state === 'dying') {
      G.dieT -= dt;
      if (G.dieT <= 0) gameOver();
    }
  }

  function updateShip(dt) {
    const s = G.ship;
    if (!s || !s.alive) return;
    let rot = 0, thrust = 0;
    if (keys.left) rot -= 1;
    if (keys.right) rot += 1;
    if (keys.up) thrust = 1;
    if (keys.down) thrust = -0.45;
    s.a += rot * 4 * dt;
    if (pointer.steer) {
      const sx = (s.x - G.cam.x) * ZOOM + W / 2, sy = (s.y - G.cam.y) * ZOOM + H / 2;
      const dx = pointer.x - sx, dy = pointer.y - sy, d = hyp(dx, dy);
      if (d > 8) {
        const da = angDiff(s.a, Math.atan2(dy, dx));
        s.a += clamp(da, -6 * dt, 6 * dt);
        if (d > 40 * UI && Math.abs(da) < 1.6) thrust = Math.max(thrust, clamp(d / (170 * UI), 0.35, 1));
      }
    }
    s.thrust = thrust;
    const ACC = 470;
    if (thrust) { s.vx += Math.cos(s.a) * ACC * thrust * dt; s.vy += Math.sin(s.a) * ACC * thrust * dt; }
    const damp = Math.pow(0.5, dt);
    s.vx *= damp; s.vy *= damp;
    const sp = hyp(s.vx, s.vy), MAX = 420;
    if (sp > MAX) { s.vx *= MAX / sp; s.vy *= MAX / sp; }
    s.x += s.vx * dt; s.y += s.vy * dt;
    softBounds(s, dt, 6);

    // Triebwerksflammen
    if (thrust > 0 && G.particles.length < 650) {
      const c = Math.cos(s.a), si = Math.sin(s.a);
      [[-19, -13], [-19, 13], [-17, 0]].forEach((o) => {
        const px = s.x + o[0] * c - o[1] * si, py = s.y + o[0] * si + o[1] * c;
        G.particles.push({ x: px, y: py, vx: -c * rand(80, 160) + s.vx * 0.5 + rand(-20, 20), vy: -si * rand(80, 160) + s.vy * 0.5 + rand(-20, 20), life: rand(0.15, 0.35), max: 0.35, color: Math.random() < 0.5 ? '#7fe3ff' : '#ffffff', size: rand(1.5, 3) });
      });
    }

    s.inv = Math.max(0, s.inv - dt);
    s.triple = Math.max(0, s.triple - dt);
    s.rapid = Math.max(0, s.rapid - dt);
    s.lastHit += dt;
    if (s.lastHit > 3 && s.shield < 100) s.shield = Math.min(100, s.shield + 2.5 * dt);
    setOut('Shield', Math.max(0, Math.round(s.shield)));

    s.cd -= dt;
    const want = keys.fire || pointer.fire || (P.AutoFire && autoTarget(s));
    if (want && s.cd <= 0) {
      shoot(s);
      s.cd = s.rapid > 0 ? 0.09 : 0.2;
    }
  }

  function softBounds(o, dt, k) {
    const half = G.size / 2;
    if (o.x < -half) o.vx += (-half - o.x) * k * dt * 10;
    if (o.x > half) o.vx -= (o.x - half) * k * dt * 10;
    if (o.y < -half) o.vy += (-half - o.y) * k * dt * 10;
    if (o.y > half) o.vy -= (o.y - half) * k * dt * 10;
    o.x = clamp(o.x, -half - 160, half + 160);
    o.y = clamp(o.y, -half - 160, half + 160);
  }

  function autoTarget(s) {
    const range2 = 620 * 620;
    const check = (o) => {
      const dx = o.x - s.x, dy = o.y - s.y, d2 = dx * dx + dy * dy;
      if (d2 > range2) return false;
      const tol = 0.16 + Math.atan2(o.r, Math.sqrt(d2));
      return Math.abs(angDiff(s.a, Math.atan2(dy, dx))) < tol;
    };
    return G.enemies.some(check) || G.rocks.some(check);
  }

  function shoot(s) {
    const spread = s.triple > 0 ? [-0.16, 0, 0.16] : [0];
    spread.forEach((da) => {
      const a = s.a + da;
      G.bullets.push({ x: s.x + Math.cos(s.a) * 22, y: s.y + Math.sin(s.a) * 22, vx: Math.cos(a) * 760 + s.vx * 0.4, vy: Math.sin(a) * 760 + s.vy * 0.4, life: 0.95 });
    });
    Sfx.shoot();
  }

  function enemyFire(e, a, speed) {
    G.ebullets.push({ x: e.x + Math.cos(a) * e.r, y: e.y + Math.sin(a) * e.r, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 2.6, dmg: e.type === 'cruiser' ? 14 : 10 });
  }

  function updateEnemies(dt) {
    const s = G.ship, D = diff();
    const alive = s && s.alive;
    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt);
      const tx = alive ? s.x : e.x + Math.cos(e.t) * 100, ty = alive ? s.y : e.y + Math.sin(e.t) * 100;
      const dx = tx - e.x, dy = ty - e.y, d = hyp(dx, dy) || 1;
      let dvx = 0, dvy = 0;
      if (e.type === 'drone') {
        const wob = Math.sin(e.t * 3) * 0.35;
        const a = Math.atan2(dy, dx) + wob;
        dvx = Math.cos(a) * e.speed; dvy = Math.sin(a) * e.speed;
        e.vx += (dvx - e.vx) * 1.8 * dt; e.vy += (dvy - e.vy) * 1.8 * dt;
        e.a = Math.atan2(e.vy, e.vx);
      } else if (e.type === 'gunner') {
        const nx = dx / d, ny = dy / d;
        let radial = d > 330 ? 1 : d < 220 ? -1 : 0;
        dvx = (nx * radial - ny * e.orbit * 0.8) * e.speed;
        dvy = (ny * radial + nx * e.orbit * 0.8) * e.speed;
        e.vx += (dvx - e.vx) * 1.5 * dt; e.vy += (dvy - e.vy) * 1.5 * dt;
        e.a = Math.atan2(dy, dx);
        e.cd -= dt;
        if (alive && e.cd <= 0 && d < 680 && G.state === 'running') {
          const lead = d / 340;
          const a = Math.atan2(ty + s.vy * lead * 0.5 - e.y, tx + s.vx * lead * 0.5 - e.x) + rand(-0.06, 0.06);
          enemyFire(e, a, 340);
          Sfx.enemyShoot();
          e.cd = rand(1.3, 2.2) / D.fire;
        }
      } else {
        const nx = dx / d, ny = dy / d;
        const radial = d > 400 ? 1 : d < 300 ? -0.5 : 0;
        dvx = (nx * radial - ny * 0.3) * e.speed; dvy = (ny * radial + nx * 0.3) * e.speed;
        e.vx += (dvx - e.vx) * 0.8 * dt; e.vy += (dvy - e.vy) * 0.8 * dt;
        e.a += angDiff(e.a, Math.atan2(dy, dx)) * Math.min(1, dt * 1.2);
        if (alive && d < 900) {
          if (!G.cruiserWarned) { G.cruiserWarned = true; banner('WARNUNG: MUTTERSCHIFF GEORTET', 'Schwer gepanzert - Abstand halten!', 3, '#ff6b6b'); Sfx.alarm(); }
          e.cd -= dt;
          if (e.cd <= 0 && G.state === 'running') {
            const base = Math.atan2(dy, dx);
            for (let k = -2; k <= 2; k++) enemyFire(e, base + k * 0.17, 270);
            Sfx.enemyShoot();
            e.cd = rand(2.0, 2.8) / D.fire;
          }
          e.spawnCd -= dt;
          if (e.spawnCd <= 0 && G.enemies.length < 18) {
            spawnEnemy('drone', e.x - Math.cos(e.a) * 40, e.y - Math.sin(e.a) * 40);
            e.spawnCd = 8 / D.cnt;
          }
        }
      }
      e.x += e.vx * dt; e.y += e.vy * dt;
      softBounds(e, dt, 3);

      if (alive && G.state === 'running' && hyp(s.x - e.x, s.y - e.y) < s.r + e.r - 2) {
        if (e.type === 'drone') {
          damageShip(18);
          explode(e.x, e.y, '#ff5d6c', 20, 180, 3);
          Sfx.boom(false);
          G.enemies.splice(i, 1);
          continue;
        } else {
          damageShip(e.type === 'cruiser' ? 30 : 18);
          s.vx += (dx / d) * 300;
          s.vy += (dy / d) * 300;
        }
      }
    }
  }

  function updateRocks(dt) {
    const s = G.ship;
    for (let i = G.rocks.length - 1; i >= 0; i--) {
      const r = G.rocks[i];
      r.x += r.vx * dt; r.y += r.vy * dt; r.a += r.va * dt;
      r.flash = Math.max(0, r.flash - dt);
      const half = G.size / 2;
      if (r.x < -half || r.x > half) { r.vx = -r.vx; r.x = clamp(r.x, -half, half); }
      if (r.y < -half || r.y > half) { r.vy = -r.vy; r.y = clamp(r.y, -half, half); }
      if (s && s.alive && G.state === 'running') {
        const dx = s.x - r.x, dy = s.y - r.y, d = hyp(dx, dy);
        if (d < s.r + r.r * 0.9) {
          const nx = dx / (d || 1), ny = dy / (d || 1);
          const wasInv = s.inv > 0;
          damageShip(8 + r.size * 5);
          s.vx = nx * 260; s.vy = ny * 260;
          r.vx -= nx * 60; r.vy -= ny * 60;
          if (!wasInv) {
            r.hp--; r.flash = 0.1;
            if (r.hp <= 0) { G.rocks.splice(i, 1); rockDestroyed(r); }
          }
        }
      }
    }
  }

  function updateBullets(dt) {
    const half = G.size / 2 + 300;
    for (let i = G.bullets.length - 1; i >= 0; i--) {
      const b = G.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      let dead = b.life <= 0 || Math.abs(b.x) > half || Math.abs(b.y) > half;
      if (!dead) {
        for (let j = G.enemies.length - 1; j >= 0; j--) {
          const e = G.enemies[j];
          if (hyp(b.x - e.x, b.y - e.y) < e.r + 3) {
            dead = true;
            e.hp--; e.flash = 0.08;
            explode(b.x, b.y, '#bff6ff', 4, 90, 2);
            if (e.hp <= 0) { G.enemies.splice(j, 1); enemyKilled(e); }
            break;
          }
        }
      }
      if (!dead) {
        for (let j = G.rocks.length - 1; j >= 0; j--) {
          const r = G.rocks[j];
          if (hyp(b.x - r.x, b.y - r.y) < r.r) {
            dead = true;
            r.hp--; r.flash = 0.08;
            explode(b.x, b.y, '#d9c7b3', 4, 80, 2);
            if (r.hp <= 0) { G.rocks.splice(j, 1); rockDestroyed(r); }
            break;
          }
        }
      }
      if (dead) G.bullets.splice(i, 1);
    }
    const s = G.ship;
    for (let i = G.ebullets.length - 1; i >= 0; i--) {
      const b = G.ebullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      let dead = b.life <= 0;
      if (!dead && s && s.alive && hyp(b.x - s.x, b.y - s.y) < s.r + 3) {
        dead = true;
        damageShip(b.dmg);
      }
      if (dead) G.ebullets.splice(i, 1);
    }
  }

  function updatePickups(dt) {
    const s = G.ship;
    for (let i = G.pickups.length - 1; i >= 0; i--) {
      const p = G.pickups[i];
      p.t += dt; p.life -= dt;
      p.vx *= Math.pow(0.4, dt); p.vy *= Math.pow(0.4, dt);
      if (s && s.alive) {
        const dx = s.x - p.x, dy = s.y - p.y, d = hyp(dx, dy);
        if (d < 140) { p.vx += dx / d * 600 * dt; p.vy += dy / d * 600 * dt; }
        if (d < s.r + 14) {
          G.pickups.splice(i, 1);
          Sfx.pickup();
          if (p.kind === 'shield') { s.shield = Math.min(100, s.shield + 35); floatText(p.x, p.y, 'SCHILD +35', '#7dff9a'); }
          else if (p.kind === 'triple') { s.triple = 12; floatText(p.x, p.y, '3-FACH-LASER', '#ffb347'); }
          else { s.rapid = 12; floatText(p.x, p.y, 'SCHNELLFEUER', '#7fe3ff'); }
          continue;
        }
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) G.pickups.splice(i, 1);
    }
  }

  function updatePlanets(dt) {
    const s = G.ship;
    G.scanning = null;
    G.planets.forEach((p) => {
      p.moons.forEach((m) => { m.a += m.w * dt; });
      if (p.discovered) return;
      const inRange = s && s.alive && G.state === 'running' && hyp(s.x - p.x, s.y - p.y) < p.r + 140;
      if (inRange) {
        p.scan += dt / (2.2 + G.level * 0.1);
        G.scanning = p;
        Sfx.scanTick();
        if (p.scan >= 1) discoverPlanet(p);
      } else {
        p.scan = Math.max(0, p.scan - dt * 0.2);
      }
    });
  }

  function updateParticles(dt) {
    for (let i = G.particles.length - 1; i >= 0; i--) {
      const p = G.particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.pow(0.3, dt); p.vy *= Math.pow(0.3, dt);
      p.life -= dt;
      if (p.life <= 0) G.particles.splice(i, 1);
    }
    for (let i = G.texts.length - 1; i >= 0; i--) {
      const t = G.texts[i];
      t.y -= 30 * dt; t.life -= dt;
      if (t.life <= 0) G.texts.splice(i, 1);
    }
  }

  function updateCamera(dt) {
    const s = G.ship;
    if (!s) return;
    const tx = s.x + s.vx * 0.3, ty = s.y + s.vy * 0.3;
    const k = Math.min(1, dt * 4);
    G.cam.x += (tx - G.cam.x) * k;
    G.cam.y += (ty - G.cam.y) * k;
  }

  function startWarp() {
    G.state = 'warp';
    G.warpT = 0;
    G.warpSwitched = false;
    publishState();
    Sfx.warp();
  }

  function updateWarp(dt) {
    G.warpT += dt;
    const s = G.ship;
    s.vx = Math.cos(s.a) * 600 * Math.min(1, G.warpT); s.vy = Math.sin(s.a) * 600 * Math.min(1, G.warpT);
    if (G.warpT > 1.3 && !G.warpSwitched) {
      G.warpSwitched = true;
      G.level++;
      setOut('Level', G.level);
      setupSector(G.level);
      s.shield = Math.min(100, s.shield + 25);
    }
    if (G.warpT > 2.6) {
      s.vx *= 0.2; s.vy *= 0.2;
      G.state = 'running';
      publishState();
      const n = G.planets.length;
      banner('SEKTOR ' + G.level, n + ' unbekannte Planeten geortet' + (G.level >= 3 ? ' · Mutterschiff aktiv!' : ''), 3.5);
    }
  }

  // ======================================================================
  // Rendering
  // ======================================================================
  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#04060f';
    ctx.fillRect(0, 0, W, H);
    const sx = G.shake ? rand(-G.shake, G.shake) * 0.5 : 0, sy = G.shake ? rand(-G.shake, G.shake) * 0.5 : 0;
    drawBackground(sx, sy);

    if (G.state === 'title') { drawTitle(); return; }

    // Welt
    ctx.setTransform(DPR * ZOOM, 0, 0, DPR * ZOOM, DPR * (W / 2 - G.cam.x * ZOOM + sx), DPR * (H / 2 - G.cam.y * ZOOM + sy));
    const vw = W / 2 / ZOOM + 200, vh = H / 2 / ZOOM + 200;
    const vis = (o, r) => Math.abs(o.x - G.cam.x) < vw + r && Math.abs(o.y - G.cam.y) < vh + r;
    if (G.state !== 'warp' || G.warpT > 1.3) drawBoundary();
    G.planets.forEach((p) => { if (vis(p, p.r * 2)) drawPlanet(p); });
    G.pickups.forEach((p) => { if (vis(p, 20)) drawPickup(p); });
    G.rocks.forEach((r) => { if (vis(r, r.r)) drawRock(r); });
    G.enemies.forEach((e) => { if (vis(e, e.r)) drawEnemy(e); });
    drawBullets();
    const s = G.ship;
    if (s && s.alive) {
      if (s.inv > 0 && G.state === 'running' && Math.floor(G.t * 16) % 2 === 0) { /* blinken */ }
      else drawShip(s.x, s.y, s.a, 1, s.thrust, s.inv > 0 && s.lastHit < 1);
    }
    drawParticles();
    drawTexts();

    // Overlays & HUD (Bildschirmkoordinaten)
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (G.state === 'warp') drawWarp();
    if (s && s.alive && s.shield < 30 && G.state === 'running') {
      const a = 0.18 + 0.12 * Math.sin(G.t * 6);
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, 'rgba(255,30,30,' + a + ')');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (G.state !== 'warp') drawNavArrow();
    drawHUD();
    drawBanner();
    if (G.state === 'paused') drawPause();
    if (G.state === 'gameover') drawGameOver();
  }

  function drawBackground(ox, oy) {
    const cx = G.cam.x, cy = G.cam.y;
    // Nebel
    nebulae.forEach((n) => {
      const sz = n.img.width * n.scale;
      const x = mod(n.x - cx * 0.06, NEB_TILE) - sz / 2, y = mod(n.y - cy * 0.06, NEB_TILE) - sz / 2;
      for (let tx = x - NEB_TILE; tx < W; tx += NEB_TILE) {
        for (let ty = y - NEB_TILE; ty < H; ty += NEB_TILE) {
          if (tx + sz < 0 || ty + sz < 0) continue;
          ctx.drawImage(n.img, tx, ty, sz, sz);
        }
      }
    });
    // Sterne
    const warp = G.state === 'warp' ? Math.sin(Math.min(1, G.warpT / 2.6) * Math.PI) : 0;
    const s = G.ship;
    const wa = s ? s.a : 0;
    starLayers.forEach((L, li) => {
      const offx = mod(-cx * L.f * ZOOM + ox, STAR_TILE), offy = mod(-cy * L.f * ZOOM + oy, STAR_TILE);
      ctx.fillStyle = li === 2 ? '#ffffff' : li === 1 ? '#cfe3ff' : '#8fa6c8';
      ctx.strokeStyle = ctx.fillStyle;
      for (let i = 0; i < L.stars.length; i++) {
        const st = L.stars[i];
        const tw = G.state === 'title' ? 0.75 + 0.25 * Math.sin(G.t * 2 + i) : 1;
        ctx.globalAlpha = st.a * tw;
        for (let x = mod(st.x + offx, STAR_TILE); x < W; x += STAR_TILE) {
          for (let y = mod(st.y + offy, STAR_TILE); y < H; y += STAR_TILE) {
            if (warp > 0.02) {
              const len = warp * 90 * (li + 1);
              ctx.lineWidth = st.s;
              ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(wa) * len, y - Math.sin(wa) * len); ctx.stroke();
            } else {
              ctx.fillRect(x, y, st.s, st.s);
            }
          }
        }
      }
    });
    ctx.globalAlpha = 1;
  }

  function drawBoundary() {
    const half = G.size / 2;
    const s = G.ship;
    const near = s ? Math.max(Math.abs(s.x), Math.abs(s.y)) > half - 400 : false;
    ctx.save();
    ctx.strokeStyle = near ? 'rgba(255,120,80,0.55)' : 'rgba(90,160,255,0.18)';
    ctx.lineWidth = 3 / ZOOM;
    ctx.setLineDash([24 / ZOOM, 18 / ZOOM]);
    ctx.strokeRect(-half, -half, half * 2, half * 2);
    ctx.restore();
  }

  function drawRing(p, front) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.ringTilt);
    ctx.globalAlpha = p.discovered ? 0.7 : 0.35;
    ctx.strokeStyle = hsl(p.ringHue, 35, 70);
    ctx.lineWidth = p.r * 0.16;
    ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.75, p.r * 0.42, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); ctx.stroke();
    ctx.strokeStyle = hsl(p.ringHue, 25, 85);
    ctx.lineWidth = p.r * 0.05;
    ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.42, p.r * 0.34, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); ctx.stroke();
    ctx.restore();
  }

  function drawPlanet(p) {
    // Scan-Reichweite
    const s = G.ship;
    if (!p.discovered && s && hyp(s.x - p.x, s.y - p.y) < p.r + 420) {
      ctx.save();
      ctx.strokeStyle = 'rgba(127,227,255,' + (0.25 + 0.15 * Math.sin(G.t * 4)) + ')';
      ctx.lineWidth = 2 / ZOOM;
      ctx.setLineDash([10 / ZOOM, 10 / ZOOM]);
      ctx.lineDashOffset = -G.t * 30;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 140, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (p.ring) drawRing(p, false);
    ctx.drawImage(p.img, p.x - p.half, p.y - p.half);
    if (!p.discovered) {
      ctx.fillStyle = 'rgba(4,6,15,' + (0.62 - p.scan * 0.5) + ')';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 1, 0, TAU); ctx.fill();
    }
    if (p.ring) drawRing(p, true);
    // Monde
    p.moons.forEach((m) => {
      const mx = p.x + Math.cos(m.a) * m.d, my = p.y + Math.sin(m.a) * m.d * 0.55;
      ctx.fillStyle = p.discovered ? '#cbbfb0' : '#4a4f5c';
      ctx.beginPath(); ctx.arc(mx, my, m.s, 0, TAU); ctx.fill();
    });
    // Scan-Fortschritt
    if (!p.discovered && p.scan > 0) {
      ctx.strokeStyle = '#7fe3ff';
      ctx.lineWidth = 5 / ZOOM;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 16, -Math.PI / 2, -Math.PI / 2 + p.scan * TAU); ctx.stroke();
      text('SCAN ' + Math.floor(p.scan * 100) + ' %', p.x, p.y + p.r + 44, 15 / ZOOM * UI, '#7fe3ff', 'center', '700');
    }
    // Beschriftung
    if (p.discovered) {
      text(p.name, p.x, p.y + p.r + 36, 16 / ZOOM * UI, '#ffffff', 'center', '700');
      text(p.kind.name, p.x, p.y + p.r + 56, 12 / ZOOM * UI, 'rgba(200,220,255,0.75)', 'center', '400');
    } else if (p.scan <= 0) {
      text('? UNBEKANNT', p.x, p.y + p.r + 36, 14 / ZOOM * UI, 'rgba(255,209,102,0.85)', 'center', '700');
    }
  }

  // Originaldesign der USS Grollmus (zeigt nach +x)
  function drawShip(x, y, a, scale, thrust, shieldFlash) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.scale(scale, scale);
    if (thrust > 0) {
      const fl = 8 + Math.random() * 10 * thrust;
      ctx.fillStyle = 'rgba(127,227,255,0.85)';
      [[-20, -14.5], [-20, 14.5]].forEach((o) => {
        ctx.beginPath(); ctx.moveTo(o[0], o[1] - 2.5); ctx.lineTo(o[0] - fl, o[1]); ctx.lineTo(o[0], o[1] + 2.5); ctx.fill();
      });
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.moveTo(-18, -2.5); ctx.lineTo(-18 - fl * 0.8, 0); ctx.lineTo(-18, 2.5); ctx.fill();
    }
    // Fluegel
    ctx.fillStyle = '#8fa3b8';
    ctx.strokeStyle = '#25313f';
    ctx.lineWidth = 1;
    [-1, 1].forEach((m) => {
      ctx.beginPath();
      ctx.moveTo(6, 5 * m); ctx.lineTo(-10, 19 * m); ctx.lineTo(-19, 19 * m); ctx.lineTo(-13, 6 * m);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // Gondeln
      ctx.fillStyle = '#56687c';
      ctx.fillRect(-21, 12.5 * m - (m < 0 ? 4 : 0), 13, 4);
      ctx.fillStyle = '#ff8c1a';
      ctx.fillRect(-9, 12.5 * m - (m < 0 ? 4 : 0), 2.5, 4);
      ctx.fillStyle = '#8fa3b8';
    });
    // Rumpf
    const g = ctx.createLinearGradient(0, -8, 0, 8);
    g.addColorStop(0, '#f2f6fa'); g.addColorStop(0.5, '#c9d4df'); g.addColorStop(1, '#8796a6');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(25, 0); ctx.lineTo(11, -5.5); ctx.lineTo(-11, -7.5); ctx.lineTo(-18, -4); ctx.lineTo(-18, 4); ctx.lineTo(-11, 7.5); ctx.lineTo(11, 5.5);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Orange Akzente
    ctx.fillStyle = '#ff8c1a';
    ctx.beginPath(); ctx.moveTo(25, 0); ctx.lineTo(19, -2.6); ctx.lineTo(19, 2.6); ctx.closePath(); ctx.fill();
    ctx.fillRect(-8, -7, 2.5, 14);
    // Cockpit
    ctx.fillStyle = '#3fd0ff';
    ctx.beginPath(); ctx.ellipse(8, 0, 5.5, 2.4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.ellipse(9.5, -0.8, 2, 0.8, 0, 0, TAU); ctx.fill();
    // Schild
    if (shieldFlash) {
      ctx.strokeStyle = 'rgba(127,227,255,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 27, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(127,227,255,0.12)';
      ctx.fill();
    }
    ctx.restore();
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.a);
    const fl = e.flash > 0;
    if (e.type === 'drone') {
      ctx.fillStyle = fl ? '#fff' : '#e8384f';
      ctx.strokeStyle = '#5a0f1a';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(3, 0, 2.6 + Math.sin(e.t * 10) * 0.6, 0, TAU); ctx.fill();
    } else if (e.type === 'gunner') {
      ctx.fillStyle = '#4b2a6e';
      ctx.fillRect(4, -3, 18, 6);
      ctx.fillStyle = fl ? '#fff' : '#9b5cff';
      ctx.strokeStyle = '#2a1245';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + e.t * 0.5; ctx.lineTo(Math.cos(a) * 16, Math.sin(a) * 16); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff5dd8';
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = fl ? '#fff' : '#3b2b33';
      ctx.strokeStyle = '#ff6b3d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(42, -10); ctx.lineTo(18, -14); ctx.lineTo(10, -30); ctx.lineTo(-30, -24); ctx.lineTo(-40, 0);
      ctx.lineTo(-30, 24); ctx.lineTo(10, 30); ctx.lineTo(18, 14); ctx.lineTo(42, 10); ctx.lineTo(20, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff6b3d';
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(-14, i * 12, 3 + Math.sin(e.t * 5 + i) * 1, 0, TAU); ctx.fill(); }
      ctx.restore();
      // Lebensbalken
      const w = 70, pct = e.hp / e.maxhp;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - w / 2, e.y - e.r - 22, w, 6);
      ctx.fillStyle = '#ff6b3d'; ctx.fillRect(e.x - w / 2, e.y - e.r - 22, w * pct, 6);
      return;
    }
    ctx.restore();
  }

  function drawRock(r) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.a);
    ctx.fillStyle = r.flash > 0 ? '#fff' : '#5e5249';
    ctx.strokeStyle = '#9c8b7b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const n = r.pts.length;
    for (let i = 0; i < n; i++) { const a = i / n * TAU; ctx.lineTo(Math.cos(a) * r.r * r.pts[i], Math.sin(a) * r.r * r.pts[i]); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.arc(r.r * 0.25, r.r * 0.1, r.r * 0.22, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawPickup(p) {
    const col = p.kind === 'shield' ? '#7dff9a' : p.kind === 'triple' ? '#ffb347' : '#7fe3ff';
    const lbl = p.kind === 'shield' ? 'S' : p.kind === 'triple' ? '3' : 'R';
    if (p.life < 3 && Math.floor(p.t * 8) % 2 === 0) return;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.5 + 0.3 * Math.sin(p.t * 6);
    ctx.beginPath(); ctx.arc(0, 0, 16 + Math.sin(p.t * 6) * 2, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(10,20,35,0.85)';
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
    text(lbl, p.x, p.y + 0.5, 13, col, 'center', '800', 'middle');
  }

  function drawBullets() {
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(127,227,255,0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    G.bullets.forEach((b) => { ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022); });
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    G.bullets.forEach((b) => { ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022); });
    ctx.stroke();
    ctx.lineCap = 'butt';
    G.ebullets.forEach((b) => {
      ctx.fillStyle = 'rgba(255,80,110,0.35)';
      ctx.beginPath(); ctx.arc(b.x, b.y, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffb3c1';
      ctx.beginPath(); ctx.arc(b.x, b.y, 3.2, 0, TAU); ctx.fill();
    });
  }

  function drawParticles() {
    ctx.globalCompositeOperation = 'lighter';
    G.particles.forEach((p) => {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawTexts() {
    G.texts.forEach((t) => {
      ctx.globalAlpha = clamp(t.life / t.max * 1.5, 0, 1);
      text(t.text, t.x, t.y, 15 / ZOOM * UI, t.color, 'center', '800');
    });
    ctx.globalAlpha = 1;
  }

  function text(str, x, y, size, color, align, weight, baseline, font) {
    ctx.font = (weight || '600') + ' ' + size.toFixed(1) + 'px ' + (font || FONT);
    ctx.textAlign = align || 'left';
    ctx.textBaseline = baseline || 'alphabetic';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawWarp() {
    const k = Math.sin(Math.min(1, G.warpT / 2.6) * Math.PI);
    ctx.fillStyle = 'rgba(200,240,255,' + (k * k * 0.35) + ')';
    ctx.fillRect(0, 0, W, H);
    text('WARP', W / 2, H / 2 + 60 * UI, 28 * UI, 'rgba(255,255,255,' + k + ')', 'center', '800');
  }

  function drawNavArrow() {
    const s = G.ship;
    if (!s || !s.alive) return;
    let best = null, bd = Infinity;
    G.planets.forEach((p) => {
      if (p.discovered) return;
      const d = hyp(p.x - s.x, p.y - s.y);
      if (d < bd) { bd = d; best = p; }
    });
    if (!best) return;
    const px = (best.x - G.cam.x) * ZOOM + W / 2, py = (best.y - G.cam.y) * ZOOM + H / 2;
    const m = 34 * UI;
    if (px > m && px < W - m && py > m && py < H - m) return;
    const a = Math.atan2(py - H / 2, px - W / 2);
    const c = Math.cos(a), si = Math.sin(a);
    const kx = (W / 2 - m) / Math.max(0.0001, Math.abs(c)), ky = (H / 2 - m) / Math.max(0.0001, Math.abs(si));
    const k = Math.min(kx, ky);
    const ax = W / 2 + c * k, ay = H / 2 + si * k;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(255,209,102,' + (0.65 + 0.3 * Math.sin(G.t * 5)) + ')';
    ctx.beginPath(); ctx.moveTo(14 * UI, 0); ctx.lineTo(-8 * UI, -10 * UI); ctx.lineTo(-4 * UI, 0); ctx.lineTo(-8 * UI, 10 * UI); ctx.closePath(); ctx.fill();
    ctx.restore();
    const tx = clamp(ax - c * 30 * UI, 30 * UI, W - 30 * UI), ty = clamp(ay - si * 26 * UI, 20 * UI, H - 14 * UI);
    text((bd / 1000).toFixed(1) + ' AE', tx, ty + 4 * UI, 11 * UI, 'rgba(255,209,102,0.9)', 'center', '700', 'alphabetic', MONO);
  }

  function drawHUD() {
    const u = UI, s = G.ship;
    G.buttons = [];
    if (!s) return;
    // Statuspanel oben links
    const pw = 200 * u, ph = 92 * u, px = 10 * u, py = 10 * u;
    ctx.fillStyle = 'rgba(8,16,32,0.62)';
    roundRect(px, py, pw, ph, 8 * u); ctx.fill();
    ctx.strokeStyle = 'rgba(127,227,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    text(P.ShipName.toUpperCase(), px + 10 * u, py + 20 * u, 14 * u, '#ffffff', 'left', '800');
    text('SEKTOR ' + G.level, px + pw - 10 * u, py + 20 * u, 11 * u, '#7fe3ff', 'right', '700');
    // Schild
    const sh = Math.max(0, s.shield) / 100;
    const bx = px + 10 * u, by = py + 30 * u, bw = pw - 20 * u, bh = 10 * u;
    ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = sh > 0.6 ? '#4ade80' : sh > 0.3 ? '#facc15' : '#ef4444';
    ctx.fillRect(bx, by, bw * sh, bh);
    text('SCHILD ' + Math.round(sh * 100) + ' %', bx + 4 * u, by + bh - 1.5 * u, 8.5 * u, '#0b1220', 'left', '800');
    const left = G.planets.filter((p) => !p.discovered).length;
    text('PUNKTE', bx, py + 58 * u, 9.5 * u, 'rgba(200,220,255,0.7)', 'left', '600');
    text(fmt(G.score), bx, py + 74 * u, 15 * u, '#ffd166', 'left', '800', 'alphabetic', MONO);
    text('PLANETEN', bx + bw * 0.55, py + 58 * u, 9.5 * u, 'rgba(200,220,255,0.7)', 'left', '600');
    text((G.planets.length - left) + ' / ' + G.planets.length, bx + bw * 0.55, py + 74 * u, 15 * u, '#9dff9d', 'left', '800', 'alphabetic', MONO);
    text('REKORD ' + fmt(Math.max(highScore, G.score)) + ' · ' + diff().label, bx, py + 87 * u, 8.5 * u, 'rgba(200,220,255,0.55)', 'left', '600');
    // Powerups
    let ly = py + ph + 16 * u;
    if (s.triple > 0) { text('3-FACH-LASER ' + Math.ceil(s.triple) + 's', px + 4 * u, ly, 10 * u, '#ffb347', 'left', '800'); ly += 14 * u; }
    if (s.rapid > 0) { text('SCHNELLFEUER ' + Math.ceil(s.rapid) + 's', px + 4 * u, ly, 10 * u, '#7fe3ff', 'left', '800'); }

    // Buttons oben rechts
    const bs = 34 * u, gap = 8 * u;
    let x = W - 10 * u - bs;
    const btns = [
      { id: 'pause', label: G.state === 'paused' ? '▶' : '❙❙', on: true },
      { id: 'sound', label: P.SoundEnabled ? '♪' : '✕', on: P.SoundEnabled },
      { id: 'auto', label: 'AUTO', on: P.AutoFire }
    ];
    btns.forEach((b) => {
      const w = b.id === 'auto' ? bs * 1.5 : bs;
      x -= (w - bs);
      ctx.fillStyle = b.on ? 'rgba(20,60,90,0.75)' : 'rgba(40,40,50,0.7)';
      roundRect(x, 10 * u, w, bs, 7 * u); ctx.fill();
      ctx.strokeStyle = b.on ? 'rgba(127,227,255,0.6)' : 'rgba(255,255,255,0.2)'; ctx.stroke();
      text(b.label, x + w / 2, 10 * u + bs / 2 + 1, (b.id === 'auto' ? 11 : 15) * u, b.on ? '#ffffff' : '#8892a0', 'center', '800', 'middle');
      G.buttons.push({ id: b.id, x, y: 10 * u, w, h: bs });
      x -= gap + bs;
    });

    // Feuer-Taste (Touch)
    if (G.state === 'running' || G.state === 'paused' || G.state === 'warp') {
      const fr = 34 * u, fx = W - fr - 16 * u, fy = H - fr - 16 * u;
      ctx.fillStyle = pointer.fire ? 'rgba(255,120,60,0.55)' : 'rgba(255,120,60,' + (G.touchUsed ? 0.3 : 0.16) + ')';
      ctx.beginPath(); ctx.arc(fx, fy, fr, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,170,120,0.6)'; ctx.lineWidth = 2; ctx.stroke();
      text('FEUER', fx, fy + 1, 11 * u, '#fff', 'center', '800', 'middle');
      G.buttons.push({ id: 'fire', round: true, x: fx, y: fy, r: fr + 6 * u });
    }

    drawMinimap();

    // Scan-Hinweis
    if (G.scanning && G.state === 'running') {
      const p = G.scanning;
      text('SCANNE ' + p.name.toUpperCase() + ' ... ' + Math.floor(p.scan * 100) + ' %', W / 2, H - 22 * u, 13 * u, '#7fe3ff', 'center', '800');
    }
  }

  function drawMinimap() {
    const u = UI, ms = 112 * u, mx = 10 * u, my = H - ms - 10 * u;
    if (H < 260) return;
    ctx.fillStyle = 'rgba(8,16,32,0.62)';
    roundRect(mx, my, ms, ms, 8 * u); ctx.fill();
    ctx.strokeStyle = 'rgba(127,227,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    const sc = (ms - 12 * u) / G.size, ox = mx + ms / 2, oy = my + ms / 2;
    const mp = (x, y) => [ox + x * sc, oy + y * sc];
    // Sichtbereich
    const vw = W / ZOOM * sc, vh = H / ZOOM * sc;
    const c = mp(G.cam.x, G.cam.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeRect(clamp(c[0] - vw / 2, mx, mx + ms), clamp(c[1] - vh / 2, my, my + ms), Math.min(vw, ms), Math.min(vh, ms));
    G.planets.forEach((p) => {
      const q = mp(p.x, p.y);
      ctx.fillStyle = p.discovered ? hsl(p.kind.atm, 70, 65) : 'rgba(255,209,102,' + (0.55 + 0.4 * Math.sin(G.t * 4)) + ')';
      ctx.beginPath(); ctx.arc(q[0], q[1], Math.max(2.5 * u, p.r * sc), 0, TAU); ctx.fill();
    });
    ctx.fillStyle = '#ff5d6c';
    G.enemies.forEach((e) => {
      const q = mp(e.x, e.y), r = e.type === 'cruiser' ? 3.5 * u : 1.6 * u;
      ctx.fillRect(q[0] - r, q[1] - r, r * 2, r * 2);
    });
    const s = G.ship;
    if (s && s.alive) {
      const q = mp(s.x, s.y);
      ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(s.a);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(5 * u, 0); ctx.lineTo(-3 * u, -3 * u); ctx.lineTo(-3 * u, 3 * u); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  function drawBanner() {
    const b = G.banner;
    if (!b) return;
    const a = Math.min(1, b.t / 0.25, (b.dur - b.t) / 0.5);
    const u = UI, y = H * 0.2;
    ctx.globalAlpha = clamp(a, 0, 1);
    const ts = Math.min(26 * u, W / (b.title.length * 0.62 + 2));
    text(b.title, W / 2, y, ts, b.color, 'center', '800');
    if (b.sub) text(b.sub, W / 2, y + 22 * u, Math.min(13 * u, W / (b.sub.length * 0.55 + 2)), 'rgba(230,240,255,0.9)', 'center', '500');
    ctx.globalAlpha = 1;
  }

  function overlayBox() {
    ctx.fillStyle = 'rgba(2,4,12,0.62)';
    ctx.fillRect(0, 0, W, H);
  }

  function drawPause() {
    overlayBox();
    const u = UI;
    text('PAUSE', W / 2, H / 2 - 8 * u, 34 * u, '#ffffff', 'center', '800');
    text('Antippen, ENTER oder P zum Fortsetzen', W / 2, H / 2 + 22 * u, 13 * u, 'rgba(200,220,255,0.85)', 'center', '500');
  }

  function drawGameOver() {
    overlayBox();
    const u = UI, cy = H / 2;
    const tsz = Math.min(34 * u, W / 11);
    text('MISSION BEENDET', W / 2, cy - 60 * u, tsz, '#ff6b6b', 'center', '800');
    text('Die ' + P.ShipName + ' wurde zerstört.', W / 2, cy - 34 * u, 13 * u, 'rgba(220,230,255,0.85)', 'center', '500');
    text('Punkte: ' + fmt(G.score), W / 2, cy - 2 * u, 20 * u, '#ffd166', 'center', '800');
    text('Entdeckte Planeten: ' + G.discovered + '   ·   Sektor: ' + G.level + '   ·   Abschüsse: ' + G.kills, W / 2, cy + 22 * u, 12 * u, '#ffffff', 'center', '600');
    if (G.newHigh) text('NEUER REKORD!', W / 2, cy + 48 * u, 18 * u, hsl((G.t * 120) % 360, 90, 65), 'center', '800');
    else text('Rekord: ' + fmt(highScore), W / 2, cy + 48 * u, 12 * u, 'rgba(200,220,255,0.7)', 'center', '600');
    if (G.overT > 1 && Math.floor(G.t * 2) % 2 === 0) text('Antippen oder ENTER für eine neue Mission', W / 2, cy + 78 * u, 13 * u, '#7fe3ff', 'center', '700');
  }

  let titlePlanet = null;
  function drawTitle() {
    const u = UI;
    if (!titlePlanet) titlePlanet = makePlanet(0, 0, 90, 4242, 'Grollmus Prime');
    // Deko-Planet
    const tp = titlePlanet, ps = clamp(Math.min(W, H) / 520, 0.45, 1.6);
    ctx.save();
    ctx.translate(W * 0.8, H * 0.28);
    ctx.scale(ps, ps);
    ctx.drawImage(tp.img, -tp.half, -tp.half);
    ctx.restore();
    // Schiff
    ctx.save();
    const shipScale = 2.2 * u;
    ctx.translate(W * 0.5, H * 0.26 + Math.sin(G.t * 1.5) * 6 * u);
    drawShip(0, 0, -Math.PI / 2 + Math.sin(G.t * 0.8) * 0.08, shipScale, 0.8, false);
    ctx.restore();

    const ty = H * 0.3 + 75 * u;
    const big = Math.min(46 * u, W / 9);
    text(P.ShipName.toUpperCase(), W / 2, ty, big, '#ffffff', 'center', '800');
    text('EXPEDITION INS UNBEKANNTE', W / 2, ty + 24 * u, Math.min(15 * u, W / 22), '#7fe3ff', 'center', '700');
    const lines = [
      'Fliege nahe an unbekannte Planeten, um sie zu scannen und zu entdecken.',
      'Wehre Drohnen, Kanonenboote und Mutterschiffe ab. Sammle Schild- und Waffen-Boni.',
      'Tastatur: Pfeile/WASD fliegen · Leertaste feuern · P Pause · M Ton',
      'Touch/Maus: Gedrückt halten = in diese Richtung fliegen · FEUER-Taste oder AUTO'
    ];
    const ls = Math.min(12 * u, W / 62);
    if (H > 300) lines.forEach((l, i) => text(l, W / 2, ty + 52 * u + i * 18 * u, ls, 'rgba(210,225,255,0.8)', 'center', '500'));
    const by = H > 300 ? ty + 52 * u + lines.length * 18 * u + 22 * u : ty + 52 * u;
    if (Math.floor(G.t * 2) % 2 === 0 || designMode) text('Antippen oder ENTER zum Starten', W / 2, Math.min(by, H - 34 * u), 16 * u, '#ffd166', 'center', '800');
    text('Rekord: ' + fmt(highScore) + '   ·   Schwierigkeit: ' + diff().label, W / 2, H - 12 * u, 11 * u, 'rgba(200,220,255,0.6)', 'center', '600');
    if (!designMode) {
      const ok = connected && writeErrors === 0;
      text(linkState + (writeErrors ? ' · ' + writeErrors + ' Schreibfehler' : ''), 8 * u, 14 * u, 10 * u,
        ok ? 'rgba(120,255,170,0.7)' : 'rgba(255,180,90,0.85)', 'left', '600');
    }
    G.buttons = [];
  }

  // ======================================================================
  // Hauptschleife
  // ======================================================================
  let last = performance.now();
  function frame(now) {
    if (designMode) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    try {
      update(dt);
      render();
    } catch (e) {
      console.error('USS Grollmus:', e);
    }
    requestAnimationFrame(frame);
  }

  resize();
  requestAnimationFrame(frame);

  // Diagnose-Hook (Browser-Konsole): USSGrollmus.G, USSGrollmus.step(0.016)
  window.USSGrollmus = { G, P, step: function (dt) { update(dt || 1 / 60); render(); }, keys, pointer };

  // ======================================================================
  // Verbindung zu WinCC Unified
  // ======================================================================
  if (typeof WebCC !== 'undefined' && WebCC && typeof WebCC.start === 'function') {
    WebCC.start(
      function (result) {
        if (result) {
          console.log('USS Grollmus: connected successfully');
          onConnected();
        } else {
          linkState = 'WinCC: Verbindung fehlgeschlagen (Standalone)';
          console.warn('USS Grollmus: Verbindung zu WinCC fehlgeschlagen - Standalone-Modus');
        }
      },
      {
        methods: {
          StartGame: function () { newGame(); },
          PauseGame: function () { pauseGame(); },
          ResumeGame: function () { resumeGame(); },
          ResetGame: function () { toTitle(); }
        },
        events: ['GameStarted', 'PlanetDiscovered', 'ShipHit', 'LevelCompleted', 'GameOver', 'NewHighScore'],
        properties: Object.assign({}, DEFAULTS)
      },
      [],
      10000
    );
  } else {
    console.info('USS Grollmus: webcc.min.js nicht gefunden - Standalone-Modus (Rekord im Browser gespeichert).');
  }
})();
