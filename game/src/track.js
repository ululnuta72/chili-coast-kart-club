// Track definitions and spline geometry for Chili Coast Kart Club.
// A track is a closed Catmull-Rom loop through control points. We sample it
// densely once, then every kart asks: where is the centreline near me, how
// far along the lap am I, and am I on the asphalt?

export const TRACKS = [
  {
    id: 'chili-coast',
    name: 'Chili Coast',
    blurb: 'Sunset hairpins, a dirt shortcut through the palms, boost pads on the back straight.',
    width: 196,
    palette: {
      grass: '#3f9e4d', grassDark: '#359145', sand: '#e8cf8f', water: '#2e9bc6',
      asphalt: '#4a4f5a', asphaltEdge: '#f4f1e6', kerbA: '#e23b3b', kerbB: '#f7f3e8',
      dirt: '#b98a56', tree: '#1f7a3d', treeTop: '#2fae57', trunk: '#7a4a26',
      sky: '#ffd9a0',
    },
    // Control points, clockwise, world units. Start/finish sits on the
    // long southern straight (index 0 area).
    points: [
      [0, 620], [520, 640], [980, 560], [1220, 330], [1180, 40],
      [900, -140], [640, -60], [470, -300], [560, -620], [300, -860],
      [-80, -820], [-330, -600], [-300, -300], [-620, -180], [-920, -260],
      [-1120, -40], [-980, 260], [-640, 330], [-470, 560],
    ],
    // Dirt shortcut: a corridor cutting the north-east hairpin. Inside it
    // the off-road slowdown is much gentler, so brave lines pay off.
    shortcut: { x1: 640, y1: -60, x2: 900, y2: -140, r: 150 },
    boostPads: [0.06, 0.34, 0.58, 0.86],
    itemRows: [0.16, 0.44, 0.70, 0.93],
  },
  {
    id: 'pine-ridge',
    name: 'Pine Ridge',
    blurb: 'A cool mountain loop: fast sweepers, a tight chicane, lakeside kerbs.',
    width: 188,
    palette: {
      grass: '#2e7d5b', grassDark: '#276e4f', sand: '#d9c9a3', water: '#3a7ca5',
      asphalt: '#454b57', asphaltEdge: '#eef2ea', kerbA: '#2e9bc6', kerbB: '#f7f3e8',
      dirt: '#a87f52', tree: '#14532d', treeTop: '#1d7a46', trunk: '#5d3a1e',
      sky: '#cfe8ff',
    },
    points: [
      [0, 600], [560, 600], [1010, 470], [1150, 140], [900, -60],
      [700, -330], [820, -640], [420, -840], [40, -700], [-180, -920],
      [-560, -800], [-620, -430], [-980, -330], [-1140, 0], [-900, 300],
      [-560, 300], [-380, 520],
    ],
    shortcut: { x1: 700, y1: -330, x2: 900, y2: -60, r: 140 },
    boostPads: [0.10, 0.40, 0.66, 0.90],
    itemRows: [0.20, 0.48, 0.74, 0.95],
  },
];

const SAMPLES = 900;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(def) {
  const pts = def.points, n = pts.length;
  const samples = [];
  for (let i = 0; i < SAMPLES; i++) {
    const f = (i / SAMPLES) * n;
    const seg = Math.floor(f) % n, t = f - Math.floor(f);
    const [x, y] = catmull(pts[(seg - 1 + n) % n], pts[seg], pts[(seg + 1) % n], pts[(seg + 2) % n], t);
    samples.push({ x, y, dist: 0, tx: 1, ty: 0, nx: 0, ny: 1, curve: 0 });
  }
  let length = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[i], b = samples[(i + 1) % SAMPLES];
    a.dist = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < SAMPLES; i++) {
    const prev = samples[(i - 3 + SAMPLES) % SAMPLES], next = samples[(i + 3) % SAMPLES];
    const dx = next.x - prev.x, dy = next.y - prev.y, m = Math.hypot(dx, dy) || 1;
    samples[i].tx = dx / m; samples[i].ty = dy / m;
    samples[i].nx = -samples[i].ty; samples[i].ny = samples[i].tx;
  }
  for (let i = 0; i < SAMPLES; i++) {
    const a = samples[i], b = samples[(i + 14) % SAMPLES];
    a.curve = Math.abs(Math.atan2(a.tx * b.ty - a.ty * b.tx, a.tx * b.tx + a.ty * b.ty));
  }
  return { def, samples, length, width: def.width };
}

export function sampleAt(track, frac) {
  const f = ((frac % 1) + 1) % 1;
  return track.samples[Math.floor(f * SAMPLES) % SAMPLES];
}

// Nearest centreline sample, searching around a hint index so it stays cheap
// and never snaps across the infield to a parallel straight.
export function nearestOnTrack(track, x, y, hint) {
  const s = track.samples;
  let best = hint || 0, bestD = Infinity;
  for (let k = -34; k <= 34; k++) {
    const i = (((hint || 0) + k) % SAMPLES + SAMPLES) % SAMPLES;
    const dx = x - s[i].x, dy = y - s[i].y, d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const p = s[best];
  const lateral = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return { index: best, point: p, lateral, dist: Math.sqrt(bestD) };
}

export function inShortcut(track, x, y) {
  const s = track.def.shortcut;
  if (!s) return false;
  // Distance to the shortcut segment.
  const vx = s.x2 - s.x1, vy = s.y2 - s.y1;
  const t = Math.max(0, Math.min(1, ((x - s.x1) * vx + (y - s.y1) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(x - (s.x1 + vx * t), y - (s.y1 + vy * t)) < s.r;
}

// Deterministic decorations: trees, tyre stacks and flags scattered off the
// racing surface, seeded so every visit to a track looks the same.
export function buildDecorations(track) {
  let seed = track.def.id === 'chili-coast' ? 1234567 : 7654321;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const decor = [];
  for (let i = 0; i < SAMPLES; i += 7) {
    const p = track.samples[i];
    for (const side of [-1, 1]) {
      if (rand() < 0.42) continue;
      const off = track.width / 2 + 46 + rand() * 260;
      const x = p.x + p.nx * side * off + (rand() - 0.5) * 60;
      const y = p.y + p.ny * side * off + (rand() - 0.5) * 60;
      const near = nearestOnTrack(track, x, y, i);
      if (Math.abs(near.lateral) < track.width / 2 + 34) continue;
      const roll = rand();
      decor.push({
        x, y, kind: roll < 0.62 ? 'tree' : roll < 0.8 ? 'tyres' : roll < 0.92 ? 'flag' : 'rock',
        size: 0.75 + rand() * 0.8, tone: rand(), side,
      });
    }
  }
  return decor;
}
