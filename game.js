(() => {
  'use strict';

  /* =====================================================================
     CONSTANTS & HELPERS
  ===================================================================== */
  const TAU = Math.PI * 2;
  const MAX_HEALTH = 4;
  const WIN_TARGET_SCORE = 5000;
  const STORAGE_BEST_KEY = 'amber_aperture_best_v1';
  const STORAGE_MUTE_KEY = 'amber_aperture_mute_v1';
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const PENTATONIC = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

  const GAME_STATE = Object.freeze({
    MENU: 'menu',
    PLAYING: 'playing',
    PAUSED: 'paused',
    WIN: 'win',
    LOSE: 'lose'
  });

  const PALETTE = {
    void: '#070608',
    obsidian: '#110d09',
    bronzeDark: '#261a0e',
    bronze: '#5a3f1b',
    goldMid: '#d6a43c',
    goldBright: '#f5c75d',
    goldGlow: '#ffdc80',
    goldCream: '#fff4cf',
    emberCore: '#2a0c09',
    emberMid: '#d9522e',
    emberHot: '#ff8a5b',
    prismCore: '#fffdf2',
    prismGlow: '#ffe9a8'
  };

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
  }

  function toRoman(num) {
    if (num <= 0) return 'I';
    if (num <= ROMAN.length) return ROMAN[num - 1];
    return String(num);
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function drawRoundRect(c, x, y, w, h, r) {
    if (typeof c.roundRect === 'function') {
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      return;
    }
    const radius = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + radius, y);
    c.lineTo(x + w - radius, y);
    c.quadraticCurveTo(x + w, y, x + w, y + radius);
    c.lineTo(x + w, y + h - radius);
    c.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    c.lineTo(x + radius, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - radius);
    c.lineTo(x, y + radius);
    c.quadraticCurveTo(x, y, x + radius, y);
    c.closePath();
  }

  function safeStorageGet(key, fallback) {
    try {
      const val = window.localStorage.getItem(key);
      return val === null ? fallback : val;
    } catch (_) {
      return fallback;
    }
  }

  function safeStorageSet(key, val) {
    try {
      window.localStorage.setItem(key, String(val));
    } catch (_) {
      // Ignore storage errors in restricted contexts
    }
  }

  /* =====================================================================
     SYNTHESIZED WEB AUDIO ENGINE (NO EXTERNAL ASSETS)
  ===================================================================== */
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = safeStorageGet(STORAGE_MUTE_KEY, '0') === '1';
    }

    unlock() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.34;
        this.master.connect(this.ctx.destination);
      } catch (_) {
        this.ctx = null;
      }
    }

    setMuted(muted) {
      this.muted = !!muted;
      safeStorageSet(STORAGE_MUTE_KEY, this.muted ? '1' : '0');
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.34, this.ctx.currentTime, 0.02);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    canPlay() {
      return Boolean(this.ctx && this.master && !this.muted && this.ctx.state === 'running');
    }

    playCatch(combo) {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime;
      const freq = PENTATONIC[Math.min(combo - 1, PENTATONIC.length - 1)] || PENTATONIC[0];

      // Warm bell fundamental
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.005, now + 0.22);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.36);

      // Delicate harmonic shimmer
      const overtone = this.ctx.createOscillator();
      const ogain = this.ctx.createGain();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, now);
      ogain.gain.setValueAtTime(0.001, now);
      ogain.gain.linearRampToValueAtTime(0.085, now + 0.008);
      ogain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);

      overtone.connect(ogain);
      ogain.connect(this.master);
      overtone.start(now);
      overtone.stop(now + 0.18);
    }

    playDeflect() {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime;

      // Brass shutter ping
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const base = randRange(260, 320);
      osc.frequency.setValueAtTime(base * 1.5, now);
      osc.frequency.exponentialRampToValueAtTime(base, now + 0.09);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.16);

      // Subtle metallic noise spark
      this.playNoiseBurst(0.06, 2200, 0.09);
    }

    playGoldMiss() {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.14);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    playDamage() {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime;

      // Deep lens crack thump
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.32);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(640, now);
      filter.frequency.exponentialRampToValueAtTime(120, now + 0.3);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.38, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.38);

      this.playNoiseBurst(0.14, 900, 0.18);
    }

    playPrism() {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        const t = now + idx * 0.045;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.48);

        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.5);
      });
    }

    playFlare() {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime;

      // Golden brass swell
      [196.0, 293.66, 392.0, 587.33].forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f * 0.9, now);
        osc.frequency.exponentialRampToValueAtTime(f * 1.15, now + 0.52);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(450, now);
        filter.frequency.exponentialRampToValueAtTime(2800, now + 0.25);
        filter.frequency.exponentialRampToValueAtTime(500, now + 0.85);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(idx === 0 ? 0.22 : 0.12, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.92);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        osc.start(now);
        osc.stop(now + 0.96);
      });

      this.playNoiseBurst(0.28, 1600, 0.14);
    }

    playWaveUp() {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime;
      const chord = [293.66, 440.0, 587.33];
      chord.forEach((f, i) => {
        const t = now + i * 0.07;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);

        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.58);
      });
    }

    playClick() {
      if (!this.canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.06);
    }

    playNoiseBurst(duration, cutoff, volume) {
      const sampleCount = Math.floor(this.ctx.sampleRate * duration);
      if (sampleCount <= 0) return;
      const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = cutoff;
      filter.Q.value = 1.6;

      const gain = this.ctx.createGain();
      gain.gain.value = volume;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start();
    }
  }

  /* =====================================================================
     DOM REFERENCES
  ===================================================================== */
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const ui = {
    hud: document.getElementById('hud'),
    score: document.getElementById('hudScore'),
    best: document.getElementById('hudBest'),
    wave: document.getElementById('hudWave'),
    comboBadge: document.getElementById('comboBadge'),
    comboText: document.getElementById('comboText'),
    corePips: Array.from(document.querySelectorAll('#corePips .core-pip')),
    flareBtn: document.getElementById('flareBtn'),
    flareFill: document.getElementById('flareFill'),
    flareLabel: document.getElementById('flareLabel'),
    muteBtn: document.getElementById('muteBtn'),
    iconSoundOn: document.getElementById('iconSoundOn'),
    iconSoundOff: document.getElementById('iconSoundOff'),
    pauseBtn: document.getElementById('pauseBtn'),
    iconPause: document.getElementById('iconPause'),
    iconPlay: document.getElementById('iconPlay'),
    waveBanner: document.getElementById('waveBanner'),
    waveBannerTitle: document.getElementById('waveBannerTitle'),
    controlToast: document.getElementById('controlToast'),

    startOverlay: document.getElementById('startOverlay'),
    startBtn: document.getElementById('startBtn'),
    titleBest: document.getElementById('titleBest'),

    pauseOverlay: document.getElementById('pauseOverlay'),
    resumeBtn: document.getElementById('resumeBtn'),
    pauseRestartBtn: document.getElementById('pauseRestartBtn'),
    pauseMenuBtn: document.getElementById('pauseMenuBtn'),

    gameOverOverlay: document.getElementById('gameOverOverlay'),
    gameOverKicker: document.getElementById('gameOverKicker'),
    finalScore: document.getElementById('finalScore'),
    recordBadge: document.getElementById('recordBadge'),
    statBest: document.getElementById('statBest'),
    statWave: document.getElementById('statWave'),
    statCaught: document.getElementById('statCaught'),
    statBlocked: document.getElementById('statBlocked'),
    statCombo: document.getElementById('statCombo'),
    statFlares: document.getElementById('statFlares'),
    retryBtn: document.getElementById('retryBtn'),
    menuBtn: document.getElementById('menuBtn')
  };

  /* =====================================================================
     GAME STATE
  ===================================================================== */
  const audio = new AudioEngine();

  const view = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: 1,
    cx: window.innerWidth / 2,
    cy: window.innerHeight / 2,
    scale: 1,
    ringRadius: 118,
    spawnRadius: 460,
    bgCanvas: null
  };

  const game = {
    mode: GAME_STATE.MENU, // GAME_STATE.MENU | PLAYING | PAUSED | WIN | LOSE
    time: 0,
    elapsed: 0,
    lastFrame: 0,
    hitstop: 0,
    shakeMag: 0,
    shakeX: 0,
    shakeY: 0,
    flashAlpha: 0,
    flashColor: PALETTE.goldCream,
    damageFlash: 0,
    irisOpen: 0.48,
    irisTarget: 0.48,

    score: 0,
    bestScore: parseInt(safeStorageGet(STORAGE_BEST_KEY, '0'), 10) || 0,
    newRecord: false,
    health: MAX_HEALTH,
    combo: 0,
    maxCombo: 1,
    wave: 1,
    flareCharge: 0, // 0..100
    flaresUsed: 0,
    caughtCount: 0,
    blockedCount: 0,
    slowMoTimer: 0,

    // Player aperture state
    angle: -Math.PI / 2,
    targetAngle: -Math.PI / 2,
    apertureWidth: 1.24, // radians (~71 degrees)
    aperturePulse: 0,
    shieldRecoil: 0,

    // Spawning
    spawnQueue: [],
    patternTimer: 0.6,
    lastAngle: -Math.PI / 2,
    prismCooldown: 16,

    // Entities & FX
    entities: [],
    telegraphs: [],
    particles: [],
    rings: [],
    popups: [],
    motes: [],

    // Subtle toast shown once
    toastShown: false
  };

  const input = {
    usingKeyboard: false,
    left: false,
    right: false,
    pointerX: view.cx,
    pointerY: view.cy - 120
  };

  /* =====================================================================
     RESIZING & CACHED BACKDROP
  ===================================================================== */
  function buildBackdrop() {
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.floor(view.width * view.dpr));
    off.height = Math.max(1, Math.floor(view.height * view.dpr));
    const bctx = off.getContext('2d');
    bctx.scale(view.dpr, view.dpr);

    const cx = view.cx;
    const cy = view.cy;
    const maxR = Math.hypot(cx, cy);

    // Rich obsidian to warm dark-amber vignette
    const grad = bctx.createRadialGradient(cx, cy, view.ringRadius * 0.15, cx, cy, maxR);
    grad.addColorStop(0, '#2a1d0f');
    grad.addColorStop(0.28, '#17110b');
    grad.addColorStop(0.62, '#0b0908');
    grad.addColorStop(1, '#040305');
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, view.width, view.height);

    // Subtle concentric optical glass rings
    bctx.save();
    bctx.translate(cx, cy);
    const ratios = [1.55, 2.08, 2.68, 3.32];
    ratios.forEach((ratio, idx) => {
      bctx.beginPath();
      bctx.arc(0, 0, view.ringRadius * ratio, 0, TAU);
      bctx.strokeStyle = idx % 2 === 0 ? 'rgba(214, 164, 60, 0.065)' : 'rgba(214, 164, 60, 0.032)';
      bctx.lineWidth = idx === 0 ? 1.4 : 1;
      bctx.stroke();
    });

    // Subtle cardinal crosshair etching
    bctx.strokeStyle = 'rgba(214, 164, 60, 0.045)';
    bctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      bctx.beginPath();
      bctx.moveTo(Math.cos(a) * view.ringRadius * 1.18, Math.sin(a) * view.ringRadius * 1.18);
      bctx.lineTo(Math.cos(a) * maxR, Math.sin(a) * maxR);
      bctx.stroke();
    }
    bctx.restore();

    // Very soft edge darkening
    const edge = bctx.createRadialGradient(cx, cy, maxR * 0.48, cx, cy, maxR * 1.02);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(1, 'rgba(0,0,0,0.58)');
    bctx.fillStyle = edge;
    bctx.fillRect(0, 0, view.width, view.height);

    view.bgCanvas = off;
  }

  function resize() {
    view.width = window.innerWidth;
    view.height = window.innerHeight;
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.cx = view.width / 2;
    view.cy = view.height / 2;

    const minDim = Math.min(view.width, view.height);
    view.scale = clamp(minDim / 780, 0.62, 1.32);
    view.ringRadius = clamp(minDim * 0.165, 76, 138);
    view.spawnRadius = Math.hypot(view.width, view.height) * 0.56 + 48;

    canvas.width = Math.floor(view.width * view.dpr);
    canvas.height = Math.floor(view.height * view.dpr);
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

    buildBackdrop();
    if (game.motes.length === 0) initMotes();
  }

  function initMotes() {
    game.motes = [];
    const count = 42;
    for (let i = 0; i < count; i++) {
      game.motes.push({
        x: Math.random() * view.width,
        y: Math.random() * view.height,
        r: randRange(1, 3.2),
        vx: randRange(-10, 10),
        vy: randRange(-14, -4),
        alpha: randRange(0.12, 0.55),
        phase: Math.random() * TAU
      });
    }
  }

  /* =====================================================================
     UI SYNC
  ===================================================================== */
  function updateMuteIcons() {
    ui.iconSoundOn.hidden = audio.muted;
    ui.iconSoundOff.hidden = !audio.muted;
  }

  function updatePauseIcons() {
    const paused = game.mode === GAME_STATE.PAUSED;
    ui.iconPause.hidden = paused;
    ui.iconPlay.hidden = !paused;
  }

  function setGameState(nextState) {
    game.mode = nextState;
  }

  function syncHUD() {
    ui.score.textContent = game.score.toLocaleString();
    ui.best.textContent = game.bestScore.toLocaleString();
    ui.titleBest.textContent = game.bestScore.toLocaleString();
    ui.wave.textContent = toRoman(game.wave);

    if (game.combo >= 2) {
      ui.comboBadge.hidden = false;
      ui.comboText.textContent = 'x' + Math.min(8, 1 + Math.floor(game.combo / 3));
    } else {
      ui.comboBadge.hidden = true;
    }

    ui.corePips.forEach((pip, idx) => {
      pip.classList.toggle('active', idx < game.health);
      pip.classList.toggle('lost', idx >= game.health);
    });

    const pct = Math.floor(clamp(game.flareCharge, 0, 100));
    ui.flareFill.style.width = pct + '%';
    const ready = pct >= 100;
    ui.flareBtn.disabled = !ready || game.mode !== GAME_STATE.PLAYING;
    ui.flareBtn.classList.toggle('ready', ready);
    ui.flareLabel.textContent = ready ? 'FLARE READY' : 'FLARE ' + pct + '%';

    ui.hud.classList.toggle('hud-hidden', game.mode === GAME_STATE.MENU);
    updateMuteIcons();
    updatePauseIcons();
  }

  function pulseComboBadge() {
    ui.comboBadge.classList.remove('pulse');
    void ui.comboBadge.offsetWidth;
    ui.comboBadge.classList.add('pulse');
  }

  function showWaveBanner(waveNum) {
    ui.waveBannerTitle.textContent = 'Phase ' + toRoman(waveNum);
    ui.waveBanner.hidden = true;
    void ui.waveBanner.offsetWidth;
    ui.waveBanner.hidden = false;
  }

  function getMultiplier() {
    return Math.min(8, 1 + Math.floor(game.combo / 3));
  }

  /* =====================================================================
     GAME LIFECYCLE
  ===================================================================== */
  function startNewGame() {
    audio.unlock();
    audio.playClick();

    setGameState(GAME_STATE.PLAYING);
    game.elapsed = 0;
    game.hitstop = 0;
    game.shakeMag = 0;
    game.flashAlpha = 0.22;
    game.flashColor = PALETTE.goldGlow;
    game.damageFlash = 0;
    game.irisOpen = 0.14;
    game.irisTarget = 1.0;

    game.score = 0;
    game.newRecord = false;
    game.health = MAX_HEALTH;
    game.combo = 0;
    game.maxCombo = 1;
    game.wave = 1;
    game.flareCharge = 0;
    game.flaresUsed = 0;
    game.caughtCount = 0;
    game.blockedCount = 0;
    game.slowMoTimer = 0;

    game.apertureWidth = 1.28;
    game.aperturePulse = 0.5;
    game.shieldRecoil = 0;

    game.spawnQueue = [];
    game.patternTimer = 0.55;
    game.prismCooldown = 14;
    game.entities = [];
    game.telegraphs = [];
    game.particles = [];
    game.rings = [];
    game.popups = [];

    spawnRing(view.ringRadius * 0.4, view.ringRadius * 2.1, PALETTE.goldGlow, 2.6, 0.55);

    ui.startOverlay.hidden = true;
    ui.pauseOverlay.hidden = true;
    ui.gameOverOverlay.hidden = true;
    showWaveBanner(1);

    if (!game.toastShown) {
      game.toastShown = true;
      ui.controlToast.hidden = true;
      void ui.controlToast.offsetWidth;
      ui.controlToast.hidden = false;
    }

    syncHUD();
  }

  function pauseGame() {
    if (game.mode !== GAME_STATE.PLAYING) return;
    setGameState(GAME_STATE.PAUSED);
    ui.pauseOverlay.hidden = false;
    audio.playClick();
    syncHUD();
  }

  function resumeGame() {
    if (game.mode !== GAME_STATE.PAUSED) return;
    setGameState(GAME_STATE.PLAYING);
    game.lastFrame = performance.now();
    ui.pauseOverlay.hidden = true;
    audio.playClick();
    syncHUD();
  }

  function returnToTitle() {
    setGameState(GAME_STATE.MENU);
    game.irisTarget = 0.48;
    game.entities = [];
    game.telegraphs = [];
    game.spawnQueue = [];
    game.popups = [];
    ui.pauseOverlay.hidden = true;
    ui.gameOverOverlay.hidden = true;
    ui.startOverlay.hidden = false;
    ui.waveBanner.hidden = true;
    ui.controlToast.hidden = true;
    audio.playClick();
    syncHUD();
  }

  function triggerGameWin() {
    setGameState(GAME_STATE.WIN);
    game.irisTarget = 1.0;
    game.shakeMag = 8;
    game.flashAlpha = 0.38;
    game.flashColor = PALETTE.goldCream;
    game.entities = [];
    game.telegraphs = [];
    game.spawnQueue = [];
    spawnRing(view.ringRadius * 0.4, view.spawnRadius * 0.9, PALETTE.goldCream, 4, 0.7);
    audio.playPrism();

    if (game.score > game.bestScore || game.newRecord) {
      if (game.score > game.bestScore) game.bestScore = game.score;
      game.newRecord = true;
      safeStorageSet(STORAGE_BEST_KEY, game.bestScore);
    }

    ui.gameOverKicker.textContent = 'Aperture Perfected';
    ui.finalScore.textContent = game.score.toLocaleString();
    ui.recordBadge.hidden = !game.newRecord;
    ui.statBest.textContent = game.bestScore.toLocaleString();
    ui.statWave.textContent = toRoman(game.wave);
    ui.statCaught.textContent = String(game.caughtCount);
    ui.statBlocked.textContent = String(game.blockedCount);
    ui.statCombo.textContent = 'x' + game.maxCombo;
    ui.statFlares.textContent = String(game.flaresUsed);

    setTimeout(() => {
      if (game.mode === GAME_STATE.WIN) {
        ui.gameOverOverlay.hidden = false;
        syncHUD();
      }
    }, 450);

    syncHUD();
  }

  function triggerGameOver() {
    setGameState(GAME_STATE.LOSE);
    game.irisTarget = 0.08;
    game.shakeMag = 16;
    game.flashAlpha = 0.35;
    game.flashColor = PALETTE.emberHot;

    if (game.score > game.bestScore || game.newRecord) {
      if (game.score > game.bestScore) game.bestScore = game.score;
      game.newRecord = true;
      safeStorageSet(STORAGE_BEST_KEY, game.bestScore);
    }

    ui.gameOverKicker.textContent = game.newRecord ? 'Golden Triumph' : 'Iris Collapsed';
    ui.finalScore.textContent = game.score.toLocaleString();
    ui.recordBadge.hidden = !game.newRecord;
    ui.statBest.textContent = game.bestScore.toLocaleString();
    ui.statWave.textContent = toRoman(game.wave);
    ui.statCaught.textContent = String(game.caughtCount);
    ui.statBlocked.textContent = String(game.blockedCount);
    ui.statCombo.textContent = 'x' + game.maxCombo;
    ui.statFlares.textContent = String(game.flaresUsed);

    // Slight dramatic delay so player sees the shatter burst
    setTimeout(() => {
      if (game.mode === GAME_STATE.LOSE) {
        ui.gameOverOverlay.hidden = false;
        syncHUD();
      }
    }, 520);

    syncHUD();
  }

  /* =====================================================================
     SOLAR FLARE ABILITY
  ===================================================================== */
  function triggerSolarFlare() {
    if (game.mode !== GAME_STATE.PLAYING || game.flareCharge < 100) return;

    game.flareCharge = 0;
    game.flaresUsed += 1;
    game.flashAlpha = 0.42;
    game.flashColor = PALETTE.goldCream;
    game.shakeMag = 12;
    game.hitstop = 0.05;
    game.aperturePulse = 1.0;

    spawnRing(view.ringRadius * 0.5, view.spawnRadius * 0.95, PALETTE.goldCream, 5, 0.7);
    spawnRing(view.ringRadius * 0.35, view.spawnRadius * 0.7, PALETTE.goldBright, 2.5, 0.52);

    let cleared = 0;
    for (let i = game.entities.length - 1; i >= 0; i--) {
      const e = game.entities[i];
      const px = view.cx + Math.cos(e.angle) * e.radius;
      const py = view.cy + Math.sin(e.angle) * e.radius;

      if (e.kind === 'hazard') {
        spawnParticles(px, py, 12, PALETTE.goldGlow, 90, 260, 0.55);
        addScore(60, px, py, '+60');
        cleared++;
        game.entities.splice(i, 1);
      } else if (e.kind === 'gold' || e.kind === 'prism') {
        spawnParticles(px, py, 10, PALETTE.goldCream, 60, 190, 0.45);
        addScore(e.kind === 'prism' ? 250 : 120, px, py, e.kind === 'prism' ? '+250' : '+120');
        game.caughtCount += 1;
        game.entities.splice(i, 1);
      }
    }

    // Also clear imminent hazard telegraphs
    game.telegraphs = game.telegraphs.filter((t) => t.kind !== 'hazard');
    game.spawnQueue = game.spawnQueue.filter((q) => q.kind !== 'hazard');

    addPopup(view.cx, view.cy - view.ringRadius - 26, cleared > 0 ? 'SOLAR FLARE!' : 'FLARE!', PALETTE.goldCream, 20);
    audio.playFlare();
    syncHUD();
  }

  /* =====================================================================
     SCORING & FX HELPERS
  ===================================================================== */
  function addScore(base, x, y, labelOverride) {
    const mult = getMultiplier();
    const total = base * mult;
    game.score += total;
    if (game.score > game.bestScore) {
      game.bestScore = game.score;
      game.newRecord = true;
      safeStorageSet(STORAGE_BEST_KEY, game.bestScore);
    }
    const text = labelOverride ? labelOverride : '+' + total;
    addPopup(x, y, text, mult >= 4 ? PALETTE.goldCream : PALETTE.goldGlow, mult >= 4 ? 17 : 15);
  }

  function addPopup(x, y, text, color, size) {
    game.popups.push({
      x,
      y,
      vy: -52,
      text,
      color,
      size: size || 15,
      life: 0,
      maxLife: 0.72
    });
  }

  function spawnParticles(x, y, count, color, minSpd, maxSpd, maxLife) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const spd = randRange(minSpd, maxSpd);
      game.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: randRange(1.8, 4.4) * view.scale,
        color,
        life: 0,
        maxLife: randRange(maxLife * 0.55, maxLife)
      });
    }
  }

  function spawnDirectionalSparks(x, y, outAngle, count, color) {
    for (let i = 0; i < count; i++) {
      const a = outAngle + randRange(-0.85, 0.85);
      const spd = randRange(95, 290) * view.scale;
      game.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: randRange(1.8, 4.2) * view.scale,
        color,
        life: 0,
        maxLife: randRange(0.28, 0.58)
      });
    }
  }

  function spawnRing(startR, endR, color, width, maxLife) {
    game.rings.push({
      startR,
      endR,
      color,
      width,
      life: 0,
      maxLife
    });
  }

  /* =====================================================================
     ENTITY SPAWNING & WAVE DIRECTOR
  ===================================================================== */
  function scheduleEntity(delay, kind, angle, speedMult, curveSpeed) {
    game.spawnQueue.push({
      delay,
      kind,
      angle,
      speedMult: speedMult || 1,
      curveSpeed: curveSpeed || 0
    });
  }

  function spawnEntity(kind, angle, speedMult, curveSpeed) {
    const baseSpeed = (168 + Math.min(game.wave - 1, 9) * 19) * view.scale;
    const telegraphTime = clamp(0.46 - game.wave * 0.018, 0.24, 0.46);

    game.telegraphs.push({
      kind,
      angle,
      life: 0,
      maxLife: telegraphTime,
      speed: baseSpeed * speedMult,
      curveSpeed: curveSpeed || 0
    });
  }

  function finalizeSpawn(t) {
    game.entities.push({
      kind: t.kind, // 'gold' | 'hazard' | 'prism'
      angle: t.angle,
      radius: view.spawnRadius,
      speed: t.speed,
      curveSpeed: t.curveSpeed,
      spin: Math.random() * TAU,
      spinSpeed: t.kind === 'hazard' ? randRange(-3, 3) : randRange(1.5, 3.2),
      size: (t.kind === 'prism' ? 14 : t.kind === 'gold' ? 11.5 : 13) * view.scale,
      trail: []
    });
  }

  function queueNextPattern() {
    const w = game.wave;
    const baseGap = clamp(1.08 - w * 0.055, 0.42, 1.05);

    // Occasional Prism Relic to reward bold play
    if (game.prismCooldown <= 0 && w >= 1) {
      game.prismCooldown = randRange(18, 25);
      const a = Math.random() * TAU;
      scheduleEntity(0, 'prism', a, 0.92, 0);
      game.patternTimer = baseGap * 1.15;
      return;
    }

    const roll = Math.random();
    const startAngle = game.lastAngle + randRange(0.75, 2.35) * (Math.random() < 0.5 ? 1 : -1);

    if (w >= 2 && roll < 0.24) {
      // Melodic Golden Arc Chain (satisfying rapid catches!)
      const count = w >= 4 ? 4 : 3;
      const step = randRange(0.32, 0.52) * (Math.random() < 0.5 ? 1 : -1);
      for (let i = 0; i < count; i++) {
        scheduleEntity(i * 0.34, 'gold', startAngle + step * i, 0.96, 0);
      }
      // Cap with a fair hazard off-angle
      if (w >= 3) {
        scheduleEntity(count * 0.34 + 0.16, 'hazard', startAngle + step * count + Math.PI * 0.72, 1.02, 0);
      }
      game.lastAngle = startAngle + step * (count - 1);
      game.patternTimer = count * 0.34 + baseGap * 1.15;
    } else if (w >= 2 && roll < 0.48) {
      // Shield & Gate Pair: Gold straight ahead + Cinder arriving slightly later on opposite side
      const a = startAngle;
      scheduleEntity(0, 'gold', a, 1.0, 0);
      scheduleEntity(0.42, 'hazard', a + randRange(1.25, 2.3) * (Math.random() < 0.5 ? 1 : -1), 1.04, 0);
      game.lastAngle = a;
      game.patternTimer = baseGap * 1.25;
    } else if (w >= 3 && roll < 0.66) {
      // Dual Hazard Pincer (easy to block both with the solid brass ring!)
      const a = startAngle;
      scheduleEntity(0, 'hazard', a, 1.04, 0);
      scheduleEntity(0.18, 'hazard', a + randRange(0.7, 1.25), 1.04, 0);
      scheduleEntity(0.66, 'gold', a + Math.PI, 0.96, 0);
      game.lastAngle = a + Math.PI;
      game.patternTimer = baseGap * 1.45;
    } else if (w >= 4 && roll < 0.8) {
      // Curved Optical Orbit Orb
      const a = startAngle;
      const curve = randRange(0.32, 0.56) * (Math.random() < 0.5 ? 1 : -1);
      scheduleEntity(0, Math.random() < 0.55 ? 'gold' : 'hazard', a, 0.94, curve);
      game.lastAngle = a + curve * 1.1;
      game.patternTimer = baseGap * 1.05;
    } else {
      // Crisp single orb or ember
      const kind = Math.random() < 0.56 ? 'gold' : 'hazard';
      scheduleEntity(0, kind, startAngle, randRange(0.94, 1.08), 0);
      game.lastAngle = startAngle;
      game.patternTimer = baseGap;
    }
  }

  /* =====================================================================
     UPDATE LOOP
  ===================================================================== */
  function updateTitleAmbient(dt) {
    // Gentle autonomous rotation showcasing the iris aesthetic
    game.targetAngle = Math.sin(game.time * 0.45) * 1.6 - Math.PI / 2;
    game.angle += normalizeAngle(game.targetAngle - game.angle) * Math.min(1, dt * 3);
    game.irisOpen = lerp(game.irisOpen, game.irisTarget, Math.min(1, dt * 3));
  }

  function updateMotes(dt) {
    for (const m of game.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -10) {
        m.y = view.height + 10;
        m.x = Math.random() * view.width;
      }
      if (m.x < -10) m.x = view.width + 10;
      if (m.x > view.width + 10) m.x = -10;
    }
  }

  function updateFX(dt) {
    if (game.flashAlpha > 0) game.flashAlpha = Math.max(0, game.flashAlpha - dt * 1.2);
    if (game.damageFlash > 0) game.damageFlash = Math.max(0, game.damageFlash - dt * 2.1);
    if (game.aperturePulse > 0) game.aperturePulse = Math.max(0, game.aperturePulse - dt * 3.4);
    if (game.shieldRecoil > 0) game.shieldRecoil = Math.max(0, game.shieldRecoil - dt * 5.2);

    if (game.shakeMag > 0.1) {
      game.shakeX = (Math.random() * 2 - 1) * game.shakeMag;
      game.shakeY = (Math.random() * 2 - 1) * game.shakeMag;
      game.shakeMag *= Math.pow(0.001, dt);
    } else {
      game.shakeMag = 0;
      game.shakeX = 0;
      game.shakeY = 0;
    }

    for (let i = game.particles.length - 1; i >= 0; i--) {
      const p = game.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        game.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.14, dt);
      p.vy *= Math.pow(0.14, dt);
    }

    for (let i = game.rings.length - 1; i >= 0; i--) {
      const r = game.rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        game.rings.splice(i, 1);
      }
    }

    for (let i = game.popups.length - 1; i >= 0; i--) {
      const p = game.popups[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        game.popups.splice(i, 1);
        continue;
      }
      p.y += p.vy * dt;
      p.vy *= Math.pow(0.32, dt);
    }
  }

  function updatePlaying(dt) {
    // Hitstop gives tactile crispness on big deflects & damage
    if (game.hitstop > 0) {
      game.hitstop -= dt;
      updateFX(dt * 0.25);
      return;
    }

    const timeScale = game.slowMoTimer > 0 ? 0.56 : 1;
    if (game.slowMoTimer > 0) game.slowMoTimer = Math.max(0, game.slowMoTimer - dt);
    const simDt = dt * timeScale;

    game.elapsed += simDt;
    game.irisOpen = lerp(game.irisOpen, game.irisTarget, Math.min(1, dt * 4.5));

    // Gently narrow aperture slightly as phases advance (still fair & readable!)
    const targetWidth = clamp(1.28 - (game.wave - 1) * 0.045, 0.92, 1.28);
    game.apertureWidth = lerp(game.apertureWidth, targetWidth, Math.min(1, dt * 2.5));

    // Phase progression every 16 seconds
    const newWave = 1 + Math.floor(game.elapsed / 16);
    if (newWave > game.wave) {
      game.wave = newWave;
      game.flareCharge = Math.min(100, game.flareCharge + 15);
      showWaveBanner(game.wave);
      spawnRing(view.ringRadius * 0.65, view.ringRadius * 2.9, PALETTE.goldGlow, 2.2, 0.65);
      audio.playWaveUp();
      syncHUD();
    }

    // Smooth player control
    if (input.usingKeyboard) {
      const turnSpeed = 4.4;
      if (input.left) game.targetAngle -= turnSpeed * dt;
      if (input.right) game.targetAngle += turnSpeed * dt;
    }
    const diff = normalizeAngle(game.targetAngle - game.angle);
    game.angle += diff * Math.min(1, dt * (input.usingKeyboard ? 18 : 22));

    // Spawn queue & director
    game.prismCooldown -= simDt;
    game.patternTimer -= simDt;
    if (game.patternTimer <= 0) {
      queueNextPattern();
    }

    for (let i = game.spawnQueue.length - 1; i >= 0; i--) {
      const item = game.spawnQueue[i];
      item.delay -= simDt;
      if (item.delay <= 0) {
        spawnEntity(item.kind, item.angle, item.speedMult, item.curveSpeed);
        game.spawnQueue.splice(i, 1);
      }
    }

    for (let i = game.telegraphs.length - 1; i >= 0; i--) {
      const t = game.telegraphs[i];
      t.life += simDt;
      if (t.life >= t.maxLife) {
        finalizeSpawn(t);
        game.telegraphs.splice(i, 1);
      }
    }

    // Entity motion & swept ring collision
    const hitOuter = view.ringRadius + 10 * view.scale;
    const hitInner = view.ringRadius - 14 * view.scale;
    const halfGate = game.apertureWidth * 0.5;
    let hudDirty = false;

    for (let i = game.entities.length - 1; i >= 0; i--) {
      const e = game.entities[i];
      const prevR = e.radius;
      e.radius -= e.speed * simDt;
      e.angle += e.curveSpeed * simDt;
      e.spin += e.spinSpeed * simDt;

      const px = view.cx + Math.cos(e.angle) * e.radius;
      const py = view.cy + Math.sin(e.angle) * e.radius;

      // Save short comet trail
      e.trail.push({ x: px, y: py });
      if (e.trail.length > 9) e.trail.shift();

      // Swept check crossing the brass shutter ring
      if (prevR >= hitInner && e.radius <= hitOuter) {
        const angDist = Math.abs(normalizeAngle(e.angle - game.angle));
        const inGate = e.kind === 'hazard'
          ? angDist < Math.max(0.18, halfGate - 0.04)
          : angDist < halfGate + 0.095; // Fair forgiveness margin for golden catches

        const ringX = view.cx + Math.cos(e.angle) * view.ringRadius;
        const ringY = view.cy + Math.sin(e.angle) * view.ringRadius;

        if (e.kind === 'gold') {
          if (inGate) {
            game.combo += 1;
            game.maxCombo = Math.max(game.maxCombo, getMultiplier());
            game.caughtCount += 1;
            game.flareCharge = Math.min(100, game.flareCharge + 10);
            game.aperturePulse = 0.72;
            addScore(100, ringX, ringY - 12);
            spawnDirectionalSparks(ringX, ringY, e.angle + Math.PI, 12, PALETTE.goldCream);
            spawnRing(view.ringRadius * 0.42, view.ringRadius * 1.16, PALETTE.goldGlow, 1.8, 0.28);
            audio.playCatch(game.combo);
            pulseComboBadge();
            hudDirty = true;
          } else {
            // Shattered gently against closed brass ring — resets combo, no unfair HP loss
            if (game.combo > 0) {
              game.combo = 0;
              hudDirty = true;
            }
            game.shieldRecoil = 0.4;
            spawnDirectionalSparks(ringX, ringY, e.angle, 8, PALETTE.goldMid);
            addPopup(ringX, ringY - 10, 'BLOCKED', 'rgba(214,164,60,0.75)', 12);
            audio.playGoldMiss();
          }
          game.entities.splice(i, 1);
          continue;
        }

        if (e.kind === 'prism') {
          if (inGate) {
            game.combo += 2;
            game.maxCombo = Math.max(game.maxCombo, getMultiplier());
            game.caughtCount += 1;
            game.flareCharge = Math.min(100, game.flareCharge + 35);
            game.slowMoTimer = 3.2;
            game.aperturePulse = 1.0;
            game.flashAlpha = 0.26;
            game.flashColor = PALETTE.goldCream;
            if (game.health < MAX_HEALTH) {
              game.health += 1;
              addPopup(view.cx, view.cy - 26, '+1 IRIS', PALETTE.goldCream, 17);
            }
            addScore(250, ringX, ringY - 14);
            spawnParticles(ringX, ringY, 20, PALETTE.prismCore, 70, 260, 0.65);
            spawnRing(view.ringRadius * 0.4, view.ringRadius * 2.2, PALETTE.prismGlow, 3.2, 0.56);
            audio.playPrism();
            pulseComboBadge();
            hudDirty = true;
          } else {
            spawnParticles(ringX, ringY, 10, PALETTE.goldBright, 50, 140, 0.35);
            audio.playGoldMiss();
          }
          game.entities.splice(i, 1);
          continue;
        }

        if (e.kind === 'hazard') {
          if (inGate) {
            // Slipped through open aperture into the Core!
            game.health -= 1;
            game.combo = 0;
            game.hitstop = 0.055;
            game.shakeMag = 14;
            game.damageFlash = 0.72;
            spawnParticles(ringX, ringY, 20, PALETTE.emberHot, 90, 290, 0.58);
            spawnRing(view.ringRadius * 0.3, view.ringRadius * 1.45, PALETTE.emberHot, 3.2, 0.38);
            addPopup(view.cx, view.cy - view.ringRadius * 0.5, 'CRACKED', PALETTE.emberHot, 18);
            audio.playDamage();
            hudDirty = true;
            game.entities.splice(i, 1);

            if (game.health <= 0) {
              triggerGameOver();
              return;
            }
          } else {
            // Satisfying Brass Shield Deflection!
            game.blockedCount += 1;
            game.flareCharge = Math.min(100, game.flareCharge + 6);
            game.shieldRecoil = 0.85;
            game.shakeMag = Math.max(game.shakeMag, 4.5);
            game.hitstop = 0.018;
            addScore(40, ringX, ringY - 12);
            spawnDirectionalSparks(ringX, ringY, e.angle, 14, PALETTE.emberHot);
            spawnDirectionalSparks(ringX, ringY, e.angle, 6, PALETTE.goldGlow);
            audio.playDeflect();
            hudDirty = true;
            game.entities.splice(i, 1);
          }
          continue;
        }
      }

      if (e.radius < 16) {
        game.entities.splice(i, 1);
      }
    }

    if (hudDirty) syncHUD();
    if (game.score >= WIN_TARGET_SCORE && game.mode === GAME_STATE.PLAYING) {
      triggerGameWin();
      return;
    }
    updateFX(dt);
  }

  /* =====================================================================
     RENDERING
  ===================================================================== */
  function drawMotes() {
    ctx.save();
    for (const m of game.motes) {
      const twinkle = 0.65 + 0.35 * Math.sin(game.time * 1.8 + m.phase);
      ctx.globalAlpha = m.alpha * twinkle;
      ctx.fillStyle = PALETTE.goldGlow;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawAstrolabe() {
    const cx = view.cx;
    const cy = view.cy;
    const R = view.ringRadius;
    const spinBoost = game.mode === GAME_STATE.PLAYING ? 1 + (game.wave - 1) * 0.14 : 0.45;

    ctx.save();
    ctx.translate(cx, cy);

    // Subtle slow-motion golden aura
    if (game.slowMoTimer > 0) {
      const aura = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 2.5);
      aura.addColorStop(0, 'rgba(255, 224, 130, 0.18)');
      aura.addColorStop(1, 'rgba(255, 224, 130, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, R * 2.5, 0, TAU);
      ctx.fill();
    }

    // Outer engraved dial ticks
    ctx.save();
    ctx.rotate(game.time * 0.05 * spinBoost);
    const tickR = R * 1.28;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU;
      const major = i % 4 === 0;
      ctx.strokeStyle = major ? 'rgba(244, 198, 92, 0.34)' : 'rgba(214, 164, 60, 0.14)';
      ctx.lineWidth = major ? 1.5 : 1;
      const len = major ? 9 * view.scale : 4.5 * view.scale;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * tickR, Math.sin(a) * tickR);
      ctx.lineTo(Math.cos(a) * (tickR + len), Math.sin(a) * (tickR + len));
      ctx.stroke();
    }
    ctx.restore();

    // Inner counter-rotating filigree arcs
    ctx.save();
    ctx.rotate(-game.time * 0.11 * spinBoost);
    ctx.strokeStyle = 'rgba(214, 164, 60, 0.18)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const base = (i * TAU) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.48, base, base + 0.9);
      ctx.stroke();
    }
    ctx.restore();

    // Soft glowing lens interior
    const innerGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, R * 0.95);
    innerGrad.addColorStop(0, game.damageFlash > 0.05
      ? `rgba(255, 110, 68, ${0.28 + game.damageFlash * 0.3})`
      : `rgba(255, 224, 130, ${0.2 + game.aperturePulse * 0.16})`);
    innerGrad.addColorStop(0.55, 'rgba(38, 26, 14, 0.72)');
    innerGrad.addColorStop(1, 'rgba(9, 7, 6, 0.92)');
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.96, 0, TAU);
    ctx.fill();

    // Mechanical iris blades inside chamber
    const bladeCount = 8;
    const closedness = clamp(1 - game.irisOpen, 0, 0.92);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.93, 0, TAU);
    ctx.clip();

    const bladeInnerR = R * (0.24 + (1 - closedness) * 0.56);
    for (let i = 0; i < bladeCount; i++) {
      const a = (i / bladeCount) * TAU + game.time * 0.06;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(bladeInnerR, 0);
      ctx.lineTo(R * 1.02, -R * 0.42);
      ctx.lineTo(R * 1.02, R * 0.56);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? 'rgba(20, 14, 9, 0.88)' : 'rgba(28, 20, 12, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(214, 164, 60, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Circular Solar Flare charge ring hugging the inside
    if (game.mode !== GAME_STATE.MENU) {
      const chargeFrac = clamp(game.flareCharge / 100, 0, 1);
      if (chargeFrac > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.72, -Math.PI / 2, -Math.PI / 2 + TAU * chargeFrac);
        ctx.strokeStyle = chargeFrac >= 1 ? PALETTE.goldCream : 'rgba(244, 198, 92, 0.62)';
        ctx.lineWidth = chargeFrac >= 1 ? 3.5 : 2;
        ctx.lineCap = 'round';
        if (chargeFrac >= 1) {
          ctx.shadowColor = PALETTE.goldGlow;
          ctx.shadowBlur = 14;
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Core Heart & Diegetic Health Petals
    const corePulse = 1 + 0.08 * Math.sin(game.time * 3.8) + game.aperturePulse * 0.25;
    const petalRadius = R * 0.34;
    for (let i = 0; i < MAX_HEALTH; i++) {
      const a = (i / MAX_HEALTH) * TAU - Math.PI / 2 + game.time * 0.22;
      const active = i < game.health || game.mode === GAME_STATE.MENU;
      ctx.save();
      ctx.translate(Math.cos(a) * petalRadius, Math.sin(a) * petalRadius);
      ctx.rotate(a + Math.PI / 4);
      const s = (active ? 6.5 : 4.5) * view.scale;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.75, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.75, 0);
      ctx.closePath();
      if (active) {
        ctx.fillStyle = PALETTE.goldBright;
        ctx.shadowColor = PALETTE.goldGlow;
        ctx.shadowBlur = 10;
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(224, 93, 56, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Center diamond star
    const starR = 11 * view.scale * corePulse;
    const starGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, starR * 2.2);
    starGrad.addColorStop(0, PALETTE.goldCream);
    starGrad.addColorStop(0.45, PALETTE.goldBright);
    starGrad.addColorStop(1, 'rgba(244, 198, 92, 0)');
    ctx.fillStyle = starGrad;
    ctx.beginPath();
    ctx.arc(0, 0, starR * 2.2, 0, TAU);
    ctx.fill();

    ctx.fillStyle = PALETTE.goldCream;
    ctx.beginPath();
    ctx.moveTo(0, -starR);
    ctx.lineTo(starR * 0.72, 0);
    ctx.lineTo(0, starR);
    ctx.lineTo(-starR * 0.72, 0);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawApertureRing() {
    const cx = view.cx;
    const cy = view.cy;
    const R = view.ringRadius + game.shieldRecoil * 4.5 * view.scale;
    const halfGate = game.apertureWidth * 0.5;
    const gateStart = game.angle - halfGate;
    const gateEnd = game.angle + halfGate;

    ctx.save();
    ctx.translate(cx, cy);

    // Light shaft streaming inward through the open Aperture Window
    const shaftGrad = ctx.createRadialGradient(0, 0, R * 0.15, 0, 0, R * 1.48);
    shaftGrad.addColorStop(0, `rgba(255, 224, 130, ${0.22 + game.aperturePulse * 0.24})`);
    shaftGrad.addColorStop(0.68, `rgba(244, 198, 92, ${0.14 + game.aperturePulse * 0.18})`);
    shaftGrad.addColorStop(1, 'rgba(244, 198, 92, 0)');
    ctx.fillStyle = shaftGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R * 1.48, gateStart, gateEnd);
    ctx.closePath();
    ctx.fill();

    // Solid armored Brass Shutter Wall (everything OUTSIDE the open gate)
    const shieldStart = gateEnd;
    const shieldEnd = gateStart + TAU;
    const ringThickness = 11 * view.scale;

    // Dark bronze base
    ctx.beginPath();
    ctx.arc(0, 0, R, shieldStart, shieldEnd);
    ctx.strokeStyle = '#332312';
    ctx.lineWidth = ringThickness + 4;
    ctx.lineCap = 'butt';
    ctx.stroke();

    // Beveled antique gold middle
    const brassGrad = ctx.createLinearGradient(-R, -R, R, R);
    brassGrad.addColorStop(0, '#8a6220');
    brassGrad.addColorStop(0.35, '#e8bc52');
    brassGrad.addColorStop(0.68, '#9b6e24');
    brassGrad.addColorStop(1, '#f4ca68');
    ctx.beginPath();
    ctx.arc(0, 0, R, shieldStart, shieldEnd);
    ctx.strokeStyle = brassGrad;
    ctx.lineWidth = ringThickness;
    ctx.stroke();

    // Inner dark bevel groove for machined realism
    ctx.beginPath();
    ctx.arc(0, 0, R - ringThickness * 0.26, shieldStart, shieldEnd);
    ctx.strokeStyle = 'rgba(18, 12, 6, 0.58)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Outer specular highlight
    ctx.beginPath();
    ctx.arc(0, 0, R + ringThickness * 0.34, shieldStart, shieldEnd);
    ctx.strokeStyle = 'rgba(255, 240, 190, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Glowing Golden Aperture Threshold Arc (the open doorway!)
    ctx.save();
    ctx.shadowColor = PALETTE.goldGlow;
    ctx.shadowBlur = 16 + game.aperturePulse * 14;
    ctx.beginPath();
    ctx.arc(0, 0, R, gateStart, gateEnd);
    ctx.strokeStyle = PALETTE.goldCream;
    ctx.lineWidth = 3.2 * view.scale + game.aperturePulse * 2;
    ctx.stroke();
    ctx.restore();

    // Machined brass gate jaws (caps flanking the open aperture)
    [gateStart, gateEnd].forEach((a) => {
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = PALETTE.goldCream;
      ctx.shadowColor = PALETTE.goldGlow;
      ctx.shadowBlur = 10;
      drawRoundRect(ctx, R - ringThickness * 0.78, -3.6 * view.scale, ringThickness * 1.56, 7.2 * view.scale, 3);
      ctx.fill();
      ctx.restore();
    });

    // Subtle pointer chevron outside aperture
    ctx.save();
    ctx.rotate(game.angle);
    const tipR = R + 22 * view.scale;
    ctx.fillStyle = PALETTE.goldBright;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(tipR, 0);
    ctx.lineTo(tipR + 6 * view.scale, -4.5 * view.scale);
    ctx.lineTo(tipR + 6 * view.scale, 4.5 * view.scale);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function drawTelegraphs() {
    ctx.save();
    for (const t of game.telegraphs) {
      const p = clamp(t.life / t.maxLife, 0, 1);
      const alpha = Math.sin(p * Math.PI) * 0.58;
      const sx = view.cx + Math.cos(t.angle) * view.ringRadius * 1.05;
      const sy = view.cy + Math.sin(t.angle) * view.ringRadius * 1.05;
      const ex = view.cx + Math.cos(t.angle) * view.spawnRadius;
      const ey = view.cy + Math.sin(t.angle) * view.spawnRadius;

      const grad = ctx.createLinearGradient(ex, ey, sx, sy);
      if (t.kind === 'hazard') {
        grad.addColorStop(0, `rgba(255, 110, 68, ${alpha * 1.1})`);
        grad.addColorStop(1, 'rgba(255, 110, 68, 0)');
      } else {
        grad.addColorStop(0, `rgba(255, 224, 130, ${alpha})`);
        grad.addColorStop(1, 'rgba(255, 224, 130, 0)');
      }

      ctx.strokeStyle = grad;
      ctx.lineWidth = (t.kind === 'prism' ? 4 : 2.2) * (0.5 + p * 0.7);
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(sx, sy);
      ctx.stroke();

      // Glint pip on outer rim
      const edgeR = Math.min(view.width, view.height) * 0.44;
      const gx = view.cx + Math.cos(t.angle) * edgeR;
      const gy = view.cy + Math.sin(t.angle) * edgeR;
      ctx.fillStyle = t.kind === 'hazard' ? PALETTE.emberHot : PALETTE.goldCream;
      ctx.globalAlpha = alpha * 1.3;
      ctx.beginPath();
      ctx.arc(gx, gy, (3 + p * 4) * view.scale, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawEntities() {
    for (const e of game.entities) {
      const px = view.cx + Math.cos(e.angle) * e.radius;
      const py = view.cy + Math.sin(e.angle) * e.radius;

      // Motion comet trail
      if (e.trail.length > 1) {
        ctx.save();
        for (let i = 1; i < e.trail.length; i++) {
          const frac = i / e.trail.length;
          ctx.beginPath();
          ctx.moveTo(e.trail[i - 1].x, e.trail[i - 1].y);
          ctx.lineTo(e.trail[i].x, e.trail[i].y);
          ctx.lineCap = 'round';
          ctx.lineWidth = e.size * 0.85 * frac;
          if (e.kind === 'hazard') {
            ctx.strokeStyle = `rgba(217, 82, 46, ${frac * 0.34})`;
          } else if (e.kind === 'prism') {
            ctx.strokeStyle = `rgba(255, 244, 200, ${frac * 0.5})`;
          } else {
            ctx.strokeStyle = `rgba(245, 199, 93, ${frac * 0.38})`;
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(px, py);

      if (e.kind === 'gold') {
        // Luminous Amber Light Orb
        const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, e.size * 2.2);
        halo.addColorStop(0, 'rgba(255, 232, 150, 0.72)');
        halo.addColorStop(0.45, 'rgba(244, 198, 92, 0.25)');
        halo.addColorStop(1, 'rgba(244, 198, 92, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, e.size * 2.2, 0, TAU);
        ctx.fill();

        const core = ctx.createRadialGradient(-e.size * 0.25, -e.size * 0.25, 1, 0, 0, e.size);
        core.addColorStop(0, '#fffbe8');
        core.addColorStop(0.55, PALETTE.goldBright);
        core.addColorStop(1, '#a97520');
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(0, 0, e.size, 0, TAU);
        ctx.fill();
      } else if (e.kind === 'prism') {
        // Radiant Solar Prism Relic (6-point diamond star)
        ctx.rotate(e.spin);
        ctx.shadowColor = PALETTE.prismGlow;
        ctx.shadowBlur = 22;
        ctx.fillStyle = PALETTE.prismCore;
        ctx.strokeStyle = PALETTE.goldBright;
        ctx.lineWidth = 2;

        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          const r = i % 2 === 0 ? e.size * 1.25 : e.size * 0.62;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Orbiting inner halo
        ctx.rotate(-e.spin * 2);
        ctx.strokeStyle = 'rgba(255, 240, 185, 0.75)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, e.size * 1.48, 0, Math.PI * 1.2);
        ctx.stroke();
      } else {
        // Scorched Obsidian Cinder Shard (unmistakably jagged hazard)
        ctx.rotate(e.angle + Math.PI);
        ctx.shadowColor = PALETTE.emberHot;
        ctx.shadowBlur = 14;

        const s = e.size;
        ctx.beginPath();
        ctx.moveTo(s * 1.25, 0);
        ctx.lineTo(-s * 0.65, -s * 0.92);
        ctx.lineTo(-s * 0.25, 0);
        ctx.lineTo(-s * 0.65, s * 0.92);
        ctx.closePath();

        const shardGrad = ctx.createLinearGradient(s, 0, -s, 0);
        shardGrad.addColorStop(0, PALETTE.emberHot);
        shardGrad.addColorStop(0.45, PALETTE.emberMid);
        shardGrad.addColorStop(1, PALETTE.emberCore);
        ctx.fillStyle = shardGrad;
        ctx.fill();
        ctx.strokeStyle = '#ffaa82';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function drawFX() {
    // Expanding shockwave rings
    for (const r of game.rings) {
      const p = clamp(r.life / r.maxLife, 0, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      const rad = lerp(r.startR, r.endR, ease);
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.78;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - p * 0.5);
      ctx.beginPath();
      ctx.arc(view.cx, view.cy, rad, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // Sparks & wisps
    for (const p of game.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Floating score popups
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of game.popups) {
      const p = pop.life / pop.maxLife;
      const alpha = p < 0.7 ? 1 : (1 - p) / 0.3;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = `700 ${Math.round(pop.size * view.scale)}px "Palatino Linotype", Georgia, serif`;
      ctx.fillStyle = pop.color;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = 8;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();

    // Screen flash & crimson vignette pulse
    if (game.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = game.flashAlpha;
      ctx.fillStyle = game.flashColor;
      ctx.fillRect(0, 0, view.width, view.height);
      ctx.restore();
    }

    if (game.damageFlash > 0.01) {
      ctx.save();
      const grad = ctx.createRadialGradient(
        view.cx,
        view.cy,
        view.ringRadius * 0.6,
        view.cx,
        view.cy,
        Math.hypot(view.cx, view.cy)
      );
      grad.addColorStop(0, 'rgba(224, 93, 56, 0)');
      grad.addColorStop(1, `rgba(210, 56, 32, ${game.damageFlash * 0.55})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, view.width, view.height);
      ctx.restore();
    }
  }

  function update(dt) {
    game.time += dt;
    updateMotes(dt);

    switch (game.mode) {
      case GAME_STATE.MENU:
        updateTitleAmbient(dt);
        updateFX(dt);
        break;
      case GAME_STATE.PLAYING:
        updatePlaying(dt);
        break;
      case GAME_STATE.PAUSED:
        // Keep the scene frozen while paused
        break;
      case GAME_STATE.WIN:
      case GAME_STATE.LOSE:
        game.irisOpen = lerp(game.irisOpen, game.irisTarget, Math.min(1, dt * 3.5));
        updateFX(dt);
        break;
    }
  }

  function render() {
    ctx.clearRect(0, 0, view.width, view.height);

    ctx.save();
    ctx.translate(game.shakeX, game.shakeY);

    if (view.bgCanvas) {
      ctx.drawImage(view.bgCanvas, 0, 0, view.width, view.height);
    } else {
      ctx.fillStyle = PALETTE.void;
      ctx.fillRect(0, 0, view.width, view.height);
    }

    drawMotes();
    drawAstrolabe();
    drawTelegraphs();
    drawApertureRing();
    drawEntities();
    drawFX();

    ctx.restore();
  }

  /* =====================================================================
     MAIN RAF LOOP
  ===================================================================== */
  function loop(now) {
    if (!game.lastFrame) game.lastFrame = now;
    const rawDt = (now - game.lastFrame) / 1000;
    game.lastFrame = now;
    const dt = clamp(rawDt, 0.001, 0.05);

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  /* =====================================================================
     INPUT HANDLERS
  ===================================================================== */
  function aimAtClientPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    input.pointerX = x;
    input.pointerY = y;
    const dx = x - view.cx;
    const dy = y - view.cy;
    if (dx * dx + dy * dy > 16) {
      input.usingKeyboard = false;
      game.targetAngle = Math.atan2(dy, dx);
    }
  }

  window.addEventListener('pointermove', (e) => {
    aimAtClientPoint(e.clientX, e.clientY);
  });

  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    const rect = canvas.getBoundingClientRect();
    const dx = e.clientX - rect.left - view.cx;
    const dy = e.clientY - rect.top - view.cy;
    aimAtClientPoint(e.clientX, e.clientY);
    // Clicking the glowing central iris triggers Solar Flare when charged
    // without causing accidental triggers while dragging/aiming outside.
    if (game.mode === GAME_STATE.PLAYING && game.flareCharge >= 100 && dx * dx + dy * dy <= (view.ringRadius * 0.98) ** 2) {
      triggerSolarFlare();
    }
  });

  window.addEventListener('keydown', (e) => {
    const code = e.code;

    if (code === 'ArrowLeft' || code === 'KeyA') {
      input.left = true;
      input.usingKeyboard = true;
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      input.right = true;
      input.usingKeyboard = true;
    } else if (code === 'Space') {
      if (game.mode === GAME_STATE.PLAYING) {
        e.preventDefault();
        triggerSolarFlare();
      } else if (game.mode === GAME_STATE.MENU || game.mode === GAME_STATE.WIN || game.mode === GAME_STATE.LOSE) {
        e.preventDefault();
        startNewGame();
      } else if (game.mode === GAME_STATE.PAUSED) {
        e.preventDefault();
        resumeGame();
      }
    } else if (code === 'KeyP' || code === 'Escape') {
      if (game.mode === GAME_STATE.PLAYING) pauseGame();
      else if (game.mode === GAME_STATE.PAUSED) resumeGame();
    } else if (code === 'KeyM') {
      audio.unlock();
      audio.toggleMute();
      updateMuteIcons();
    } else if (code === 'KeyR' && (game.mode === GAME_STATE.PLAYING || game.mode === GAME_STATE.PAUSED || game.mode === GAME_STATE.WIN || game.mode === GAME_STATE.LOSE)) {
      startNewGame();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
  });

  // Auto-pause on tab hide so players never lose lives unfairly
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.mode === GAME_STATE.PLAYING) {
      pauseGame();
    }
  });

  window.addEventListener('resize', resize);

  // UI Button bindings
  ui.startBtn.addEventListener('click', startNewGame);
  ui.retryBtn.addEventListener('click', startNewGame);
  ui.resumeBtn.addEventListener('click', resumeGame);
  ui.pauseRestartBtn.addEventListener('click', startNewGame);
  ui.pauseMenuBtn.addEventListener('click', returnToTitle);
  ui.menuBtn.addEventListener('click', returnToTitle);

  ui.flareBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    triggerSolarFlare();
  });

  ui.muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    audio.toggleMute();
    updateMuteIcons();
  });

  ui.pauseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (game.mode === GAME_STATE.PLAYING) pauseGame();
    else if (game.mode === GAME_STATE.PAUSED) resumeGame();
  });

  /* =====================================================================
     BOOT
  ===================================================================== */
  resize();
  syncHUD();
  requestAnimationFrame(loop);
})();
