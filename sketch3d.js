// 3D-визуализация поперечных профилей улиц (по ширинам из перечня и конструкциям тип А / тип Б).
// Реалистичный режим: PBR-материалы с процедурными текстурами и рельефом, небо, мягкие тени, затенение (AO).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const host = document.getElementById('sk3d');
const MOB = matchMedia('(max-width:760px)').matches || /Mobi|Android|iPhone|iPad/.test(navigator.userAgent);

const VARIANTS = {
  iv_sw: { title: 'Улица IV категории с тротуарами', road: 7.0, sh: 2.0, sw: 1.5, mark: true, note: 'Покрытие 7,0 м · обочины 2,0 м · тротуары 1,5 м · земляное полотно ТИП-2' },
  iv:    { title: 'Улица IV категории без тротуаров', road: 7.0, sh: 2.0, sw: 0, mark: true, note: 'Покрытие 7,0 м · обочины 2,0 м · земляное полотно ТИП-1' },
  pr:    { title: 'Проезд', road: 3.5, sh: 1.0, sw: 0, mark: false, note: 'Покрытие 3,5 м · обочины 1,0 м · земляное полотно ТИП-4' },
  walk:  { title: 'Отдельный тротуар', road: 0, sh: 0, sw: 1.5, mark: false, walkOnly: true, note: 'Пешеходная дорожка 1,5 м · земляное полотно ТИП-1' },
};
// [название, толщина м, текстура разреза, цвет в легенде]
const LAYERS = {
  A: [['Мелкозернистый асфальтобетон', 0.05, 'fine', 0x2c2e31], ['Крупнозернистый асфальтобетон', 0.10, 'coarse', 0x35373a], ['Крупнозернистый асфальтобетон', 0.12, 'coarse', 0x3b3d41],
      ['ЩГПС С6', 0.20, 'shch', 0xa8987c], ['Георешётка Triax 1520-L', 0.0, 'grid', 0x111111], ['Гравийная смесь С4 (ПГС)', 0.25, 'pgs', 0x9f937e]],
  B: [['Мелкозернистый асфальтобетон', 0.05, 'fine', 0x2c2e31], ['Крупнозернистый асфальтобетон', 0.08, 'coarse', 0x35373a],
      ['ЩГПС С6', 0.20, 'shch', 0xa8987c], ['Георешётка Triax 1520-L', 0.0, 'grid', 0x111111], ['Гравийная смесь С4 (ПГС)', 0.30, 'pgs', 0x9f937e]],
};
const WALK_LAYERS = [['Тротуарная плитка', 0.08, 'tilecut', 0xb3b1ab], ['Выравнивающий слой', 0.05, 'sandcut', 0xd6c7a3], ['Основание', 0.15, 'shch', 0xa8987c], ['Подстилающий слой', 0.15, 'sandcut', 0xd2c29d]];
const EX = 3;          // вертикальное увеличение слоёв на разрезе, чтобы их было видно
const LEN = 190;       // длина улицы, м (дальше уходит в дымку)

// ---------- рендерер, небо, свет ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOB ? 1.75 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.75;
host.appendChild(renderer.domElement);
host.after(document.getElementById('skLeg')); // легенда с номерами под моделью
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xbfd2e6, 0.0072);
const cam = new THREE.PerspectiveCamera(36, 1, 0.1, 4000);
const ctl = new OrbitControls(cam, renderer.domElement);
ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.47; ctl.minDistance = 3; ctl.maxDistance = 80;

const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 38), THREE.MathUtils.degToRad(-40));
function makeSky(scale) {
  const s = new Sky(); s.scale.setScalar(scale);
  const u = s.material.uniforms;
  u.turbidity.value = 4.5; u.rayleigh.value = 1.2; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8;
  u.sunPosition.value.copy(sunDir); return s;
}
scene.add(makeSky(3000));
{ // освещение от неба: рассеянный свет и отражения
  const pm = new THREE.PMREMGenerator(renderer); const sk = new THREE.Scene(); sk.add(makeSky(1000));
  scene.environment = pm.fromScene(sk, 0, 0.1, 2000).texture; pm.dispose();
}
if ('environmentIntensity' in scene) scene.environmentIntensity = 0.8;
scene.add(new THREE.HemisphereLight(0xdfeeff, 0x8f7b5e, 0.25));
const sun = new THREE.DirectionalLight(0xfff0dc, 3.0);
sun.castShadow = true;
sun.shadow.mapSize.set(MOB ? 2048 : 4096, MOB ? 2048 : 4096);
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 170 });
scene.add(sun, sun.target);
function placeSun(cx, cz) { sun.target.position.set(cx, 0, cz); sun.position.copy(sunDir).multiplyScalar(85).add(sun.target.position); }

// ---------- случайные числа (стабильная раскладка) ----------
let seed = 7;
const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rr = (a, b) => a + rnd() * (b - a);
const pick = a => a[Math.floor(rnd() * a.length)];

// ---------- процедурные текстуры ----------
const TS = MOB ? 256 : 512;
function cv(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
function heightToNormal(hc, k) {
  const n = hc.width, s = hc.getContext('2d').getImageData(0, 0, n, n).data;
  const o = cv(n), ox = o.getContext('2d'), d = ox.createImageData(n, n);
  const H = (x, y) => s[(((y + n) % n) * n + ((x + n) % n)) * 4] / 255;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const nx = -(H(x + 1, y) - H(x - 1, y)) * k, ny = (H(x, y + 1) - H(x, y - 1)) * k, l = Math.hypot(nx, ny, 1), i = (y * n + x) * 4;
    d.data[i] = (nx / l * .5 + .5) * 255; d.data[i + 1] = (ny / l * .5 + .5) * 255; d.data[i + 2] = (1 / l * .5 + .5) * 255; d.data[i + 3] = 255;
  }
  ox.putImageData(d, 0, 0); return o;
}
function tex(draw, { n = TS, normal = 0, tile = 1 } = {}) {
  const c = cv(n), x = c.getContext('2d'), h = cv(n), hx = h.getContext('2d');
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, n, n);
  draw(x, hx, n);
  const T = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; t.repeat.set(1 / tile, 1 / tile); return t; };
  const r = { map: T(new THREE.CanvasTexture(c)) }; r.map.colorSpace = THREE.SRGBColorSpace;
  if (normal) r.normalMap = T(new THREE.CanvasTexture(heightToNormal(h, normal)));
  return r;
}
// рисует фигуру с переносом через края, чтобы текстура была бесшовной
function wrap(n, x, y, r, f) { for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) if (x + dx > -r && x + dx < n + r && y + dy > -r && y + dy < n + r) f(x + dx, y + dy); }
const g3 = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
function speck(x, n, cnt, lo, hi, a = .5) { for (let i = 0; i < cnt; i++) { x.fillStyle = g3(rr(lo, hi), a); x.fillRect(rnd() * n, rnd() * n, 1, 1); } }
function stones(x, hx, n, cnt, rmin, rmax, colFn, angular = true, hk = 1) {
  for (let i = 0; i < cnt; i++) {
    const cx = rnd() * n, cy = rnd() * n, r = rr(rmin, rmax), k = angular ? Math.floor(rr(5, 8)) : 12, col = colFn();
    const pts = [], a0 = rnd() * 6.28, el = rr(.7, 1);
    for (let j = 0; j < k; j++) { const a = a0 + j / k * 6.283, rj = r * (angular ? rr(.7, 1.05) : rr(.92, 1.02)); pts.push([Math.cos(a) * rj, Math.sin(a) * rj * el]); }
    wrap(n, cx, cy, r, (px, py) => {
      x.beginPath(); pts.forEach(([a, b], j) => j ? x.lineTo(px + a, py + b) : x.moveTo(px + a, py + b)); x.closePath();
      x.fillStyle = col; x.fill(); x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = Math.max(1, r * .12); x.stroke();
      const gr = hx.createRadialGradient(px - r * .2, py - r * .2, 0, px, py, r); gr.addColorStop(0, g3(128 + 110 * hk)); gr.addColorStop(1, g3(110));
      hx.beginPath(); pts.forEach(([a, b], j) => j ? hx.lineTo(px + a, py + b) : hx.moveTo(px + a, py + b)); hx.closePath(); hx.fillStyle = gr; hx.fill();
    });
  }
}
function blotches(x, n, cnt, rmin, rmax, colFn) {
  for (let i = 0; i < cnt; i++) { const cx = rnd() * n, cy = rnd() * n, r = rr(rmin, rmax), c = colFn();
    wrap(n, cx, cy, r, (px, py) => { const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); }); }
}
const k2 = TS / 512; // плотность деталей не зависит от размера текстуры
seed = 11;
const TX = {
  asphalt: tex((x, hx, n) => {
    x.fillStyle = '#2f3134'; x.fillRect(0, 0, n, n);
    blotches(x, n, 30, n * .08, n * .25, () => g3(rr(30, 70), .12));
    speck(x, n, n * n * .35, 20, 90, .55); speck(hx, n, n * n * .2, 90, 170, .6);
    stones(x, hx, n, 900 * k2 * k2, 1.2 * k2, 3.2 * k2, () => g3(rr(80, 140)), true, .6);
  }, { normal: 1.6, tile: 2 }),
  gravel: tex((x, hx, n) => {
    x.fillStyle = '#6f6d68'; x.fillRect(0, 0, n, n); speck(x, n, n * n * .2, 60, 140, .5);
    stones(x, hx, n, n * n / 55, n / 110, n / 42, () => pick([hsl(30, 5, rr(50, 72)), hsl(35, 8, rr(55, 75)), hsl(210, 5, rr(45, 66)), hsl(25, 8, rr(42, 60))]), true, 1);
  }, { normal: 4.5, tile: 1 }),
  grass: tex((x, hx, n) => {
    x.fillStyle = '#4b6f2c'; x.fillRect(0, 0, n, n);
    blotches(x, n, 40, n * .05, n * .2, () => hsl(rr(70, 100), 40, rr(22, 40), .35));
    for (let i = 0; i < n * n / 10; i++) { const px = rnd() * n, py = rnd() * n, a = rr(-1.9, -1.2), l = rr(3, n / 50) ; x.strokeStyle = hsl(rr(72, 105), rr(35, 60), rr(20, 46), .85); x.lineWidth = rr(.6, 1.6);
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); hx.strokeStyle = g3(rr(140, 220)); hx.beginPath(); hx.moveTo(px, py); hx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); hx.stroke(); }
  }, { normal: 1.2, tile: 1 }),
  dry: tex((x, hx, n) => { // сухая степная трава и грунт за обочиной
    x.fillStyle = '#a99a72'; x.fillRect(0, 0, n, n);
    blotches(x, n, 50, n * .05, n * .22, () => pick([hsl(40, 30, rr(45, 62), .4), hsl(70, 25, rr(35, 48), .35), hsl(32, 25, rr(55, 68), .4)]));
    speck(x, n, n * n * .25, 110, 200, .3);
    for (let i = 0; i < n * n / 14; i++) { const px = rnd() * n, py = rnd() * n, a = rr(-2.2, -.9), l = rr(3, n / 40) ; x.strokeStyle = pick([hsl(rr(38, 55), rr(30, 45), rr(45, 68), .8), hsl(rr(70, 95), 30, rr(30, 42), .7)]); x.lineWidth = rr(.6, 1.3);
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); hx.strokeStyle = g3(rr(140, 220)); hx.beginPath(); hx.moveTo(px, py); hx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); hx.stroke(); }
  }, { normal: 1.3, tile: 2.5 }),
  paving: tex((x, hx, n) => { // брусчатка 200×100 мм с перевязкой
    const cols = 6, rows = 12, bw = n / cols, bh = n / rows;
    x.fillStyle = '#5b5a57'; x.fillRect(0, 0, n, n); hx.fillStyle = g3(40); hx.fillRect(0, 0, n, n);
    for (let r = 0; r < rows; r++) for (let c = -1; c <= cols; c++) {
      const ox = c * bw + (r % 2) * bw / 2, oy = r * bh, j = 1.5 * k2;
      const v = rnd() < .09 ? rr(95, 112) : rr(158, 182), w = rr(-4, 4);
      x.fillStyle = `rgb(${v + 4 + w | 0},${v + 2 + w | 0},${v - 2 | 0})`; x.fillRect(ox + j, oy + j, bw - 2 * j, bh - 2 * j);
      const g = hx.createLinearGradient(0, oy, 0, oy + bh); g.addColorStop(0, g3(150)); g.addColorStop(.12, g3(215)); g.addColorStop(.88, g3(215)); g.addColorStop(1, g3(150));
      hx.fillStyle = g; hx.fillRect(ox + j, oy + j, bw - 2 * j, bh - 2 * j);
    }
    speck(x, n, n * n * .25, 90, 200, .18); speck(hx, n, n * n * .1, 160, 240, .3);
  }, { normal: 3.2, tile: 1.2 }),
  brick: tex((x, hx, n) => { // светлый жёлтый кирпич, как в частном секторе Атырау
    const rows = 20, cols = 6, bh = n / rows, bw = n / cols, m = Math.max(1, 1.6 * k2);
    x.fillStyle = '#cfc7b6'; x.fillRect(0, 0, n, n); hx.fillStyle = g3(70); hx.fillRect(0, 0, n, n);
    for (let r = 0; r < rows; r++) for (let c = -1; c <= cols; c++) {
      const ox = c * bw + (r % 2) * bw / 2, oy = r * bh;
      x.fillStyle = hsl(rr(34, 42), rr(40, 55), rr(62, 74)); x.fillRect(ox + m, oy + m, bw - 2 * m, bh - 2 * m);
      hx.fillStyle = g3(rr(185, 210)); hx.fillRect(ox + m, oy + m, bw - 2 * m, bh - 2 * m);
    }
    speck(x, n, n * n * .2, 80, 200, .12);
  }, { normal: 2.2, tile: 1.54 }),
  sheet: tex((x, hx, n) => { // профлист (цвет задаёт материал)
    x.fillStyle = '#f2f2f2'; x.fillRect(0, 0, n, n); speck(x, n, n * n * .05, 200, 255, .3);
    const waves = 8; for (let i = 0; i < n; i++) { const p = (i / n * waves) % 1; const v = p < .2 ? 230 : p < .3 ? 230 - (p - .2) * 1500 : p < .7 ? 80 : p < .8 ? 80 + (p - .7) * 1500 : 230;
      hx.fillStyle = g3(v); hx.fillRect(i, 0, 1, n); x.fillStyle = g3(v > 150 ? 255 : 225, .35); x.fillRect(i, 0, 1, n); }
  }, { normal: 5, tile: 1 }),
  roof: tex((x, hx, n) => { // металлочерепица
    x.fillStyle = '#efefef'; x.fillRect(0, 0, n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i += 2) {
      const px = (i / n * 5) % 1, py = (j / n * 3) % 1; const v = 150 + Math.cos(px * 6.283) * 60 + (py < .12 ? -70 + py * 580 : 0);
      hx.fillStyle = g3(v); hx.fillRect(i, j, 2, 1);
    }
    for (let j = 0; j < 3; j++) { x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(0, j * n / 3, n, n / 60); }
  }, { normal: 4, tile: 1.05 }),
  soil: tex((x, hx, n) => {
    x.fillStyle = '#6f5238'; x.fillRect(0, 0, n, n);
    blotches(x, n, 60, n * .03, n * .14, () => pick([hsl(26, 32, rr(18, 28), .4), hsl(30, 30, rr(38, 48), .35)]));
    speck(x, n, n * n * .3, 40, 120, .3); speck(hx, n, n * n * .3, 60, 200, .5);
    stones(x, hx, n, 300 * k2 * k2, 1.5 * k2, 5 * k2, () => hsl(30, rr(8, 22), rr(40, 62)), false, .8);
  }, { normal: 2.2, tile: 1.6 }),
  concrete: tex((x, hx, n) => {
    x.fillStyle = '#c4c3be'; x.fillRect(0, 0, n, n); blotches(x, n, 30, n * .05, n * .2, () => g3(rr(150, 215), .25));
    speck(x, n, n * n * .2, 120, 220, .25); speck(hx, n, n * n * .05, 0, 80, .6);
  }, { normal: 1, tile: 1 }),
  // разрезы слоёв дорожной одежды
  fine: tex((x, hx, n) => { x.fillStyle = '#1f2123'; x.fillRect(0, 0, n, n); speck(x, n, n * n * .3, 30, 80, .6); stones(x, hx, n, n * n / 60, 2 * k2, 4.5 * k2, () => g3(rr(75, 135)), true, .6); }, { normal: 1.5, tile: .6 }),
  coarse: tex((x, hx, n) => { x.fillStyle = '#1c1e20'; x.fillRect(0, 0, n, n); speck(x, n, n * n * .2, 30, 90, .5); stones(x, hx, n, n * n / 300, 5 * k2, 14 * k2, () => g3(rr(70, 140)), true, 1); }, { normal: 2.5, tile: .8 }),
  shch: tex((x, hx, n) => { x.fillStyle = '#9a8665'; x.fillRect(0, 0, n, n); speck(x, n, n * n * .4, 90, 200, .45); stones(x, hx, n, n * n / 260, 6 * k2, 18 * k2, () => pick([hsl(35, 10, rr(38, 62)), hsl(28, 6, rr(30, 52)), hsl(40, 18, rr(50, 70)), hsl(210, 4, rr(40, 58))]), true, 1); }, { normal: 3, tile: .9 }),
  pgs: tex((x, hx, n) => { x.fillStyle = '#b8a27a'; x.fillRect(0, 0, n, n); speck(x, n, n * n * .5, 130, 220, .4); stones(x, hx, n, n * n / 420, 5 * k2, 20 * k2, () => pick([hsl(30, 12, rr(35, 60)), hsl(22, 22, rr(32, 52)), hsl(210, 6, rr(42, 62)), hsl(38, 25, rr(55, 72))]), false, 1); }, { normal: 3, tile: .9 }),
  sandcut: tex((x, hx, n) => { x.fillStyle = '#c7b086'; x.fillRect(0, 0, n, n); speck(x, n, n * n * .5, 140, 230, .4); speck(hx, n, n * n * .4, 60, 220, .5); }, { normal: 1.5, tile: .4 }),
  tilecut: tex((x, hx, n) => { x.fillStyle = '#aaa8a2'; x.fillRect(0, 0, n, n); speck(x, n, n * n * .3, 120, 210, .3); x.fillStyle = '#555'; for (let i = 0; i < n; i += n / 3) x.fillRect(i, 0, 2, n); }, { normal: 1, tile: .6 }),
  grid: tex((x, hx, n) => { for (let i = 0; i < 10; i++) { x.fillStyle = '#121212'; x.fillRect(i * n / 10, n * .25, n / 22, n * .5); x.fillRect(i * n / 10, n * .45, n / 10, n * .1); } }, { n: 128, tile: .4 }),
};
const LEAF = (() => { const n = 128, c = cv(n), x = c.getContext('2d');
  for (let i = 0; i < 16; i++) { const px = rr(18, n - 18), py = rr(18, n - 18), a = rnd() * 6.28, L = rr(16, 28), W = L * rr(.36, .48);
    x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = hsl(rr(78, 100), rr(40, 58), rr(28, 44)); x.beginPath(); x.ellipse(0, 0, L / 2, W / 2, 0, 0, 6.283); x.fill();
    x.strokeStyle = 'rgba(20,40,10,.5)'; x.lineWidth = 1; x.beginPath(); x.moveTo(-L / 2, 0); x.lineTo(L / 2, 0); x.stroke(); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; })();

// ---------- материалы ----------
const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: .9, metalness: 0 }, o));
const withTex = (t, o = {}) => std(Object.assign({ map: t.map, normalMap: t.normalMap || null }, o));
const MAT = {
  asphalt: withTex(TX.asphalt, { roughness: .86, normalScale: new THREE.Vector2(.8, .8) }),
  gravel: withTex(TX.gravel, { roughness: .95 }),
  grass: withTex(TX.grass, { roughness: .95 }),
  dry: withTex(TX.dry, { roughness: 1 }),
  paving: withTex(TX.paving, { roughness: .82 }),
  brick: withTex(TX.brick, { roughness: .9 }),
  soil: withTex(TX.soil, { roughness: 1 }),
  concrete: withTex(TX.concrete, { roughness: .85 }),
  curb: withTex(TX.concrete, { roughness: .8, color: 0xe4e2dc }),
  plinth: withTex(TX.concrete, { color: 0x9b9890 }),
  mark: withTex(TX.concrete, { color: 0xf7f7f2, roughness: .55 }),
  fine: withTex(TX.fine), coarse: withTex(TX.coarse), shch: withTex(TX.shch), pgs: withTex(TX.pgs), sandcut: withTex(TX.sandcut), tilecut: withTex(TX.tilecut),
  grid: std({ map: TX.grid.map, alphaTest: .5, roughness: .6, side: THREE.DoubleSide }),
  glass: std({ color: 0x1d2a35, roughness: .04, metalness: .9, envMapIntensity: 1.3 }),
  pvc: std({ color: 0xf4f4f2, roughness: .45 }),
  trunk: std({ color: 0x5e4b3a, roughness: .95 }),
  trunkWhite: std({ color: 0xf1f0ea, roughness: .9 }),
  crown: std({ color: 0x34521f, roughness: .95 }),
  shrub: std({ color: 0x3f6224, roughness: .95 }),
  galv: std({ color: 0xb4b8bc, roughness: .35, metalness: .85 }),
  ledHead: std({ color: 0x4a4e53, roughness: .4, metalness: .6 }),
  led: std({ color: 0xfffaf0, emissive: 0xfff4dd, emissiveIntensity: .6, roughness: .3 }),
  pole: withTex(TX.concrete, { color: 0xb5b2aa }),
  wire: std({ color: 0x222222, roughness: .6, metalness: .4 }),
  gas: std({ color: 0xf2c21b, roughness: .45, metalness: .25 }),
  ac: std({ color: 0xf6f6f4, roughness: .5 }),
  dark: std({ color: 0x2a2c30, roughness: .6 }),
  gate: std({ color: 0x2a211d, roughness: .45, metalness: .6 }),
};
const SHEETS = [0x4a2c22, 0x4e3226, 0x2f4f3f, 0x3a3d42, 0x5a2a28];
const ROOFS = [0x2f5fb4, 0x8f2a2c, 0x2e7a5a, 0x6e2234, 0x3b6fc6, 0x6b6f75, 0x9a3438];
function tintMat(kind, c) { const k = kind + c; if (!MAT[k]) MAT[k] = withTex(kind === 'sheet' ? TX.sheet : TX.roof, { color: c, roughness: kind === 'sheet' ? .42 : .38, metalness: .55, side: kind === 'roof' ? THREE.DoubleSide : THREE.FrontSide }); return k; }
const NOSHADOW = new Set(['asphalt', 'gravel', 'grass', 'dry', 'soil', 'mark', 'fine', 'coarse', 'shch', 'pgs', 'sandcut', 'tilecut', 'grid', 'paving']);

// ---------- геометрия ----------
function boxGeo(w, h, d) { // UV в метрах: текстура ложится в реальном масштабе
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  return g;
}
function planeGeo(w, h) { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h); return g; }
function cylGeo(r1, r2, h, s = 10) { const g = new THREE.CylinderGeometry(r1, r2, h, s), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6.28 * r1, uv.getY(i) * h); return g; }
function hipRoof(w, d, h, o) { // вальмовая крыша
  const W = w / 2 + o, D = d / 2 + o, r = Math.max(0, W - D);
  const A = [-W, 0, -D], B = [W, 0, -D], C = [W, 0, D], E = [-W, 0, D], R1 = [-r, h, 0], R2 = [r, h, 0];
  const tris = [[E, C, R2], [E, R2, R1], [B, A, R1], [B, R1, R2], [C, B, R2], [A, E, R1]], pos = [], uv = [];
  tris.forEach((t, ti) => t.forEach(p => { pos.push(...p); const side = ti >= 4; uv.push(side ? p[2] : p[0], side ? Math.hypot(W - Math.abs(p[0]), p[1]) : Math.hypot(D - Math.abs(p[2]), p[1])); }));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
const M4 = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(1, 1, 1));

// Пакетная сборка: детали одного материала сливаются в одну сетку, чтобы сцена быстро работала на телефонах
class Batch {
  constructor() { this.b = new Map(); }
  add(geo, key, m) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(m); (this.b.get(key) || this.b.set(key, []).get(key)).push(g); geo.dispose();
  }
  box(w, h, d, key, x, y, z, ry = 0, base = null) { const m = M4(x, y, z, ry); this.add(boxGeo(w, h, d), key, base ? base.clone().multiply(m) : m); }
  done(group) {
    for (const [k, gs] of this.b) { const g = mergeGeometries(gs, false); gs.forEach(x => x.dispose()); const mesh = new THREE.Mesh(g, MAT[k]); mesh.receiveShadow = true; mesh.castShadow = !NOSHADOW.has(k); group.add(mesh); }
  }
}

// ---------- окружение: дома, заборы, деревья, освещение ----------
function house(B, x, z, s, w, d) { // фасад смотрит на улицу
  const base = M4(x, 0, z, s > 0 ? -Math.PI / 2 : Math.PI / 2);
  const ph = .5, H = rr(2.9, 3.3);
  B.box(w + .2, ph, d + .2, 'plinth', 0, ph / 2, 0, 0, base);
  B.box(w, H, d, 'brick', 0, ph + H / 2, 0, 0, base);
  B.add(hipRoof(w, d, rr(1.5, 2.1), .55), tintMat('roof', pick(ROOFS)), base.clone().multiply(M4(0, ph + H, 0)));
  for (const zz of [d / 2 + .5, -d / 2 - .5]) B.box(w + 1.1, .14, .12, 'pvc', 0, ph + H - .02, zz, 0, base);
  for (const xx of [w / 2 + .5, -w / 2 - .5]) B.box(.12, .14, d + 1.1, 'pvc', xx, ph + H - .02, 0, 0, base);
  const nw = Math.max(2, Math.floor(w / 3.2));
  for (let i = 0; i < nw; i++) {
    const wx = -w / 2 + (i + .5) * w / nw, wy = ph + 1.55, ww = 1.35, wh = 1.45, fz = d / 2;
    B.box(ww, wh, .02, 'glass', wx, wy, fz + .005, 0, base);
    for (const [bw, bh, bx, by] of [[ww + .1, .07, 0, wh / 2], [ww + .1, .07, 0, -wh / 2], [.07, wh, ww / 2, 0], [.07, wh, -ww / 2, 0], [.06, wh, 0, 0]]) B.box(bw, bh, .07, 'pvc', wx + bx, wy + by, fz + .03, 0, base);
    B.box(ww + .2, .05, .18, 'concrete', wx, wy - wh / 2 - .06, fz + .08, 0, base);
    if (i === 0 && rnd() < .7) B.box(.8, .55, .26, 'ac', wx + 1.3 > w / 2 - .5 ? wx - 1.2 : wx + 1.3, wy + .7, fz + .15, 0, base);
  }
  for (const sx of [-1, 1]) { const wx = sx * w / 2, wy = ph + 1.55; B.box(.02, 1.4, 1.3, 'glass', wx + sx * .005, wy, 0, 0, base); B.box(.07, 1.5, .07, 'pvc', wx + sx * .03, wy, 0, 0, base); }
}
function fence(B, x, z0, z1, s, col, gate) { // кирпичные столбы и профлист, как на улицах частного сектора
  const len = z0 - z1, key = tintMat('sheet', col);
  B.box(.25, .3, len, 'concrete', x, .15, (z0 + z1) / 2);
  const n = Math.max(1, Math.round(len / 3)), step = len / n;
  for (let i = 0; i <= n; i++) { const zz = z0 - i * step; B.box(.38, 2.2, .38, 'brick', x, 1.1, zz); B.box(.48, .08, .48, 'concrete', x, 2.24, zz); }
  for (let i = 0; i < n; i++) {
    const zc = z0 - (i + .5) * step;
    if (gate && i === 1) { B.box(.05, 2.0, step - .4, 'gate', x - s * .03, 1.1, zc); for (let b = 0; b < 8; b++) B.box(.03, 1.7, .04, 'gate', x - s * .07, 1.1, zc - (step - .4) / 2 + (b + .5) * (step - .4) / 8); }
    else B.box(.035, 1.75, step - .38, key, x - s * .03, 1.18, zc);
  }
}
function gasPipe(B, x, z0, z1) { // жёлтая газовая труба на стойках вдоль заборов
  const len = z0 - z1; B.add(cylGeo(.04, .04, len, 8), 'gas', M4(x, 2.45, (z0 + z1) / 2, 0, Math.PI / 2));
  for (let zz = z0 - 2; zz > z1; zz -= 6) B.add(cylGeo(.028, .028, 2.45, 6), 'gas', M4(x, 1.22, zz));
}
const LEAVES = [], BLADES = [];
const UP = new THREE.Vector3(0, 1, 0);
function tree(B, x, z, young) {
  const sc = young ? .7 : 1, th = rr(2.0, 2.6) * sc, r = rr(.09, .13) * sc;
  B.add(cylGeo(r * .8, r, th, 8), 'trunk', M4(x, th / 2, z));
  B.add(cylGeo(r + .012, r + .015, 1.05, 8), 'trunkWhite', M4(x, .52, z));
  const cy = th + rr(1.1, 1.5) * sc, R = rr(1.5, 2.0) * sc, RY = R * rr(.85, 1.05);
  for (let i = 0; i < 4; i++) { // ветви
    const a = i * 1.57 + rnd(), l = R * .8, dir = new THREE.Vector3(Math.cos(a), 1.3, Math.sin(a)).normalize();
    const g = cylGeo(.025, .045, l, 5); g.translate(0, l / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir)); B.add(g, 'trunk', M4(x, th - .15, z));
  }
  const ico = new THREE.IcosahedronGeometry(1, 2), p = ico.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = rr(.75, 1.05); p.setXYZ(i, p.getX(i) * R * .72 * k, p.getY(i) * RY * .66 * k, p.getZ(i) * R * .72 * k); }
  ico.computeVertexNormals(); B.add(ico, 'crown', M4(x, cy, z));
  const cnt = (MOB ? 280 : 600) * (young ? .6 : 1), hue = rr(-.03, .03);
  for (let i = 0; i < cnt; i++) {
    const u = rnd() * 6.283, v = Math.acos(rr(-.7, 1)), rad = Math.pow(rnd(), .3);
    LEAVES.push({ p: [x + Math.sin(v) * Math.cos(u) * R * rad, cy + Math.cos(v) * RY * rad, z + Math.sin(v) * Math.sin(u) * R * rad], r: [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28], s: rr(.4, .75) * (young ? .8 : 1), c: new THREE.Color().setHSL(.24 + hue + rr(-.02, .02), rr(.45, .62), rr(.27, .4)) });
  }
}
function shrub(B, x, z) {
  const ico = new THREE.IcosahedronGeometry(1, 1), p = ico.attributes.position, R = rr(.35, .55);
  for (let i = 0; i < p.count; i++) { const k = rr(.8, 1.1); p.setXYZ(i, p.getX(i) * R * k, Math.max(0, p.getY(i)) * R * 1.1 * k, p.getZ(i) * R * k); }
  ico.computeVertexNormals(); B.add(ico, 'shrub', M4(x, 0, z));
  for (let i = 0; i < 70; i++) { const u = rnd() * 6.283, v = Math.acos(rr(0, 1)); LEAVES.push({ p: [x + Math.sin(v) * Math.cos(u) * R, Math.cos(v) * R * 1.1, z + Math.sin(v) * Math.sin(u) * R], r: [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28], s: rr(.22, .35), c: new THREE.Color().setHSL(.26 + rr(-.02, .02), .5, rr(.25, .36)) }); }
}
function lamp(B, x, z, dir) {
  B.add(cylGeo(.055, .095, 8, 12), 'galv', M4(x, 4, z));
  const arm = cylGeo(.035, .035, 1.7, 8); arm.rotateZ(-dir * (Math.PI / 2 - .17)); B.add(arm, 'galv', M4(x + dir * .82, 8.12, z));
  B.box(.7, .09, .3, 'ledHead', x + dir * 1.7, 8.27, z); B.box(.6, .015, .22, 'led', x + dir * 1.7, 8.22, z);
}
function powerLine(B, x, z0, z1) {
  const poles = []; for (let zz = z0; zz > z1; zz -= 38) poles.push(zz);
  poles.forEach(zz => { const g = cylGeo(.11, .16, 10, 4); g.rotateY(Math.PI / 4); B.add(g, 'pole', M4(x, 5, zz)); B.box(1.6, .1, .1, 'galv', x, 9.4, zz); });
  for (let i = 0; i < poles.length - 1; i++) for (const o of [-.7, 0, .7]) {
    const pts = []; for (let k = 0; k <= 16; k++) { const t = k / 16; pts.push(new THREE.Vector3(x + o, 9.47 - Math.sin(t * Math.PI) * .45, poles[i] + (poles[i + 1] - poles[i]) * t)); }
    B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, .012, 4), 'wire', new THREE.Matrix4());
  }
}
function blades(x0, x1, z0, z1, dens, dry) {
  const n = Math.floor((x1 - x0) * (z0 - z1) * dens);
  for (let i = 0; i < n; i++) BLADES.push({ p: [rr(x0, x1), .01, rr(z1, z0)], ry: rnd() * 6.28, h: rr(.07, dry ? .22 : .16), lean: rr(-.35, .35),
    c: dry ? new THREE.Color().setHSL(rr(.1, .2), rr(.25, .45), rr(.32, .52)) : new THREE.Color().setHSL(rr(.2, .3), rr(.4, .6), rr(.2, .36)) });
}

// ---------- подписи ----------
function label(text, x, y, z, g, opt = {}) {
  const c = document.createElement('canvas'), fs = opt.fs || 44, ctx = c.getContext('2d');
  ctx.font = `600 ${fs}px -apple-system,Segoe UI,Roboto,Arial`; const w = ctx.measureText(text).width + 36;
  c.width = w; c.height = fs + 28; ctx.font = `600 ${fs}px -apple-system,Segoe UI,Roboto,Arial`;
  ctx.fillStyle = opt.bg || 'rgba(15,19,24,.88)'; ctx.beginPath(); ctx.roundRect(0, 0, c.width, c.height, 14); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(text, 18, c.height / 2 + 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, toneMapped: false }));
  const s = opt.scale || .0105; sp.scale.set(c.width * s, c.height * s, 1); sp.position.set(x, y, z); sp.renderOrder = 10; sp.userData.noAO = true; g.add(sp); return sp;
}

// номер в кружке (размер на экране постоянный) и стрелка к объекту
function badge(n, layer) {
  const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d');
  x.beginPath(); x.arc(48, 48, 42, 0, 6.283); x.fillStyle = layer ? '#d92d2a' : '#18212e'; x.fill();
  x.lineWidth = 7; x.strokeStyle = '#ffffff'; x.stroke();
  x.fillStyle = '#fff'; x.font = '700 50px -apple-system,Segoe UI,Roboto,Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 48, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const ARROW = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, toneMapped: false });
const ARROW_D = new THREE.MeshBasicMaterial({ color: 0x18212e, depthTest: false, toneMapped: false });
function arrowTo(g, n, layer, from, to) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: badge(n, layer), depthTest: false, toneMapped: false, sizeAttenuation: false }));
  const sz = MOB ? .05 : .05; sp.scale.set(sz, sz, 1); sp.position.copy(from); sp.renderOrder = 22; g.add(sp);
  const d = to.clone().sub(from), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
  for (const [m, r, o] of [[ARROW_D, .034, 20], [ARROW, .019, 21]]) {
    const ln = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L - .12, 6), m); ln.quaternion.copy(q); ln.position.copy(from).addScaledVector(d, .5 - .06 / L); ln.renderOrder = o; g.add(ln);
    const hd = new THREE.Mesh(new THREE.ConeGeometry(r * 3.4, .16, 10), m); hd.quaternion.copy(q); hd.position.copy(to).addScaledVector(d, -.08 / L); hd.renderOrder = o; g.add(hd);
  }
}

// ---------- сборка сцены ----------
let group = null, dirty = true;
const state = { v: 'iv_sw', t: 'A' };
function build() {
  if (group) { scene.remove(group); group.traverse(o => { o.geometry && o.geometry.dispose(); if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } if (o.isInstancedMesh) { o.material.dispose(); o.customDepthMaterial && o.customDepthMaterial.dispose(); o.dispose(); } }); }
  group = new THREE.Group(); scene.add(group); seed = 2024; LEAVES.length = 0; BLADES.length = 0;
  const B = new Batch(), v = VARIANTS[state.v], lay = v.walkOnly ? WALK_LAYERS : LAYERS[state.t];
  const half = v.road / 2, zc = -LEN / 2;
  // грунт с разрезом спереди (z = 0)
  B.box(420, 7, LEN, 'soil', 0, -.04 - 3.5, zc);
  // конструкция дорожной одежды
  const bodyW = v.walkOnly ? v.sw : v.road; let y = v.walkOnly ? .12 : 0;
  lay.forEach(([nm, th, tk], i) => {
    const w = bodyW + i * .5;
    if (th === 0) { B.box(w, .015, LEN, 'dark', 0, y - .0075, zc - .01); B.add(planeGeo(w, .07), 'grid', M4(0, y - .035, .016)); return; }
    const h = th * EX;
    B.box(w, h, LEN - .02, i === 0 ? (v.walkOnly ? 'paving' : 'asphalt') : tk, 0, y - h / 2, zc - .01);
    B.add(planeGeo(w, h), tk, M4(0, y - h / 2, .012));
    if (i) B.add(planeGeo(w, .012), 'curb', M4(0, y, .014)); // граница слоёв
    y -= h;
  });
  if (!v.walkOnly) {
    if (v.sh) for (const s of [-1, 1]) { const cx = s * (half + v.sh / 2), h = .15 * EX; B.box(v.sh, h, LEN - .02, 'gravel', cx, -.025 - h / 2, zc - .01); B.add(planeGeo(v.sh, h), 'gravel', M4(cx, -.025 - h / 2, .02)); }
    if (v.mark) for (let z = -1; z > -LEN; z -= 9) B.box(.12, .006, 3, 'mark', 0, .003, z - 1.5);
    for (const s of [-1, 1]) B.box(.12, .006, LEN, 'mark', s * (half - .25), .003, zc);
  }
  const edge = v.walkOnly ? v.sw / 2 : half + v.sh;
  for (const s of [-1, 1]) {
    let e = edge;
    const span = (a, b) => [Math.min(s * a, s * b), Math.max(s * a, s * b)];
    if (v.walkOnly) { B.box(.1, .3, LEN, 'curb', s * (e + .05), 0, zc); e += .1; }
    else if (v.sw) { // газон, бордюр, тротуар из брусчатки
      B.box(1.0, .1, LEN, 'grass', s * (e + .5), -.02, zc); blades(...span(e, e + 1), 0, -45, MOB ? 120 : 420);
      e += 1.0; B.box(.15, .3, LEN, 'curb', s * (e + .075), 0, zc); B.add(planeGeo(.15, .3), 'concrete', M4(s * (e + .075), 0, .02)); e += .15;
      const cxw = s * (e + v.sw / 2); B.box(v.sw, .08, LEN, 'paving', cxw, .08, zc);
      let yy = .04; for (const [, th, tk] of WALK_LAYERS) { const h = th * EX; B.add(planeGeo(v.sw, h), tk, M4(cxw, yy - h / 2 + .08, .02)); yy -= h; }
      e += v.sw;
    }
    // полоса озеленения у заборов, деревья с побелкой, кусты, фонари
    const strip = v.sw ? 1.7 : v.road ? 1.8 : 2.2;
    B.box(strip, .08, LEN, 'grass', s * (e + strip / 2), -.03, zc); blades(...span(e, e + strip), 0, -45, MOB ? 110 : 380);
    const tx = s * (e + strip * .45);
    for (let z = -3.5 - (s > 0 ? 4 : 0); z > -LEN + 10; z -= rr(7.5, 9.5)) { tree(B, tx + rr(-.12, .12), z, v.road && v.road < 5); if (rnd() < .55) shrub(B, tx + s * rr(.1, .4), z - rr(3, 4.5)); }
    if (!v.walkOnly) for (let z = -9 - (s > 0 ? 15 : 0); z > -LEN + 10; z -= 30) lamp(B, s * (e + .25), z, -s);
    e += strip;
    // участки: заборы, газовая труба и дома, вплотную к улице
    const fx = s * (e + .12); let z = -.4, k = 0;
    B.box(70, .06, LEN, 'dry', s * (e + .24 + 35), -.02, zc);
    gasPipe(B, fx - s * .35, -.6, -LEN + 2);
    while (z > -LEN + 8) {
      const plot = rr(15, 19);
      fence(B, fx, z, z - plot, s, pick(SHEETS), (k++ + (s > 0 ? 1 : 0)) % 2 === 0);
      const w = rr(9, 12), d = rr(8, 10);
      house(B, s * (e + .24 + rr(2.2, 3.2) + d / 2), z - plot / 2, s, w, d);
      z -= plot;
    }
    if (s > 0 && !v.walkOnly) powerLine(B, s * (e - .35), -14, -LEN + 10);
  }
  B.done(group);
  // листва: карточки листьев вокруг кроны
  if (LEAVES.length) {
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), std({ map: LEAF, alphaTest: .45, side: THREE.DoubleSide, roughness: .7 }), LEAVES.length), o = new THREE.Object3D();
    LEAVES.forEach((l, i) => { o.position.set(...l.p); o.rotation.set(...l.r); o.scale.setScalar(l.s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, l.c); });
    im.castShadow = true; im.receiveShadow = true;
    im.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: LEAF, alphaTest: .45 });
    im.userData.noAO = true; group.add(im);
  }
  // трава: отдельные травинки у камеры
  if (BLADES.length) {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute([-.012, 0, 0, .012, 0, 0, 0, 1, 0], 3));
    bg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, .3, 0, 1, .3, 0, 1, .3], 3));
    const im = new THREE.InstancedMesh(bg, std({ side: THREE.DoubleSide, roughness: .85 }), BLADES.length), o = new THREE.Object3D();
    BLADES.forEach((b, i) => { o.position.set(...b.p); o.rotation.set(b.lean, b.ry, 0); o.scale.set(1, b.h, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, b.c); });
    im.receiveShadow = true; im.userData.noAO = true; group.add(im);
  }
  // нумерация: номера со стрелками на слоях разреза и элементах улицы, те же номера в легенде
  const ann = new THREE.Group(); ann.userData.noAO = true; ann.renderOrder = 20; group.add(ann);
  const items = [];
  { // слои на разрезе
    let yy = v.walkOnly ? .12 : 0; const mx = -(bodyW / 2) - (v.walkOnly ? .8 : 1.0);
    let row = 0;
    lay.forEach(([nm, th, , col]) => {
      const h = th * EX, yc = th ? yy - h / 2 : yy - .035, n = items.length + 1;
      arrowTo(ann, n, true, new THREE.Vector3(mx - (row % 2) * 1.1, -.35 - row * .44, .35), new THREE.Vector3(-(bodyW / 2) + .3 + row * .25, yc, .03));
      items.push({ n, layer: true, col, txt: nm + (th && !v.walkOnly ? ' — ' + Math.round(th * 100) + ' см' : '') });
      yy -= h; row++;
    });
  }
  { // элементы улицы (левая сторона, ближняя к камере)
    const el = [], f = x => String(x).replace('.', ',');
    if (!v.walkOnly) {
      el.push(['Проезжая часть, асфальтобетон — ' + f(v.road.toFixed(1)) + ' м', -half / 2, .006]);
      if (v.sh) el.push(['Обочина из щебня — ' + f(v.sh.toFixed(1)) + ' м', -(half + v.sh / 2), -.02]);
      let e = half + v.sh;
      if (v.sw) {
        el.push(['Газон', -(e + .5), .03], ['Бордюр бетонный', -(e + 1.075), .15], ['Тротуар из брусчатки — ' + f(v.sw.toFixed(1)) + ' м', -(e + 1.15 + v.sw / 2), .12]);
        e += 1.15 + v.sw;
      }
      el.push(['Озеленение с деревьями у заборов', -(e + .9), .01]);
    } else {
      el.push(['Тротуар из брусчатки — 1,5 м', -.3, .12], ['Бордюр бетонный', -(v.sw / 2 + .05), .15], ['Озеленение с деревьями', -(v.sw / 2 + 1.2), .01]);
    }
    el.forEach(([txt, x, y], i) => { const n = items.length + 1, zt = v.walkOnly ? -2.2 - i * 3 : -2.2;
      arrowTo(ann, n, false, new THREE.Vector3(x, .95 + (i % 3) * .55, zt), new THREE.Vector3(x, y + .02, zt));
      items.push({ n, layer: false, txt }); });
  }
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  const row = it => `<div class="r"><span class="n${it.layer ? '' : ' e'}">${it.n}</span>${it.layer ? `<i style="background:${hex(it.col)}${it.txt.startsWith('Георешётка') ? ';height:3px' : ''}"></i>` : ''}<span>${it.txt}</span></div>`;
  document.getElementById('skLeg').innerHTML =
    `<div class="lg"><b>Слои покрытия на разрезе (сверху вниз)</b>${items.filter(i => i.layer).map(row).join('')}` +
    (v.walkOnly ? '<div class="tot">Конструкция тротуара в материалах не указана, показана условно</div>' : `<div class="tot">Всего ${Math.round(lay.reduce((a, l) => a + l[1], 0) * 100)} см · по слайду 31</div>`) + '</div>' +
    `<div class="lg"><b>Элементы улицы</b>${items.filter(i => !i.layer).map(row).join('')}<div class="tot">Ширины проезжей части, обочин и тротуаров — по перечню улиц</div></div>`;
  document.getElementById('skNote').textContent = v.note + (v.walkOnly ? '' : ` · конструкция тип ${state.t === 'A' ? 'А' : 'Б'}`);
  document.getElementById('skTitle').textContent = v.title;
  document.querySelectorAll('#skT button').forEach(b => b.disabled = !!v.walkOnly);
  dirty = true;
}

// ---------- постобработка на компьютере: мягкое затенение в углах и стыках ----------
let composer = null;
if (!MOB) {
  try {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, cam));
    const gtao = new GTAOPass(scene, cam, 16, 16);
    gtao.updateGtaoMaterial({ radius: .55, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    gtao.blendIntensity = .85;
    const orig = gtao.render.bind(gtao); // листва и трава не участвуют в расчёте затенения
    gtao.render = (...a) => { const hid = []; group && group.children.forEach(o => { if (o.userData.noAO && o.visible) { o.visible = false; hid.push(o); } }); orig(...a); hid.forEach(o => o.visible = true); };
    composer.addPass(gtao);
    composer.addPass(new OutputPass());
  } catch (e) { composer = null; }
}

function resize() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  dirty = true;
}
function view(k) {
  const p = { persp: [-14, 6.5, 12], front: [-1.2, 1.0, 13], top: [0.01, 34, -12] }[k];
  if (MOB && k === 'persp') { cam.position.set(-13, 7.5, 20); ctl.target.set(-.6, -.9, -4); ctl.update(); dirty = true; return; }
  cam.position.set(...p); ctl.target.set(k === 'front' ? -1.2 : 0, k === 'top' ? 0 : k === 'front' ? -1.2 : -.2, k === 'top' ? -14 : k === 'front' ? 0 : -7); ctl.update(); dirty = true;
}
document.querySelectorAll('#skV button').forEach(b => b.onclick = () => { state.v = b.dataset.v; document.querySelectorAll('#skV button').forEach(c => c.classList.toggle('on', c === b)); build(); });
document.querySelectorAll('#skT button').forEach(b => b.onclick = () => { state.t = b.dataset.t; document.querySelectorAll('#skT button').forEach(c => c.classList.toggle('on', c === b)); build(); });
document.querySelectorAll('#skC button').forEach(b => b.onclick = () => view(b.dataset.c));
ctl.addEventListener('change', () => { placeSun(ctl.target.x, Math.min(-10, ctl.target.z - 8)); dirty = true; });
new ResizeObserver(resize).observe(host);
build(); resize(); view('persp'); placeSun(0, -15);
let running = true;
new IntersectionObserver(e => { running = e[0].isIntersecting; if (running) dirty = true; }).observe(host);
(function loop() {
  requestAnimationFrame(loop);
  if (!running || host.offsetParent === null) return;
  ctl.update();
  if (!dirty) return; dirty = false;
  if (composer) composer.render(); else renderer.render(scene, cam);
})();
window.__sk3dReady = true;
