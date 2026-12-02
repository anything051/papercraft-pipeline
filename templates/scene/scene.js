// ============================================================================
// scene.js — 这个文件是唯一归你写的地方。其余文件（index.html / harness.js /
// lib/ / three.*.js）不要动。
//
// 传给你的只有一份 SPEC。你要把它变成一个会动、会呼吸的纸艺世界。
//
// 起点：下面已经有两个能跑的部件（山 / 松）和一个地面。先把它们挪到对的位置，
// 再加第三种、第四种。一次只加一种，每加一种看一眼帧。
// ============================================================================
import * as THREE from 'three';
import * as P2 from 'papercraft/lib/paperkit-2d.js';
import { makeCard, crossCard, layeredCard, boxFold, prismFold, platform } from 'papercraft/lib/paperkit-3d.js';
import { glideSchedule, polarCameraPos, checkContinuity } from 'papercraft/lib/paper-motion.js';
import { createLife } from 'papercraft/lib/paper-life.js';
import { createHarness } from './harness.js';

const { shape, shade, mix, rgba, rng, fillLeaf, fillLimb, draw2, scallopTiles, roughen } = P2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- 1. 调色板：只能来自这部片子的 SPEC，不要抄这里的示例色 ------------------
const C = {
  ground: '#cdc7b8',
  mist:   '#b7c7d6',
  rock:   '#3a4a66',
  rockB:  '#2c3a52',
  pine:   '#26403c',
  pineB:  '#2f4a44',
  ink:    '#2a2220',
};

// ---- 2. 天与镜：地面越过每一条边，镜头下俯 47°，清晰带约 38% -----------------
const H = createHarness({
  ground: C.ground,
  autoOpen: false,
  roam: true,
  crossTurn: 40,
  view: { pitch: 47, dist: 46, target: [0, 2, -2] },
  bounds: { x0: -40, x1: 40, z0: -40, z1: 26 },
});

const RES = 1;
const popup = (pts, paint, o = {}) => H.popup(pts, paint, { res: RES, ...o });

function inkMountainPts(r, { w = 10, h = 11, peaks = 3, skew = 0 } = {}) {
  const pts = [[-w / 2, 0], [w / 2, 0]];
  const right = [], n = 22;
  for (let i = 0; i <= n; i++) {
    const u = i / n; // 0 right -> 1 left
    const x = lerp(w / 2, -w / 2, u);
    const bell = Math.sin(u * Math.PI);
    const mainPeak = Math.pow(Math.max(0, Math.sin(Math.pow(u, 0.85 + skew * 0.2) * Math.PI)), 1.35);
    const ridges = 0.24 * Math.sin(u * Math.PI * (peaks * 2 - 1) + r() * 0.2) * bell
                 + 0.11 * Math.cos(u * Math.PI * (peaks * 3 + 1)) * bell;
    const y = Math.max(0.2, h * (0.14 * bell + 0.86 * mainPeak + ridges));
    right.push([x, y]);
  }
  const poly = [...pts, ...right];
  return roughen(poly, r, { amp: 0.08, step: 0.55 }).map(([x, y]) => [x, y < 0.05 ? 0 : y]);
}

/** Layered Song-dynasty ink-mountain collage painter (cliff facets, silver-mist crest, vertical ink strokes). */
function paintInkMountain({ base = '#2b3b52', crest = '#8fa4ba', facet = '#1b2638', mist = '#b7c7d6' } = {}) {
  return (P) => {
    const { box, pts, r, U } = P;
    P.gradient(shade(base, 0.14), shade(base, -0.18), 0.35);
    P.felt(1.0);

    // Folded shadow facet on the right side (creates sculptural origami ridge crease)
    const cx = box.x0 + box.w * (0.44 + (r() - 0.5) * 0.14);
    P.layer([
      [cx, box.y1 + 1],
      [cx + box.w * 0.08, box.y0 + box.h * 0.62],
      [cx + box.w * 0.18, box.y0 + box.h * 0.30],
      [cx + box.w * 0.25, box.y0 - 1],
      [box.x1 + 1, box.y0 - 1],
      [box.x1 + 1, box.y1 + 1],
    ], facet, { lip: 0.4, shadow: 0.8, felt: 1.0 });

    // Secondary stepped paper ridge layer along lower-mid slope
    const midY = box.y0 + box.h * (0.34 + r() * 0.1);
    P.layer((g) => {
      g.beginPath();
      g.moveTo(box.x0 - 1, box.y0 - 1);
      for (let i = 0; i <= 20; i++) {
        const u = i / 20, x = box.x0 - 1 + (box.w + 2) * u;
        const y = midY + Math.sin(u * Math.PI * 2.5 + 0.6) * box.h * 0.14 + Math.cos(u * Math.PI * 5) * box.h * 0.05;
        g.lineTo(x, y);
      }
      g.lineTo(box.x1 + 1, box.y0 - 1);
      g.closePath();
      g.fill();
    }, shade(base, -0.12), { rim: 0.7, lip: 0.8, depth: 0.9 });

    // Pale silver-mist crest band glued along the upper contour
    P.layer((g) => {
      g.beginPath(); let first = true;
      for (const [x, y] of pts) {
        if (y < box.y0 + 0.1) { first = true; continue; }
        if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y);
      }
      g.lineWidth = U * 0.11;
      g.lineJoin = 'round';
      g.stroke();
    }, crest, { rim: 0, lip: 0.7, shadow: 0.7, shade: 0 });

    // Vertical Song-dynasty axe-cut cliff striations (斧劈皴)
    P.draw((g) => {
      g.strokeStyle = rgba(shade(facet, -0.35), 0.48);
      g.lineCap = 'round';
      for (let i = 0; i < 24; i++) {
        const x = box.x0 + box.w * (0.1 + 0.8 * r());
        const y = box.y0 + box.h * (0.12 + 0.68 * r());
        const len = box.h * (0.09 + 0.14 * r());
        g.lineWidth = U * (0.012 + r() * 0.012);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.4) * U * 0.08, y - len); g.stroke();
      }
      // Subtle mist band near the foot
      const mg = g.createLinearGradient(0, box.y0, 0, box.y0 + box.h * 0.24);
      mg.addColorStop(0, rgba(mist, 0.24)); mg.addColorStop(1, rgba(mist, 0));
      g.fillStyle = mg; g.fillRect(box.x0, box.y0, box.w, box.h * 0.24);
    });

    P.innerShade(shade(facet, -0.5), { alpha: 0.34, blurPx: 12 });
  };
}
/** Dark mountain pine (tiered jagged conifer for the trapping mountain pass). */
function darkPinePts(r, { w = 3.2, h = 5.6, tiers = 4 } = {}) {
  const tw = w * 0.16, th = h * 0.14, tierH = (h - th) / tiers;
  const R = [[tw / 2, 0], [tw / 2, th]];
  for (let i = 0; i < tiers; i++) {
    const hw = (w / 2) * (1 - (i / tiers) * 0.64) * (0.93 + r() * 0.14);
    const yb = th + i * tierH * 0.88;
    R.push([hw, yb]);
    if (i < tiers - 1) R.push([hw * 0.56, yb + tierH * 0.62]);
  }
  R.push([0, h]);
  const L = R.slice(0, -1).reverse().map(([x, y]) => [-x, y]);
  return [...R, ...L];
}

function paintDarkPine({ leaf = '#263f3c', accent = '#587872', trunk = '#2a2220' } = {}) {
  return (P) => {
    const { box, r } = P, cx = (box.x0 + box.x1) / 2;
    P.fill(shade(leaf, -0.15)); P.felt(0.9);
    P.layer((g) => g.fillRect(cx - box.w * 0.09, box.y0 - 0.5, box.w * 0.18, box.h * 0.25), trunk, { lip: 0.6 });
    for (let k = 0; k < 4; k++) {
      const f = k / 4, yb = box.y0 + box.h * (0.14 + f * 0.68), hw = box.w * 0.52 * (1 - f * 0.62);
      const top = Math.min(box.y1 + 0.5, yb + box.h * 0.34);
      P.layer((g) => {
        g.beginPath(); g.moveTo(cx - hw, yb);
        for (let s = 0; s < 4; s++) {
          const x0 = cx - hw + (2 * hw * s) / 4, sw = (2 * hw) / 4;
          g.quadraticCurveTo(x0 + sw / 2, yb - box.h * 0.035, x0 + sw, yb);
        }
        g.lineTo(cx, top); g.closePath(); g.fill();
      }, k % 2 ? shade(leaf, 0.1) : leaf, { rim: 0.9, lip: 0.7 });
      P.draw((g) => {
        g.fillStyle = accent;
        for (let i = 0; i < 6; i++) {
          const u = (r() - 0.5) * 1.3;
          fillLeaf(g, cx + u * hw * 0.72, yb + box.h * (0.04 + r() * 0.14), box.h * 0.09, -Math.PI / 2 + u * 0.5, 0.18);
        }
      });
    }
    P.innerShade('#0e171c', { alpha: 0.36, blurPx: 10 });
  };
}

// ---- 3. 地面：印刷，不是立卡。地面平坦，高度只来自层叠卡片 --------------------
H.printGround(({ g, ppu, X, Z, rnd, washes, torn, band, ribbon, drifts }) => {
  washes([C.ground, C.ground, C.ground]);
  // 一条踩出来的土路：撕边纸带 + 磨白的中心
  const pathX = (z) => 2 + Math.sin(z * 0.18) * 3.2 + Math.sin(z * 0.31 + 1.1) * 1.6;
  torn(band(pathX, (z) => 1.15 + Math.sin(z * 0.4) * 0.10), '#efe2c4');
  ribbon(pathX, 0.62, rgba('#fbf1d8', 0.42), undefined, undefined, 0.2);
  // 路面碎石：密一点，否则那条路读作"没印上的空白"
  for (let k = 0; k < 900; k++) {
    const z = -38 + rnd() * 62, x = pathX(z) + (rnd() - 0.5) * 2.0, r = (0.05 + rnd() * 0.05) * ppu;
    g.fillStyle = rnd() < 0.6 ? rgba(shade('#efe2c4', -0.32), 0.5) : rgba('#fff6e2', 0.65);
    g.beginPath(); g.ellipse(X(x), Z(z), r * 1.3, r, rnd() * 3, 0, 7); g.fill();
  }
  // 草簇：成片，不成行
  drifts((x, y) => {
    g.strokeStyle = rgba(rnd() < 0.5 ? '#7a8460' : '#96a072', 0.7);
    g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 3, y - 4 - rnd() * 5); g.stroke();
  });
});

// ---- 4. 部件：先只放两种（山 / 松），跑通再往下加 -----------------------------
let rnd = P2.rng(2024);
const mountains = [];
const pines = [];

// 远山：三层，越远越高越淡（stack 的语义，这里用独立卡片近似）
const FAR = [
  { x: -13, z: -16, w: 22, h: 15, c: 0.34 },
  { x:   6, z: -20, w: 26, h: 18, c: 0.28 },
  { x:  21, z: -15, w: 20, h: 13, c: 0.38 },
];
FAR.forEach((m, i) => {
  const hd = popup(inkMountainPts(rnd, { w: m.w, h: m.h, peaks: 3 }), paintInkMountain({
    base: shade(C.rock, m.c - 0.5),
    crest: C.mist,
    facet: shade(C.rock, -0.25),
    mist: C.mist,
  }), { x: m.x, z: m.z, yaw: (rnd() - 0.5) * 0.1 });
  mountains.push(hd);
});

// 近松：十字插接，站在路两侧
for (let i = 0; i < 7; i++) {
  const side = i % 2 ? 1 : -1;
  const x = side * (3.4 + rnd() * 5.5);
  const z = -6 + i * 2.0 + (rnd() - 0.5) * 1.2;
  const s = 0.75 + rnd() * 0.45;
  pines.push(popup(darkPinePts(rnd, { w: 3.0, h: 5.2, tiers: 4 }),
    paintDarkPine({ leaf: rnd() < 0.5 ? C.pine : C.pineB }),
    { x, z, cross: true, scale: s, sway: 0.7 }));
}

// ---- 5. 时间轴：只在 cue 里升起，绝不在建场景时定死 ---------------------------
const DURATION = 15.0;

H.cue(0.2, () => mountains.forEach((h, i) => H.fold(h, true, i * 0.10)));
H.cue(1.0, () => pines.forEach((h, i) => H.fold(h, true, i * 0.06)));

// ---- 6. 相机：一条缓推，导出前后各留一口气 --------------------------------
const glide = glideSchedule({ duration: DURATION, fps: 60, holdStart: 1.2, easeIn: 2.0, easeOut: 2.0, holdEnd: 1.5 });
const camAt = (t) => {
  const u = glide(t);
  const target = [0, 2 + u * 0.6, -4 - u * 2.0];
  const dist = 46 - u * 7;
  return { target, yaw: -0.10 + u * 0.22, dist, pitchDeg: 47 + u * 2 };
};
const continuity = checkContinuity(camAt, { duration: DURATION, fps: 60 });
if (!continuity.ok) console.warn('camera path jumps:', continuity.issues);

H.setCameraController((t, dt, ctx) => {
  const c = camAt(t);
  ctx.target.set(...c.target);
  ctx.camera.position.set(...polarCameraPos({ target: c.target, azim: c.yaw, pitchDeg: c.pitchDeg, dist: c.dist, time: t }));
  ctx.camera.lookAt(ctx.target);
  ctx.fitShadow(ctx.lights, ctx.target);
});

H.start();
