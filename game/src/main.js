// Chili Coast Kart Club — an original top-down kart racer.
// Eight karts, three laps, item boxes, drifting with mini-turbos, a dirt
// shortcut, boost pads and a finish you can cross first. Plain canvas JS,
// no libraries, no network: open index.html and race.

import { TRACKS, buildTrack, sampleAt, nearestOnTrack, inShortcut, buildDecorations } from './track.js';
import { KartAudio } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new KartAudio();

const RACERS = [
  { name: 'You', color: '#e23b3b', accent: '#ffd23f', helmet: '#fff3d6' },
  { name: 'Pico', color: '#2e9bc6', accent: '#ffffff', helmet: '#ffe08a' },
  { name: 'Mango', color: '#f59e0b', accent: '#7c2d12', helmet: '#fff7ed' },
  { name: 'Basil', color: '#22a35a', accent: '#fef08a', helmet: '#dcfce7' },
  { name: 'Violet', color: '#8b5cf6', accent: '#fbcfe8', helmet: '#ede9fe' },
  { name: 'Cocoa', color: '#92400e', accent: '#fde68a', helmet: '#fef3c7' },
  { name: 'Pepper', color: '#334155', accent: '#f87171', helmet: '#e2e8f0' },
  { name: 'Lime', color: '#84cc16', accent: '#14532d', helmet: '#ecfccb' },
];

const ITEMS = {
  chili: { label: 'Chili Boost', icon: '🌶', blurb: 'a hot burst of speed' },
  triple: { label: 'Triple Chili', icon: '🌶🌶', blurb: 'three boosts in a row' },
  shield: { label: 'Bubble Shield', icon: '🫧', blurb: 'blocks one spin' },
  soap: { label: 'Soap Slick', icon: '🧼', blurb: 'dropped behind you' },
  magnet: { label: 'Magnet', icon: '🧲', blurb: 'pulls you to the kart ahead' },
};

const LAPS = 3;
const keys = new Set();
let mouse = { x: 0, y: 0, down: false };

const game = {
  state: 'menu', // menu | countdown | racing | finished | paused
  trackDef: TRACKS[0],
  track: null,
  decor: [],
  karts: [],
  itemBoxes: [],
  slicks: [],
  particles: [],
  banners: [],
  time: 0,
  countdown: 0,
  countShown: 4,
  camera: { x: 0, y: 0, zoom: 1 },
  shake: 0,
  winner: null,
  shot: new URLSearchParams(location.search).get('shot'),
};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function angleWrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function fmtTime(s) {
  if (!isFinite(s)) return '--:--.-';
  const m = Math.floor(s / 60), sec = s - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, '0')}`;
}

// ---------------------------------------------------------------- setup

function makeKart(def, index, isPlayer) {
  return {
    def, index, isPlayer,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0, speed: 0,
    hint: 0, lateral: 0, progress: 0, lap: 1, lapStart: 0,
    bestLap: Infinity, lastLap: null, finished: false, finishTime: 0,
    position: index + 1,
    item: null, itemCount: 0, itemTimer: 0,
    boost: 0, shield: 0, spin: 0, magnet: 0,
    drifting: 0, driftCharge: 0, driftDir: 0,
    offroad: false, onPad: false,
    skill: isPlayer ? 1 : 0.90 + Math.random() * 0.085,
    lane: (Math.random() - 0.5) * 0.9,
    laneTimer: Math.random() * 4,
    aiItemTimer: 2 + Math.random() * 5,
    wheelSpin: 0, squash: 0,
  };
}

function gridSlot(track, slot) {
  // Two columns behind the start line, player at the back for a comeback.
  const row = Math.floor(slot / 2), col = slot % 2;
  const frac = 1 - (row * 64 + 40) / track.length;
  const p = sampleAt(track, frac);
  const lateral = (col === 0 ? -1 : 1) * track.width * 0.22;
  return {
    x: p.x + p.nx * lateral, y: p.y + p.ny * lateral,
    angle: Math.atan2(p.ty, p.tx), hint: Math.floor(frac * 900),
    progress: -(row * 64 + 40) - col * 3,
  };
}

function setupRace(trackDef) {
  game.trackDef = trackDef;
  game.track = buildTrack(trackDef);
  game.decor = buildDecorations(game.track);
  game.karts = RACERS.map((def, i) => makeKart(def, i, i === 0));
  // Grid order: rivals shuffled up front, player last (slot 7).
  const order = [1, 2, 3, 4, 5, 6, 7, 0];
  order.forEach((kartIdx, slot) => {
    const kart = game.karts[kartIdx];
    const g = gridSlot(game.track, slot);
    kart.x = g.x; kart.y = g.y; kart.angle = g.angle;
    kart.hint = g.hint; kart.progress = g.progress;
    kart.position = slot + 1;
  });
  game.itemBoxes = [];
  for (const frac of trackDef.itemRows) {
    for (const lat of [-0.3, 0, 0.3]) {
      const p = sampleAt(game.track, frac);
      game.itemBoxes.push({
        x: p.x + p.nx * lat * trackDef.width,
        y: p.y + p.ny * lat * trackDef.width,
        active: true, respawn: 0, phase: Math.random() * Math.PI * 2,
      });
    }
  }
  game.slicks = [];
  game.particles = [];
  game.banners = [];
  game.time = 0;
  game.winner = null;
  game.countdown = 3.6;
  game.countShown = 4;
  game.state = 'countdown';
  const player = game.karts[0];
  game.camera.x = player.x; game.camera.y = player.y; game.camera.zoom = 1.05;
}

function banner(text, sub = '', color = '#ffd23f') {
  game.banners.push({ text, sub, color, t: 0, life: 2.4 });
}

// ---------------------------------------------------------------- items

function rollItem(kart) {
  // Comeback weighting: the further back you are, the hotter the item.
  const back = (kart.position - 1) / 7; // 0 leading, 1 last
  const table = [
    ['soap', 0.30 - back * 0.18],
    ['shield', 0.26 - back * 0.10],
    ['chili', 0.30 + back * 0.05],
    ['magnet', 0.10 + back * 0.12],
    ['triple', 0.04 + back * 0.16],
  ];
  let roll = Math.random(), acc = 0;
  for (const [id, w] of table) { acc += w; if (roll <= acc) return id; }
  return 'chili';
}

function useItem(kart) {
  if (!kart.item || kart.spin > 0 || kart.finished) return;
  const id = kart.item;
  if (id === 'chili' || id === 'triple') {
    kart.boost = Math.max(kart.boost, 1.5);
    spawnFlames(kart, 16);
    if (kart.isPlayer) audio.boost();
  } else if (id === 'shield') {
    kart.shield = 9;
    if (kart.isPlayer) audio.shieldPop();
  } else if (id === 'soap') {
    game.slicks.push({
      x: kart.x - Math.cos(kart.angle) * 44,
      y: kart.y - Math.sin(kart.angle) * 44,
      owner: kart, life: 26, arm: 0.8,
    });
    if (kart.isPlayer) audio.pickup();
  } else if (id === 'magnet') {
    kart.magnet = 3.2;
    if (kart.isPlayer) audio.boost();
  }
  kart.itemCount--;
  if (kart.itemCount <= 0) kart.item = null;
}

function hitKart(kart, source) {
  if (kart.spin > 0 || kart.finished) return;
  if (kart.shield > 0) {
    kart.shield = 0;
    spawnSparkles(kart.x, kart.y, '#7dd3fc', 14);
    if (kart.isPlayer) { audio.shieldPop(); banner('Shield saved you!', '', '#7dd3fc'); }
    return;
  }
  kart.spin = 1.25; // exactly one full spin, then you are rolling again
  kart.boost = 0; kart.magnet = 0; kart.drifting = 0; kart.driftCharge = 0;
  spawnSparkles(kart.x, kart.y, '#fbbf24', 12);
  if (kart.isPlayer) { audio.spin(); game.shake = 7; }
  if (source && source.isPlayer) banner(`${kart.def.name} spun out!`, 'soap does that', '#a5f3fc');
}

// ---------------------------------------------------------------- particles

function spawnFlames(kart, n) {
  for (let i = 0; i < n; i++) {
    game.particles.push({
      x: kart.x - Math.cos(kart.angle) * 40, y: kart.y - Math.sin(kart.angle) * 40,
      vx: -Math.cos(kart.angle) * (120 + Math.random() * 140) + (Math.random() - 0.5) * 60,
      vy: -Math.sin(kart.angle) * (120 + Math.random() * 140) + (Math.random() - 0.5) * 60,
      life: 0.4 + Math.random() * 0.35, t: 0, size: 9 + Math.random() * 11,
      color: ['#f97316', '#fbbf24', '#ef4444'][i % 3], kind: 'flame',
    });
  }
}

function spawnSparkles(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 150;
    game.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0.5 + Math.random() * 0.4, t: 0, size: 3 + Math.random() * 4,
      color, kind: 'spark',
    });
  }
}

function spawnConfetti(x, y, n) {
  const colors = ['#e23b3b', '#ffd23f', '#2e9bc6', '#22a35a', '#8b5cf6', '#f59e0b'];
  for (let i = 0; i < n; i++) {
    game.particles.push({
      x: x + (Math.random() - 0.5) * 500, y: y + (Math.random() - 0.5) * 200,
      vx: (Math.random() - 0.5) * 90, vy: 40 + Math.random() * 110,
      life: 2.2 + Math.random() * 1.4, t: 0, size: 4 + Math.random() * 5,
      color: colors[i % colors.length], kind: 'confetti', rot: Math.random() * 6,
    });
  }
}

// ---------------------------------------------------------------- driving

function updateKart(kart, dt, input) {
  const track = game.track;
  kart.boost = Math.max(0, kart.boost - dt);
  kart.shield = Math.max(0, kart.shield - dt);
  kart.magnet = Math.max(0, kart.magnet - dt);
  kart.squash = Math.max(0, kart.squash - dt * 4);

  const near = nearestOnTrack(track, kart.x, kart.y, kart.hint);
  kart.hint = near.index;
  kart.lateral = near.lateral;
  const onAsphalt = Math.abs(near.lateral) <= track.width / 2;
  const shortcut = !onAsphalt && inShortcut(track, kart.x, kart.y);
  kart.offroad = !onAsphalt && !shortcut;

  // Progress along the lap, unwrapped so laps and positions just add up.
  const lapDist = near.point.dist;
  const prevLapDist = ((kart.progress % track.length) + track.length) % track.length;
  let delta = lapDist - prevLapDist;
  if (delta < -track.length / 2) delta += track.length;
  if (delta > track.length / 2) delta -= track.length;
  if (game.state === 'racing' || game.state === 'finished') {
    // Cap the step by real movement so a hairpin's far leg can never
    // teleport a kart's lap progress forward.
    const maxStep = (kart.speed + 90) * dt + 4;
    kart.progress += clamp(delta, -maxStep, maxStep);
  }

  const lapNow = clamp(Math.floor(kart.progress / track.length) + 1, 1, LAPS + 1);
  if (lapNow > kart.lap && !kart.finished) {
    const lapTime = game.time - kart.lapStart;
    kart.lastLap = lapTime;
    kart.bestLap = Math.min(kart.bestLap, lapTime);
    kart.lapStart = game.time;
    kart.lap = lapNow;
    if (kart.lap > LAPS) {
      kart.finished = true;
      kart.finishTime = game.time;
      if (!game.winner) game.winner = kart;
      if (kart.isPlayer) {
        game.state = 'finished';
        audio.fanfare();
        spawnConfetti(kart.x, kart.y, 130);
      }
    } else if (kart.isPlayer) {
      audio.lap();
      banner(kart.lap === LAPS ? 'FINAL LAP!' : `LAP ${kart.lap} / ${LAPS}`,
        `last lap ${fmtTime(lapTime)} · best ${fmtTime(kart.bestLap)}`);
    }
  }

  // Boost pads.
  kart.onPad = false;
  if (onAsphalt) {
    const frac = lapDist / track.length;
    for (const pad of track.def.boostPads) {
      let d = Math.abs(frac - pad); d = Math.min(d, 1 - d);
      if (d * track.length < 46 && Math.abs(near.lateral) < track.width * 0.34) {
        kart.onPad = true;
        if (kart.boost < 0.85) { kart.boost = 0.85; spawnFlames(kart, 10); if (kart.isPlayer) audio.boost(); }
      }
    }
  }

  const spinning = kart.spin > 0;
  if (spinning) {
    kart.spin -= dt;
    kart.angle += dt * Math.PI * 2 / 1.25;
    kart.vx *= Math.pow(0.12, dt); kart.vy *= Math.pow(0.12, dt);
  } else {
    const steer = clamp(input.steer, -1, 1);
    const speedNow = Math.hypot(kart.vx, kart.vy);
    const forward = Math.cos(kart.angle) * kart.vx + Math.sin(kart.angle) * kart.vy;

    // Drift: hold the drift key while steering at speed. Charge builds,
    // release pays out a mini-turbo (longer hold, bigger tier).
    const wantDrift = input.drift && Math.abs(steer) > 0.25 && forward > 190;
    if (wantDrift && kart.drifting === 0) { kart.drifting = 1; kart.driftDir = Math.sign(steer); kart.driftCharge = 0; }
    if (kart.drifting) {
      if (!input.drift || forward < 120) {
        if (kart.driftCharge > 1.15) { kart.boost = Math.max(kart.boost, 1.25); spawnFlames(kart, 20); if (kart.isPlayer) audio.boost(); }
        else if (kart.driftCharge > 0.45) { kart.boost = Math.max(kart.boost, 0.7); spawnFlames(kart, 12); if (kart.isPlayer) audio.boost(); }
        kart.drifting = 0; kart.driftCharge = 0;
      } else {
        kart.driftCharge += dt;
        if (Math.random() < 0.75) {
          game.particles.push({
            x: kart.x - Math.cos(kart.angle) * 22, y: kart.y - Math.sin(kart.angle) * 22,
            vx: (Math.random() - 0.5) * 70, vy: (Math.random() - 0.5) * 70,
            life: 0.3, t: 0, size: 3.5,
            color: kart.driftCharge > 1.15 ? '#f472b6' : kart.driftCharge > 0.45 ? '#38bdf8' : '#e2e8f0',
            kind: 'spark',
          });
        }
      }
    }

    const turnRate = (kart.drifting ? 2.55 : 2.05) * clamp(Math.abs(forward) / 210, 0, 1) * (forward < 0 ? -1 : 1);
    kart.angle += steer * turnRate * dt * (kart.drifting ? 1 : 1);

    let topSpeed = 372 * (kart.isPlayer ? 1 : kart.skill);
    if (kart.offroad) topSpeed *= 0.42;
    else if (shortcut) topSpeed *= 0.78;
    if (kart.boost > 0) topSpeed = 560;
    if (kart.magnet > 0) topSpeed = Math.max(topSpeed, 505);

    const accel = kart.boost > 0 ? 520 : 330;
    if (input.throttle > 0) {
      kart.vx += Math.cos(kart.angle) * accel * input.throttle * dt;
      kart.vy += Math.sin(kart.angle) * accel * input.throttle * dt;
    }
    if (input.brake > 0) {
      if (forward > 24) {
        kart.vx -= Math.cos(kart.angle) * 520 * dt;
        kart.vy -= Math.sin(kart.angle) * 520 * dt;
      } else {
        kart.vx -= Math.cos(kart.angle) * 190 * dt;
        kart.vy -= Math.sin(kart.angle) * 190 * dt;
      }
    }

    // Grip: velocity snaps toward the kart's nose; drifting loosens it.
    const grip = kart.drifting ? 2.6 : 7.5;
    const fwdSpeed = Math.cos(kart.angle) * kart.vx + Math.sin(kart.angle) * kart.vy;
    const latX = kart.vx - Math.cos(kart.angle) * fwdSpeed;
    const latY = kart.vy - Math.sin(kart.angle) * fwdSpeed;
    const latKeep = Math.exp(-grip * dt);
    kart.vx = Math.cos(kart.angle) * fwdSpeed + latX * latKeep;
    kart.vy = Math.sin(kart.angle) * fwdSpeed + latY * latKeep;

    // Rolling drag toward top speed (soft cap so boosts feel like boosts).
    const sp = Math.hypot(kart.vx, kart.vy);
    if (sp > topSpeed) {
      const over = sp - topSpeed;
      const cut = Math.min(over, over * 2.4 * dt + 26 * dt);
      kart.vx *= (sp - cut) / sp; kart.vy *= (sp - cut) / sp;
    }
    if (input.throttle === 0 && input.brake === 0) {
      kart.vx *= Math.pow(0.55, dt); kart.vy *= Math.pow(0.55, dt);
    }
    if (kart.offroad && Math.random() < 0.5) {
      game.particles.push({
        x: kart.x, y: kart.y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
        life: 0.45, t: 0, size: 5, color: '#a3b86b', kind: 'dust',
      });
    }
    if (kart.boost > 0 && Math.random() < 0.85) spawnFlames(kart, 2);
  }

  // Magnet: tug toward the nearest kart ahead.
  if (kart.magnet > 0) {
    let target = null, best = Infinity;
    for (const other of game.karts) {
      if (other === kart) continue;
      const gap = other.progress - kart.progress;
      if (gap > 0 && gap < best) { best = gap; target = other; }
    }
    if (target) {
      const dx = target.x - kart.x, dy = target.y - kart.y;
      const m = Math.hypot(dx, dy) || 1;
      kart.vx += (dx / m) * 300 * dt;
      kart.vy += (dy / m) * 300 * dt;
      if (Math.random() < 0.6) spawnSparkles(kart.x, kart.y, '#f87171', 1);
    }
  }

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = Math.hypot(kart.vx, kart.vy);
  kart.wheelSpin += kart.speed * dt * 0.09;

  // Item boxes.
  for (const box of game.itemBoxes) {
    if (!box.active) continue;
    if (Math.hypot(box.x - kart.x, box.y - kart.y) < 42) {
      box.active = false; box.respawn = 6;
      if (!kart.item) {
        kart.item = rollItem(kart);
        kart.itemCount = kart.item === 'triple' ? 3 : 1;
        kart.itemTimer = 0.9; // roulette pause before it can be fired
        if (kart.isPlayer) audio.pickup();
        spawnSparkles(kart.x, kart.y, '#ffd23f', 10);
      }
    }
  }
  kart.itemTimer = Math.max(0, kart.itemTimer - dt);

  // Soap slicks.
  for (const slick of game.slicks) {
    if (slick.arm > 0 || slick.owner === kart) continue;
    if (Math.hypot(slick.x - kart.x, slick.y - kart.y) < 34) {
      slick.life = 0;
      hitKart(kart, slick.owner);
    }
  }
}

function aiInput(kart, dt) {
  const track = game.track;
  kart.laneTimer -= dt;
  if (kart.laneTimer <= 0) {
    kart.laneTimer = 2.5 + Math.random() * 3.5;
    kart.lane = (Math.random() - 0.5) * 1.05;
  }
  const lookAhead = 130 + kart.speed * 0.55;
  const targetIdx = (kart.hint + Math.floor(lookAhead / (track.length / 900))) % 900;
  const p = track.samples[targetIdx];
  // Racing line: swing wide before a bend, clip the inside through it.
  const racingLane = clamp(-Math.sign(p.tx * track.samples[(targetIdx + 30) % 900].ty -
    p.ty * track.samples[(targetIdx + 30) % 900].tx) * 0.45, -0.5, 0.5);
  const lane = clamp(kart.lane * 0.55 + racingLane, -0.72, 0.72);
  const tx = p.x + p.nx * lane * track.width * 0.5;
  const ty = p.y + p.ny * lane * track.width * 0.5;
  const desired = Math.atan2(ty - kart.y, tx - kart.x);
  const diff = angleWrap(desired - kart.angle);
  const steer = clamp(diff * 2.4, -1, 1);

  // Brake for sharp bends ahead, unless boosting.
  const curveAhead = Math.max(p.curve, track.samples[(targetIdx + 22) % 900].curve);
  let throttle = 1, brake = 0;
  if (curveAhead > 0.62 && kart.speed > 300 && kart.boost <= 0) { throttle = 0.25; brake = 0.7; }
  else if (curveAhead > 0.42 && kart.speed > 345 && kart.boost <= 0) throttle = 0.55;

  // Mild rubber-banding keeps the pack honest but beatable.
  const player = game.karts[0];
  const gap = kart.progress - player.progress;
  if (gap > 900) throttle *= 0.94;
  if (gap < -900) throttle = Math.min(1, throttle * 1.05);

  // Use items with a little theatre delay.
  kart.aiItemTimer -= dt;
  if (kart.item && kart.itemTimer <= 0 && kart.aiItemTimer <= 0) {
    useItem(kart);
    kart.aiItemTimer = 2.5 + Math.random() * 5;
  }
  return { steer, throttle, brake, drift: Math.abs(diff) > 0.55 && kart.speed > 280 };
}

function playerInput() {
  const left = keys.has('arrowleft') || keys.has('a');
  const right = keys.has('arrowright') || keys.has('d');
  const up = keys.has('arrowup') || keys.has('w');
  const down = keys.has('arrowdown') || keys.has('s');
  return {
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
    drift: keys.has('shift') || keys.has(' '),
  };
}

function collideKarts() {
  for (let i = 0; i < game.karts.length; i++) {
    for (let j = i + 1; j < game.karts.length; j++) {
      const a = game.karts[i], b = game.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0 && d < 52) {
        const push = (52 - d) / 2, nx = dx / d, ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          a.vx += nx * rel * 0.55; a.vy += ny * rel * 0.55;
          b.vx -= nx * rel * 0.55; b.vy -= ny * rel * 0.55;
          a.squash = 1; b.squash = 1;
          if ((a.isPlayer || b.isPlayer) && rel < -70) { audio.bump(); game.shake = Math.max(game.shake, 3); }
        }
      }
    }
  }
}

function updatePositions() {
  const sorted = [...game.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  return sorted;
}

// ---------------------------------------------------------------- drawing

function worldToScreen(x, y) {
  const cam = game.camera;
  return [(x - cam.x) * cam.zoom + W / 2, (y - cam.y) * cam.zoom + H / 2];
}

function drawTrack() {
  const track = game.track, pal = track.def.palette, cam = game.camera;
  // Grass with mowing stripes.
  ctx.fillStyle = pal.grass;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  const viewR = 950 / cam.zoom;
  ctx.fillStyle = pal.grassDark;
  const stripe = 190;
  const x0 = Math.floor((cam.x - viewR) / stripe) * stripe;
  for (let x = x0; x < cam.x + viewR; x += stripe * 2) {
    ctx.fillRect(x, cam.y - viewR, stripe, viewR * 2);
  }
  // Shortcut dirt corridor.
  const sc = track.def.shortcut;
  ctx.strokeStyle = pal.dirt;
  ctx.lineWidth = sc.r * 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sc.x1, sc.y1); ctx.lineTo(sc.x2, sc.y2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 5; ctx.setLineDash([26, 30]);
  ctx.beginPath(); ctx.moveTo(sc.x1, sc.y1); ctx.lineTo(sc.x2, sc.y2); ctx.stroke();
  ctx.setLineDash([]);

  const s = track.samples;
  const ribbon = (width, style) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(s[0].x, s[0].y);
    for (let i = 1; i < s.length; i++) ctx.lineTo(s[i].x, s[i].y);
    ctx.closePath();
    ctx.stroke();
  };
  ribbon(track.width + 34, pal.sand);
  // Kerbs: alternating segments just outside the asphalt.
  for (let i = 0; i < s.length; i += 6) {
    const a = s[i], b = s[(i + 6) % s.length];
    ctx.strokeStyle = (i / 6) % 2 ? pal.kerbA : pal.kerbB;
    ctx.lineWidth = track.width + 16;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ribbon(track.width, pal.asphalt);
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 5;
  ctx.setLineDash([34, 44]);
  ctx.beginPath();
  ctx.moveTo(s[0].x, s[0].y);
  for (let i = 1; i < s.length; i++) ctx.lineTo(s[i].x, s[i].y);
  ctx.closePath(); ctx.stroke();
  ctx.setLineDash([]);

  drawStartLine(track);
  drawBoostPads(track);
  drawDecorations();
  ctx.restore();
}

function drawStartLine(track) {
  const p = track.samples[0];
  const half = track.width / 2, cell = track.width / 8;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.ty, p.tx));
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#111827' : '#f8fafc';
      ctx.fillRect(r * cell * 0.7 - cell * 0.7, -half + c * cell, cell * 0.7, cell);
    }
  }
  // Gantry posts and banner.
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(-8, -half - 66, 16, 66);
  ctx.fillRect(-8, half, 16, 66);
  ctx.fillStyle = '#e23b3b';
  ctx.fillRect(-14, -half - 78, 28, track.width + 156);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillText('★ CHILI COAST KART CLUB ★', 0, 2);
  ctx.restore();
  ctx.restore();
}

function drawBoostPads(track) {
  const t = performance.now() / 1000;
  for (const frac of track.def.boostPads) {
    const p = sampleAt(track, frac);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.ty, p.tx));
    const w = track.width * 0.62, glow = 0.65 + Math.sin(t * 6) * 0.25;
    ctx.fillStyle = `rgba(249,115,22,${glow})`;
    ctx.beginPath();
    ctx.roundRect(-52, -w / 2, 104, w, 16);
    ctx.fill();
    ctx.fillStyle = '#fff7ed';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 32 - 12, -w * 0.3);
      ctx.lineTo(i * 32 + 16, 0);
      ctx.lineTo(i * 32 - 12, w * 0.3);
      ctx.lineTo(i * 32 - 2, 0);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

function drawDecorations() {
  const pal = game.track.def.palette, cam = game.camera;
  const viewR = 1000 / cam.zoom;
  for (const d of game.decor) {
    if (Math.abs(d.x - cam.x) > viewR || Math.abs(d.y - cam.y) > viewR) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.scale(d.size, d.size);
    // Soft shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(7, 9, 30, 13, 0, 0, Math.PI * 2); ctx.fill();
    if (d.kind === 'tree') {
      ctx.fillStyle = pal.trunk;
      ctx.fillRect(-4, -4, 8, 16);
      ctx.fillStyle = pal.tree;
      ctx.beginPath(); ctx.arc(0, -12, 30, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.treeTop;
      ctx.beginPath(); ctx.arc(-9, -22, 20, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(11, -18, 16, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(-13, -27, 6, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'tyres') {
      const cols = ['#e23b3b', '#f8fafc', '#2e9bc6', '#f8fafc'];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = cols[i];
        ctx.beginPath(); ctx.arc(0, -i * 11, 19 - i * 1.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1f2937';
        ctx.beginPath(); ctx.arc(0, -i * 11, 8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (d.kind === 'flag') {
      ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(0, -52); ctx.stroke();
      const cols = ['#e23b3b', '#ffd23f', '#2e9bc6', '#22a35a'];
      ctx.fillStyle = cols[Math.floor(d.tone * 4) % 4];
      const wave = Math.sin(performance.now() / 240 + d.x) * 4;
      ctx.beginPath();
      ctx.moveTo(0, -52); ctx.lineTo(38, -44 + wave); ctx.lineTo(0, -34);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = '#9ca3af';
      ctx.beginPath();
      ctx.moveTo(-24, 10); ctx.lineTo(-10, -16); ctx.lineTo(14, -20); ctx.lineTo(26, 8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c4ccd6';
      ctx.beginPath();
      ctx.moveTo(-10, -16); ctx.lineTo(14, -20); ctx.lineTo(6, 2); ctx.lineTo(-14, 0);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

function drawItemBoxes() {
  const t = performance.now() / 1000;
  for (const box of game.itemBoxes) {
    if (!box.active) continue;
    const [sx, sy] = worldToScreen(box.x, box.y);
    if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
    const bob = Math.sin(t * 3.4 + box.phase) * 5;
    const z = game.camera.zoom;
    ctx.save();
    ctx.translate(sx, sy + bob * z);
    ctx.scale(z, z);
    ctx.rotate(Math.sin(t * 2 + box.phase) * 0.16);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(0, 24 - bob, 22, 8, 0, 0, Math.PI * 2); ctx.fill();
    const grad = ctx.createLinearGradient(-20, -20, 20, 20);
    grad.addColorStop(0, '#fef08a'); grad.addColorStop(0.5, '#f59e0b'); grad.addColorStop(1, '#ea580c');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(-21, -21, 42, 42, 9); ctx.fill();
    ctx.strokeStyle = '#fff7ed'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
    ctx.restore();
  }
}

function drawSlicks() {
  for (const slick of game.slicks) {
    const [sx, sy] = worldToScreen(slick.x, slick.y);
    const z = game.camera.zoom;
    ctx.save();
    ctx.translate(sx, sy); ctx.scale(z, z);
    ctx.fillStyle = 'rgba(186,230,253,0.75)';
    ctx.beginPath(); ctx.ellipse(0, 0, 30, 20, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [bx, by, r] of [[-12, -5, 6], [4, 4, 8], [15, -7, 5], [-3, -11, 4]]) {
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.font = '20px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🧼', 0, 1);
    ctx.restore();
  }
}

function drawKart(kart) {
  const [sx, sy] = worldToScreen(kart.x, kart.y);
  if (sx < -90 || sx > W + 90 || sy < -90 || sy > H + 90) return;
  const z = game.camera.zoom;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(z, z);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(4, 10, 34, 17, kart.angle, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(kart.angle);
  const squash = 1 - kart.squash * 0.12;
  ctx.scale(2 - squash > 1.12 ? 1.12 : 1 / squash, squash);
  const driftTilt = kart.drifting ? kart.driftDir * 0.22 : 0;
  ctx.rotate(driftTilt);
  // Wheels.
  ctx.fillStyle = '#111827';
  for (const [wx, wy] of [[17, -19], [17, 19], [-18, -20], [-18, 20]]) {
    ctx.save(); ctx.translate(wx, wy);
    ctx.beginPath(); ctx.roundRect(-9, -6, 18, 12, 4); ctx.fill();
    ctx.strokeStyle = '#4b5563'; ctx.lineWidth = 2;
    const a = kart.wheelSpin;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 4);
    ctx.lineTo(-Math.cos(a) * 6, -Math.sin(a) * 4);
    ctx.stroke();
    ctx.restore();
  }
  // Body: nose, cockpit tub, rear wing.
  ctx.fillStyle = kart.def.color;
  ctx.beginPath();
  ctx.moveTo(34, 0); ctx.quadraticCurveTo(30, -15, 10, -16);
  ctx.lineTo(-16, -17); ctx.quadraticCurveTo(-30, -16, -30, 0);
  ctx.quadraticCurveTo(-30, 16, -16, 17);
  ctx.lineTo(10, 16); ctx.quadraticCurveTo(30, 15, 34, 0);
  ctx.fill();
  ctx.fillStyle = kart.def.accent;
  ctx.beginPath();
  ctx.moveTo(34, 0); ctx.quadraticCurveTo(28, -8, 14, -9);
  ctx.lineTo(14, 9); ctx.quadraticCurveTo(28, 8, 34, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(17,24,39,0.85)';
  ctx.beginPath(); ctx.ellipse(-4, 0, 15, 11, 0, 0, Math.PI * 2); ctx.fill();
  // Driver: suit shoulders + helmet with visor stripe.
  ctx.fillStyle = kart.def.accent;
  ctx.beginPath(); ctx.ellipse(-8, 0, 9, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.def.helmet;
  ctx.beginPath(); ctx.arc(-2, 0, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.def.color;
  ctx.beginPath(); ctx.arc(-2, 0, 10.5, -0.7, 0.7); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1f2937';
  ctx.beginPath(); ctx.ellipse(4, 0, 5, 7.5, 0, 0, Math.PI * 2); ctx.fill();
  // Rear wing with number.
  ctx.fillStyle = kart.def.color;
  ctx.beginPath(); ctx.roundRect(-38, -20, 10, 40, 3); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.save(); ctx.translate(-33, 0); ctx.rotate(Math.PI / 2);
  ctx.fillText(String(kart.index + 1), 0, 1);
  ctx.restore();
  // Exhausts.
  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(-34, -9, 6, 5); ctx.fillRect(-34, 4, 6, 5);
  ctx.restore();

  // Name tag + position marker (screen space, unrotated).
  ctx.save();
  ctx.translate(sx, sy - 46 * z);
  ctx.font = `bold ${kart.isPlayer ? 15 : 13}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = kart.isPlayer ? '▼ YOU' : kart.def.name;
  const w = ctx.measureText(label).width + 14;
  ctx.fillStyle = kart.isPlayer ? 'rgba(226,59,59,0.92)' : 'rgba(17,24,39,0.62)';
  ctx.beginPath(); ctx.roundRect(-w / 2, -11, w, 22, 11); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 0, 1);
  ctx.restore();

  if (kart.shield > 0) {
    ctx.save();
    ctx.translate(sx, sy);
    const r = 52 * z + Math.sin(performance.now() / 160) * 3;
    const grad = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r);
    grad.addColorStop(0, 'rgba(125,211,252,0.05)');
    grad.addColorStop(0.85, 'rgba(125,211,252,0.28)');
    grad.addColorStop(1, 'rgba(186,230,253,0.75)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(224,242,254,0.9)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.45, r * 0.22, r * 0.11, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (kart.spin > 0) {
    ctx.save();
    ctx.translate(sx, sy - 64 * z);
    ctx.font = '22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('💫', 0, 0);
    ctx.restore();
  }
}

function drawParticles() {
  for (const p of game.particles) {
    const [sx, sy] = worldToScreen(p.x, p.y);
    const alpha = 1 - p.t / p.life;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.fillStyle = p.color;
    if (p.kind === 'confetti') {
      ctx.translate(sx, sy);
      ctx.rotate((p.rot || 0) + p.t * 5);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    } else {
      ctx.beginPath();
      ctx.arc(sx, sy, p.size * game.camera.zoom * (p.kind === 'flame' ? alpha : 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- HUD

function panel(x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(13,22,34,0.72)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1.5; ctx.stroke();
}

function drawMinimap() {
  const track = game.track;
  const x = W - 232, y = H - 196, w = 208, h = 172;
  panel(x, y, w, h);
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of track.samples) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const scale = Math.min((w - 28) / (maxX - minX), (h - 28) / (maxY - minY));
  const ox = x + w / 2 - (minX + maxX) / 2 * scale;
  const oy = y + h / 2 - (minY + maxY) / 2 * scale;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  track.samples.forEach((p, i) => {
    const px = ox + p.x * scale, py = oy + p.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath(); ctx.stroke();
  // Start tick.
  const s0 = track.samples[0];
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(ox + s0.x * scale - 4, oy + s0.y * scale - 4, 8, 8);
  for (const kart of game.karts) {
    ctx.fillStyle = kart.def.color;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = kart.isPlayer ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.arc(ox + kart.x * scale, oy + kart.y * scale, kart.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

function drawHUD(sorted) {
  const player = game.karts[0];
  // Position + lap, top left.
  panel(18, 16, 196, 104);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 52px system-ui, sans-serif';
  const suffix = ['st', 'nd', 'rd'][player.position - 1] || 'th';
  ctx.fillText(`${player.position}${suffix}`, 34, 70);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText(`LAP ${clamp(player.lap, 1, LAPS)} / ${LAPS}`, 36, 100);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText(`of 8 karts`, 150, 70);

  // Times, top centre.
  panel(W / 2 - 150, 16, 300, 62);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 27px ui-monospace, monospace';
  ctx.fillText(fmtTime(game.time), W / 2, 48);
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText(`best lap ${fmtTime(player.bestLap)} · ${game.trackDef.name}`, W / 2, 69);

  // Standings, right.
  panel(W - 196, 16, 178, 8 * 27 + 34);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('STANDINGS', W - 178, 40);
  sorted.forEach((kart, i) => {
    const y = 66 + i * 27;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(226,59,59,0.35)';
      ctx.beginPath(); ctx.roundRect(W - 188, y - 17, 162, 24, 7); ctx.fill();
    }
    ctx.fillStyle = kart.def.color;
    ctx.beginPath(); ctx.arc(W - 168, y - 5, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `${kart.isPlayer ? 'bold' : ''} 16px system-ui, sans-serif`;
    ctx.fillText(`${i + 1}. ${kart.def.name}`, W - 152, y);
    ctx.textAlign = 'right';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(kart.finished ? '🏁' : `L${clamp(kart.lap, 1, LAPS)}`, W - 34, y);
    ctx.textAlign = 'left';
  });

  // Item slot, bottom left.
  panel(18, H - 128, 196, 110);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('ITEM  [E / click]', 34, H - 102);
  if (player.item) {
    const item = ITEMS[player.item];
    ctx.font = '44px system-ui, sans-serif';
    ctx.fillText(item.icon, 34, H - 52);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(item.label + (player.itemCount > 1 ? ` ×${player.itemCount}` : ''), 34, H - 28);
    if (player.itemTimer > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('rolling…', 150, H - 102);
    }
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('grab a ? box!', 34, H - 58);
    ctx.font = '30px system-ui, sans-serif';
    ctx.fillText('📦', 34, H - 26);
  }

  // Speed + drift meter, bottom centre-right.
  const kmh = Math.round(player.speed * 0.36);
  panel(W / 2 - 110, H - 86, 220, 68);
  ctx.textAlign = 'center';
  ctx.fillStyle = player.boost > 0 ? '#fb923c' : '#ffffff';
  ctx.font = '900 36px system-ui, sans-serif';
  ctx.fillText(`${kmh}`, W / 2 - 26, H - 40);
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('km/h', W / 2 + 42, H - 40);
  if (player.drifting || player.driftCharge > 0) {
    const frac = clamp(player.driftCharge / 1.15, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.roundRect(W / 2 - 88, H - 32, 176, 9, 5); ctx.fill();
    ctx.fillStyle = player.driftCharge > 1.15 ? '#f472b6' : player.driftCharge > 0.45 ? '#38bdf8' : '#e2e8f0';
    ctx.beginPath(); ctx.roundRect(W / 2 - 88, H - 32, 176 * frac, 9, 5); ctx.fill();
  } else {
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText(player.offroad ? 'off-road! back to asphalt' : 'Shift + steer = drift turbo', W / 2, H - 26);
  }
  ctx.textAlign = 'left';

  drawMinimap();

  // Banners.
  for (const b of game.banners) {
    const a = clamp(1 - Math.max(0, b.t - (b.life - 0.5)) / 0.5, 0, 1) * clamp(b.t / 0.18, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.font = '900 58px system-ui, sans-serif';
    ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(13,22,34,0.85)';
    ctx.strokeText(b.text, W / 2, 196);
    ctx.fillStyle = b.color;
    ctx.fillText(b.text, W / 2, 196);
    if (b.sub) {
      ctx.font = 'bold 21px system-ui, sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeText(b.sub, W / 2, 230);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(b.sub, W / 2, 230);
    }
    ctx.restore();
  }
}

function drawCountdown() {
  const n = Math.ceil(game.countdown - 0.6);
  ctx.textAlign = 'center';
  if (game.countdown > 0.6) {
    // Start lights.
    panel(W / 2 - 130, 120, 260, 86, 20);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = n <= 3 - i ? '#e23b3b' : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(W / 2 - 70 + i * 70, 163, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(W / 2 - 78 + i * 70, 154, 8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.font = '900 92px system-ui, sans-serif';
    ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(13,22,34,0.85)';
    ctx.strokeText(String(clamp(n, 1, 3)), W / 2, 330);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(clamp(n, 1, 3)), W / 2, 330);
  } else {
    ctx.font = '900 110px system-ui, sans-serif';
    ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(13,22,34,0.85)';
    ctx.strokeText('GO!', W / 2, 330);
    ctx.fillStyle = '#4ade80';
    ctx.fillText('GO!', W / 2, 330);
  }
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(13,22,34,0.8)';
  const hint = 'W / ↑ to drive · A D steer · Shift drift · E use item';
  ctx.strokeText(hint, W / 2, H - 150);
  ctx.fillText(hint, W / 2, H - 150);
}

function drawMenu() {
  // Sunset backdrop with a stylised track silhouette.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1d3a52'); grad.addColorStop(0.55, '#c2410c'); grad.addColorStop(1, '#f59e0b');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath(); ctx.arc(W / 2, 470, 120, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, 560);
  ctx.quadraticCurveTo(320, 500, 640, 552);
  ctx.quadraticCurveTo(960, 604, W, 540);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  // Checkered strip.
  for (let r = 0; r < 2; r++) for (let c = 0; c < 64; c++) {
    ctx.fillStyle = (r + c) % 2 ? '#111827' : '#f8fafc';
    ctx.fillRect(c * 20, H - 44 + r * 22, 20, 22);
  }
  ctx.textAlign = 'center';
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(13,22,34,0.9)';
  ctx.strokeText('CHILI COAST', W / 2, 128);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('CHILI COAST', W / 2, 128);
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.strokeText('KART CLUB 🌶', W / 2, 192);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('KART CLUB 🌶', W / 2, 192);
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillStyle = '#fff7ed';
  ctx.fillText('8 karts · 3 laps · item boxes · drift turbos · one dirt shortcut', W / 2, 232);

  TRACKS.forEach((def, i) => {
    const x = W / 2 - 430 + i * 440, y = 268, w = 420, h = 168;
    const hover = mouse.x > x && mouse.x < x + w && mouse.y > y && mouse.y < y + h;
    panel(x, y, w, h, 18);
    if (hover) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.stroke(); }
    ctx.fillStyle = '#ffd23f';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText(def.name, x + w / 2, y + 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = '16px system-ui, sans-serif';
    wrapText(def.blurb, x + w / 2, y + 86, w - 48, 22);
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText(`▶  RACE  (press ${i + 1})`, x + w / 2, y + h - 24);
  });

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('W A S D / arrows drive · Shift drift · E or click uses item · P pause · M mute', W / 2, 486);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('You start last. Items favour the back of the pack — comebacks are the whole point.', W / 2, 514);
}

function wrapText(text, cx, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, cx, yy); yy += lineH; line = word;
    } else line = test;
  }
  if (line) ctx.fillText(line, cx, yy);
}

function drawResults(sorted) {
  ctx.fillStyle = 'rgba(13,22,34,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 270, 92, 540, 500, 22);
  const player = game.karts[0];
  ctx.textAlign = 'center';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillStyle = player.position === 1 ? '#ffd23f' : '#ffffff';
  const suffix = ['st', 'nd', 'rd'][player.position - 1] || 'th';
  ctx.fillText(player.position === 1 ? '🏆 YOU WIN!' : `FINISHED ${player.position}${suffix}`, W / 2, 162);
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(`${game.trackDef.name} · your time ${fmtTime(player.finishTime)} · best lap ${fmtTime(player.bestLap)}`, W / 2, 194);
  sorted.forEach((kart, i) => {
    const y = 240 + i * 40;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(226,59,59,0.4)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 240, y - 26, 480, 36, 9); ctx.fill();
    }
    ctx.fillStyle = kart.def.color;
    ctx.beginPath(); ctx.arc(W / 2 - 205, y - 8, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `${kart.isPlayer ? 'bold' : ''} 22px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}.  ${kart.def.name}`, W / 2 - 180, y);
    ctx.textAlign = 'right';
    ctx.font = '18px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(kart.finished ? fmtTime(kart.finishTime) : 'racing…', W / 2 + 225, y);
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText('Press R to race again · Esc for track select', W / 2, 566);
}

// ---------------------------------------------------------------- loop

function update(dt) {
  const player = game.karts[0];
  if (game.state === 'countdown') {
    game.countdown -= dt;
    const shown = Math.ceil(game.countdown - 0.6);
    if (shown !== game.countShown && shown >= 1 && shown <= 3) {
      game.countShown = shown;
      audio.countBeep(false);
    }
    if (game.countdown <= 0.6 && game.countShown !== 0) {
      game.countShown = 0;
      audio.countBeep(true);
      banner('GO!', 'three laps — bring it home', '#4ade80');
    }
    if (game.countdown <= 0) game.state = 'racing';
    // Karts rev on the grid.
    for (const kart of game.karts) kart.wheelSpin += dt * 2;
  } else if (game.state === 'racing' || game.state === 'finished') {
    game.time += dt;
    for (const kart of game.karts) {
      const input = kart.finished
        ? aiInput(kart, dt)
        : kart.isPlayer ? playerInput() : aiInput(kart, dt);
      updateKart(kart, dt, input);
    }
    collideKarts();
    for (const box of game.itemBoxes) {
      if (!box.active) { box.respawn -= dt; if (box.respawn <= 0) box.active = true; }
    }
    for (const slick of game.slicks) { slick.life -= dt; slick.arm = Math.max(0, slick.arm - dt); }
    game.slicks = game.slicks.filter(s => s.life > 0);
    audio.updateMusic(dt, true);
  }

  for (const p of game.particles) {
    p.t += dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'dust' || p.kind === 'flame') { p.vx *= 0.94; p.vy *= 0.94; }
  }
  game.particles = game.particles.filter(p => p.t < p.life);
  for (const b of game.banners) b.t += dt;
  game.banners = game.banners.filter(b => b.t < b.life);

  // Camera follows the player, leaning into speed.
  if (player && game.state !== 'menu') {
    const look = clamp(player.speed * 0.32, 0, 130);
    const tx = player.x + Math.cos(player.angle) * look;
    const ty = player.y + Math.sin(player.angle) * look;
    const k = 1 - Math.exp(-4.2 * dt);
    game.camera.x = lerp(game.camera.x, tx, k);
    game.camera.y = lerp(game.camera.y, ty, k);
    const targetZoom = player.boost > 0 ? 0.92 : 1.04;
    game.camera.zoom = lerp(game.camera.zoom, targetZoom, 1 - Math.exp(-2.2 * dt));
  }
  game.shake = Math.max(0, game.shake - dt * 26);
  if (player) {
    audio.setEngine(clamp(player.speed / 560, 0, 1), player.drifting > 0,
      game.state === 'racing' || game.state === 'countdown');
  }
}

function render() {
  ctx.clearRect(0, 0, W, H);
  if (game.state === 'menu') { drawMenu(); return; }
  ctx.save();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }
  drawTrack();
  drawSlicks();
  drawItemBoxes();
  // Karts sorted so lower ones overlap naturally.
  for (const kart of [...game.karts].sort((a, b) => a.y - b.y)) drawKart(kart);
  drawParticles();
  ctx.restore();
  const sorted = updatePositions();
  drawHUD(sorted);
  if (game.state === 'countdown') drawCountdown();
  if (game.state === 'finished') { drawResults(sorted); drawParticles(); }
  if (game.state === 'paused') {
    ctx.fillStyle = 'rgba(13,22,34,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillText('PAUSED', W / 2, H / 2 - 10);
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('P or Esc to resume · R restart · Q track select', W / 2, H / 2 + 34);
  }
}

let lastT = performance.now();
function frame(now) {
  const dt = clamp((now - lastT) / 1000, 0, 1 / 30);
  lastT = now;
  if (game.state !== 'paused') update(dt);
  render();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- input

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * W,
    y: (event.clientY - rect.top) / rect.height * H,
  };
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  audio.ensure();
  keys.add(key);
  if (game.state === 'menu') {
    if (key === '1' || key === 'enter') setupRace(TRACKS[0]);
    if (key === '2') setupRace(TRACKS[1]);
    return;
  }
  if (key === 'm') { const muted = audio.toggleMute(); banner(muted ? 'Muted' : 'Sound on', '', '#ffffff'); }
  if (key === 'e' && game.state === 'racing') {
    const player = game.karts[0];
    if (player.itemTimer <= 0) useItem(player);
  }
  if ((key === 'p' || key === 'escape') && (game.state === 'racing' || game.state === 'paused')) {
    game.state = game.state === 'paused' ? 'racing' : 'paused';
  }
  if (key === 'r' && game.state !== 'menu') setupRace(game.trackDef);
  if (key === 'q') { game.state = 'menu'; }
  if (key === 'escape' && game.state === 'finished') game.state = 'menu';
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
canvas.addEventListener('mousemove', (event) => { mouse = { ...canvasPos(event), down: mouse.down }; });
canvas.addEventListener('mousedown', (event) => {
  audio.ensure();
  mouse = { ...canvasPos(event), down: true };
  if (game.state === 'menu') {
    TRACKS.forEach((def, i) => {
      const x = W / 2 - 430 + i * 440, y = 268;
      if (mouse.x > x && mouse.x < x + 420 && mouse.y > y && mouse.y < y + 168) setupRace(def);
    });
  } else if (game.state === 'racing') {
    const player = game.karts[0];
    if (player.itemTimer <= 0) useItem(player);
  }
});
window.addEventListener('mouseup', () => { mouse.down = false; });

// ---------------------------------------------------------------- staged
// screenshots (?shot=grid|race|item|finish): real game states, arranged so
// the cover shows the grid, the race, an item in flight and the finish.

function stageShot(name) {
  setupRace(TRACKS[0]);
  const track = game.track, player = game.karts[0];
  const place = (kart, frac, lat, speed) => {
    const p = sampleAt(track, frac);
    kart.x = p.x + p.nx * lat * track.width;
    kart.y = p.y + p.ny * lat * track.width;
    kart.angle = Math.atan2(p.ty, p.tx);
    kart.hint = Math.floor(frac * 900);
    kart.progress = frac * track.length;
    kart.vx = Math.cos(kart.angle) * speed;
    kart.vy = Math.sin(kart.angle) * speed;
    kart.speed = speed;
  };
  if (name === 'grid') {
    game.state = 'countdown';
    game.countdown = 2.4; game.countShown = 2;
    game.camera.x = player.x + 130; game.camera.y = player.y - 40; game.camera.zoom = 0.98;
  } else if (name === 'race') {
    game.state = 'racing'; game.time = 74.3;
    place(player, 0.155, -0.08, 430);
    player.lap = 2; player.bestLap = 38.4; player.boost = 1.1;
    player.item = 'triple'; player.itemCount = 2;
    spawnFlames(player, 26);
    const spots = [[0.172, 0.24], [0.166, -0.32], [0.147, 0.32], [0.142, -0.2],
      [0.136, 0.14], [0.181, -0.06], [0.129, -0.34]];
    spots.forEach(([frac, lat], i) => {
      const kart = game.karts[i + 1];
      place(kart, frac, lat, 390);
      kart.lap = 2;
      kart.progress += track.length; // lap 2 for everyone
    });
    player.progress += track.length;
    game.karts[3].shield = 6;
    game.camera.x = player.x + 60; game.camera.y = player.y; game.camera.zoom = 1.0;
    banner('LAP 2 / 3', 'last lap 0:38.4 · best 0:38.4');
  } else if (name === 'item') {
    game.state = 'racing'; game.time = 112.8;
    place(player, 0.575, 0.1, 455);
    player.lap = 3; player.bestLap = 37.9; player.boost = 0.9;
    player.item = 'soap'; player.itemCount = 1;
    spawnFlames(player, 22);
    const spots = [[0.592, -0.18], [0.586, 0.32], [0.563, -0.32], [0.557, 0.18],
      [0.600, 0.06], [0.549, -0.12], [0.541, 0.3]];
    spots.forEach(([frac, lat], i) => {
      const kart = game.karts[i + 1];
      place(kart, frac, lat, 400);
      kart.lap = 3;
      kart.progress += track.length * 2;
    });
    player.progress += track.length * 2;
    game.karts[2].spin = 0.9;
    game.slicks.push({ x: game.karts[2].x - 30, y: game.karts[2].y + 16, owner: player, life: 20, arm: 0 });
    game.slicks.push({ x: player.x - 90, y: player.y + 40, owner: player, life: 20, arm: 0 });
    spawnSparkles(game.karts[2].x, game.karts[2].y, '#fbbf24', 12);
    game.camera.x = player.x + 70; game.camera.y = player.y; game.camera.zoom = 1.0;
    banner('FINAL LAP!', 'Mango spun out — soap does that', '#a5f3fc');
  } else if (name === 'finish') {
    game.state = 'finished'; game.time = 114.6;
    place(player, 0.004, -0.05, 470);
    player.lap = 4; player.finished = true; player.finishTime = 114.6;
    player.bestLap = 37.9; player.boost = 0.8;
    player.progress = track.length * 3 + 30;
    game.winner = player;
    const spots = [[0.985, 0.22], [0.978, -0.26], [0.968, 0.1], [0.958, -0.14],
      [0.947, 0.3], [0.936, -0.3], [0.924, 0.02]];
    spots.forEach(([frac, lat], i) => {
      const kart = game.karts[i + 1];
      place(kart, frac, lat, 410);
      kart.lap = 3;
      kart.progress = track.length * 2 + frac * track.length;
    });
    spawnConfetti(player.x, player.y, 110);
    spawnFlames(player, 20);
    game.camera.x = player.x + 40; game.camera.y = player.y; game.camera.zoom = 1.0;
  }
  updatePositions();
  // Freeze the staged frame: no physics drift between load and capture.
  game.frozen = true;
}

if (game.shot) {
  stageShot(game.shot);
  render();
} else {
  requestAnimationFrame(frame);
}
if (game.shot) {
  // Still animate particles/banners gently for a lively capture.
  let shotT = performance.now();
  const shotFrame = (now) => {
    const dt = clamp((now - shotT) / 1000, 0, 1 / 30);
    shotT = now;
    for (const p of game.particles) { p.t += dt * 0.35; p.x += p.vx * dt * 0.35; p.y += p.vy * dt * 0.35; }
    game.particles = game.particles.filter(p => p.t < p.life);
    for (const b of game.banners) b.t += dt * 0.35;
    render();
    requestAnimationFrame(shotFrame);
  };
  requestAnimationFrame(shotFrame);
}
