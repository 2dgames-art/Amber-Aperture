(() => {
  'use strict';

  /* =====================================================================
     CONSTANTS & STATE ENUM
  ===================================================================== */
  const WORLD_W = 1280;
  const WORLD_H = 720;
  const TAU = Math.PI * 2;
  const DEG45 = Math.PI / 4;
  const MAX_BOUNCES = 6;
  const MAX_RAY_DIST = 1600;
  const MUTE_KEY = 'amber_aperture_cavern_mute_v1';
  const LEVEL1_DONE_KEY = 'amber_aperture_level1_done_v1';

  const GAME_STATE = Object.freeze({
    MENU: 'menu',
    PLAYING: 'playing',
    PAUSED: 'paused',
    WIN: 'win',
    LOSE: 'lose'
  });

  const PALETTE = {
    cavernTop: '#160d07',
    cavernMid: '#24160b',
    cavernLow: '#0b0603',
    amberDark: '#4a2c0f',
    amberMid: '#b87320',
    amberBright: '#eea83b',
    amberGold: '#ffd36b',
    amberCream: '#fff4cf',
    hazard: '#ff6b3d',
    hazardDeep: '#7c1e0e'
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

  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function safeGet(key, fallback) {
    try {
      const v = window.localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }

  function safeSet(key, val) {
    try {
      window.localStorage.setItem(key, String(val));
    } catch (_) {}
  }

  /* =====================================================================
     WEB AUDIO API SOUND ENGINE (ZERO EXTERNAL FILES)
  ===================================================================== */
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = safeGet(MUTE_KEY, '0') === '1';
    }

    unlock() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.28;
        this.master.connect(this.ctx.destination);
      } catch (_) {
        this.ctx = null;
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      safeSet(MUTE_KEY, this.muted ? '1' : '0');
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.28, this.ctx.currentTime, 0.02);
      }
      return this.muted;
    }

    ready() {
      return Boolean(this.ctx && this.master && !this.muted && this.ctx.state === 'running');
    }

    tone(freq, endFreq, dur, type, vol) {
      if (!this.ready()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
      }
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol || 0.2, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    playSwitch() {
      this.tone(240, 420, 0.09, 'triangle', 0.2);
      this.tone(680, 520, 0.06, 'sine', 0.09);
    }

    playCapture() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        setTimeout(() => this.tone(f, f * 1.01, 0.32, 'sine', 0.16), i * 55);
      });
    }

    playJam() {
      this.tone(180, 72, 0.28, 'sawtooth', 0.22);
    }

    playCrack() {
      this.tone(540, 290, 0.09, 'triangle', 0.16);
    }

    playWin() {
      const chord = [392.0, 523.25, 659.25, 783.99, 1046.5];
      chord.forEach((f, i) => {
        setTimeout(() => this.tone(f, f, 0.48, 'triangle', 0.16), i * 70);
      });
    }

    playLose() {
      this.tone(220, 92, 0.55, 'sawtooth', 0.18);
    }

    playClick() {
      this.tone(520, 360, 0.05, 'sine', 0.12);
    }
  }

  /* =====================================================================
     LEVEL DEFINITIONS (1280 x 720 LOGICAL CAVERN)
     Every angle and reflection is mathematically verified solvable.
  ===================================================================== */
  function createLevelData(index) {
    if (index === 0) {
      return {
        index: 0,
        roman: 'I',
        name: 'Sunlit Hollow',
        timeLimit: 25,
        hasHazards: false,
        hint: 'Focus aperture 1 (Q/E or scroll) and click S1 & S2 to rotate mirrors 45°',
        crystals: [
          { x: 110, y: 120, r: 42, angle: -0.4 },
          { x: 1150, y: 135, r: 48, angle: 0.35 },
          { x: 1090, y: 635, r: 52, angle: -0.25 },
          { x: 150, y: 615, r: 44, angle: 0.2 }
        ],
        emitters: [
          { x: 170, y: 360, dir: 0 }
        ],
        apertures: [
          { id: 1, x: 250, y: 360, r: 46, focus: 0.28, visualFocus: 0.28, targetFocus: 0.78, jammed: 0, crackClicks: 0 },
          { id: 2, x: 760, y: 540, r: 42, focus: 0.32, visualFocus: 0.32, targetFocus: 0.80, jammed: 0, crackClicks: 0 }
        ],
        mirrors: [
          // Mirror 1 at (520, 360):
          //   315° (-45°) reflects right -> UP to Ammonite (520, 160)
          //   45° reflects right -> DOWN to Mirror 2 (520, 540)
          { id: 'M1', x: 520, y: 360, len: 92, angle: 0, targetAngle: 0, step: 0, switchId: 'S1' },
          // Mirror 2 at (520, 540):
          //   45° reflects down -> RIGHT through Aperture 2 (760, 540) to Trilobite (990, 540)
          { id: 'M2', x: 520, y: 540, len: 92, angle: 0, targetAngle: 0, step: 0, switchId: 'S2' }
        ],
        switches: [
          { id: 'S1', key: 'F', x: 640, y: 310, mirrorId: 'M1', pulse: 0 },
          { id: 'S2', key: 'G', x: 405, y: 585, mirrorId: 'M2', pulse: 0 }
        ],
        targets: [
          { id: 'T1', label: 'Ammonite', type: 'ammonite', x: 520, y: 155, r: 40, minFocus: 0.62, maxFocus: 0.96, progress: 0, captured: false, lit: false },
          { id: 'T2', label: 'Trilobite', type: 'trilobite', x: 1005, y: 540, r: 42, minFocus: 0.64, maxFocus: 0.96, progress: 0, captured: false, lit: false }
        ],
        dripSpawners: []
      };
    }

    // Level 2: The Resin Vault (harder, 3 apertures, 3 mirrors, moving resin drips + jamming)
    return {
      index: 1,
      roman: 'II',
      name: 'The Resin Vault',
      timeLimit: 120,
      hasHazards: true,
      hint: 'Watch for falling resin drips! Click a jammed aperture to crack it free',
      crystals: [
        { x: 96, y: 110, r: 48, angle: -0.3 },
        { x: 1168, y: 112, r: 52, angle: 0.4 },
        { x: 1180, y: 630, r: 46, angle: -0.45 },
        { x: 120, y: 640, r: 44, angle: 0.28 },
        { x: 690, y: 115, r: 34, angle: 0.15 }
      ],
      emitters: [
        { x: 120, y: 245, dir: 0 }
      ],
      apertures: [
        { id: 1, x: 245, y: 245, r: 44, focus: 0.24, visualFocus: 0.24, targetFocus: 0.80, jammed: 0, crackClicks: 0 },
        { id: 2, x: 685, y: 525, r: 42, focus: 0.26, visualFocus: 0.26, targetFocus: 0.82, jammed: 0, crackClicks: 0 },
        { id: 3, x: 925, y: 350, r: 40, focus: 0.28, visualFocus: 0.28, targetFocus: 0.82, jammed: 0, crackClicks: 0 }
      ],
      mirrors: [
        // M1 at (465, 245):
        //   0° (edge-on) lets beam pass straight right -> Dragonfly (1065, 245)
        //   45° reflects right -> DOWN to M2 (465, 525)
        { id: 'M1', x: 465, y: 245, len: 88, angle: Math.PI / 2, targetAngle: Math.PI / 2, step: 2, switchId: 'S1' },
        // M2 at (465, 525):
        //   315° (-45°) reflects down -> LEFT to Amber Fern (215, 525)
        //   45° reflects down -> RIGHT through Aperture 2 (685, 525) to M3 (925, 525)
        { id: 'M2', x: 465, y: 525, len: 88, angle: 0, targetAngle: 0, step: 0, switchId: 'S2' },
        // M3 at (925, 525):
        //   315° (-45°) reflects right -> UP through Aperture 3 (925, 350) to Relic (925, 160)
        { id: 'M3', x: 925, y: 525, len: 88, angle: Math.PI / 4, targetAngle: Math.PI / 4, step: 1, switchId: 'S3' }
      ],
      switches: [
        { id: 'S1', key: 'F', x: 565, y: 185, mirrorId: 'M1', pulse: 0 },
        { id: 'S2', key: 'G', x: 355, y: 590, mirrorId: 'M2', pulse: 0 },
        { id: 'S3', key: 'H', x: 1035, y: 585, mirrorId: 'M3', pulse: 0 }
      ],
      targets: [
        { id: 'T1', label: 'Dragonfly', type: 'dragonfly', x: 1070, y: 245, r: 40, minFocus: 0.66, maxFocus: 0.96, progress: 0, captured: false, lit: false },
        { id: 'T2', label: 'Amber Fern', type: 'fern', x: 215, y: 525, r: 40, minFocus: 0.66, maxFocus: 0.96, progress: 0, captured: false, lit: false },
        { id: 'T3', label: 'Spiral Relic', type: 'ammonite', x: 925, y: 162, r: 40, minFocus: 0.66, maxFocus: 0.96, progress: 0, captured: false, lit: false }
      ],
      dripSpawners: [
        { x: 245, interval: 4.8, timer: 1.8 },
        { x: 685, interval: 5.4, timer: 3.1 },
        { x: 925, interval: 5.1, timer: 0.9 }
      ]
    };
  }

  /* =====================================================================
     DOM REFERENCES
  ===================================================================== */
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const ui = {
    hud: document.getElementById('hud'),
    hudLevel: document.getElementById('hudLevel'),
    hudTargets: document.getElementById('hudTargets'),
    hudTimer: document.getElementById('hudTimer'),
    lightBarTrack: document.getElementById('lightBarTrack'),
    lightBarFill: document.getElementById('lightBarFill'),
    hazardPill: document.getElementById('hazardPill'),
    hazardText: document.getElementById('hazardText'),
    hudFocus: document.getElementById('hudFocus'),
    controlStrip: document.getElementById('controlStrip'),
    stripHint: document.getElementById('stripHint'),

    muteBtn: document.getElementById('muteBtn'),
    iconSoundOn: document.getElementById('iconSoundOn'),
    iconSoundOff: document.getElementById('iconSoundOff'),
    undoMirrorBtn: document.getElementById('undoMirrorBtn'),
    restartBtn: document.getElementById('restartBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    iconPause: document.getElementById('iconPause'),
    iconPlay: document.getElementById('iconPlay'),

    menuOverlay: document.getElementById('menuOverlay'),
    playBtn: document.getElementById('playBtn'),
    levelsBtn: document.getElementById('levelsBtn'),
    instructionsBtn: document.getElementById('instructionsBtn'),

    levelsOverlay: document.getElementById('levelsOverlay'),
    levelsBackBtn: document.getElementById('levelsBackBtn'),
    levelCards: Array.from(document.querySelectorAll('.level-card')),
    level2Card: document.getElementById('level2Card'),
    level2Badge: document.getElementById('level2Badge'),
    level2Desc: document.getElementById('level2Desc'),

    instructionsOverlay: document.getElementById('instructionsOverlay'),
    instructionsBackBtn: document.getElementById('instructionsBackBtn'),

    pauseOverlay: document.getElementById('pauseOverlay'),
    resumeBtn: document.getElementById('resumeBtn'),
    pauseRestartBtn: document.getElementById('pauseRestartBtn'),
    pauseMenuBtn: document.getElementById('pauseMenuBtn'),

    winOverlay: document.getElementById('winOverlay'),
    winEyebrow: document.getElementById('winEyebrow'),
    winTitle: document.getElementById('winTitle'),
    winStars: document.getElementById('winStars'),
    winLight: document.getElementById('winLight'),
    winTime: document.getElementById('winTime'),
    winFact: document.getElementById('winFact'),
    levelDoneBtn: document.getElementById('levelDoneBtn'),
    nextLevelBtn: document.getElementById('nextLevelBtn'),
    winReplayBtn: document.getElementById('winReplayBtn'),
    winMenuBtn: document.getElementById('winMenuBtn'),

    loseOverlay: document.getElementById('loseOverlay'),
    loseTargets: document.getElementById('loseTargets'),
    loseLevel: document.getElementById('loseLevel'),
    retryBtn: document.getElementById('retryBtn'),
    loseMenuBtn: document.getElementById('loseMenuBtn')
  };

  /* =====================================================================
     GAME & VIEWPORT STATE
  ===================================================================== */
  const audio = new AudioEngine();

  const view = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0
  };

  const game = {
    state: GAME_STATE.MENU,
    levelIndex: 0,
    level1Completed: safeGet(LEVEL1_DONE_KEY, '0') === '1',
    level: createLevelData(0),
    selectedAperture: 0,
    timeRemaining: 90,
    time: 0,
    lastFrame: 0,
    beams: [],
    drips: [],
    particles: [],
    dust: [],
    mirrorHistory: [],
    shakeMag: 0,
    warningText: '',
    keys: { up: false, down: false }
  };

  function initDust() {
    game.dust = [];
    for (let i = 0; i < 48; i++) {
      game.dust.push({
        x: Math.random() * WORLD_W,
        y: Math.random() * WORLD_H,
        r: 1.2 + Math.random() * 2.8,
        vx: (Math.random() - 0.5) * 14,
        vy: -6 - Math.random() * 14,
        phase: Math.random() * TAU,
        alpha: 0.16 + Math.random() * 0.42
      });
    }
  }

  function resize() {
    view.width = window.innerWidth;
    view.height = window.innerHeight;
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(view.width * view.dpr);
    canvas.height = Math.floor(view.height * view.dpr);
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

    const sx = view.width / WORLD_W;
    const sy = view.height / WORLD_H;
    view.scale = Math.min(sx, sy);
    view.offsetX = (view.width - WORLD_W * view.scale) * 0.5;
    view.offsetY = (view.height - WORLD_H * view.scale) * 0.5;
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.offsetX) / view.scale,
      y: (clientY - rect.top - view.offsetY) / view.scale
    };
  }

  /* =====================================================================
     STATE TRANSITIONS
  ===================================================================== */
  function hideAllOverlays() {
    ui.menuOverlay.hidden = true;
    ui.levelsOverlay.hidden = true;
    ui.instructionsOverlay.hidden = true;
    ui.pauseOverlay.hidden = true;
    ui.winOverlay.hidden = true;
    ui.loseOverlay.hidden = true;
  }

  function syncHUD() {
    const inGame = game.state !== GAME_STATE.MENU;
    ui.hud.hidden = !inGame;
    ui.controlStrip.hidden = game.state !== GAME_STATE.PLAYING;

    ui.hudLevel.textContent = `${game.level.roman} · ${game.level.name}`;
    const captured = game.level.targets.filter((t) => t.captured).length;
    ui.hudTargets.textContent = `${captured} / ${game.level.targets.length}`;
    ui.hudTimer.textContent = formatTime(game.timeRemaining);

    const pct = Math.round(clamp((game.timeRemaining / game.level.timeLimit) * 100, 0, 100));
    ui.lightBarFill.style.width = pct + '%';
    ui.lightBarTrack.setAttribute('aria-valuenow', String(pct));
    const low = pct <= 28;
    ui.lightBarFill.classList.toggle('low', low);
    ui.hudTimer.classList.toggle('low', low);

    const ap = game.level.apertures[game.selectedAperture];
    ui.hudFocus.textContent = ap ? `${Math.round(ap.focus * 100)}%` : '--';
    ui.stripHint.textContent = game.level.hint;

    const anyJammed = game.level.apertures.some((a) => a.jammed > 0);
    if (anyJammed) {
      ui.hazardPill.hidden = false;
      ui.hazardText.textContent = 'APERTURE JAMMED · CLICK TO CLEAR';
    } else if (game.level.hasHazards && game.drips.length > 0) {
      ui.hazardPill.hidden = false;
      ui.hazardText.textContent = 'RESIN DRIP FALLING';
    } else if (low && game.state === GAME_STATE.PLAYING) {
      ui.hazardPill.hidden = false;
      ui.hazardText.textContent = 'LIGHT FADING FAST';
    } else {
      ui.hazardPill.hidden = true;
    }

    ui.iconSoundOn.hidden = audio.muted;
    ui.iconSoundOff.hidden = !audio.muted;
    ui.iconPause.hidden = game.state !== GAME_STATE.PAUSED;
    ui.iconPlay.hidden = game.state === GAME_STATE.PAUSED;
    ui.undoMirrorBtn.disabled = game.state !== GAME_STATE.PLAYING || game.mirrorHistory.length === 0;
  }

  function syncLevelLocks() {
    const unlocked = game.level1Completed;
    ui.level2Card.disabled = !unlocked;
    ui.level2Card.style.opacity = unlocked ? '1' : '0.55';
    ui.level2Card.style.cursor = unlocked ? 'pointer' : 'not-allowed';
    ui.level2Badge.textContent = unlocked ? 'Level II · Unlocked' : 'Level II · Locked';
    ui.level2Desc.textContent = unlocked
      ? 'High-pressure finale with 3 aperture nodes, complex mirror bounces, moving hardening resin drips, aperture jamming, and a shorter timer.'
      : 'Complete Level I (Sunlit Hollow) first to unlock this high-pressure cavern.';
  }

  function startLevel(index) {
    if (index === 1 && !game.level1Completed) return;
    if (game.autoNextTimer) {
      clearTimeout(game.autoNextTimer);
      game.autoNextTimer = null;
    }
    audio.unlock();
    audio.playClick();
    game.levelIndex = clamp(index, 0, 1);
    game.level = createLevelData(game.levelIndex);
    game.selectedAperture = 0;
    game.timeRemaining = game.level.timeLimit;
    game.drips = [];
    game.particles = [];
    game.mirrorHistory = [];
    game.shakeMag = 0;
    game.state = GAME_STATE.PLAYING;
    hideAllOverlays();
    syncHUD();
  }

  function showMenu() {
    audio.playClick();
    game.state = GAME_STATE.MENU;
    game.level = createLevelData(0);
    game.drips = [];
    hideAllOverlays();
    ui.menuOverlay.hidden = false;
    syncHUD();
  }

  function pauseGame() {
    if (game.state !== GAME_STATE.PLAYING) return;
    game.state = GAME_STATE.PAUSED;
    ui.pauseOverlay.hidden = false;
    audio.playClick();
    syncHUD();
  }

  function resumeGame() {
    if (game.state !== GAME_STATE.PAUSED) return;
    game.state = GAME_STATE.PLAYING;
    game.lastFrame = performance.now();
    ui.pauseOverlay.hidden = true;
    audio.playClick();
    syncHUD();
  }

  function triggerWin() {
    game.state = GAME_STATE.WIN;
    audio.playWin();
    if (game.levelIndex === 0) {
      game.level1Completed = true;
      safeSet(LEVEL1_DONE_KEY, '1');
      syncLevelLocks();
    }
    const pct = Math.round(clamp((game.timeRemaining / game.level.timeLimit) * 100, 0, 100));
    const stars = pct >= 55 ? 3 : pct >= 28 ? 2 : 1;
    ui.winStars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    ui.winEyebrow.textContent = game.levelIndex === 0 ? 'Level 1 Completed Successfully!' : 'Finale Complete';
    ui.winTitle.textContent = game.levelIndex === 0 ? 'Hollow Illuminated' : 'Vault Mastered';
    ui.winLight.textContent = `${pct}%`;
    ui.winTime.textContent = formatTime(game.timeRemaining);
    ui.winFact.textContent = game.levelIndex === 0
      ? 'Discovery: Ammonites were spiral-shelled ocean creatures that vanished over 66 million years ago.'
      : 'Discovery: Ancient amber resin preserves delicate dragonfly wings and ferns for tens of millions of years.';
    ui.levelDoneBtn.hidden = game.levelIndex !== 0;
    ui.levelDoneBtn.textContent = 'Level 1 Completed Successfully ✓';
    ui.nextLevelBtn.textContent = 'Next: Level 2';
    ui.nextLevelBtn.hidden = game.levelIndex >= 1;
    hideAllOverlays();
    ui.winOverlay.hidden = false;
    syncHUD();

    // Automatically advance to Level 2 shortly after completing Level 1
    if (game.autoNextTimer) clearTimeout(game.autoNextTimer);
    if (game.levelIndex === 0) {
      game.autoNextTimer = setTimeout(() => {
        if (game.state === GAME_STATE.WIN && game.levelIndex === 0) {
          startLevel(1);
        }
      }, 1600);
    }
  }

  function triggerLose() {
    game.state = GAME_STATE.LOSE;
    audio.playLose();
    const captured = game.level.targets.filter((t) => t.captured).length;
    ui.loseTargets.textContent = `${captured} / ${game.level.targets.length}`;
    ui.loseLevel.textContent = game.level.roman;
    hideAllOverlays();
    ui.loseOverlay.hidden = false;
    syncHUD();
  }

  /* =====================================================================
     OPTICS & 2D RAY-TRACING ENGINE
  ===================================================================== */
  function raySegmentHit(ox, oy, dx, dy, x1, y1, x2, y2) {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-6) return null;

    const qpx = x1 - ox;
    const qpy = y1 - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    const u = (qpx * dy - qpy * dx) / denom;

    if (t > 2.5 && u >= -0.02 && u <= 1.02) {
      return { t, x: ox + dx * t, y: oy + dy * t };
    }
    return null;
  }

  function rayCircleHit(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * c;
    if (disc < 0) return null;
    const t = (-b - Math.sqrt(disc)) * 0.5;
    if (t > 4) {
      return { t, x: ox + dx * t, y: oy + dy * t };
    }
    return null;
  }

  function traceLightBeams() {
    const beams = [];
    const targets = game.level.targets;
    targets.forEach((t) => { t.lit = false; });

    for (const emitter of game.level.emitters) {
      let ox = emitter.x;
      let oy = emitter.y;
      let dx = Math.cos(emitter.dir);
      let dy = Math.sin(emitter.dir);
      let focus = 0.5;
      let jammedStop = false;

      for (let bounce = 0; bounce <= MAX_BOUNCES; bounce++) {
        let bestT = MAX_RAY_DIST;
        let hitType = 'wall';
        let hitObj = null;
        let hitX = ox + dx * bestT;
        let hitY = oy + dy * bestT;

        // World bounds
        if (dx > 0) {
          const t = (WORLD_W - 28 - ox) / dx;
          if (t > 2 && t < bestT) { bestT = t; hitX = ox + dx * t; hitY = oy + dy * t; hitType = 'wall'; }
        } else if (dx < 0) {
          const t = (28 - ox) / dx;
          if (t > 2 && t < bestT) { bestT = t; hitX = ox + dx * t; hitY = oy + dy * t; hitType = 'wall'; }
        }
        if (dy > 0) {
          const t = (WORLD_H - 28 - oy) / dy;
          if (t > 2 && t < bestT) { bestT = t; hitX = ox + dx * t; hitY = oy + dy * t; hitType = 'wall'; }
        } else if (dy < 0) {
          const t = (64 - oy) / dy;
          if (t > 2 && t < bestT) { bestT = t; hitX = ox + dx * t; hitY = oy + dy * t; hitType = 'wall'; }
        }

        // Check Mirrors (exact reflection unless nearly edge-on)
        for (const m of game.level.mirrors) {
          const tx = Math.cos(m.angle);
          const ty = Math.sin(m.angle);
          const nx = -ty;
          const ny = tx;
          const align = Math.abs(dx * nx + dy * ny);
          if (align < 0.14) continue; // Edge-on mirror lets light pass straight through

          const half = m.len * 0.5;
          const hit = raySegmentHit(ox, oy, dx, dy, m.x - tx * half, m.y - ty * half, m.x + tx * half, m.y + ty * half);
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            hitX = hit.x;
            hitY = hit.y;
            hitType = 'mirror';
            hitObj = m;
          }
        }

        // Check Fossil Targets
        for (const target of targets) {
          const hit = rayCircleHit(ox, oy, dx, dy, target.x, target.y, target.r * 0.92);
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            hitX = hit.x;
            hitY = hit.y;
            hitType = 'target';
            hitObj = target;
          }
        }

        // Check any Aperture Nodes crossed by this segment to update beam focus or block if jammed
        let segmentFocus = focus;
        for (const ap of game.level.apertures) {
          const hit = rayCircleHit(ox, oy, dx, dy, ap.x, ap.y, 16);
          if (hit && hit.t < bestT) {
            if (ap.jammed > 0) {
              bestT = hit.t;
              hitX = ap.x;
              hitY = ap.y;
              hitType = 'jam';
              hitObj = ap;
              jammedStop = true;
            } else {
              segmentFocus = ap.visualFocus;
              focus = ap.visualFocus;
            }
          }
        }

        beams.push({ x1: ox, y1: oy, x2: hitX, y2: hitY, focus: segmentFocus });

        if (jammedStop) break;

        if (hitType === 'mirror' && hitObj) {
          const tx = Math.cos(hitObj.angle);
          const ty = Math.sin(hitObj.angle);
          let nx = -ty;
          let ny = tx;
          if (dx * nx + dy * ny > 0) { nx = -nx; ny = -ny; }
          const dot = dx * nx + dy * ny;
          dx = dx - 2 * dot * nx;
          dy = dy - 2 * dot * ny;
          const len = Math.hypot(dx, dy) || 1;
          dx /= len;
          dy /= len;
          ox = hitX;
          oy = hitY;
          continue;
        }

        if (hitType === 'target' && hitObj) {
          const inSweetSpot = segmentFocus >= hitObj.minFocus && segmentFocus <= hitObj.maxFocus;
          hitObj.lit = inSweetSpot || hitObj.captured;
          break;
        }

        break;
      }
    }

    game.beams = beams;
  }

  /* =====================================================================
     UPDATE LOOP
  ===================================================================== */
  function spawnParticles(x, y, count, color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const spd = 28 + Math.random() * 110;
      game.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 2 + Math.random() * 3.5,
        color,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4
      });
    }
  }

  function updateDust(dt) {
    for (const d of game.dust) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.y < -10) { d.y = WORLD_H + 10; d.x = Math.random() * WORLD_W; }
      if (d.x < -10) d.x = WORLD_W + 10;
      if (d.x > WORLD_W + 10) d.x = -10;
    }
  }

  function updateParticles(dt) {
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const p = game.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) { game.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.2, dt);
      p.vy *= Math.pow(0.2, dt);
    }
  }

  function updatePlaying(dt) {
    // Countdown light timer
    game.timeRemaining = Math.max(0, game.timeRemaining - dt);
    if (game.timeRemaining <= 0) {
      triggerLose();
      return;
    }

    // Keyboard focus control on active aperture
    const activeAp = game.level.apertures[game.selectedAperture];
    if (activeAp && activeAp.jammed <= 0) {
      const rate = 0.72;
      if (game.keys.up) activeAp.focus = clamp(activeAp.focus + rate * dt, 0.08, 1.0);
      if (game.keys.down) activeAp.focus = clamp(activeAp.focus - rate * dt, 0.08, 1.0);
    }

    // Smooth aperture blade animation & jam cooldown
    for (const ap of game.level.apertures) {
      ap.visualFocus = lerp(ap.visualFocus, ap.focus, Math.min(1, dt * 10));
      if (ap.jammed > 0) {
        ap.jammed = Math.max(0, ap.jammed - dt);
        if (ap.jammed === 0) {
          ap.crackClicks = 0;
          spawnParticles(ap.x, ap.y, 12, PALETTE.amberGold);
        }
      }
    }

    // Smooth 45° mirror rotation animation
    for (const m of game.level.mirrors) {
      const diff = normalizeAngle(m.targetAngle - m.angle);
      m.angle += diff * Math.min(1, dt * 12);
    }

    for (const s of game.level.switches) {
      if (s.pulse > 0) s.pulse = Math.max(0, s.pulse - dt * 3);
    }

    // Level 2: Moving hardening resin drips & collision with apertures
    if (game.level.hasHazards) {
      for (const sp of game.level.dripSpawners) {
        sp.timer -= dt;
        if (sp.timer <= 0) {
          sp.timer = sp.interval + Math.random() * 1.4;
          game.drips.push({
            x: sp.x,
            y: 66,
            vy: 96 + Math.random() * 44,
            r: 10,
            wobble: Math.random() * TAU
          });
        }
      }

      for (let i = game.drips.length - 1; i >= 0; i--) {
        const d = game.drips[i];
        d.y += d.vy * dt;
        d.vy += 26 * dt;

        let hitAperture = false;
        for (const ap of game.level.apertures) {
          const dist = Math.hypot(d.x - ap.x, d.y - ap.y);
          if (dist < ap.r * 0.82 && ap.jammed <= 0) {
            ap.jammed = 3.8;
            ap.crackClicks = 0;
            game.shakeMag = 7;
            spawnParticles(ap.x, ap.y, 14, PALETTE.hazard);
            audio.playJam();
            hitAperture = true;
            break;
          }
        }

        if (hitAperture || d.y > WORLD_H + 30) {
          game.drips.splice(i, 1);
        }
      }
    }

    traceLightBeams();

    // Fossil silhouette capture progress
    let allCaptured = true;
    for (const t of game.level.targets) {
      if (t.captured) continue;
      allCaptured = false;
      if (t.lit) {
        t.progress = Math.min(1, t.progress + dt * 0.58);
        if (Math.random() < 0.35) spawnParticles(t.x, t.y, 1, PALETTE.amberGold);
        if (t.progress >= 1) {
          t.captured = true;
          spawnParticles(t.x, t.y, 24, PALETTE.amberCream);
          audio.playCapture();
        }
      } else {
        t.progress = Math.max(0, t.progress - dt * 0.16);
      }
    }

    if (allCaptured) {
      triggerWin();
      return;
    }

    if (game.shakeMag > 0.1) game.shakeMag *= Math.pow(0.01, dt);
    else game.shakeMag = 0;

    syncHUD();
  }

  function update(dt) {
    game.time += dt;
    updateDust(dt);
    updateParticles(dt);

    switch (game.state) {
      case GAME_STATE.MENU:
        traceLightBeams();
        break;
      case GAME_STATE.PLAYING:
        updatePlaying(dt);
        break;
      case GAME_STATE.PAUSED:
        break;
      case GAME_STATE.WIN:
      case GAME_STATE.LOSE:
        traceLightBeams();
        break;
    }
  }

  /* =====================================================================
     RENDERING
  ===================================================================== */
  function drawCavernBackdrop() {
    // Rich fossilized amber cavern gradient
    const bg = ctx.createRadialGradient(WORLD_W * 0.5, WORLD_H * 0.42, 60, WORLD_W * 0.5, WORLD_H * 0.5, 780);
    bg.addColorStop(0, '#331e0d');
    bg.addColorStop(0.55, '#190f07');
    bg.addColorStop(1, '#090503');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle cavern rock ribs & stalactites
    ctx.save();
    ctx.fillStyle = '#0d0704';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= WORLD_W; x += 80) {
      const h = 48 + Math.sin(x * 0.015) * 18 + (x % 160 === 0 ? 16 : 0);
      ctx.lineTo(x, h);
    }
    ctx.lineTo(WORLD_W, 0);
    ctx.closePath();
    ctx.fill();

    // Floor resin bed
    ctx.fillStyle = '#120a05';
    ctx.fillRect(0, WORLD_H - 36, WORLD_W, 36);
    ctx.strokeStyle = 'rgba(234, 163, 54, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, WORLD_H - 36);
    ctx.lineTo(WORLD_W, WORLD_H - 36);
    ctx.stroke();

    // Glowing translucent golden crystals
    for (const c of game.level.crystals) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);

      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, c.r * 1.9);
      glow.addColorStop(0, 'rgba(255, 209, 102, 0.26)');
      glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, c.r * 1.9, 0, TAU);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -c.r);
      ctx.lineTo(c.r * 0.45, -c.r * 0.15);
      ctx.lineTo(c.r * 0.28, c.r * 0.72);
      ctx.lineTo(-c.r * 0.3, c.r * 0.7);
      ctx.lineTo(-c.r * 0.44, -c.r * 0.12);
      ctx.closePath();
      const cg = ctx.createLinearGradient(0, -c.r, 0, c.r);
      cg.addColorStop(0, 'rgba(255, 240, 185, 0.65)');
      cg.addColorStop(0.55, 'rgba(218, 138, 34, 0.5)');
      cg.addColorStop(1, 'rgba(92, 46, 12, 0.75)');
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 232, 160, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // Floating amber dust motes
    for (const d of game.dust) {
      const tw = 0.65 + 0.35 * Math.sin(game.time * 2 + d.phase);
      ctx.globalAlpha = d.alpha * tw;
      ctx.fillStyle = PALETTE.amberGold;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBeams() {
    ctx.save();
    ctx.lineCap = 'round';
    for (const b of game.beams) {
      const sharp = clamp(b.focus, 0.08, 1);
      const outerW = lerp(42, 14, sharp);
      const midW = lerp(18, 7, sharp);
      const coreW = lerp(4, 3, sharp);
      const alpha = lerp(0.28, 0.85, sharp);

      // Soft outer amber bloom
      ctx.strokeStyle = `rgba(234, 163, 54, ${alpha * 0.28})`;
      ctx.lineWidth = outerW;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Middle golden shaft
      ctx.strokeStyle = `rgba(255, 211, 102, ${alpha * 0.65})`;
      ctx.lineWidth = midW;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Crisp incandescent core
      ctx.strokeStyle = `rgba(255, 248, 220, ${alpha})`;
      ctx.lineWidth = coreW;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Animated directional flow dashes showing exact beam travel direction
      const segLen = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
      if (segLen > 36) {
        const ang = Math.atan2(b.y2 - b.y1, b.x2 - b.x1);
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const spacing = 64;
        const travel = (game.time * 95) % spacing;
        ctx.fillStyle = 'rgba(255, 252, 232, 0.85)';
        for (let d = travel; d < segLen - 18; d += spacing) {
          const px = b.x1 + ux * d;
          const py = b.y1 + uy * d;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(6, 0);
          ctx.lineTo(-4, -4.5);
          ctx.lineTo(-1.5, 0);
          ctx.lineTo(-4, 4.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Contact flare where beam strikes a surface
      const flare = ctx.createRadialGradient(b.x2, b.y2, 1, b.x2, b.y2, 10 + sharp * 8);
      flare.addColorStop(0, `rgba(255, 248, 220, ${alpha * 0.9})`);
      flare.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(b.x2, b.y2, 10 + sharp * 8, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawEmitter(em) {
    ctx.save();
    ctx.translate(em.x, em.y);
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
    glow.addColorStop(0, PALETTE.amberCream);
    glow.addColorStop(0.4, 'rgba(255, 209, 102, 0.55)');
    glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#3d240d';
    ctx.strokeStyle = PALETTE.amberGold;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.amberCream;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, TAU);
    ctx.fill();

    // Clear "LIGHT START" label
    ctx.fillStyle = PALETTE.amberCream;
    ctx.font = '700 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('START', 0, 38);
    ctx.restore();
  }

  function drawAperture(ap, idx) {
    const selected = idx === game.selectedAperture && game.state === GAME_STATE.PLAYING;
    ctx.save();
    ctx.translate(ap.x, ap.y);

    // Selection halo
    if (selected) {
      ctx.strokeStyle = 'rgba(255, 240, 185, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, ap.r + 12, game.time * 0.7, game.time * 0.7 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Sweet-spot ring hint
    ctx.fillStyle = 'rgba(18, 11, 6, 0.9)';
    ctx.strokeStyle = ap.jammed > 0 ? PALETTE.hazard : selected ? PALETTE.amberCream : PALETTE.amberBright;
    ctx.lineWidth = selected ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, ap.r, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Rotating iris shutter blades
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ap.r - 3, 0, TAU);
    ctx.clip();

    const bladeCount = 8;
    const openR = lerp(ap.r * 0.76, ap.r * 0.24, ap.visualFocus);
    for (let i = 0; i < bladeCount; i++) {
      const a = (i / bladeCount) * TAU + ap.visualFocus * 0.85;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(openR, 0);
      ctx.lineTo(ap.r + 4, -ap.r * 0.48);
      ctx.lineTo(ap.r + 4, ap.r * 0.52);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? '#2b190b' : '#3a220e';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.32)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Hardened amber jam overlay
    if (ap.jammed > 0) {
      ctx.fillStyle = 'rgba(255, 107, 61, 0.48)';
      ctx.beginPath();
      ctx.arc(0, 0, ap.r * 0.85, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff3e8';
      ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('JAMMED', 0, 4);
    }

    // Focus sweet-spot arc (shows players the optimal 62%-96% range)
    const inSweet = ap.focus >= 0.62 && ap.focus <= 0.96;
    ctx.strokeStyle = inSweet ? 'rgba(255, 240, 180, 0.72)' : 'rgba(234, 163, 54, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, ap.r + 6, -Math.PI * 0.5 + TAU * 0.62, -Math.PI * 0.5 + TAU * 0.96);
    ctx.stroke();

    // Label below node
    ctx.fillStyle = inSweet ? PALETTE.amberCream : selected ? PALETTE.amberGold : 'rgba(255, 211, 102, 0.75)';
    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(inSweet ? `AP ${ap.id} · ${Math.round(ap.focus * 100)}% ✓` : `AP ${ap.id} · ${Math.round(ap.focus * 100)}%`, 0, ap.r + 24);
    ctx.restore();
  }

  function drawMirror(m) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.angle);

    // Brass backing frame
    ctx.strokeStyle = '#5f3b16';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-m.len * 0.5, 0);
    ctx.lineTo(m.len * 0.5, 0);
    ctx.stroke();

    // Polished golden reflective surface
    ctx.strokeStyle = PALETTE.amberCream;
    ctx.lineWidth = 5;
    ctx.shadowColor = PALETTE.amberGold;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(-m.len * 0.46, 0);
    ctx.lineTo(m.len * 0.46, 0);
    ctx.stroke();
    ctx.restore();

    // Angle readout
    const deg = Math.round(((m.targetAngle * 180) / Math.PI % 360 + 360) % 360);
    ctx.save();
    ctx.fillStyle = 'rgba(255, 224, 150, 0.78)';
    ctx.font = '600 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${m.id} (${deg}°)`, m.x, m.y + 56);
    ctx.restore();
  }

  function drawSwitch(s) {
    const m = game.level.mirrors.find((mm) => mm.id === s.mirrorId);
    if (m) {
      ctx.save();
      ctx.strokeStyle = 'rgba(234, 163, 54, 0.24)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(s.x, s.y);
    const scale = 1 + s.pulse * 0.16;
    ctx.scale(scale, scale);

    ctx.fillStyle = '#2d1a0b';
    ctx.strokeStyle = PALETTE.amberGold;
    ctx.lineWidth = 2.5 + 0.8 * Math.sin(game.time * 4);
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.amberCream;
    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(s.id, 0, 4);

    ctx.fillStyle = 'rgba(255, 220, 140, 0.85)';
    ctx.font = '600 10px "Segoe UI", sans-serif';
    ctx.fillText(`CLICK [${s.key}] +45°`, 0, 36);
    ctx.restore();
  }

  function drawFossilSilhouette(t) {
    ctx.save();
    ctx.translate(t.x, t.y);

    // Glow halo when lit or captured
    if (t.lit || t.captured) {
      const g = ctx.createRadialGradient(0, 0, 6, 0, 0, t.r * 1.9);
      g.addColorStop(0, t.captured ? 'rgba(255, 236, 175, 0.65)' : 'rgba(255, 209, 102, 0.42)');
      g.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, t.r * 1.9, 0, TAU);
      ctx.fill();
    }

    // Amber medallion base
    ctx.fillStyle = t.captured ? 'rgba(130, 78, 18, 0.78)' : 'rgba(20, 12, 6, 0.85)';
    ctx.strokeStyle = t.captured ? PALETTE.amberCream : t.lit ? PALETTE.amberGold : 'rgba(234, 163, 54, 0.35)';
    ctx.lineWidth = t.captured ? 3.5 : 2;
    ctx.beginPath();
    ctx.arc(0, 0, t.r, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Fossil silhouette artwork
    ctx.strokeStyle = t.captured ? PALETTE.amberCream : t.lit ? PALETTE.amberGold : 'rgba(140, 92, 34, 0.55)';
    ctx.fillStyle = t.captured ? PALETTE.amberGold : t.lit ? 'rgba(255, 209, 102, 0.4)' : 'rgba(90, 56, 22, 0.45)';
    ctx.lineWidth = 2.2;

    if (t.type === 'ammonite') {
      ctx.beginPath();
      for (let i = 0; i <= 42; i++) {
        const a = i * 0.32;
        const r = i * 0.56;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (t.type === 'trilobite') {
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 24, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      for (let y = -12; y <= 12; y += 8) {
        ctx.beginPath();
        ctx.moveTo(-14, y);
        ctx.lineTo(14, y);
        ctx.stroke();
      }
    } else if (t.type === 'fern') {
      ctx.beginPath();
      ctx.moveTo(0, 22);
      ctx.lineTo(0, -22);
      ctx.stroke();
      for (let y = -14; y <= 12; y += 7) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(-14, y - 5);
        ctx.moveTo(0, y);
        ctx.lineTo(14, y - 5);
        ctx.stroke();
      }
    } else {
      // Dragonfly
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(0, 20);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-13, -5, 13, 4.5, -0.2, 0, TAU);
      ctx.ellipse(13, -5, 13, 4.5, 0.2, 0, TAU);
      ctx.ellipse(-10, 4, 10, 3.5, 0.15, 0, TAU);
      ctx.ellipse(10, 4, 10, 3.5, -0.15, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // Capture progress arc
    if (t.progress > 0 && !t.captured) {
      ctx.strokeStyle = PALETTE.amberCream;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, t.r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * t.progress);
      ctx.stroke();
    }

    ctx.fillStyle = t.captured ? PALETTE.amberCream : t.lit ? PALETTE.amberGold : 'rgba(255, 220, 140, 0.8)';
    ctx.font = '700 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    const statusText = t.captured ? `${t.label} ✓` : t.lit ? `CAPTURING ${Math.round(t.progress * 100)}%` : `${t.label} · GOAL`;
    ctx.fillText(statusText, 0, t.r + 22);
    ctx.restore();
  }

  function drawDrips() {
    for (const sp of game.level.dripSpawners) {
      ctx.fillStyle = '#4a2b10';
      ctx.beginPath();
      ctx.moveTo(sp.x - 14, 48);
      ctx.lineTo(sp.x + 14, 48);
      ctx.lineTo(sp.x, 74);
      ctx.closePath();
      ctx.fill();

      // Warning bulge & glow 0.8s before releasing a resin drip
      if (sp.timer <= 0.8) {
        const warn = 1 - Math.max(0, sp.timer) / 0.8;
        ctx.save();
        ctx.fillStyle = PALETTE.hazard;
        ctx.globalAlpha = 0.45 + warn * 0.55;
        ctx.beginPath();
        ctx.arc(sp.x, 74, 3 + warn * 6.5, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    for (const d of game.drips) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.fillStyle = PALETTE.hazard;
      ctx.shadowColor = PALETTE.hazard;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(0, -d.r * 1.45);
      ctx.quadraticCurveTo(d.r * 1.2, 0, 0, d.r);
      ctx.quadraticCurveTo(-d.r * 1.2, 0, 0, -d.r * 1.45);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of game.particles) {
      const a = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * a, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  function render() {
    ctx.clearRect(0, 0, view.width, view.height);

    ctx.save();
    const sx = game.shakeMag > 0.1 ? (Math.random() - 0.5) * game.shakeMag : 0;
    const sy = game.shakeMag > 0.1 ? (Math.random() - 0.5) * game.shakeMag : 0;
    ctx.translate(view.offsetX + sx, view.offsetY + sy);
    ctx.scale(view.scale, view.scale);

    drawCavernBackdrop();
    drawBeams();
    for (const em of game.level.emitters) drawEmitter(em);
    for (const s of game.level.switches) drawSwitch(s);
    for (const m of game.level.mirrors) drawMirror(m);
    for (const t of game.level.targets) drawFossilSilhouette(t);
    game.level.apertures.forEach((ap, i) => drawAperture(ap, i));
    drawDrips();
    drawParticles();

    ctx.restore();
  }

  /* =====================================================================
     MAIN REQUESTANIMATIONFRAME LOOP
  ===================================================================== */
  function loop(now) {
    if (!game.lastFrame) game.lastFrame = now;
    const dt = clamp((now - game.lastFrame) / 1000, 0.001, 0.05);
    game.lastFrame = now;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  /* =====================================================================
     INPUT HANDLERS
  ===================================================================== */
  function activateSwitch(sw) {
    const mirror = game.level.mirrors.find((m) => m.id === sw.mirrorId);
    if (!mirror) return;
    game.mirrorHistory.push({ mirrorId: mirror.id, prevStep: mirror.step });
    if (game.mirrorHistory.length > 24) game.mirrorHistory.shift();
    mirror.step = (mirror.step + 1) % 8;
    mirror.targetAngle = mirror.step * DEG45;
    sw.pulse = 1;
    spawnParticles(mirror.x, mirror.y, 10, PALETTE.amberGold);
    audio.playSwitch();
    syncHUD();
  }

  function undoLastMirror() {
    if (game.state !== GAME_STATE.PLAYING || game.mirrorHistory.length === 0) return;
    const last = game.mirrorHistory.pop();
    const mirror = game.level.mirrors.find((m) => m.id === last.mirrorId);
    if (!mirror) return;
    mirror.step = last.prevStep;
    mirror.targetAngle = mirror.step * DEG45;
    spawnParticles(mirror.x, mirror.y, 8, PALETTE.amberCream);
    audio.playClick();
    syncHUD();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (game.state !== GAME_STATE.PLAYING) return;
    audio.unlock();
    const pt = screenToWorld(e.clientX, e.clientY);

    // Click switches
    for (const s of game.level.switches) {
      if (Math.hypot(pt.x - s.x, pt.y - s.y) <= 30) {
        activateSwitch(s);
        return;
      }
    }

    // Click apertures (select or crack free if jammed)
    for (let i = 0; i < game.level.apertures.length; i++) {
      const ap = game.level.apertures[i];
      if (Math.hypot(pt.x - ap.x, pt.y - ap.y) <= ap.r + 14) {
        game.selectedAperture = i;
        if (ap.jammed > 0) {
          ap.crackClicks += 1;
          ap.jammed = Math.max(0, ap.jammed - 1.35);
          spawnParticles(ap.x, ap.y, 10, PALETTE.amberGold);
          audio.playCrack();
        } else {
          audio.playClick();
        }
        syncHUD();
        return;
      }
    }
  });

  canvas.addEventListener('wheel', (e) => {
    if (game.state !== GAME_STATE.PLAYING) return;
    e.preventDefault();
    const ap = game.level.apertures[game.selectedAperture];
    if (!ap || ap.jammed > 0) return;
    ap.focus = clamp(ap.focus + (e.deltaY < 0 ? 0.05 : -0.05), 0.08, 1.0);
    syncHUD();
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (code === 'ArrowUp' || code === 'KeyW' || code === 'KeyE') game.keys.up = true;
    if (code === 'ArrowDown' || code === 'KeyS' || code === 'KeyQ') game.keys.down = true;

    if (game.state === GAME_STATE.PLAYING) {
      if (code === 'Digit1' && game.level.apertures[0]) { game.selectedAperture = 0; syncHUD(); }
      if (code === 'Digit2' && game.level.apertures[1]) { game.selectedAperture = 1; syncHUD(); }
      if (code === 'Digit3' && game.level.apertures[2]) { game.selectedAperture = 2; syncHUD(); }
      if (code === 'Tab') {
        e.preventDefault();
        game.selectedAperture = (game.selectedAperture + 1) % game.level.apertures.length;
        syncHUD();
      }
      if (code === 'KeyF' && game.level.switches[0]) activateSwitch(game.level.switches[0]);
      if (code === 'KeyG' && game.level.switches[1]) activateSwitch(game.level.switches[1]);
      if (code === 'KeyH' && game.level.switches[2]) activateSwitch(game.level.switches[2]);
      if (code === 'KeyZ') undoLastMirror();
    }

    if (code === 'Space' && game.state === GAME_STATE.WIN && game.levelIndex === 0) {
      e.preventDefault();
      startLevel(1);
      return;
    } else if (code === 'Space' && (game.state === GAME_STATE.MENU || game.state === GAME_STATE.LOSE)) {
      e.preventDefault();
      startLevel(game.state === GAME_STATE.MENU ? 0 : game.levelIndex);
      return;
    } else if (code === 'Space' && game.state === GAME_STATE.PAUSED) {
      e.preventDefault();
      resumeGame();
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (game.state === GAME_STATE.PLAYING) pauseGame();
      else if (game.state === GAME_STATE.PAUSED) resumeGame();
    } else if (code === 'KeyM') {
      audio.unlock();
      audio.toggleMute();
      syncHUD();
    } else if (code === 'KeyR' && (game.state === GAME_STATE.PLAYING || game.state === GAME_STATE.PAUSED || game.state === GAME_STATE.WIN || game.state === GAME_STATE.LOSE)) {
      startLevel(game.levelIndex);
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'KeyE') game.keys.up = false;
    if (e.code === 'ArrowDown' || e.code === 'KeyS' || e.code === 'KeyQ') game.keys.down = false;
  });

  window.addEventListener('resize', resize);

  // UI Button bindings
  ui.playBtn.addEventListener('click', () => startLevel(0));
  if (ui.levelsBtn) {
    ui.levelsBtn.addEventListener('click', () => {
      audio.playClick();
      hideAllOverlays();
      ui.levelsOverlay.hidden = false;
    });
  }
  ui.levelsBackBtn.addEventListener('click', showMenu);
  ui.instructionsBtn.addEventListener('click', () => {
    audio.playClick();
    hideAllOverlays();
    ui.instructionsOverlay.hidden = false;
  });
  ui.instructionsBackBtn.addEventListener('click', showMenu);

  ui.levelCards.forEach((card) => {
    card.addEventListener('click', () => startLevel(parseInt(card.dataset.level, 10) || 0));
  });

  ui.muteBtn.addEventListener('click', () => { audio.unlock(); audio.toggleMute(); syncHUD(); });
  ui.undoMirrorBtn.addEventListener('click', () => { audio.unlock(); undoLastMirror(); });
  ui.restartBtn.addEventListener('click', () => startLevel(game.levelIndex));
  ui.pauseBtn.addEventListener('click', () => {
    if (game.state === GAME_STATE.PLAYING) pauseGame();
    else if (game.state === GAME_STATE.PAUSED) resumeGame();
  });

  ui.resumeBtn.addEventListener('click', resumeGame);
  ui.pauseRestartBtn.addEventListener('click', () => startLevel(game.levelIndex));
  ui.pauseMenuBtn.addEventListener('click', showMenu);

  ui.nextLevelBtn.addEventListener('click', () => startLevel(1));
  ui.winReplayBtn.addEventListener('click', () => startLevel(game.levelIndex));
  ui.winMenuBtn.addEventListener('click', showMenu);
  ui.retryBtn.addEventListener('click', () => startLevel(game.levelIndex));
  ui.loseMenuBtn.addEventListener('click', showMenu);

  /* =====================================================================
     BOOT
  ===================================================================== */
  initDust();
  resize();
  syncLevelLocks();
  traceLightBeams();
  syncHUD();
  requestAnimationFrame(loop);
})();
