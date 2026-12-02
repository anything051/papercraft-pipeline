import * as THREE from 'three';
import { rng, shape, shade, mix, rgba, printCard } from 'papercraft/lib/paperkit-2d.js';
import {
  makeCard, crossCard, layeredCard, fanCard, extrudedLayerStack,
  paperMaterial, paperTextures, PAPER_LIGHT,
} from 'papercraft/lib/paperkit-3d.js';
import { createHarness } from './harness.js';

const h = 3.6;
const stock = 0.024 * h;
const figureStock = 0.018 * h;
const floorStock = 0.030 * h;
const C = {
  slate: ['#4D3C47', '#584450', '#655360', '#73636D'],
  ink: '#39272A', shadow: '#48312C', ground: '#797973', road: '#C8BCA2',
  lip: '#E7D9B9', blue: '#718FA3', amber: '#E6AA58',
};
const { degToRad: rad, lerp, clamp } = THREE.MathUtils;
const YAW = rad(28);
const PITCH = rad(49);
const CAM_DISTANCE = 49;
const CAM_TARGET = [0, 1.1, -3.8];
const GRADE = 0.078;
const keyYaw = YAW - rad(55);
const H = createHarness({
  ground: C.ground, stock: '#f5efe7', heroHeight: h, autoOpen: false,
  aspect: 16 / 9,
  view: { yaw: 28, pitch: 49, dist: CAM_DISTANCE, fov: 28, target: CAM_TARGET },
  bounds: { x0: -46, x1: 46, z0: -42, z1: 38 },
  light: {
    key: '#FFF0D9', keyIntensity: 2.30,
    keyDir: [Math.sin(keyYaw), Math.tan(rad(50)), Math.cos(keyYaw)],
    fill: '#f2e5db', fillIntensity: 2.30 * 0.29,
    fillDir: [Math.sin(YAW), 0.58, Math.cos(YAW)],
    sky: '#f3e3f1', skyIntensity: 0.61, ground: '#b49382',
    target: new THREE.Vector3(0, 0, -4), shadowExtent: 31, distance: 75,
    mapSize: 2048, leak: C.shadow, softness: 0.25, maxPenumbra: 1.3,
  },
  lens: {
    exposure: 1.02, contrast: 1.045, saturation: 0.95, tint: [0.986, 0.984, 1.072],
    hazeAmount: 0, greenDesat: 0, grain: 0, chroma: 0,
    vignette: 0.085, vignetteColor: C.ink, falloff: 0.11, falloffTint: 0.04,
    ao: 1.15, aoTint: C.shadow, aoRadius: 1.1, aoBias: 0.045,
    edgeLine: 0.13, edgeLineColor: C.shadow, shadowTint: C.shadow, shadowLift: 0.043,
    focusBand: 0.29, ramp: 0.30, maxBlur: 15, depthWeight: 0.42, nearGain: 1.4,
    sharpen: 0.38, taps: 24, highlightBoost: 0,
  },
});
PAPER_LIGHT.wrap.value = 0.30;

const paper = paperTextures(H.renderer, {
  color: '#f7f0e9', seed: 218, unitsPerTile: 3.45, fibres: 1.65, mottle: 0.09, normalStrength: 2.1,
});
const edgeMaterial = paperMaterial({ color: C.ink, map: paper.map });
const construction = new THREE.Group();
construction.name = 'Four-way valley and moving road';
H.scene.add(construction);

function options(seed, extra = {}) {
  return {
    paper, thickness: stock, pxPerUnit: 44, edgeWidth: 0,
    back: 'mirror', tone: 0.011, seed, contact: false, ...extra,
  };
}

function cutPrint(paint, folds = ['bottom'], light = [-0.65, 0.76]) {
  return (P) => {
    paint(P);
    P.rim({
      width: Math.min(0.067, P.U * 0.14), darkWidth: Math.min(0.082, P.U * 0.14),
      dark: C.ink, color: C.lip, light, alpha: 0.85,
      skip: (x0, y0, x1, y1) => [
        ['bottom', y0, y1, P.box.y0], ['top', y0, y1, P.box.y1],
        ['left', x0, x1, P.box.x0], ['right', x0, x1, P.box.x1],
      ].some(([edge, a, b, at]) => folds.includes(edge) && Math.max(Math.abs(a - at), Math.abs(b - at)) < 0.004),
    });
  };
}

function cut(outline, paint, seed, extra = {}) {
  const mesh = makeCard(outline, options(seed, { paint, ...extra }));
  mesh.material[1] = edgeMaterial;
  return mesh;
}

function groupAt(parent, name, x = 0, y = 0, z = 0, yaw = 0) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  g.rotation.order = 'YXZ';
  g.rotation.y = yaw;
  parent.add(g);
  return g;
}

function polygon(g, points) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

function flecks(g, x, y, r, size, count, inks) {
  for (let k = 0; k < count; k++) {
    const angle = r() * Math.PI * 2;
    const dist = size * Math.sqrt(r());
    const w = size * (0.022 + 0.080 * r());
    const px = x + Math.cos(angle) * dist * 1.7;
    const py = y + Math.sin(angle) * dist * 0.6;
    g.fillStyle = inks[k % inks.length];
    polygon(g, [[px - w, py - w * 0.25], [px - w * 0.3, py + w * 0.46],
      [px + w * 0.64, py + w * 0.24], [px + w, py - w * 0.31], [px + w * 0.18, py - w * 0.48]]);
    g.fill();
  }
}

function strata(base, seed, motif = 'fault') {
  return (P) => {
    const { box: b, g, r, pts, U } = P;
    const x = (u) => b.x0 + b.w * u;
    const y = (v) => b.y0 + b.h * v;
    const turn = seed % 3 === 1 ? -1 : 1;
    const at = (u, v) => [x(turn > 0 ? u : 1 - u), y(v)];
    const band = (coordinates) => coordinates.map(([u, v]) => at(u, v));
    const under = mix(base, '#41313b', 0.66);
    const clay = mix(base, '#b99185', 0.42);
    const frost = mix(base, '#b5a6aa', 0.58);
    const seam = mix(base, C.blue, 0.43);
    const lip = { lipColor: C.lip, shadowColor: rgba(C.shadow, 0.47), depth: 0.82 };
    P.gradient(shade(base, -0.045), shade(base, 0.13), -0.32);
    P.felt(0.82);
    P.layer(band([[0.37, 1.09], [0.64, 0.62], [0.50, 0.33], [0.83, -0.06],
      [1.1, -0.04], [1.1, 1.11]]), under, { ...lip, alpha: 0.89 });
    P.layer(band([[-0.1, 0.27], [0.19, 0.27], [0.33, 0.40], [0.46, 0.38],
      [0.59, 0.23], [0.84, 0.18], [1.06, 0.04], [1.06, -0.08], [-0.1, -0.08]]),
    clay, { ...lip, alpha: 0.79 });
    if (motif === 'fault' || motif === 'sail') {
      const crest = pts.filter(([, py]) => py > b.y0 + b.h * 0.05);
      if (crest.length > 2) {
        P.layer([...crest, ...crest.slice().reverse().map(([px, py], i) => [
          px + U * 0.024, py - b.h * (0.12 + 0.033 * Math.sin(i * 0.89)),
        ])], frost, { ...lip, shadow: 0.92, alpha: 0.81 });
      }
    }
    const count = motif === 'sail' ? 15 : 8;
    for (let k = 0; k < count; k++) {
      const u = 0.055 + (k + r() * 0.65) * 0.88 / count;
      const v = 0.20 + r() * 0.65;
      const width = 0.055 + r() * 0.12;
      const rise = width * (0.37 + r() * 0.68);
      const ink = [frost, under, seam, clay, frost, under, mix(clay, C.amber, 0.29)][k % 7];
      P.layer(band([[u - width / 2, v], [u, v + rise * 0.67], [u + width * 0.52, v + rise],
        [u + width * 0.36, v + rise * 0.52], [u - width * 0.10, v - rise * 0.21]]),
      ink, { ...lip, depth: 0.52, shadow: 0.74, alpha: 0.76 });
    }
    const foldMarks = [rgba(C.ink, 0.55), rgba(frost, 0.60), rgba(clay, 0.72)];
    P.draw(() => {
      g.lineCap = 'round';
      for (let row = 0; row < 7; row++) {
        const [cx, cy] = at(0.1 + r() * 0.75, 0.14 + r() * 0.66);
        const length = U * (0.1 + r() * 0.22);
        for (let k = 0; k < 4; k++) {
          const dx = (k - 1.5) * U * 0.045;
          const dy = (k - 1.5) * U * 0.018;
          g.strokeStyle = foldMarks[(k + row) % 3];
          g.lineWidth = U * (0.009 + r() * 0.011);
          g.beginPath();
          g.moveTo(cx + dx, cy + dy);
          g.lineTo(cx + dx - length * turn, cy + dy - length * 0.36);
          g.stroke();
        }
        flecks(g, cx, cy - U * 0.07, r, U * 0.23, 11, foldMarks);
      }
    });
    P.innerShade(C.shadow, { alpha: 0.29, dx: 0.043, dy: -0.046, blurPx: 9 });
  };
}

function sail(w, height, seed, shoulder = 0) {
  const r = rng(seed);
  const p = [[-w / 2, 0], [w / 2, 0], [w * 0.493, height * 0.08]];
  const phase = r() * 1.9;
  for (let i = 0; i <= 25; i++) {
    const u = i / 25;
    const x = w * (0.475 - u * 0.95);
    const bell = Math.pow(Math.sin(Math.PI * u), shoulder > 0.5 ? 0.36 : 0.63);
    const peak = 0.84 + 0.095 * Math.sin(u * 11 + phase) + 0.063 * Math.cos(u * 19 - phase);
    const y = height * (0.09 + bell * (peak + shoulder * (u - 0.5)));
    p.push([x, y + height * (r() - 0.5) * 0.021]);
  }
  p.push([-w * 0.493, height * 0.081]);
  return p;
}

function crag(w, height, seed) {
  const r = rng(seed);
  const lean = (r() - 0.5) * w * 0.43;
  return [[-w * 0.48, 0], [w * 0.48, 0], [w * 0.50, height * 0.18],
    [w * (0.27 + 0.06 * r()) + lean, height * (0.74 + 0.13 * r())],
    [w * 0.08 + lean, height * (0.85 + 0.14 * r())],
    [-w * 0.18 + lean, height * (0.75 + 0.16 * r())],
    [-w * 0.41 + lean, height * (0.39 + 0.22 * r())], [-w * 0.51, height * 0.15]];
}

// The approaches are printed on one continuous stock sheet. The five loose
// panels cover the registered gap between the fixed approach and the saddle.
const ROAD_WIDTH = 1.35 * h;
const REAR_LENGTH = 4;
const MID_LENGTH = 2.7;
const FRONT_LENGTHS = [0.54, 0.55];
const RUN = 6.6;
const LIFT = 1.2 * h;
const BACK_Z = MID_LENGTH / 2 + 2 * REAR_LENGTH;
const FINAL_SHIFT = RUN - Math.sqrt(RUN * RUN - LIFT * LIFT);
const DOCK_Z = FINAL_SHIFT - MID_LENGTH / 2 - FRONT_LENGTHS[0] - FRONT_LENGTHS[1];
const DOCK_Y = GRADE + LIFT;
const RAMP_ANGLE = rad(14);
const RAMP_RUN = (DOCK_Y - GRADE) / Math.tan(RAMP_ANGLE);
const approach = [[-30, 23], [-17, 19], [-10.8, 13.2], [-6.5, 9.8], [-4.0, 10.6], [-1.38, BACK_Z + 0.05], [-1.25, BACK_Z - 0.16]];

function smoothPath(points) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  return curve.getPoints(104).map(({ x, z }) => [x, z]);
}

const ground = H.printGround(({ g, W, H: height, ppu, X, Z, rnd, washes, torn, bandOf, drifts, line }) => {
  washes(['#51494c', '#a29087', '#ada89a'], { scales: [[52, 130, 340, 0.31], [175, 32, 135, 0.24], [580, 9, 34, 0.19]] });
  const fine = [rgba('#423638', 0.60), rgba('#bdac98', 0.65), rgba('#5d514c', 0.63), rgba('#d2bea5', 0.52)];
  for (let i = 0; i < 1250; i++) {
    const px = rnd() * W;
    const py = rnd() * height;
    flecks(g, px, py, rnd, (0.25 + rnd() * 0.86) * ppu, 8, fine);
  }
  drifts((x, y) => {
    const l = (0.20 + rnd() * 0.62) * ppu;
    g.lineWidth = (0.023 + rnd() * 0.058) * ppu;
    g.strokeStyle = fine[Math.floor(rnd() * fine.length)];
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + l, y - l * (0.22 + rnd() * 0.16));
    g.stroke();
  }, { n: 24500, inside: 0.95, outside: 0.07, threshold: 0.51 });
  const road = smoothPath(approach);
  const fadeWidth = (u) => ROAD_WIDTH / 2 * (1 + 0.12 * Math.sin(Math.PI * u));
  torn(bandOf(road, fadeWidth), C.road, rgba(C.lip, 0.72));
  line(road, ROAD_WIDTH * 0.49, rgba('#e4d2b1', 0.46));
  for (let i = 0; i < 230; i++) {
    const [x, z] = road[Math.floor(rnd() * road.length)];
    flecks(g, X(x + (rnd() - 0.5) * 3.05), Z(z + (rnd() - 0.5) * 0.65), rnd, ppu * 0.34, 5, fine);
  }
  // The ground-level destination is a narrow pale trace below the high saddle.
  const forward = smoothPath([[0, -2.27], [0.03, -3.4], [0.22, -5.2], [0.28, -6.55]]);
  torn(bandOf(forward, (u) => lerp(2.43, 0.68, u)), '#a69a87', rgba('#c2ad94', 0.64));
}, { ppu: 34, seed: 734 });
const { width: groundW, height: groundD } = ground.geometry.parameters;
ground.geometry.dispose();
ground.geometry = new THREE.BoxGeometry(groundW, groundD, floorStock);
ground.geometry.translate(0, 0, -floorStock / 2);
ground.material = [edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial, ground.material, edgeMaterial];
const unprintedBacking = H.scene.children.find((o) => o.isMesh && o.geometry.parameters.width === 800);
if (unprintedBacking) H.scene.remove(unprintedBacking);

function roadPrint(marked = false, saddle = false) {
  return cutPrint((P) => {
    const { box: b, g, r } = P;
    const x = (u) => b.x0 + b.w * u;
    const y = (v) => b.y0 + b.h * v;
    const lip = { lipColor: C.lip, shadowColor: rgba(C.shadow, 0.44), depth: 0.58 };
    P.gradient('#b4a58e', C.road, -0.69);
    P.felt(0.81);
    P.layer([[x(0.15), y(-0.02)], [x(0.89), y(-0.02)], [x(0.82), y(0.28)], [x(0.86), y(0.63)],
      [x(0.76), y(1.03)], [x(0.13), y(1.03)], [x(0.21), y(0.66)], [x(0.12), y(0.35)]],
    '#d8c8ab', { ...lip, alpha: 0.88 });
    P.layer([[x(0.00), y(0.19)], [x(0.17), y(0.25)], [x(0.42), y(0.19)], [x(0.30), y(0.14)], [x(0.0), y(0.12)]],
      '#aa9485', { ...lip, alpha: 0.64 });
    if (marked) {
      P.layer([[x(0.10), y(0.25)], [x(0.65), y(0.48)], [x(0.70), y(0.45)], [x(0.14), y(0.19)]],
        '#695464', { ...lip, alpha: 0.94 });
      P.layer([[x(0.50), y(0.62)], [x(0.82), y(0.77)], [x(0.87), y(0.735)], [x(0.55), y(0.57)]],
        '#766270', { ...lip, alpha: 0.91 });
      const stone = [[x(0.20), y(0.60)], [x(0.25), y(0.72)], [x(0.35), y(0.73)],
        [x(0.40), y(0.63)], [x(0.34), y(0.55)], [x(0.25), y(0.54)]];
      P.layer(stone, C.blue, { ...lip, alpha: 0.96 });
      P.layer([stone[0], stone[1], stone[2], [x(0.30), y(0.65)]], '#b8a99d', lip);
    }
    P.draw(() => {
      const inks = [rgba('#6a5351', 0.65), rgba('#e9d8b8', 0.78), rgba('#90776e', 0.72)];
      for (let i = 0, n = Math.round(12 + b.h * 4); i < n; i++) {
        flecks(g, x(r()), y(r()), r, 0.18 + r() * 0.44, 9, inks);
      }
      if (saddle) {
        for (let i = 1; i <= 10; i++) {
          const t = i / 11;
          g.strokeStyle = rgba('#8a766f', 0.50);
          g.lineWidth = 0.07;
          g.beginPath();
          g.moveTo(x(0.03), y(t));
          g.lineTo(x(0.30 + 0.18 * r()), y(t + 0.013));
          g.moveTo(x(0.70), y(t + 0.018));
          g.lineTo(x(0.99), y(t + 0.031));
          g.stroke();
        }
      }
    });
  }, ['bottom', 'top'], [-0.89, 0.45]);
}

function roadPanel(length, seed, marked = false, saddle = false, offset = [0, 0]) {
  const g = groupAt(construction, marked ? 'Road with two scored lines and an off-centre stone' : 'Rigid road panel');
  const w = ROAD_WIDTH / 2;
  const outline = saddle
    ? [[-w, 0], [w, 0], [w - 0.03, length * 0.20], [w - 0.20, length * 0.49],
      [w - 0.48, length * 0.73], [w - 0.92, length], [-w + 0.63, length],
      [-w + 0.37, length * 0.65], [-w + 0.06, length * 0.28]]
    : [[-w + offset[0], 0], [w + offset[0], 0], [w + offset[1], length], [-w + offset[1], length]];
  const panel = cut(outline, roadPrint(marked, saddle), seed);
  panel.rotation.x = -Math.PI / 2;
  panel.position.y = -stock / 2;
  g.add(panel);
  return g;
}

const road = [
  roadPanel(REAR_LENGTH, 129, false, false, [-1.30, -0.64]), roadPanel(REAR_LENGTH, 136, false, false, [-0.64, 0]), roadPanel(MID_LENGTH, 147, true),
  roadPanel(FRONT_LENGTHS[0], 151), roadPanel(FRONT_LENGTHS[1], 162),
];
[
  BACK_Z, BACK_Z - REAR_LENGTH, MID_LENGTH / 2, -MID_LENGTH / 2, -MID_LENGTH / 2 - FRONT_LENGTHS[0],
].forEach((z, i) => road[i].position.set(0, GRADE, z));

function ramp() {
  const tread = roadPanel(RAMP_RUN / Math.cos(RAMP_ANGLE), 173, false, true);
  tread.name = 'Outer saddle · 14° tread';
  tread.position.set(0, DOCK_Y, DOCK_Z);
  tread.rotation.x = -RAMP_ANGLE;
  for (const [i, x] of [-1.49, 1.49].entries()) {
    const front = Math.max(0.12, GRADE);
    const peak = DOCK_Y - stock / Math.cos(RAMP_ANGLE);
    const outline = [[0, 0], [RAMP_RUN, 0], [RAMP_RUN, front], [0, peak]];
    const aperture = [[2.3, 0.33], [8.92, 0.33], [8.57, 1.35], [3.4, 2.61], [2.3, 2.70]];
    const rib = cut(outline, cutPrint(strata(C.slate[1 + i], 251 + i)), 251 + i, { holes: [aperture] });
    rib.name = 'Open saddle stringer';
    rib.position.set(x, 0.012, DOCK_Z);
    rib.rotation.y = Math.PI / 2;
    construction.add(rib);
  }
  return tread;
}
const saddle = ramp();

function stack(x, z, yaw, widths, heights, seed, initial, spacing = 0.70) {
  const layers = widths.map((w, i) => ({
    pts: sail(w, heights[i], seed + 37 * i, widths.length === 4 && heights[i] < 5 ? 0.61 : 0.36 * Math.sin(seed)),
    paint: cutPrint(strata(C.slate[Math.min(i, 3)], seed + 37 * i, 'sail')),
    d: i * spacing, dx: 0.22 * Math.sin(seed + 2.5 * i),
  }));
  const handles = H.stack(x, z, layers, { yaw, edge: 0, res: 1.04, effects: 1, level: true });
  return handles.map((handle, i) => {
    const sheet = handle.pivot.children[0];
    sheet.geometry.scale(1, 1, stock / sheet.userData.card.thickness);
    sheet.userData.card.thickness = stock;
    sheet.material[1] = edgeMaterial;
    sheet.material[2] = sheet.material[0];
    handle.group.position.y = 0.014;
    handle.pivot.rotation.x = initial[i];
    return handle;
  });
}

const walls = [
  { name: 'Left wall', axis: 'x', side: -1, start: [0.14, 0.21, 0.24, 0.28],
    pieces: stack(-9.57, 0.62, Math.PI / 2, [16.4, 15.2, 13.4, 11.6], [8.4, 6.7, 5.25, 4.28], 731, [0.14, 0.21, 0.24, 0.28], 1.46) },
  { name: 'Right wall', axis: 'x', side: 1, start: [0.17, 0.24, 0.28, 0.29],
    pieces: stack(9.49, 0.49, -Math.PI / 2, [15.7, 14.1, 12.2, 11.0], [7.4, 6.25, 5.1, 4.27], 842, [0.17, 0.24, 0.28, 0.29], 1.46) },
  { name: 'Rear wall', axis: 'z', side: 1, start: [0.05, 0.12, 0.16, 0.14],
    pieces: stack(-3.60, 9.46, Math.PI, [6.95, 6.8, 7.0, 8.9], [4.5, 3.36, 2.98, 2.84], 963, [0.05, 0.12, 0.16, 0.14], 0.55) },
  { name: 'Forward wall', axis: 'z', side: -1, start: [0.08, 0.10, 0.16, 0.19],
    pieces: stack(3.9, -9.10, 0, [6.8, 6.65, 7.2, 8.8], [4.4, 3.55, 3.02, 2.93], 1087, [0.08, 0.10, 0.16, 0.19], 0.55) },
];
walls.forEach(({ name, pieces }) => pieces.forEach((p, i) => { p.group.name = name + ' · sail ' + (i + 1); }));

const grass = [];
const dust = [];
function garnish(kind, w, height, seed) {
  const base = C.slate[seed % 4];
  const outline = crag(w, height, seed);
  const ink = cutPrint(strata(base, seed));
  const opt = options(seed, { paint: ink, pxPerUnit: 41 });
  switch (kind) {
    case 'Crossed rock':
      return crossCard(outline, { ...opt, halves: 'front', angle: 64,
        second: { pts: crag(w * 0.73, height * 0.76, seed + 47), paint: cutPrint(strata(C.slate[2], seed + 47)) } });
    case 'Crack liner':
    case 'Ridge cap':
      return layeredCard([
        { pts: outline, paint: ink, z: -0.11 },
        { pts: crag(w * 0.85, height * 0.73, seed + 28), paint: cutPrint(strata(mix(base, '#ac9b99', 0.24), seed + 28)), z: 0.05 },
      ], opt);
    case 'Loose chips':
      return fanCard(outline, { ...opt, rear: { pts: crag(w * 0.72, height * 1.18, seed + 3), scale: 1, dz: -0.21, shift: 0.25 } });
    case 'Weathered fold': {
      const g = new THREE.Group();
      const a = cut(sail(w * 0.61, height, seed), ink, seed);
      const b = cut(crag(w * 0.56, height * 0.88, seed + 6), cutPrint(strata(C.slate[3], seed + 6)), seed + 6);
      a.position.x = -w * 0.23;
      b.position.x = w * 0.22;
      a.rotation.y = -0.52;
      b.rotation.y = 0.57;
      g.add(a, b);
      return g;
    }
    case 'Paper grass': {
      const pts = [[-0.28*w, 0], [0.32*w, 0], [0.52*w, 0.62*height], [0.33*w, 0.68*height],
        [0.17*w, 0.32*height], [0.15*w, 0.96*height], [-0.01*w, height],
        [-0.10*w, 0.35*height], [-0.32*w, 0.78*height], [-0.52*w, 0.73*height]];
      return fanCard(pts, { ...opt, paint: cutPrint(strata('#9c8a70', seed, 'grass')),
        rear: { scale: 0.91, shift: -0.1, dz: -0.17 } });
    }
    case 'Lichen': {
      const pts = sail(w, height, seed);
      const face = (col, i) => printCard(pts, { sheet: paper.sheet, seed: seed + i,
        pxPerUnit: 39, paint: cutPrint(strata(col, seed + i)) }).canvas;
      return extrudedLayerStack(pts, { paper, seed, edgeColor: C.ink, bevel: 0,
        layers: ['#5d504c', '#7c7771', '#a0a69a'].map((color, i) => ({
          depth: figureStock * 0.53, color, faceCanvas: face(color, i), z: i * 0.041, scale: 1 - i * 0.085,
        })) });
    }
    default:
      return cut(outline, ink, seed, { pxPerUnit: 42 });
  }
}

const clusterZones = [
  // Left and right flanks, rear approach, far saddle, and the three frame-edge groups.
  [[-10.1, 4.5, 1.05], [-9.8, -3.4, 1.36], [-14.0, -7.1, 1.65], [-15.7, 1.4, 1.22], [-19.7, -3.0, 1.9], [-8.0, -9.2, 1.05]],
  [[9.4, -3.3, 1.22], [10.3, 2.8, 1.23], [14.0, -0.9, 1.56], [15.7, -8.5, 1.64], [20.5, -6.2, 1.65], [12.0, 7.5, 0.89]],
  [[-11.8, 7.4, 1.27], [-5.2, 12.2, 0.92], [0.1, 10.6, 1.08], [6.2, 9.0, 0.83]],
  [[-12.0, -15.4, 1.74], [-7.1, -16.2, 1.36], [-4.9, -11.8, 1.04], [5.8, -13.8, 1.23], [10.7, -15.4, 1.56]],
  [[-7.6, 14.1, 0.70], [10.2, 11.8, 0.91], [14.6, 10.3, 0.92]],
];

function addCluster([cx, cz, size], n, zone) {
  const seed = 1409 + n * 127;
  const r = rng(seed);
  const kinds = ['Ridge cap', 'Crossed rock', 'Crack liner', 'Loose chips',
    n % 2 ? 'Lichen' : 'Weathered fold', zone === 2 ? 'Road shoulder' : 'Low rock'];
  if ([2, 9, 17].includes(n)) kinds[5] = 'Paper grass';
  const offsets = [[-1.2, -0.75], [0.55, -0.95], [1.57, -0.1], [-1.46, 0.87], [0.22, 1.07], [1.16, 1.31]];
  const dims = [[3.7, 2.48], [2.6, 2.65], [2.92, 1.77], [1.46, 0.85], [1.59, 0.77], [1.31, 0.56]];
  for (const [i, kind] of kinds.entries()) {
    const x = cx + (offsets[i][0] + r() * 0.38) * size;
    const z = cz + (offsets[i][1] + r() * 0.36) * size;
    const w = dims[i][0] * size * (0.83 + r() * 0.27);
    const ht = dims[i][1] * size * (0.84 + r() * 0.25);
    const face = Math.atan2(H.camera.position.x - x, H.camera.position.z - z);
    const yaw = face + (r() - 0.5) * 0.61 + (i === 1 ? 0.48 : 0);
    if (i === 0 && [1, 5, 8, 14, 16, 20, 23].includes(n)) {
      const rows = stack(x, z, yaw, [w * 1.48, w * 1.38, w * 1.25], [ht * 1.11, ht * 0.83, ht * 0.57],
        seed + i, [0.08, 0.18, 0.21], Math.max(0.36, 0.46 * size));
      for (const row of rows) row.group.name = 'Three-sail fault';
      continue;
    }
    const outer = groupAt(construction, kind, x, 0.024, z, yaw);
    const prop = garnish(kind, w, ht, seed + i * 17);
    prop.rotation.x = kind === 'Lichen' ? 1.36 : kind === 'Road shoulder' ? 1.09 : (r() - 0.28) * 0.29;
    outer.add(prop);
    if (kind === 'Paper grass') grass.push(prop);
  }
}

let clusterNumber = 0;
clusterZones.forEach((zone, j) => zone.forEach((p) => addCluster(p, clusterNumber++, j)));
for (const [index, [sx, sy, w, ht]] of [
  [-0.80, -1.061, 6.6, 1.0], [0.70, -1.062, 6.4, 1.02], [0.96, -1.053, 5.2, 0.89],
].entries()) {
  const p = H.groundAt(sx, sy);
  const near = garnish(index === 2 ? 'Weathered fold' : 'Crack liner', w, ht, 5129 + index * 17);
  const g = groupAt(construction, 'Bottom edge slate', p.x, 0.04, p.z, YAW + (index - 1) * 0.18);
  near.rotation.x = 0.27;
  g.add(near);
}

const smooth = (a, b, t) => {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};
const ease = (a, b, t) => {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * x * (x * (6 * x - 15) + 10);
};

function makeGate(name, x, z, yaw, width, seed) {
  const root = groupAt(construction, name, x, 0.015, z);
  const outline = [[0, 0], [width, 0], [width, 0.71], [width - 0.36, 1.09],
    [width * 0.62, 1.40], [width * 0.34, 1.19], [width * 0.09, 1.57], [0, 1.42]];
  for (let layer = 0; layer < 2; layer++) {
    const pts = outline.map(([px, y]) => [px, y * (1 - layer * 0.21)]);
    const panel = cut(pts, cutPrint(strata(C.slate[layer + 1], seed + layer), ['left', 'bottom']), seed + layer);
    panel.position.z = layer * 0.11;
    root.add(panel);
  }
  root.rotation.y = yaw;
  return root;
}
const rearGate = makeGate('Rear gate · side crease', -2.23, 4.76, Math.PI / 2, 4.50, 6013);
const frontGate = makeGate('Forward gate · side crease', 2.23, -2.12, -Math.PI / 2, 4.50, 6081);

const arch = 0.12 * h;
const WEDGE_TOP = 0.275;
const WEDGE_SLOPE = 0.045;
const WEDGE_Y = -0.245;
const FOLLOWER = 0.87;

function openWedge(pair, index) {
  const { x, z, yaw, length, width } = pair;
  const root = groupAt(construction, pair.name + ' · three-fold wedge', x, WEDGE_Y, z, yaw);
  const topAngle = Math.atan(WEDGE_SLOPE);
  const cheek = [[0, WEDGE_TOP - 0.018], [length, WEDGE_TOP - WEDGE_SLOPE * length - 0.018],
    [length - 0.43, WEDGE_TOP - WEDGE_SLOPE * (length - 0.43) - 0.17],
    [length * 0.52, -0.22], [0.13, -0.25]];
  for (const [i, side] of [-1, 1].entries()) {
    const seed = 6211 + i + index * 23;
    const sidePanel = cut(cheek, cutPrint(strata(C.slate[1 + i], seed), ['top', 'left']), seed);
    sidePanel.position.x = side * (width / 2 - stock / 2);
    sidePanel.rotation.y = -Math.PI / 2;
    root.add(sidePanel);
  }
  const cap = cut([
    [-width / 2, 0], [width / 2, 0], [width / 2, length / Math.cos(topAngle) - 0.28],
    [width * 0.39, length / Math.cos(topAngle)], [-width * 0.39, length / Math.cos(topAngle)],
    [-width / 2, length / Math.cos(topAngle) - 0.28],
  ], cutPrint(strata(C.slate[3], 6449 + index, 'sail'), ['left', 'right', 'bottom']), 6449 + index);
  cap.rotation.x = Math.PI / 2 + topAngle;
  cap.position.set(0, WEDGE_TOP - stock * Math.cos(topAngle) / 2, -stock * Math.sin(topAngle) / 2);
  // This lid is wound upward by the wedge. Its reverse face is the working surface.
  root.add(cap);
  return root;
}

const quadrant = [
  { name: 'Left', x: -5.22, z: 1.47, yaw: Math.PI / 2, length: 5.75, width: 2.25, footX: -1.02, footZ: 0.42, turn: 1 },
  { name: 'Right', x: 5.22, z: 0.29, yaw: -Math.PI / 2, length: 5.75, width: 2.25, footX: 1.02, footZ: -0.40, turn: -1 },
  { name: 'Rear', x: -0.97, z: 6.66, yaw: Math.PI, length: 5.65, width: 1.66, footX: -0.97, footZ: 0.79, turn: 1 },
  { name: 'Front', x: 0.97, z: -6.16, yaw: 0, length: 8.35, width: 1.64, footX: 0.97, footZ: -0.84, turn: 1 },
];
quadrant.forEach((q, index) => {
  q.wedge = openWedge(q, index);
  q.follower = groupAt(road[2], q.name + ' · hinged bearing rib', q.footX, -stock, -MID_LENGTH / 2 + q.footZ);
  const pts = [[-0.345, 0], [0.345, 0], [0.315, FOLLOWER], [-0.315, FOLLOWER]];
  q.follower.add(cut(pts, cutPrint(strata(C.slate[2], 6701 + index)), 6701 + index));
});

// Two opposite pairs of equal links keep the middle panel level. The base
// pins are on the floor and the moving pins share the same Z translation.
const links = [];
for (const [i, x] of [-1.48, 1.48].entries()) {
  for (const [j, z] of [-0.72, 0.70].entries()) {
    const outline = [[0, -0.32], [RUN * 0.64, -0.35], [RUN - 0.26, -0.23], [RUN, -0.12],
      [RUN, 0.02], [0.19, 0.02], [0, -0.09]];
    const arm = cut(outline, cutPrint(strata(C.slate[i + j], 6821 + i * 17 + j)), 6821 + i * 17 + j);
    const root = groupAt(construction, 'Parallel linkage · ground pin', x, -0.075, z + RUN, Math.PI / 2);
    root.add(arm);
    links.push(root);
  }
}

function shiftAt(rise) {
  return RUN - Math.sqrt(RUN * RUN - rise * rise);
}

function toeAt(q, rise, hingeAngle) {
  const z = shiftAt(rise) + q.footZ + q.turn * (
    FOLLOWER * Math.cos(hingeAngle) - stock / 2 * Math.sin(hingeAngle)
  );
  const y = GRADE + rise - stock - FOLLOWER * Math.sin(hingeAngle) - stock / 2 * Math.cos(hingeAngle);
  const distance = (q.footX - q.x) * Math.sin(q.yaw) + (z - q.z) * Math.cos(q.yaw);
  const across = (q.footX - q.x) * Math.cos(q.yaw) - (z - q.z) * Math.sin(q.yaw);
  return { y, distance, across };
}

function wedgeHeight(pitch, distance) {
  const s = Math.sin(pitch);
  const c = Math.cos(pitch);
  return WEDGE_Y + (WEDGE_TOP + distance * (s - WEDGE_SLOPE * c)) / (c + WEDGE_SLOPE * s);
}

function bearingPitch(toe) {
  let left = -0.30;
  let right = 1.03;
  for (let i = 0; i < 33; i++) {
    const angle = (left + right) / 2;
    if (wedgeHeight(angle, toe.distance) < toe.y) left = angle;
    else right = angle;
  }
  return (left + right) / 2;
}

const FOLLOW_AT_CONTACT = 0.14;
const FOLLOW_AT_TOP = 1.24;
const CONTACT_TIME = 10.65;
const LIFT_END = 12.6;
const PRIME_START = bearingPitch(toeAt(quadrant[0], arch, FOLLOW_AT_CONTACT));
const PRIME_END = bearingPitch(toeAt(quadrant[0], LIFT, FOLLOW_AT_TOP));

const roadState = { rise: 0, shift: 0, frontPitch: 0, joinZ: -6.0, joinY: GRADE, bearings: [] };
function layRoad(rise, frontPitch) {
  const shift = shiftAt(rise);
  const rearZ = MID_LENGTH / 2 + shift;
  const horizontal = BACK_Z - rearZ;
  const distance = Math.hypot(horizontal, rise);
  const heading = Math.atan2(rise, horizontal);
  const bend = Math.acos(clamp(distance / (2 * REAR_LENGTH), -1, 1));
  const lower = heading + bend;
  const upper = heading - bend;
  road[0].rotation.x = lower;
  road[1].position.set(0, GRADE + REAR_LENGTH * Math.sin(lower), BACK_Z - REAR_LENGTH * Math.cos(lower));
  road[1].rotation.x = upper;
  road[2].position.set(0, GRADE + rise, rearZ);
  road[3].position.set(0, GRADE + rise, shift - MID_LENGTH / 2);
  road[3].rotation.x = frontPitch;
  road[4].position.set(0, road[3].position.y + FRONT_LENGTHS[0] * Math.sin(frontPitch),
    road[3].position.z - FRONT_LENGTHS[0] * Math.cos(frontPitch));
  road[4].rotation.x = -frontPitch * 0.82;
  links.forEach((root) => { root.children[0].rotation.z = Math.asin(rise / RUN); });
  Object.assign(roadState, {
    rise, shift, frontPitch,
    joinZ: road[4].position.z - FRONT_LENGTHS[1] * Math.cos(road[4].rotation.x),
    joinY: road[4].position.y + FRONT_LENGTHS[1] * Math.sin(road[4].rotation.x),
  });
}

function setMechanism(t) {
  const drive = smooth(CONTACT_TIME, LIFT_END, t);
  const followerAngle = t < CONTACT_TIME
    ? lerp(0.02, FOLLOW_AT_CONTACT, smooth(10.03, CONTACT_TIME, t))
    : lerp(FOLLOW_AT_CONTACT, FOLLOW_AT_TOP, 1 - (1 - drive) ** 1.48);
  const primaryPitch = lerp(PRIME_START, PRIME_END, drive);
  const primaryDistance = quadrant[0].footX - quadrant[0].x;
  // The first sloping face imposes the rise; the three companion creases are
  // linked to that bearing height. Before engagement there is only the bow.
  const rise = t < CONTACT_TIME ? arch * smooth(6.70, 8.99, t)
    : clamp(wedgeHeight(primaryPitch, primaryDistance) - GRADE + stock
      + FOLLOWER * Math.sin(followerAngle) + stock / 2 * Math.cos(followerAngle), arch, LIFT);
  const bow = 0.075 * smooth(7.1, 8.85, t) * (1 - smooth(10.6, 12.58, t));
  const landing = 0.040 * smooth(10.66, 12.2, t) * (1 - smooth(12.24, 13, t));
  layRoad(rise, bow - landing);
  roadState.bearings = quadrant.map((q, i) => {
    const toe = toeAt(q, rise, followerAngle);
    const engaged = i === 0 ? primaryPitch : bearingPitch(toe);
    const entry = smooth(9.97, CONTACT_TIME, t);
    const pitch = t >= CONTACT_TIME ? engaged : lerp(-0.088, bearingPitch(toe), entry);
    q.wedge.rotation.x = -pitch;
    q.follower.rotation.x = q.turn * (Math.PI / 2 + followerAngle);
    const y = wedgeHeight(pitch, toe.distance);
    return { gap: toe.y - y, along: (y - WEDGE_Y) * Math.sin(pitch) + toe.distance * Math.cos(pitch),
      across: toe.across, length: q.length, width: q.width };
  });
}

const wallMarks = [
  { cross: 1.20, end: 8.63, over: [0.39, 0.49, 0.59, 0.87], closure: [0.62, 0.72, 0.81, 1.09], locked: [0.93, 1.02, 1.07, 1.38] },
  { cross: 1.20, end: 8.63, over: [0.40, 0.48, 0.60, 0.91], closure: [0.60, 0.72, 0.81, 1.11], locked: [0.95, 1.03, 1.09, 1.40] },
  { cross: 5.40, end: 8.65, over: [0.20, 0.42, 0.62, 0.67], closure: [0.36, 0.54, 0.72, 0.82], locked: [0.76, 0.96, 1.10, 1.19] },
  { cross: 7.60, end: 8.65, over: [0.18, 0.27, 0.35, 0.47], closure: [0.41, 0.55, 0.72, 0.95], locked: [0.72, 0.94, 1.10, 1.24] },
];
function foldWalls(t) {
  walls.forEach(({ pieces, start }, n) => {
    const mark = wallMarks[n];
    pieces.forEach((p, i) => {
      const nearRoad = n < 2;
      const first = smooth(nearRoad ? 0.17 : mark.cross - 1.17, mark.cross, t);
      const close = smooth(nearRoad ? 2.5 : mark.cross, mark.end, t);
      const collapse = smooth(9.98, 12.6, t);
      p.pivot.rotation.x = start[i] + (mark.over[i] - start[i]) * first
        + (mark.closure[i] - mark.over[i]) * close + (mark.locked[i] - mark.closure[i]) * collapse;
    });
  });
  rearGate.rotation.y = lerp(Math.PI / 2, 0, ease(3.75, 5.40, t));
  rearGate.rotation.x = 1.55 * smooth(9.99, 10.66, t);
  frontGate.rotation.x = -1.55 * smooth(10.00, 10.65, t);
  frontGate.rotation.y = -lerp(Math.PI / 2, Math.PI, 0.72 * ease(4.6, 6, t)
    + 0.10 * ease(6.2, 7.60, t) + 0.18 * ease(7.84, 8.65, t));
}

const dustMaterial = cutPrint(strata('#8b7670', 7111));
for (const [i, [x, z]] of [[-8.6, 5.7], [-6.7, 10.2], [8.0, -9.5], [5.4, -13.9]].entries()) {
  const node = groupAt(construction, 'Low drifting paper dust', x, 0.095, z, YAW);
  const piece = cut(crag(0.31 + i * 0.025, 0.16 + 0.017 * i, 7111 + i), dustMaterial, 7111 + i,
    { thickness: figureStock, pxPerUnit: 76 });
  piece.castShadow = false;
  node.add(piece);
  dust.push({ node, x, z });
}
const cloud = cut(sail(9.1, 5.1, 7311), cutPrint(strata('#75646c', 7311)), 7311);
cloud.name = 'Offscreen opaque cloud caster';
cloud.position.set(-14.5, 22.8, -8.2);
cloud.rotation.x = -Math.PI / 2;
construction.add(cloud);

function setLife(t) {
  for (const [i, prop] of grass.entries()) prop.rotation.x = 0.047 + rad(2) * Math.sin(t * Math.PI * 2 / (3.4 + i * 0.62) + 2 * i);
  for (const [i, { node, x, z }] of dust.entries()) {
    const d = (t - 7.5) * (0.071 + i * 0.015);
    node.position.set(x + d, 0.096 + 0.028 * Math.sin(t * 1.48 + i * 2.3), z - d * 0.68);
    node.rotation.x = 0.82 + 0.09 * Math.sin(t * 1.4 + i);
  }
  cloud.position.x = -14.5 + (t - 7.5) * 0.08 * h;
}

function cameraAt(t) {
  const pull = 0.45 * h * ease(0, 6, t);
  const lift = 0.80 * h * ease(10, 13, t);
  H.target.set(CAM_TARGET[0], CAM_TARGET[1] + lift, CAM_TARGET[2]);
  const radius = (CAM_DISTANCE - pull) * Math.cos(PITCH);
  H.camera.position.set(H.target.x + radius * Math.sin(YAW),
    H.target.y + (CAM_DISTANCE - pull) * Math.sin(PITCH), H.target.z + radius * Math.cos(YAW));
  H.camera.lookAt(H.target);
  H.camera.updateMatrixWorld();
  window.__papercraft.post.focus.set(
    0, GRADE + roadState.rise * 0.83 + 0.44, lerp(1.45, -1.25, smooth(1.2, 8.4, t)),
  );
}

function seek(t) {
  const time = clamp(Number(t) || 0, 0, 15);
  foldWalls(time);
  setMechanism(time);
  setLife(time);
  cameraAt(time);
  window.__papercraft.post.render(time);
}

H.start();
H.renderer.setAnimationLoop(null);
seek(0);
window.__film = { ready: true, seek };
