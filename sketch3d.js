// 3D-эскизы поперечных профилей улиц (условно, по ширинам из перечня и конструкциям тип А / тип Б)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const host = document.getElementById('sk3d');
const VARIANTS = {
  iv_sw: { title: 'Улица IV категории с тротуарами', road: 7.0, sh: 2.0, sw: 1.5, mark: true, note: 'Покрытие 7,0 м · обочины 2,0 м · тротуары 1,5 м · земляное полотно ТИП-2' },
  iv:    { title: 'Улица IV категории без тротуаров', road: 7.0, sh: 2.0, sw: 0, mark: true, note: 'Покрытие 7,0 м · обочины 2,0 м · земляное полотно ТИП-1' },
  pr:    { title: 'Проезд', road: 3.5, sh: 1.0, sw: 0, mark: false, note: 'Покрытие 3,5 м · обочины 1,0 м · земляное полотно ТИП-4' },
  walk:  { title: 'Отдельный тротуар', road: 0, sh: 0, sw: 1.5, mark: false, walkOnly: true, note: 'Пешеходная дорожка 1,5 м · земляное полотно ТИП-1' },
};
const LAYERS = {
  A: [['Мелкозернистый асфальтобетон', 0.05, 0x26292e], ['Крупнозернистый асфальтобетон', 0.10, 0x34373c], ['Крупнозернистый асфальтобетон', 0.12, 0x3f4247],
      ['ЩГПС С6', 0.20, 0x9c9282], ['Георешётка Triax 1520-L', 0.0, 0x111111], ['Гравийная смесь С4 (ПГС)', 0.25, 0xb7a78c]],
  B: [['Мелкозернистый асфальтобетон', 0.05, 0x26292e], ['Крупнозернистый асфальтобетон', 0.08, 0x36393e],
      ['ЩГПС С6', 0.20, 0x9c9282], ['Георешётка Triax 1520-L', 0.0, 0x111111], ['Гравийная смесь С4 (ПГС)', 0.30, 0xb7a78c]],
};
const L = 42;            // длина участка, м
const EX = 4;          // вертикальное увеличение слоёв на разрезе, чтобы их было видно

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfe3f2);
scene.fog = new THREE.Fog(0xcfe3f2, 70, 160);
const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
const ctl = new OrbitControls(cam, renderer.domElement);
ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.49; ctl.minDistance = 6; ctl.maxDistance = 70;
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a60, 1.1));
const sun = new THREE.DirectionalLight(0xfff2dc, 2.2);
sun.position.set(-18, 30, 22); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 90 });
scene.add(sun);

let group = null, state = { v: 'iv_sw', t: 'A' };
const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, metalness: 0 });
function box(w, h, d, c, x, y, z, g, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? M(c) : c);
  m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; g.add(m); return m;
}
function label(text, x, y, z, g, opt = {}) {
  const cv = document.createElement('canvas'); const fs = opt.fs || 44; const ctx = cv.getContext('2d');
  ctx.font = `600 ${fs}px -apple-system,Segoe UI,Roboto,Arial`; const w = ctx.measureText(text).width + 36;
  cv.width = w; cv.height = fs + 28; ctx.font = `600 ${fs}px -apple-system,Segoe UI,Roboto,Arial`;
  ctx.fillStyle = opt.bg || 'rgba(15,19,24,.88)'; const r = 14;
  ctx.beginPath(); ctx.roundRect(0, 0, cv.width, cv.height, r); ctx.fill();
  ctx.fillStyle = opt.color || '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(text, 18, cv.height / 2 + 1);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  const s = (opt.scale || 0.0105); sp.scale.set(cv.width * s, cv.height * s, 1); sp.position.set(x, y, z); sp.renderOrder = 10; g.add(sp); return sp;
}
function texTiles() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#b9b6b0'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#8f8c86'; x.lineWidth = 4;
  for (let i = 0; i <= 256; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); }
  for (let j = 0; j <= 256; j += 32) { x.beginPath(); x.moveTo(0, j); x.lineTo(256, j); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const TILE = texTiles();
function house(x, z, g, flip) {
  const w = 8 + Math.random() * 3, d = 7, h = 3.2;
  const cols = [0xe9e1d3, 0xd9cdb8, 0xf1ece4, 0xd6dde3];
  box(w, h, d, cols[Math.floor(Math.random() * cols.length)], x + (flip ? -1 : 1) * d / 2, h / 2, z, g).rotation.y = Math.PI / 2;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.5 * 1.45, 2, 4), M([0x3f6fb0, 0x9b3b35, 0x3d7d5b, 0x5b6370][Math.floor(Math.random() * 4)]));
  roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, d / w); roof.position.set(x + (flip ? -1 : 1) * d / 2, h + 1, z); roof.castShadow = true; g.add(roof);
}
function tree(x, z, g) {
  box(0.25, 1.8, 0.25, 0x6b4f35, x, 0.9, z, g);
  const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 1), M(0x5d8f45)); c.position.set(x, 2.7, z); c.castShadow = true; g.add(c);
}
function lamp(x, z, g, dir) {
  box(0.14, 7, 0.14, 0x8b9096, x, 3.5, z, g);
  box(1.6, 0.1, 0.12, 0x8b9096, x + dir * 0.8, 7, z, g);
  box(0.5, 0.15, 0.3, 0xf3f1e4, x + dir * 1.5, 6.92, z, g);
}

function build() {
  if (group) { scene.remove(group); group.traverse(o => { o.geometry && o.geometry.dispose(); }); }
  group = new THREE.Group(); scene.add(group);
  const v = VARIANTS[state.v], lay = LAYERS[state.t];
  const zc = -L / 2;                       // участок от z=0 (разрез спереди) до z=-L
  const half = v.road / 2;
  const total = lay.reduce((a, l) => a + l[1], 0) * EX;
  // грунт по сторонам и снизу (с разрезом на z=0)
  const W = 60;
  box(W, 8, L, 0x8d6e4c, 0, -total - 4, zc, group, false);
  // конструкция дорожной одежды проезжей части
  let y = 0;
  const bodyW = v.walkOnly ? v.sw : v.road;
  const lys = v.walkOnly ? [['Тротуарная плитка', 0.08, 0xb9b6b0], ['Выравнивающий слой', 0.05, 0xd8c9a6], ['Основание', 0.15, 0x9c9282], ['Подстилающий слой', 0.15, 0xd2c29d]] : lay;
  const labels = [];
  lys.forEach(([nm, th, col], i) => {
    if (th === 0) { const m = box(bodyW + 0.2, 0.03, L, 0x1c1c1c, 0, y - 0.015, zc, group, false); labels.push([nm, y]); return; }
    const h = th * EX;
    const top = (!v.walkOnly && i === 0);
    box(bodyW + i * 0.25, h, L, top ? 0x2b2e33 : col, 0, y - h / 2, zc, group, false);
    if (!top) { /* показываем цвет слоя на торце */ }
    box(bodyW + i * 0.25 + 0.002, h * 0.98, 0.02, col, 0, y - h / 2, 0.011, group, false);
    labels.push([`${nm} — ${Math.round(th * 100)} см`, y - h / 2]);
    y -= h;
  });
  // обочины
  if (v.sh) for (const s of [-1, 1]) {
    box(v.sh, 0.12 * EX, L, 0xa89a7f, s * (half + v.sh / 2), -0.06 * EX, zc, group, false);
    box(v.sh, 0.25 * EX, L, 0xb7a78c, s * (half + v.sh / 2), -0.12 * EX - 0.125 * EX, zc, group, false);
  }
  // разметка
  if (v.mark) for (let z = -1.5; z > -L; z -= 6) box(0.12, 0.005, 3, 0xf4f4f4, 0, 0.003, z, group, false);
  if (!v.walkOnly) for (const s of [-1, 1]) box(0.12, 0.005, L, 0xf4f4f4, s * (half - 0.25), 0.003, zc, group, false);
  // тротуары: бордюр + плитка
  const swMat = new THREE.MeshStandardMaterial({ map: TILE.clone(), roughness: 0.95 });
  swMat.map.repeat.set(1.5 / 1, L / 1); swMat.map.needsUpdate = true;
  let edge = half + v.sh;
  if (v.walkOnly) {
    box(v.sw, 0.08, L, swMat, 0, 0.04, zc, group);
    for (const s of [-1, 1]) box(0.1, 0.25, L, 0xd7d7d2, s * (v.sw / 2 + 0.05), 0.02, zc, group);
    edge = v.sw / 2 + 0.1;
  } else if (v.sw) {
    for (const s of [-1, 1]) {
      box(0.6, 0.06, L, 0x7fa05a, s * (edge + 0.3), 0.0, zc, group, false);          // газон
      box(0.15, 0.3, L, 0xd7d7d2, s * (edge + 0.6 + 0.075), 0.08, zc, group);       // бордюр
      box(v.sw, 0.12, L, swMat, s * (edge + 0.75 + v.sw / 2), 0.06, zc, group);
      box(v.sw, 0.3, 0.02, 0xd2c29d, s * (edge + 0.75 + v.sw / 2), -0.15, 0.011, group, false);
    }
    edge = edge + 0.75 + v.sw;
  }
  // территория дворов, заборы, дома, деревья, освещение
  for (const s of [-1, 1]) {
    const gx = edge + 1.2;
    box(W / 2 - gx, 0.05, L, 0xc9b48a, s * (gx + (W / 2 - gx) / 2), -0.02, zc, group, false);
    box(0.08, 1.8, L, 0xe6e0d6, s * (gx + 1.4), 0.9, zc, group);
    for (let z = -6; z > -L + 4; z -= 13) house(s * (gx + 5.5), z + (s > 0 ? -4 : 0), group, s < 0);
    for (let z = -3; z > -L; z -= 9) tree(s * (edge + 0.7), z + (s > 0 ? -4.5 : 0), group);
    if (!v.walkOnly) for (let z = -8; z > -L; z -= 24) lamp(s * (edge + 0.35), z + (s > 0 ? -12 : 0), group, -s);
  }
  // подписи ширин
  const yl = 1.7;
  if (!v.walkOnly) {
    label(`${String(v.road).replace('.', ',')} м — проезжая часть`, 0, yl, 0.4, group, { bg: 'rgba(229,49,47,.95)' });
    if (v.sh) label(`${String(v.sh).replace('.', ',')} м обочина`, half + v.sh / 2, yl - 0.55, 0.4, group, { fs: 38 });
    if (v.sw) label(`${String(v.sw).replace('.', ',')} м тротуар`, half + v.sh + 0.75 + v.sw / 2, yl + 0.7, 0.4, group, { fs: 38, bg: 'rgba(22,95,58,.95)' });
  } else label('1,5 м — тротуар', 0, yl, 0.4, group, { bg: 'rgba(22,95,58,.95)' });
  // подписи слоёв на разрезе (слева)
  const lx = -(bodyW / 2) - 1.0;
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  document.getElementById('skLeg').innerHTML = '<b>Слои покрытия (сверху вниз)</b>' + lys.map(([nm, th, col], i) =>
    `<div><i style="background:${hex(i === 0 && !v.walkOnly ? 0x2b2e33 : col)}${th === 0 ? ';height:3px;margin:5px 0' : ''}"></i>${nm}${th && !v.walkOnly ? ' — ' + Math.round(th * 100) + ' см' : ''}</div>`).join('') +
    (v.walkOnly ? '<div class="tot">Конструкция тротуара в материалах не указана, показана условно</div>' : `<div class="tot">Всего ${Math.round(lys.reduce((a, l) => a + l[1], 0) * 100)} см · по слайду 31</div>`);
  document.getElementById('skNote').textContent = v.note + (v.walkOnly ? '' : ` · конструкция тип ${state.t === 'A' ? 'А' : 'Б'}`);
  document.getElementById('skTitle').textContent = v.title;
  document.querySelectorAll('#skT button').forEach(b => b.disabled = !!v.walkOnly);
}
function resize() {
  const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
}
function view(k) {
  const p = { persp: [-17, 9, 14], front: [-1, 0.9, 15], top: [0.01, 34, -12] }[k];
  cam.position.set(...p); ctl.target.set(k === 'front' ? -1.5 : 0, k === 'top' ? 0 : k === 'front' ? -1.2 : -0.6, k === 'top' ? -14 : k === 'front' ? 0 : -4); ctl.update();
}
document.querySelectorAll('#skV button').forEach(b => b.onclick = () => { state.v = b.dataset.v; document.querySelectorAll('#skV button').forEach(c => c.classList.toggle('on', c === b)); build(); });
document.querySelectorAll('#skT button').forEach(b => b.onclick = () => { state.t = b.dataset.t; document.querySelectorAll('#skT button').forEach(c => c.classList.toggle('on', c === b)); build(); });
document.querySelectorAll('#skC button').forEach(b => b.onclick = () => view(b.dataset.c));
new ResizeObserver(resize).observe(host);
build(); resize(); view('persp');
let running = true;
new IntersectionObserver(e => running = e[0].isIntersecting).observe(host);
(function loop() { requestAnimationFrame(loop); if (!running || host.offsetParent === null) return; ctl.update(); renderer.render(scene, cam); })();
window.__sk3dReady = true;
