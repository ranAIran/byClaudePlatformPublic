// Life Archipelago prototypes: five rendered moments, built on the quest engine (quest/world.js).
// Open with ?shot=map | home | scan | identify | alarm   (add &webgl to force WebGL2).
// These are visual prototypes: data on screen is example data, camera views are 3D stand-ins.
import * as THREE from "three";
import { pass } from "three/tsl";
import { bloom } from "../../quest/vendor/BloomNode.js";
import { CONFIG } from "../../quest/content.js";
import * as W from "../../quest/world.js";

const params = new URLSearchParams(location.search);
const shot = params.get("shot") || "map";
const ui = document.getElementById("ui");
const VW = () => window.innerWidth, VH = () => window.innerHeight;

const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: params.has("webgl") });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(VW(), VH());
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.15;
document.getElementById("stage").append(renderer.domElement);
await renderer.init();

const scene = new THREE.Scene();
let cam = null;
const updaters = [];

// ---------- helpers ----------
const m = (c, o = {}) => W.mat(c, { flatShading: false, roughness: 0.8, ...o });
const glow = (c, i = 1.6) => W.glow(c, i);
function put(mesh, x, y, z, parent) { mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; (parent || scene).add(mesh); return mesh; }
const bx = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof mat === "string" ? m(mat) : mat);
const cy = (rt, rb, h, mat, seg = 24) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof mat === "string" ? m(mat) : mat);
const sp = (r, mat, seg = 20) => new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg / 2)), typeof mat === "string" ? m(mat) : mat);
function prism(w, h, d, mat) {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
  return new THREE.Mesh(g, typeof mat === "string" ? m(mat, { flatShading: true }) : mat);
}
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const texMat = (tex, o = {}) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, ...o });
function isoCam(target, V) {
  const a = VW() / VH();
  const c = new THREE.OrthographicCamera(-V * a / 2, V * a / 2, V / 2, -V / 2, 0.1, 400);
  c.position.copy(target).add(new THREE.Vector3(1, 1.05, 1).normalize().multiplyScalar(80)); c.lookAt(target);
  return c;
}
function toScreen(v) { const p = v.clone().project(cam); return [(p.x * 0.5 + 0.5) * VW(), (-p.y * 0.5 + 0.5) * VH()]; }
function lights({ hemiSky = "#cfe8ff", hemiGround = "#8a6d4a", hemi = 1.1, sunColor = "#ffe0b0", sun = 3, sunOff = [-10, 18, 14], target = new THREE.Vector3(), size = 16 } = {}) {
  scene.add(new THREE.HemisphereLight(hemiSky, hemiGround, hemi));
  const s = new THREE.DirectionalLight(sunColor, sun);
  s.position.copy(target).add(new THREE.Vector3(...sunOff)); s.target.position.copy(target);
  s.castShadow = true; s.shadow.mapSize.setScalar(2048);
  Object.assign(s.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.5, far: 120 });
  s.shadow.bias = -0.0004; s.shadow.normalBias = 0.03;
  scene.add(s, s.target);
  return s;
}
function tree(s = 1, leaf = "#5aa252") {
  const t = new THREE.Group();
  put(cy(0.1 * s, 0.16 * s, 1.0 * s, "#7a5232", 8), 0, 0.5 * s, 0, t);
  put(new THREE.Mesh(new THREE.IcosahedronGeometry(0.75 * s, 1), W.mat(leaf)), 0, 1.35 * s, 0, t);
  put(new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 * s, 1), W.mat(new THREE.Color(leaf).offsetHSL(0, 0, 0.07).getStyle())), 0.25 * s, 1.75 * s, 0.15 * s, t);
  return t;
}
function plant(s = 1) {
  const p = new THREE.Group();
  put(cy(0.22 * s, 0.17 * s, 0.4 * s, "#c8734f"), 0, 0.2 * s, 0, p);
  for (let i = 0; i < 6; i++) { const l = sp(0.2 * s, "#4f9a4a", 10); l.scale.set(0.6, 1.4, 0.6); l.rotation.z = Math.cos(i) * 0.5; l.rotation.x = Math.sin(i * 2) * 0.5; put(l, Math.cos(i) * 0.12 * s, 0.6 * s, Math.sin(i) * 0.12 * s, p); }
  return p;
}
function cat(color = "#f0a24a") {
  const c = new THREE.Group();
  const body = sp(0.26, color, 18); body.scale.set(1.5, 0.85, 0.9); put(body, 0, 0.24, 0, c);
  put(sp(0.17, color, 16), 0.36, 0.42, 0, c);
  for (const z of [-0.08, 0.08]) { const e = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 4), m(color)); put(e, 0.38, 0.6, z, c); }
  for (const z of [-0.06, 0.06]) put(sp(0.025, "#1c1c24", 8), 0.5, 0.45, z, c);
  const tail = cy(0.035, 0.035, 0.5, color, 8); tail.rotation.z = 1.1; put(tail, -0.45, 0.35, 0, c);
  return c;
}
function person(colors, opts) { return W.makeCharacter(colors, { scale: 1.15, ...opts }); }
function sky(cfg, at) { const s = W.makeSky(cfg); s.position.copy(at); scene.add(s); }
// A screen-filling gradient quad behind an orthographic scene (a texture background is not drawn here).
function backdrop(top, bottom) {
  const tex = canvasTex(4, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bottom); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  const w = (cam.right - cam.left) * 1.1, h = (cam.top - cam.bottom) * 1.1;
  const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false }));
  const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
  q.position.copy(cam.position).addScaledVector(dir, 380); q.quaternion.copy(cam.quaternion); q.renderOrder = -1;
  scene.add(q); cam.far = 420; cam.updateProjectionMatrix();
}
const icon = {
  bag: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  mic: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`,
  cam: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`,
  back: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>`,
  heart: `<svg class="icon" viewBox="0 0 24 24" fill="#4ee08a"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>`,
  star: `<svg class="icon" viewBox="0 0 24 24" fill="#ffc94d"><path d="M12 2l3 7 7 .6-5.3 4.6 1.6 7L12 17.6 5.7 21.2l1.6-7L2 9.6 9 9z"/></svg>`,
  brain: `<svg class="icon" viewBox="0 0 24 24" fill="#a98bff"><circle cx="9" cy="10" r="5"/><circle cx="15" cy="10" r="5"/><circle cx="12" cy="15" r="5"/></svg>`,
  bolt: `<svg class="icon" viewBox="0 0 24 24" fill="#ffc94d"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>`,
};
function bar(pct, color) { return `<div class="bar"><i style="width:${pct}%;background:${color}"></i></div>`; }

// ---------- furniture used by the home and alarm scenes ----------
function bed(g, x, z, blanket = "#6c8cd5") {
  put(bx(2.5, 0.35, 1.9, "#8a5a3a"), x, 0.25, z, g);
  put(bx(0.16, 1.15, 1.9, "#7a4a2e"), x - 1.25, 0.6, z, g);
  put(bx(2.35, 0.24, 1.8, "#f7f3ea"), x + 0.02, 0.54, z, g);
  put(bx(1.55, 0.12, 1.84, blanket), x + 0.42, 0.7, z, g);
  for (const dz of [-0.45, 0.45]) { const p = bx(0.55, 0.16, 0.7, "#ffffff"); put(p, x - 0.85, 0.74, z + dz, g); }
}
function nightstand(g, x, z, lampOn = true) {
  put(bx(0.6, 0.6, 0.55, "#a8774c"), x, 0.3, z, g);
  put(cy(0.05, 0.08, 0.32, "#3b2a20", 10), x, 0.76, z, g);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.26, 18, 1, true), lampOn ? glow("#ffd9a0", 1.4) : m("#efe3cc", { side: THREE.DoubleSide }));
  shade.material.side = THREE.DoubleSide; put(shade, x, 1.02, z, g);
  if (lampOn) { const l = new THREE.PointLight("#ffcf8a", 6, 6, 2); l.position.set(x, 1.05, z); g.add(l); }
}
function roomShell(g, { w = 12, d = 9, wallH = 2.6, walls = [] } = {}) {
  put(bx(w + 0.6, 0.5, d + 0.6, "#efe6d6"), 0, -0.25, 0, g);
  const base = bx(w + 1.0, 1.2, d + 1.0, "#7d8b5a"); put(base, 0, -1.1, 0, g);
  for (const wl of walls) put(bx(wl.w, wl.h ?? wallH, wl.d, wl.c), wl.x, (wl.h ?? wallH) / 2, wl.z, g);
}
function floorPatch(g, x, z, w, d, mat) { const f = bx(w, 0.04, d, mat); put(f, x, 0.02, z, g); f.castShadow = false; return f; }
const woodTex = (base, line) => canvasTex(256, 256, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? "rgba(0,0,0,.06)" : "rgba(255,255,255,.05)"; x.fillRect(0, i * 32, w, 32); x.fillStyle = line; x.fillRect(0, i * 32, w, 2); x.fillRect(((i * 97) % 200) + 20, i * 32, 2, 32); } }, [3, 3]);
const tileTex = (base, line, n = 8) => canvasTex(256, 256, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h); x.strokeStyle = line; x.lineWidth = 3; for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * w / n, 0); x.lineTo(i * w / n, h); x.stroke(); x.beginPath(); x.moveTo(0, i * h / n); x.lineTo(w, i * h / n); x.stroke(); } }, [2, 2]);

// =====================================================================
// SHOT 1: the life map in the morning
// =====================================================================
async function shotMap() {
  const cfg = { ...CONFIG, world: { ...CONFIG.world } };
  const S2 = Math.SQRT1_2, at = (s, u) => [(s - u) * S2, (-s - u) * S2];
  const target = new THREE.Vector3(...[at(0, 3)[0], 0, at(0, 3)[1]]);
  scene.background = new THREE.Color(cfg.world.sky); scene.fog = new THREE.Fog(cfg.world.fog.color, 90, 200);
  sky(cfg, target); lights({ target, size: 22 });
  const water = W.makeWater(cfg); water.position.set(target.x, 0, target.z); scene.add(water); updaters.push((t) => water.userData.update(t));
  const isles = [
    { id: "home", name: "Home", pos: at(0, -9), radius: 4.0, theme: { grass: "#86c46e", sand: "#ead6a0", accent: "#ffc94d" } },
    { id: "family", name: "Family", pos: at(-4.2, 0), radius: 3.6, theme: { grass: "#9ccf72", sand: "#ecd9a8", accent: "#ff8fb1" } },
    { id: "paperwork", name: "Paperwork", pos: at(4.2, 1), radius: 3.9, props: "library", theme: { grass: "#8fbf7e", sand: "#e3d1a0", accent: "#7ad1ff" } },
    { id: "work", name: "Work", pos: at(-4, 10), radius: 3.6, theme: { grass: "#93b884", sand: "#e0cfa2", accent: "#b48cff" } },
    { id: "health", name: "Health", pos: at(4, 11), radius: 3.8, theme: { grass: "#7fcf7a", sand: "#e8d6a4", accent: "#4ee08a" } },
  ];
  const G = {};
  for (const d of isles) { const g = W.makeIsland(d, cfg); scene.add(g); G[d.id] = g; updaters.push((t, dt) => g.userData.update(t, dt, true)); }
  const hy = (id, x, z) => G[id].userData.heightAt(x, z);
  // Home: a cosy house, fence, tree, the explorer at the door.
  const house = (wall, roof, s = 1) => {
    const h = new THREE.Group();
    put(bx(2.2 * s, 1.4 * s, 1.8 * s, wall), 0, 0.7 * s, 0, h);
    const r = prism(2.6 * s, 1.0 * s, 2.1 * s, roof); put(r, 0, 1.4 * s, 0, h);
    put(bx(0.42 * s, 0.76 * s, 0.05, "#7a4a2a"), 0.5 * s, 0.38 * s, 0.92 * s, h);
    put(bx(0.44 * s, 0.38 * s, 0.05, glow("#ffd58a", 1.3)), -0.5 * s, 0.86 * s, 0.92 * s, h);
    put(bx(0.05, 0.38 * s, 0.44 * s, glow("#ffd58a", 1.3)), 1.12 * s, 0.86 * s, 0.3 * s, h);
    put(bx(0.26 * s, 0.6 * s, 0.26 * s, "#9a6b55"), -0.62 * s, 2.0 * s, -0.4 * s, h);
    return h;
  };
  const hm = house("#f6ead4", "#d0573f", 1.25); hm.position.set(-0.6, hy("home", -0.6, -0.8), -0.8); hm.rotation.y = 0.15; G.home.add(hm);
  const t1 = tree(1.1); t1.position.set(-2.4, hy("home", -2.4, 1.2), 1.2); G.home.add(t1);
  for (let i = 0; i < 7; i++) put(bx(0.08, 0.42, 0.08, "#f3ead8"), 1.0 + i * 0.32, hy("home", 1.0 + i * 0.32, 1.9) + 0.2, 1.9, G.home);
  put(bx(2.0, 0.06, 0.05, "#f3ead8"), 1.96, hy("home", 1.9, 1.9) + 0.32, 1.9, G.home);
  const me = person(CONFIG.playerLook.colors, { hat: "straw", hair: "#5a3a22", lanternColor: "#ffe08a" }); me.position.set(1.1, hy("home", 1.1, 0.7), 0.7); me.rotation.y = 0.8; G.home.add(me);
  // Family: two small houses, a picnic table and two people.
  const f1 = house("#ffe2d1", "#7d5fd3", 0.75); f1.position.set(-1.1, hy("family", -1.1, -0.9), -0.9); G.family.add(f1);
  const f2 = house("#e2f0ff", "#3e8fb0", 0.65); f2.position.set(1.2, hy("family", 1.2, -1.4), -1.4); f2.rotation.y = -0.4; G.family.add(f2);
  put(bx(1.1, 0.07, 0.6, "#a8774c"), 0.6, hy("family", 0.6, 1.2) + 0.55, 1.2, G.family);
  for (const dz of [-0.5, 0.5]) put(bx(1.1, 0.06, 0.22, "#8a5a3a"), 0.6, hy("family", 0.6, 1.2) + 0.32, 1.2 + dz, G.family);
  const p1 = person(["#e56b8a", "#f1cfae", "#7a3b3b"], { hat: "none", hair: "#c9c2b8" }); p1.position.set(-0.4, hy("family", -0.4, 1.3), 1.3); p1.rotation.y = 0.9; G.family.add(p1);
  const p2 = person(["#3e8fb0", "#e8c39e", "#1f2d4a"], { hat: "cap", hair: "#2b2b2b" }); p2.position.set(1.7, hy("family", 1.7, 0.9), 0.9); p2.rotation.y = -0.2; p2.scale.setScalar(0.85); G.family.add(p2);
  // Work: an office tower with lit floors.
  const tw = new THREE.Group();
  put(bx(1.7, 3.6, 1.7, m("#5d6f8f", { metalness: 0.3, roughness: 0.35 })), 0, 1.8, 0, tw);
  for (let i = 0; i < 6; i++) put(bx(1.72, 0.17, 1.72, glow("#bfe3ff", 0.8)), 0, 0.55 + i * 0.52, 0, tw);
  put(bx(1.5, 1.2, 1.3, "#8090b2"), 1.5, 0.6, 0.6, tw);
  put(cy(0.03, 0.03, 0.8, "#cfd6e6", 6), 0, 4.0, 0, tw);
  put(sp(0.07, glow("#ff6b6b", 2.5), 8), 0, 4.42, 0, tw);
  tw.position.set(-0.4, hy("work", -0.4, -0.6), -0.6); G.work.add(tw);
  const t2 = tree(0.9, "#4f9a6a"); t2.position.set(1.8, hy("work", 1.8, -1.6), -1.6); G.work.add(t2);
  // Health: a gym, a running track and a runner.
  const gym = new THREE.Group();
  put(bx(2.1, 1.1, 1.5, "#eef2f6"), 0, 0.55, 0, gym);
  put(bx(2.3, 0.14, 1.7, "#e0504b"), 0, 1.17, 0, gym);
  const barM = cy(0.05, 0.05, 1.1, "#3a3a3a", 10); barM.rotation.z = Math.PI / 2; put(barM, 0, 1.55, 0, gym);
  for (const dx of [-0.5, 0.5]) { const pl = cy(0.24, 0.24, 0.12, "#2b2b2b", 20); pl.rotation.z = Math.PI / 2; put(pl, dx, 1.55, 0, gym); }
  gym.position.set(-1.0, hy("health", -1.0, -1.2), -1.2); G.health.add(gym);
  const trackGeo = new THREE.RingGeometry(1.0, 1.4, 48); trackGeo.rotateX(-Math.PI / 2);
  const track = new THREE.Mesh(trackGeo, m("#d9654b")); track.receiveShadow = true; track.position.set(1.0, hy("health", 1.0, 1.1) + 0.03, 1.1); G.health.add(track);
  const laneGeo = new THREE.RingGeometry(1.19, 1.22, 48); laneGeo.rotateX(-Math.PI / 2);
  const lane = new THREE.Mesh(laneGeo, m("#ffffff")); lane.position.set(1.0, hy("health", 1.0, 1.1) + 0.04, 1.1); G.health.add(lane);
  const runner = person(["#4ee08a", "#e9c9a8", "#1f2d4a"], { hat: "cap", hair: "#3b2a20" }); runner.position.set(2.2, hy("health", 2.2, 1.1), 1.1); runner.rotation.y = Math.PI; G.health.add(runner);
  updaters.push((t, dt) => runner.userData.animate(t, dt, { walking: true }));
  // Bridges between islands, fully built.
  for (const [a, b] of [["home", "family"], ["home", "paperwork"], ["family", "work"], ["paperwork", "health"]]) {
    const A = isles.find((i) => i.id === a), B = isles.find((i) => i.id === b);
    const br = W.makeBridge(A, B, cfg); br.userData.planks.forEach((p) => { p.scale.setScalar(1); p.position.y = p.userData.y; }); scene.add(br);
  }
  // A couple of soft clouds.
  for (const [x, z, s] of [[-9, 3, 1.3], [7, -6, 1], [-2, -16, 1.1]]) {
    const c = new THREE.Group();
    for (let i = 0; i < 5; i++) put(sp(0.9 * s * (1 - i * 0.08), m("#ffffff", { roughness: 1, transparent: true, opacity: 0.85 }), 16), i * 0.8 * s - 1.6 * s, Math.sin(i) * 0.25, Math.cos(i * 2) * 0.4, c);
    c.position.set(target.x + x, 7, target.z + z); c.traverse((o) => { o.castShadow = false; }); scene.add(c);
  }
  cam = isoCam(target, 32);
  updaters.push((t, dt) => { me.userData.animate(t, dt, {}); p1.userData.animate(t, dt, { wave: true }); p2.userData.animate(t, dt, {}); });
  // ---- overlay ----
  const lbl = (id, name, badge, color) => { const d = isles.find((i) => i.id === id); return { v: new THREE.Vector3(d.pos[0], id === "work" ? 5.2 : 3.4, d.pos[1]), name, badge, color }; };
  const labels = [lbl("home", "Home", "5 tasks", "#ffc94d"), lbl("family", "Family", "call grandma", "#ff8fb1"), lbl("paperwork", "Paperwork", "2 due this week", "#ff6b6b"), lbl("work", "Work", "3 meetings", "#b48cff"), lbl("health", "Health", "gym 18:30", "#4ee08a")];
  return mapHud(labels);
}

function mapHud(labels) {
  return () => {
    ui.innerHTML = `
    <div class="panel" style="position:absolute;top:12px;left:12px;right:12px;padding:12px 14px">
      <div class="row" style="gap:12px">
        <div style="width:50px;height:50px;border-radius:16px;background:linear-gradient(160deg,#ffd76a,#ff9f1c);display:grid;place-items:center;color:#2a1a00;font-weight:800;font-size:20px;box-shadow:0 3px 0 #c27a00">7</div>
        <div style="flex:1;display:grid;gap:5px">
          <div class="row" style="justify-content:space-between"><b style="font-size:15px">Level 7 · Life explorer</b><span class="muted" style="font-size:12px">Thu, 6 Nov</span></div>
          <div class="row" style="gap:6px">${icon.star}<div style="flex:1">${bar(71, "linear-gradient(90deg,#ffd76a,#ff9f1c)")}</div><span class="mono" style="font-size:11px">640/900</span></div>
          <div class="row" style="gap:6px">${icon.heart}<div style="flex:1">${bar(82, "linear-gradient(90deg,#7ff0b0,#2fbf6f)")}</div><span class="mono" style="font-size:11px">HP 82</span>
            ${icon.brain}<div style="width:54px">${bar(55, "linear-gradient(90deg,#c7b6ff,#8a6bff)")}</div></div>
        </div>
      </div>
    </div>
    <div class="row" style="position:absolute;top:108px;left:12px;right:12px;gap:6px">
      <span class="pill" style="flex:1.3"><span class="dot" style="background:#ff6b6b"></span>Pay bill <span style="color:#ffb3b3">Nov 20</span></span>
      <span class="pill" style="flex:1"><span class="dot" style="background:#4ee08a"></span>Gym 18:30</span>
      <span class="pill" style="flex:1.1"><span class="dot" style="background:#ff8fb1"></span>Call grandma</span>
    </div>
    ${labels.map((l) => { const [x, y] = toScreen(l.v); return `<div class="label" style="left:${x}px;top:${y}px"><div class="isl">${l.name}</div><span class="badge" style="background:${l.color};color:#1b2240">${l.badge}</span></div>`; }).join("")}
    <div style="position:absolute;left:12px;right:12px;bottom:16px">
      <div style="display:grid;place-items:center;margin-bottom:-26px;position:relative;z-index:2">
        <div style="width:74px;height:74px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffe9a8,#ffb02e 60%,#d27f00);display:grid;place-items:center;color:#2a1a00;box-shadow:0 6px 0 #a86400,0 12px 30px rgba(255,170,40,.45);border:3px solid #fff3cf">
          <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="#2a1a00" stroke-width="2" stroke-linejoin="round"><path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>
        </div>
        <span style="position:absolute;top:0;margin-left:52px;background:#ff6b6b;color:#fff;font-weight:800;font-size:11px;border-radius:99px;padding:2px 7px;border:2px solid #fff">4</span>
      </div>
      <div class="panel" style="padding:34px 12px 12px;border-radius:22px">
        <div class="row" style="background:rgba(255,255,255,.08);border:1px solid var(--line);border-radius:14px;padding:11px 12px">
          <span class="muted" style="flex:1;font-size:13.5px">Drop anything into your bag…</span>${icon.mic}${icon.cam}
        </div>
      </div>
    </div>`;
  };
}

// =====================================================================
// SHOT 2: inside Home, a cutaway house with rooms
// =====================================================================
async function shotHome() {
  const target = new THREE.Vector3(0, 0.6, 0);
  lights({ target, size: 12, sunOff: [-6, 14, 9], sun: 2.6, hemi: 1.0 });
  const g = new THREE.Group(); scene.add(g);
  const H = 2.6;
  roomShell(g, { walls: [
    { x: -6.05, z: 2.25, w: 0.2, d: 4.5, c: "#f3e3c9" }, { x: -6.05, z: -2.25, w: 0.2, d: 4.5, c: "#d6e2f5" },
    { x: -3, z: -4.55, w: 6, d: 0.2, c: "#d6e2f5" }, { x: 3, z: -4.55, w: 6, d: 0.2, c: "#d9ead8" },
    { x: 0, z: -3.0, w: 0.16, d: 3.0, c: "#efe6d6", h: 0.55 }, { x: 0, z: 2.6, w: 0.16, d: 3.8, c: "#efe6d6", h: 0.55 },
    { x: -4.0, z: 0, w: 4.0, d: 0.16, c: "#efe6d6", h: 0.55 }, { x: 4.2, z: 0, w: 3.6, d: 0.16, c: "#efe6d6", h: 0.55 },
  ] });
  floorPatch(g, -3, 2.25, 5.9, 4.4, texMat(woodTex("#c89b6d", "rgba(90,55,25,.35)")));
  floorPatch(g, 3, 2.25, 5.9, 4.4, texMat(tileTex("#efe7da", "#d6cbb8")));
  floorPatch(g, -3, -2.25, 5.9, 4.4, m("#d9cbe9", { roughness: 1 }));
  floorPatch(g, 3, -2.25, 5.9, 4.4, texMat(woodTex("#a77b52", "rgba(60,35,15,.35)")));
  // Bedroom (back left)
  bed(g, -4.55, -2.6, "#7b93d8");
  nightstand(g, -5.5, -1.05, true);
  put(bx(1.3, 2.2, 0.6, "#b98f67"), -1.4, 1.1, -4.15, g);
  put(bx(0.02, 2.0, 0.02, "#7a5232"), -1.4, 1.1, -3.84, g);
  put(bx(1.4, 1.0, 0.05, glow("#e9f6ff", 0.9)), -3.6, 1.6, -4.43, g);
  put(cy(1.0, 1.0, 0.03, "#f2e9ff"), -2.8, 0.06, -1.9, g);
  // Office (back right)
  put(bx(2.0, 0.08, 0.9, "#8a5a3a"), 2.6, 0.78, -3.9, g);
  for (const [dx, dz] of [[-0.9, -0.38], [0.9, -0.38], [-0.9, 0.38], [0.9, 0.38]]) put(bx(0.07, 0.76, 0.07, "#5a3a24"), 2.6 + dx, 0.38, -3.9 + dz, g);
  put(bx(0.7, 0.03, 0.48, "#c9ced8"), 2.5, 0.84, -3.8, g);
  const screen = bx(0.7, 0.46, 0.03, glow("#7ad1ff", 1.4)); screen.rotation.x = -0.25; put(screen, 2.5, 1.08, -4.04, g);
  put(cy(0.28, 0.28, 0.08, "#3a3a46"), 2.6, 0.5, -3.1, g); put(bx(0.55, 0.6, 0.08, "#3a3a46"), 2.6, 0.85, -2.82, g); put(cy(0.04, 0.04, 0.46, "#6b6f7a", 8), 2.6, 0.23, -3.1, g);
  put(bx(1.3, 2.1, 0.45, "#c9a77a"), 4.9, 1.05, -4.2, g);
  const bookCols = ["#e56b6f", "#7ad1ff", "#ffd166", "#8fe388", "#b48cff", "#ff9f6b"];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) put(bx(0.14, 0.36, 0.32, bookCols[(i + r) % 6]), 4.38 + i * 0.2, 0.32 + r * 0.5, -4.08, g);
  const pl1 = plant(1.1); pl1.position.set(0.9, 0, -3.9); g.add(pl1);
  // Living room (front left)
  put(cy(1.5, 1.5, 0.03, "#e4c8a8"), -3.4, 0.06, 2.3, g);
  put(bx(0.25, 0.9, 1.9, "#2b2b33"), -5.85, 1.35, 2.3, g);
  put(bx(0.04, 0.8, 1.8, glow("#4f8fe0", 1.2)), -5.71, 1.35, 2.3, g);
  put(bx(0.45, 0.42, 1.9, "#7a5232"), -5.7, 0.21, 2.3, g);
  put(bx(1.0, 0.45, 2.7, "#5a8fb8"), -2.0, 0.32, 2.3, g);
  put(bx(0.3, 0.75, 2.7, "#4c7ea6"), -1.55, 0.7, 2.3, g);
  for (const dz of [-1.35, 1.35]) put(bx(1.0, 0.6, 0.25, "#4c7ea6"), -2.0, 0.42, 2.3 + dz, g);
  for (const dz of [-0.6, 0.6]) { const c = bx(0.18, 0.4, 0.5, "#ffd166"); c.rotation.z = 0.2; put(c, -1.75, 0.72, 2.3 + dz, g); }
  put(bx(0.8, 0.08, 1.2, "#a8774c"), -3.6, 0.42, 2.3, g); put(bx(0.7, 0.36, 1.0, "#8a5a3a"), -3.6, 0.2, 2.3, g);
  put(cy(0.12, 0.1, 0.18, "#ffffff"), -3.5, 0.55, 2.0, g);
  const kitty = cat(); kitty.position.set(-3.0, 0.05, 3.6); kitty.rotation.y = -0.7; g.add(kitty);
  const pl2 = plant(1.3); pl2.position.set(-5.4, 0, 4.0); g.add(pl2);
  put(cy(0.03, 0.03, 1.6, "#3b2a20", 8), -5.4, 0.8, 0.7, g);
  const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.3, 18, 1, true), glow("#ffe2b0", 1.3)); fl.material.side = THREE.DoubleSide; put(fl, -5.4, 1.65, 0.7, g);
  const flL = new THREE.PointLight("#ffcf8a", 5, 6, 2); flL.position.set(-5.4, 1.6, 0.7); g.add(flL);
  put(bx(0.04, 0.9, 1.3, m("#ffffff")), -5.93, 1.9, 0.9, g); put(bx(0.05, 0.78, 1.18, texMat(canvasTex(128, 96, (x, w, h) => { const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#ffb37a"); gr.addColorStop(1, "#7ad1ff"); x.fillStyle = gr; x.fillRect(0, 0, w, h); x.fillStyle = "#3e8f6a"; x.beginPath(); x.moveTo(0, h); x.lineTo(w * 0.4, h * 0.45); x.lineTo(w, h); x.fill(); }))), -5.9, 1.9, 0.9, g);
  // Kitchen (front right)
  put(bx(3.8, 0.9, 0.75, "#f2f2ee"), 2.4, 0.45, 0.55, g);
  put(bx(3.85, 0.07, 0.8, "#4b4b55"), 2.4, 0.93, 0.55, g);
  put(bx(0.8, 0.02, 0.5, "#1f1f26"), 1.4, 0.97, 0.55, g);
  for (const dx of [-0.2, 0.2]) put(cy(0.12, 0.12, 0.02, glow("#ff6a2b", 0.8)), 1.4 + dx, 0.99, 0.55, g);
  put(bx(0.7, 0.04, 0.45, "#c9d3de"), 3.2, 0.97, 0.55, g);
  put(bx(1.0, 2.1, 0.85, m("#e8edf2", { metalness: 0.4, roughness: 0.3 })), 5.3, 1.05, 0.6, g);
  put(bx(0.04, 0.7, 0.05, "#9aa3ad"), 4.85, 1.3, 1.04, g);
  put(cy(0.75, 0.75, 0.07, "#a8774c", 28), 3.3, 0.78, 3.0, g); put(cy(0.08, 0.12, 0.74, "#7a5232", 10), 3.3, 0.38, 3.0, g);
  for (const a of [0.3, 2.4, 4.3]) { const cx = 3.3 + Math.cos(a) * 1.05, cz = 3.0 + Math.sin(a) * 1.05; put(cy(0.22, 0.22, 0.06, "#e56b6f", 16), cx, 0.48, cz, g); put(cy(0.03, 0.03, 0.46, "#5a3a24", 6), cx, 0.23, cz, g); }
  put(cy(0.2, 0.14, 0.1, "#ffffff", 16), 3.2, 0.86, 2.9, g);
  for (const [dx, c] of [[-0.06, "#ff6b6b"], [0.07, "#ffd166"], [0, "#8fe388"]]) put(sp(0.07, c, 10), 3.2 + dx, 0.95, 2.9 + dx, g);
  const pend = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.25, 20, 1, true), glow("#ffe2b0", 1.2)); pend.material.side = THREE.DoubleSide; put(pend, 3.3, 2.3, 3.0, g);
  const pL = new THREE.PointLight("#ffcf8a", 6, 7, 2); pL.position.set(3.3, 2.1, 3.0); g.add(pL);
  // People: you in the living room, a partner in the kitchen.
  const me = person(CONFIG.playerLook.colors, { hat: "none", hair: "#5a3a22" }); me.position.set(-2.9, 0.05, 1.0); me.rotation.y = 0.6; g.add(me);
  const pa = person(["#e56b8a", "#f1cfae", "#7a3b3b"], { hat: "none", hair: "#3b2a20" }); pa.position.set(2.0, 0.05, 1.6); pa.rotation.y = 0.9; g.add(pa);
  updaters.push((t, dt) => { me.userData.animate(t, dt, { wave: true }); pa.userData.animate(t, dt, {}); });
  cam = isoCam(target, 28.5); backdrop("#9fcff0", "#f6e7d3");
  const tags = [
    { v: new THREE.Vector3(-5.7, 1.85, 2.3), dx: -10, dy: -150, t: "TV", s: "warranty ends Mar 2027" },
    { v: new THREE.Vector3(-3.0, 0.5, 3.6), dx: -30, dy: 64, t: "Luna the cat", s: "vet visit Dec 2" },
    { v: new THREE.Vector3(5.3, 2.1, 0.6), dx: -40, dy: 70, t: "Fridge", s: "water filter due" },
    { v: new THREE.Vector3(2.5, 1.3, -4.0), dx: -150, dy: -112, t: "Laptop", s: "backup quest · weekly" },
    { v: new THREE.Vector3(-4.2, 0.8, -2.6), dx: -40, dy: -150, t: "Bed", s: "sleep 7 h 18 m" },
  ];
  return () => {
    const pts = tags.map((tg) => { const [x, y] = toScreen(tg.v); return { ...tg, x, y }; });
    ui.innerHTML = `
    <div class="row" style="position:absolute;top:14px;left:12px;right:12px;justify-content:space-between">
      <span class="pill">${icon.back} Map · <b>Home</b></span>
      <span class="pill">${icon.star}<span class="xp">Lv 7</span></span>
    </div>
    <div class="panel" style="position:absolute;top:60px;left:12px;padding:10px 14px">
      <b style="font-size:20px">Home</b>
      <div class="muted" style="font-size:12px;margin-top:2px">4 rooms · 26 items · 5 tasks</div>
    </div>
    <svg class="lines">${pts.map((p) => `<line x1="${p.x}" y1="${p.y}" x2="${p.x + p.dx + 10}" y2="${p.y + p.dy + 18}" stroke="#ffffff" stroke-width="2" stroke-dasharray="3 3"/><circle cx="${p.x}" cy="${p.y}" r="5" fill="#ffc94d" stroke="#fff" stroke-width="2"/>`).join("")}</svg>
    ${pts.map((p) => `<div class="tag" style="left:${p.x + p.dx}px;top:${p.y + p.dy}px"><b>${p.t}</b><small>${p.s}</small></div>`).join("")}
    <div class="sheet panel">
      <div class="row" style="gap:6px;overflow:hidden;margin-bottom:12px">
        <span class="chip" style="background:#ffc94d;color:#2a1a00;border-color:#ffe39a">Living room · 9</span><span class="chip">Kitchen · 6</span><span class="chip">Bedroom · 4</span><span class="chip">Office · 7</span>
      </div>
      <div class="row" style="justify-content:space-between;margin-bottom:6px"><b style="font-size:15px">Living room</b><span class="muted" style="font-size:12px">2 open tasks</span></div>
      <div class="field"><span>Fix the floor lamp switch</span><span class="xp">+20 XP</span></div>
      <div class="field"><span>Water the plants</span><span class="muted">every Sun</span></div>
      <div class="row" style="gap:8px;margin-top:10px"><span class="btn primary" style="flex:1">${icon.cam} Scan an item</span><span class="btn" style="flex:1">+ Add task</span></div>
    </div>`;
  };
}

// =====================================================================
// SHOT 3: scanning a bill with the camera
// =====================================================================
async function drawBill(x, w, h) {
  x.fillStyle = "#fbfbf7"; x.fillRect(0, 0, w, h);
  x.fillStyle = "#0f766e"; x.fillRect(0, 0, w, 170);
  x.fillStyle = "#ffffff"; x.beginPath(); x.arc(110, 85, 52, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#0f766e"; x.beginPath(); x.moveTo(118, 45); x.lineTo(88, 92); x.lineTo(110, 92); x.lineTo(100, 128); x.lineTo(134, 76); x.lineTo(112, 76); x.closePath(); x.fill();
  x.fillStyle = "#ffffff"; x.font = "700 56px Rubik"; x.fillText("NorthGrid Energy", 190, 92);
  x.font = "500 30px Rubik"; x.fillText("Electricity bill", 192, 136);
  x.fillStyle = "#1b2240"; x.font = "500 34px Rubik"; x.textAlign = "right"; x.fillText("חשבון חשמל", w - 60, 232); x.textAlign = "left";
  x.font = "500 28px Rubik"; x.fillStyle = "#444b63";
  x.fillText("Account no. 4471-882", 70, 232); x.fillText("Billing period 01.10.2026 – 31.10.2026", 70, 276); x.fillText("Meter 0029-4471", 70, 320);
  x.fillStyle = "#e7ecef"; x.fillRect(60, 370, w - 120, 56);
  x.fillStyle = "#1b2240"; x.font = "700 26px Rubik"; x.fillText("Item", 80, 407); x.fillText("Usage", 520, 407); x.fillText("Amount", 790, 407);
  const rows = [["Peak hours", "212 kWh", "₪148.20"], ["Off-peak hours", "318 kWh", "₪176.70"], ["Fixed charges", "", "₪27.40"], ["VAT 17%", "", "₪60.00"]];
  x.font = "500 27px Rubik"; x.fillStyle = "#333a52";
  rows.forEach((r, i) => { const y = 470 + i * 58; x.fillText(r[0], 80, y); x.fillText(r[1], 520, y); x.fillText(r[2], 790, y); x.fillStyle = "#dfe3e8"; x.fillRect(70, y + 18, w - 140, 2); x.fillStyle = "#333a52"; });
  x.strokeStyle = "#f2b705"; x.lineWidth = 6; x.fillStyle = "#fff7d6"; x.beginPath(); x.roundRect(70, 740, w - 140, 210, 22); x.fill(); x.stroke();
  x.fillStyle = "#1b2240"; x.font = "600 32px Rubik"; x.fillText("Amount due", 110, 806);
  x.font = "800 86px Rubik"; x.fillText("₪412.30", 110, 902);
  x.font = "600 32px Rubik"; x.textAlign = "right"; x.fillText("Pay by", w - 110, 806); x.font = "800 52px Rubik"; x.fillText("20.11.2026", w - 110, 880); x.textAlign = "left";
  x.fillStyle = "#1b2240"; x.font = "700 26px Rubik"; x.fillText("Monthly usage (kWh)", 70, 1030);
  [410, 380, 450, 520, 560, 530].forEach((v, i) => { const bh = v / 3.2; x.fillStyle = i === 5 ? "#0f766e" : "#9fc9c4"; x.fillRect(80 + i * 140, 1230 - bh, 90, bh); });
  for (let i = 0; i < 70; i++) { x.fillStyle = "#1b2240"; const bw = (i * 7) % 3 + 2; x.fillRect(70 + i * 13, 1300, bw * 2, 110); }
}
async function shotScan() {
  await document.fonts.load("800 86px Rubik", "₪412.30"); await document.fonts.load("500 34px Rubik", "חשבון חשמל");
  scene.background = new THREE.Color("#2a2420");
  const target = new THREE.Vector3(0, 0, 0);
  lights({ target, size: 6, sunOff: [-4, 9, 3], sun: 3.2, hemi: 0.9, hemiSky: "#fff4e0", hemiGround: "#6b4a2e" });
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), texMat(woodTex("#9c6a43", "rgba(50,25,10,.4)"))); desk.material.map.repeat.set(4, 4); desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; scene.add(desk);
  const holder = new THREE.Group(); holder.position.set(0.05, 0.012, -0.55); holder.rotation.y = 0.12; scene.add(holder);
  const billTex = canvasTex(1050, 1485, (x, w, h) => drawBill(x, w, h));
  await drawBill(billTex.image.getContext("2d"), 1050, 1485); billTex.needsUpdate = true;
  const doc = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.97), texMat(billTex, { roughness: 0.95 })); doc.rotation.x = -Math.PI / 2; doc.receiveShadow = true; holder.add(doc);
  const mug = new THREE.Group(); put(cy(0.36, 0.32, 0.8, "#e9eef3", 28), 0, 0.4, 0, mug); put(cy(0.31, 0.31, 0.02, "#5a3520", 24), 0, 0.79, 0, mug);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 10, 20), m("#e9eef3")); handle.rotation.y = Math.PI / 2; put(handle, 0, 0.42, 0.38, mug); mug.position.set(1.85, 0, -1.9); scene.add(mug);
  const pen = cy(0.04, 0.04, 1.4, "#1f4fbf", 12); pen.rotation.set(Math.PI / 2, 0, 0.9); put(pen, -1.55, 0.05, 1.05, scene);
  const pl = plant(1.4); pl.position.set(-1.9, 0, -2.4); scene.add(pl);
  put(bx(0.9, 0.06, 0.6, "#d9d9d9"), 1.7, 0.03, 0.9, scene);
  cam = new THREE.PerspectiveCamera(46, VW() / VH(), 0.1, 100); cam.position.set(0.1, 6.3, 1.6); cam.lookAt(0, 0, 0.45);
  const corner = (u, v) => { holder.updateMatrixWorld(true); return doc.localToWorld(new THREE.Vector3((u - 0.5) * 2.1, (0.5 - v) * 2.97, 0)); };
  return () => {
    const q = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)].map(toScreen);
    const a = [corner(70 / 1050, 740 / 1485), corner(980 / 1050, 740 / 1485), corner(980 / 1050, 950 / 1485), corner(70 / 1050, 950 / 1485)].map(toScreen);
    const br = (p, i) => { const nx = q.at((i + 1) % 4), pv = q.at((i + 3) % 4); const d = (o) => { const L = Math.hypot(o[0] - p[0], o[1] - p[1]); return [(o[0] - p[0]) / L * 22, (o[1] - p[1]) / L * 22]; }; const A = d(nx), B = d(pv); return `M${p[0] + A[0]} ${p[1] + A[1]}L${p[0]} ${p[1]}L${p[0] + B[0]} ${p[1] + B[1]}`; };
    ui.innerHTML = `
    <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 35%,transparent 55%,rgba(0,0,0,.45))"></div>
    <div class="row" style="position:absolute;top:14px;left:12px;right:12px;justify-content:space-between">
      <span class="pill">${icon.back} Scan to <b>Paperwork</b></span><span class="pill" style="color:#5fd4ff">● AUTO</span>
    </div>
    <svg class="lines">
      <polygon points="${q.map((p) => p.join(",")).join(" ")}" fill="rgba(95,212,255,.10)" stroke="#5fd4ff" stroke-width="2"/>
      ${q.map((p, i) => `<path d="${br(p, i)}" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>`).join("")}
      <polygon points="${a.map((p) => p.join(",")).join(" ")}" fill="rgba(255,201,77,.18)" stroke="#ffc94d" stroke-width="3"/>
    </svg>
    <span class="pill" style="position:absolute;left:${q[3][0]}px;top:${q[3][1] + 10}px;background:#5fd4ff;color:#06263a;border-color:#bdefff">Bill detected · 4 fields read</span>
    <span class="pill" style="position:absolute;left:${a[3][0]}px;top:${a[3][1] + 8}px;white-space:nowrap;background:#ffc94d;color:#2a1a00;border-color:#ffe39a">₪412.30 · due 20 Nov</span>
    <div class="sheet panel">
      <div class="row" style="justify-content:space-between;margin-bottom:4px"><b style="font-size:16px">Electricity bill</b><span class="chip">NorthGrid Energy</span></div>
      <div class="field"><span class="muted">Amount due</span><span>₪412.30</span></div>
      <div class="field"><span class="muted">Pay by</span><span>20 Nov 2026 · in 14 days</span></div>
      <div class="field"><span class="muted">Account</span><span class="mono">4471-882</span></div>
      <div class="field"><span class="muted">Usage vs last month</span><span style="color:#ffb3b3">+6%</span></div>
      <div class="row" style="gap:8px;margin-top:12px"><span class="btn primary" style="flex:1.4">Create quest</span><span class="btn" style="flex:1">File only</span></div>
      <div class="muted" style="font-size:11.5px;margin-top:8px;text-align:center">PDF saved to Paperwork › Bills · <span class="xp">+40 XP</span> when paid</div>
    </div>`;
  };
}

// =====================================================================
// SHOT 4: identifying an item in front of you
// =====================================================================
async function shotIdentify() {
  scene.background = new THREE.Color("#d7dde3");
  const target = new THREE.Vector3(0, 0.8, 0);
  lights({ target, size: 6, sunOff: [5, 7, 6], sun: 2.6, hemi: 1.1, hemiSky: "#f4f7ff", hemiGround: "#9a8f80" });
  const wallTex = tileTex("#f4f1ea", "#d9d3c7", 10); wallTex.repeat.set(3, 2);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(8, 5), texMat(wallTex)); back.position.set(0, 2.5, -0.75); back.receiveShadow = true; scene.add(back);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(6, 5), texMat(wallTex)); side.rotation.y = Math.PI / 2; side.position.set(-1.9, 2.5, 2.2); side.receiveShadow = true; scene.add(side);
  const floorT = tileTex("#a7adb5", "#8d939b", 6); floorT.repeat.set(3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), texMat(floorT)); floor.rotation.x = -Math.PI / 2; floor.position.z = 2; floor.receiveShadow = true; scene.add(floor);
  // Washing machine.
  const wm = new THREE.Group(); scene.add(wm);
  put(bx(1.2, 1.6, 1.2, m("#f7f8fa", { roughness: 0.35 })), 0, 0.8, 0, wm);
  put(bx(1.2, 0.28, 0.04, "#e6e9ee"), 0, 1.45, 0.61, wm);
  put(bx(0.34, 0.12, 0.02, "#d0d5dc"), -0.36, 1.45, 0.64, wm);
  put(bx(0.26, 0.12, 0.02, glow("#4ce0c8", 1.8)), 0.12, 1.45, 0.64, wm);
  const dial = cy(0.09, 0.09, 0.06, "#c7ccd3", 24); dial.rotation.x = Math.PI / 2; put(dial, 0.42, 1.45, 0.65, wm);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 16, 48), m("#c9ced6", { metalness: 0.8, roughness: 0.25 })); put(ring, 0, 0.72, 0.62, wm);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.36, 48), m("#33495c", { metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.85 })); put(glass, 0, 0.72, 0.63, wm);
  const drum = new THREE.Mesh(new THREE.CircleGeometry(0.28, 40), m("#6d8296", { roughness: 0.4 })); put(drum, 0, 0.72, 0.615, wm);
  put(bx(0.9, 0.12, 0.7, "#ff9f6b"), 0.05, 1.66, 0, wm); put(bx(0.85, 0.1, 0.65, "#7ad1ff"), 0.0, 1.77, 0.02, wm);
  // Shelf with bottles, a laundry basket.
  put(bx(1.8, 0.06, 0.4, "#b98f67"), 0.2, 2.45, -0.55, scene);
  for (const [x, c, h] of [[-0.4, "#4f8fe0", 0.5], [0.0, "#ff6b8a", 0.4], [0.35, "#8fe388", 0.46], [0.75, "#ffd166", 0.34]]) put(cy(0.12, 0.13, h, c, 16), x, 2.48 + h / 2, -0.55, scene);
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.6, 24, 1, true), m("#d9b98a", { side: THREE.DoubleSide })); put(basket, 1.25, 0.3, 0.7, scene);
  put(sp(0.32, "#ffffff", 14), 1.25, 0.58, 0.7, scene);
  const pl = plant(1.2); pl.position.set(-1.4, 0, 0.6); scene.add(pl);
  cam = new THREE.PerspectiveCamera(46, VW() / VH(), 0.1, 100); cam.position.set(1.1, 1.35, 6.6); cam.lookAt(0.15, 0.35, 0);
  const corners = []; for (const x of [-0.6, 0.6]) for (const y of [0, 1.85]) for (const z of [-0.6, 0.65]) corners.push(new THREE.Vector3(x, y, z));
  return () => {
    const s = corners.map(toScreen), xs = s.map((p) => p[0]), ys = s.map((p) => p[1]);
    const L = Math.min(...xs) - 6, T = Math.min(...ys) - 6, R = Math.max(...xs) + 6, B = Math.max(...ys) + 6;
    const cornerPath = `M${L} ${T + 26}V${T}H${L + 26}M${R - 26} ${T}H${R}V${T + 26}M${R} ${B - 26}V${B}H${R - 26}M${L + 26} ${B}H${L}V${B - 26}`;
    const [bxS, byS] = toScreen(new THREE.Vector3(1.1, 2.7, -0.55));
    const [kx, ky] = toScreen(new THREE.Vector3(1.25, 0.9, 0.7));
    ui.innerHTML = `
    <div class="row" style="position:absolute;top:14px;left:12px;right:12px;justify-content:space-between">
      <span class="pill">${icon.back} Identify · <b>Home › Laundry</b></span><span class="pill">${icon.cam}</span>
    </div>
    <svg class="lines"><rect x="${L}" y="${T}" width="${R - L}" height="${B - T}" rx="14" fill="rgba(255,201,77,.08)" stroke="#ffc94d" stroke-width="2" stroke-dasharray="6 6"/><path d="${cornerPath}" fill="none" stroke="#ffc94d" stroke-width="5" stroke-linecap="round"/></svg>
    <span class="pill" style="position:absolute;left:${L}px;top:${T - 38}px;background:#ffc94d;color:#2a1a00;border-color:#ffe39a">Washing machine · 94%</span>
    <span class="pill" style="position:absolute;left:${Math.min(bxS - 40, VW() - 130)}px;top:${byS + 4}px">Detergent · 3</span>
    <span class="pill" style="position:absolute;left:${kx - 120}px;top:${ky - 70}px">Laundry basket</span>
    <div class="sheet panel">
      <div class="row" style="justify-content:space-between;margin-bottom:4px"><b style="font-size:16px">Washing machine</b><span class="chip">new item</span></div>
      <div class="field"><span class="muted">Place</span><span>Home › Laundry</span></div>
      <div class="field"><span class="muted">Warranty</span><span style="color:#5fd4ff">scan the receipt →</span></div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin:10px 0 2px"><span class="chip">Yearly service reminder</span><span class="chip">Find the manual</span><span class="chip">Add a note</span></div>
      <div class="row" style="gap:8px;margin-top:10px"><span class="btn primary" style="flex:1.4">Add to Home <span style="opacity:.75">+10 XP</span></span><span class="btn" style="flex:1">Not this</span></div>
    </div>`;
  };
}

// =====================================================================
// SHOT 5: the smart alarm at dawn
// =====================================================================
async function shotAlarm() {
  const target = new THREE.Vector3(-0.2, 0.7, 0);
  scene.add(new THREE.HemisphereLight("#8fa6e8", "#3a2a40", 0.9));
  const dawn = new THREE.DirectionalLight("#ffb98a", 2.4); dawn.position.set(-6, 5, -2); dawn.target.position.copy(target); dawn.castShadow = true; dawn.shadow.mapSize.setScalar(2048);
  Object.assign(dawn.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 40 }); dawn.shadow.normalBias = 0.03; scene.add(dawn, dawn.target);
  const g = new THREE.Group(); scene.add(g);
  put(bx(6.6, 0.5, 5.1, "#e9dfcf"), 0, -0.25, 0, g);
  floorPatch(g, 0, 0, 6.3, 4.8, m("#cdbbe0", { roughness: 1 }));
  put(bx(0.2, 2.6, 5.1, "#cfd8ef"), -3.3, 1.3, 0, g);
  put(bx(6.6, 2.6, 0.2, "#cfd8ef"), 0, 1.3, -2.55, g);
  const winTex = canvasTex(4, 128, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#5b6fd6"); gr.addColorStop(0.55, "#ff9fb0"); gr.addColorStop(1, "#ffd28a"); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), new THREE.MeshBasicMaterial({ map: winTex })); win.position.set(-3.19, 1.6, 0.1); win.rotation.y = Math.PI / 2; g.add(win);
  put(bx(0.06, 1.3, 0.06, "#ffffff"), -3.17, 1.6, 0.1, g); put(bx(0.06, 0.06, 1.7, "#ffffff"), -3.17, 1.6, 0.1, g);
  bed(g, -1.75, 0.3, "#5b6fd6");
  nightstand(g, -2.7, -1.6, false);
  const phone = bx(0.22, 0.02, 0.4, glow("#ffc94d", 2.2)); put(phone, -2.6, 0.62, -1.55, g);
  const sleeper = person(CONFIG.playerLook.colors, { hat: "none", hair: "#5a3a22" }); sleeper.rotation.set(0, 0, Math.PI / 2); sleeper.position.set(-1.75, 0.72, 0.3); g.add(sleeper);
  put(bx(1.6, 0.16, 1.86, "#5b6fd6"), -1.1, 0.76, 0.3, g);
  put(bx(1.2, 2.0, 0.6, "#b98f67"), 1.6, 1.0, -2.2, g);
  const pl = plant(1.2); pl.position.set(2.6, 0, 1.6); g.add(pl);
  const kitty = cat("#3b3b46"); kitty.position.set(-0.1, 0.72, 1.0); kitty.rotation.y = 2.4; kitty.scale.setScalar(0.9); g.add(kitty);
  cam = isoCam(target, 15); backdrop("#141a3d", "#c97a7a");
  const night = [[0, 0], [12, 2], [30, 3], [80, 2], [105, 1], [125, 2], [150, 3], [195, 2], [225, 1], [250, 2], [280, 3], [300, 2], [335, 1], [360, 2], [395, 1], [425, 2], [450, 1], [463, 0]];
  return () => {
    const W0 = 330, Hc = 92, total = 463, X = (mn) => 12 + (mn / total) * (W0 - 24), Y = (s) => 12 + s * 22;
    const colors = ["#ffc94d", "#ff8fb1", "#7ad1ff", "#5b6fd6"];
    const segs = night.slice(0, -1).map((p, i) => `<rect x="${X(p[0])}" y="${Y(p[1])}" width="${X(night.at(i + 1)[0]) - X(p[0]) + 0.5}" height="14" rx="3" fill="${colors.at(p[1])}"/>`).join("");
    ui.innerHTML = `
    <div style="position:absolute;top:30px;left:0;right:0;text-align:center">
      <div class="muted" style="font-size:13px;letter-spacing:.12em;text-transform:uppercase">Smart alarm · good morning</div>
      <div style="font-size:76px;font-weight:800;line-height:1;margin-top:6px;text-shadow:0 6px 30px rgba(0,0,0,.35)">06:41</div>
      <div style="font-size:13.5px;margin-top:8px">Woke you in light sleep · window 06:30–07:00</div>
    </div>
    <div class="sheet panel">
      <div class="row" style="justify-content:space-between;margin-bottom:8px"><b style="font-size:15px">Last night</b><span class="muted" style="font-size:12px">example night</span></div>
      <svg viewBox="0 0 ${W0} ${Hc + 18}" width="100%" style="display:block">
        <rect x="${X(452)}" y="4" width="${X(463) - X(452) + 6}" height="${Hc - 4}" rx="4" fill="rgba(255,201,77,.18)"/>
        ${segs}
        <text x="12" y="${Hc + 14}" font-size="10.5" fill="#aab3d1">23:00</text><text x="${X(180)}" y="${Hc + 14}" font-size="10.5" fill="#aab3d1">02:00</text><text x="${X(360)}" y="${Hc + 14}" font-size="10.5" fill="#aab3d1">05:00</text><text x="${W0 - 12}" y="${Hc + 14}" font-size="10.5" fill="#ffc94d" text-anchor="end">06:41</text>
      </svg>
      <div class="row" style="gap:10px;font-size:11px;margin:6px 0 10px" ><span class="row" style="gap:4px"><i class="dot" style="background:#ffc94d"></i>Awake</span><span class="row" style="gap:4px"><i class="dot" style="background:#ff8fb1"></i>REM</span><span class="row" style="gap:4px"><i class="dot" style="background:#7ad1ff"></i>Light</span><span class="row" style="gap:4px"><i class="dot" style="background:#5b6fd6"></i>Deep</span></div>
      <div class="row" style="gap:8px">
        <div class="panel" style="flex:1;padding:9px;border-radius:14px;text-align:center"><b style="font-size:17px">7 h 18 m</b><div class="muted" style="font-size:11px">asleep</div></div>
        <div class="panel" style="flex:1;padding:9px;border-radius:14px;text-align:center"><b style="font-size:17px">1 h 32 m</b><div class="muted" style="font-size:11px">deep sleep</div></div>
        <div class="panel" style="flex:1;padding:9px;border-radius:14px;text-align:center"><b style="font-size:17px;color:#4ee08a">+12 HP</b><div class="muted" style="font-size:11px">health</div></div>
      </div>
      <div class="row" style="gap:8px;margin-top:12px"><span class="btn primary" style="flex:1.4">I'm up · <span style="opacity:.8">+5 XP</span></span><span class="btn" style="flex:1">Snooze 9 min</span></div>
    </div>`;
  };
}


// =====================================================================
// SHOT: the life map as a small city (SimCity-style districts on a street grid)
// =====================================================================
async function shotCity() {
  const cfg = { ...CONFIG, world: { ...CONFIG.world } };
  scene.background = new THREE.Color(cfg.world.sky); scene.fog = new THREE.Fog(cfg.world.fog.color, 90, 200);
  const target = new THREE.Vector3(-1.6, 0, -1.6);
  sky(cfg, target); lights({ target, size: 20, sunOff: [-12, 20, 10] });
  const water = W.makeWater(cfg); water.position.set(0, 0, 0); scene.add(water); updaters.push((t) => water.userData.update(t));
  const P = 6, B = 4.5, Y = 0.26; // block pitch, block size, top of the sidewalk
  const cells = [[0, 0, "work"], [1, 0, "health"], [0, 1, "family"], [1, 1, "paperwork"], [2, 1, "shops"], [1, 2, "park"], [2, 2, "home"]];
  const at = (i, j) => [(i - 1) * P, (j - 1) * P];
  const D = {};
  for (const [i, j, id] of cells) {
    const [cx, cz] = at(i, j);
    put(bx(P, 1.6, P, "#c9b48a"), cx, -0.8, cz);                       // earth
    const road = put(bx(P, 0.12, P, "#5f6673"), cx, 0.06, cz); road.castShadow = false;
    put(bx(B, 0.14, B, "#d8d3c6"), cx, 0.19, cz);                     // sidewalk / curb
    for (const [ex, ez, rot] of [[P / 2, 0, 0], [-P / 2, 0, 0], [0, P / 2, 1], [0, -P / 2, 1]])
      for (let k = -2; k <= 2; k++) { const d = bx(rot ? 0.5 : 0.08, 0.02, rot ? 0.08 : 0.5, "#f4f1e6"); d.castShadow = false; put(d, cx + ex + (rot ? k * 1.1 : 0), 0.13, cz + ez + (rot ? 0 : k * 1.1)); }
    const g = new THREE.Group(); g.position.set(cx, Y, cz); scene.add(g); D[id] = g;
  }
  const lawn = (g, c, w = B - 0.3, d = B - 0.3) => { const l = put(bx(w, 0.06, d, c), 0, 0.03, 0, g); l.castShadow = false; return l; };
  const house = (wall, roof, s = 1) => {
    const h = new THREE.Group();
    put(bx(2.2 * s, 1.4 * s, 1.8 * s, wall), 0, 0.7 * s, 0, h);
    put(prism(2.6 * s, 1.0 * s, 2.1 * s, roof), 0, 1.4 * s, 0, h);
    put(bx(0.42 * s, 0.76 * s, 0.05, "#7a4a2a"), 0.5 * s, 0.38 * s, 0.92 * s, h);
    put(bx(0.44 * s, 0.38 * s, 0.05, glow("#ffd58a", 1.3)), -0.5 * s, 0.86 * s, 0.92 * s, h);
    put(bx(0.05, 0.38 * s, 0.44 * s, glow("#ffd58a", 1.3)), 1.12 * s, 0.86 * s, 0.3 * s, h);
    return h;
  };
  const add = (g, o, x, z, ry = 0) => { o.position.set(x, 0.06, z); o.rotation.y = ry; g.add(o); return o; };
  const car = (c) => { const k = new THREE.Group(); put(bx(0.95, 0.28, 0.48, c), 0, 0.26, 0, k); put(bx(0.5, 0.24, 0.42, m("#dfe9f5", { roughness: 0.2, metalness: 0.3 })), -0.05, 0.52, 0, k);
    for (const [x, z] of [[-0.3, -0.24], [0.3, -0.24], [-0.3, 0.24], [0.3, 0.24]]) { const w = cy(0.12, 0.12, 0.08, "#1f1f26", 12); w.rotation.x = Math.PI / 2; put(w, x, 0.12, z, k); } return k; };
  const lamp = (x, z) => { put(cy(0.04, 0.05, 1.5, "#3b4250", 8), x, 0.85, z); put(sp(0.12, glow("#ffe6a8", 2.2), 10), x, 1.65, z); };

  // Work: downtown towers with lit floors.
  const work = D.work; lawn(work, "#c9ccd3");
  for (const [x, z, w, h, c] of [[-0.95, -0.95, 1.6, 6.2, "#5d6f8f"], [1.05, -0.9, 1.4, 4.6, "#6f8fa8"], [-0.95, 1.1, 1.4, 3.4, "#7d8db0"], [1.1, 1.15, 1.2, 2.4, "#8a9bc0"]]) {
    put(bx(w, h, w, m(c, { metalness: 0.35, roughness: 0.3 })), x, h / 2, z, work);
    for (let y = 0.5; y < h - 0.2; y += 0.55) { const b = bx(w + 0.02, 0.14, w + 0.02, glow("#bfe3ff", 0.75)); b.castShadow = false; put(b, x, y, z, work); }
  }
  put(cy(0.03, 0.03, 0.9, "#cfd6e6", 6), -0.95, 6.65, -0.95, work); put(sp(0.08, glow("#ff6b6b", 2.6), 8), -0.95, 7.12, -0.95, work);

  // Health: a park with a gym, a running track and a pond.
  const hl = D.health; lawn(hl, "#7fcf7a");
  const gym = new THREE.Group(); put(bx(1.8, 0.95, 1.3, "#eef2f6"), 0, 0.48, 0, gym); put(bx(2.0, 0.14, 1.5, "#e0504b"), 0, 1.02, 0, gym);
  const barM = cy(0.04, 0.04, 0.9, "#3a3a3a", 10); barM.rotation.z = Math.PI / 2; put(barM, 0, 1.35, 0, gym);
  for (const dx of [-0.4, 0.4]) { const pl = cy(0.2, 0.2, 0.1, "#2b2b2b", 18); pl.rotation.z = Math.PI / 2; put(pl, dx, 1.35, 0, gym); }
  add(hl, gym, -0.95, -1.1);
  const tg = new THREE.RingGeometry(0.7, 1.0, 40); tg.rotateX(-Math.PI / 2); const track = new THREE.Mesh(tg, m("#d9654b")); track.position.set(0.95, 0.07, -0.9); hl.add(track);
  const pond = put(cy(0.95, 0.95, 0.04, m("#5fb7e6", { roughness: 0.15, metalness: 0.2 }), 28), -0.9, 0.08, 1.0, hl); pond.castShadow = false;
  for (const [x, z, s] of [[1.4, 1.3, 0.8], [0.4, 1.6, 0.65], [1.6, 0.3, 0.6]]) add(hl, tree(s), x, z);
  const runner = person(["#4ee08a", "#e9c9a8", "#1f2d4a"], { hat: "cap", hair: "#3b2a20" }); runner.scale.setScalar(0.8); add(hl, runner, 1.9, -0.9, Math.PI);
  updaters.push((t, dt) => runner.userData.animate(t, dt, { walking: true }));

  // Family: the parents' street with a picnic table.
  const fm = D.family; lawn(fm, "#9ccf72");
  add(fm, house("#ffe2d1", "#7d5fd3", 0.62), -1.1, -1.1); add(fm, house("#e2f0ff", "#3e8fb0", 0.58), 1.05, -1.2, -0.2); add(fm, house("#fff3c4", "#e0884b", 0.55), -1.15, 1.05, 0.2);
  put(bx(1.0, 0.06, 0.55, "#a8774c"), 0.95, 0.55, 1.0, fm); for (const dz of [-0.45, 0.45]) put(bx(1.0, 0.05, 0.2, "#8a5a3a"), 0.95, 0.32, 1.0 + dz, fm);
  const p1 = person(["#e56b8a", "#f1cfae", "#7a3b3b"], { hat: "none", hair: "#c9c2b8" }); p1.scale.setScalar(0.85); add(fm, p1, 0.2, 1.4, 0.9);
  const p2 = person(["#3e8fb0", "#e8c39e", "#1f2d4a"], { hat: "cap", hair: "#2b2b2b" }); p2.scale.setScalar(0.75); add(fm, p2, 1.8, 0.6, -0.4);

  // Paperwork: city hall with columns, a dome and a flag, a fountain on the plaza.
  const pw = D.paperwork; lawn(pw, "#e6dfcf");
  const hall = new THREE.Group();
  put(bx(3.0, 0.22, 2.1, "#d9d2c2"), 0, 0.11, 0, hall); put(bx(2.7, 0.14, 1.8, "#e4ddce"), 0, 0.29, 0, hall);
  put(bx(2.5, 1.3, 1.3, "#f2ede2"), 0, 1.0, -0.15, hall);
  for (let k = 0; k < 6; k++) put(cy(0.09, 0.09, 1.25, "#fbf8f1", 12), -1.05 + k * 0.42, 0.98, 0.68, hall);
  put(bx(2.7, 0.16, 1.75, "#e9e3d6"), 0, 1.68, 0, hall);
  put(prism(2.7, 0.5, 0.3, "#f2ede2"), 0, 1.76, 0.72, hall);
  put(cy(0.6, 0.6, 0.35, "#e9e3d6", 24), 0, 1.93, -0.2, hall);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m("#7ad1ff", { metalness: 0.4, roughness: 0.35 })); put(dome, 0, 2.1, -0.2, hall);
  put(cy(0.025, 0.025, 1.1, "#cfd6e6", 6), 0, 3.15, -0.2, hall); put(bx(0.4, 0.24, 0.02, "#ffc94d"), 0.2, 3.55, -0.2, hall);
  add(pw, hall, 0, -0.6);
  put(cy(0.5, 0.55, 0.22, "#d9d2c2", 24), -1.3, 0.11, 1.45, pw); put(cy(0.42, 0.42, 0.03, glow("#9fe3ff", 0.6), 24), -1.3, 0.23, 1.45, pw); put(cy(0.06, 0.08, 0.4, "#d9d2c2", 10), -1.3, 0.4, 1.45, pw);
  put(bx(0.25, 0.45, 0.22, "#e0504b"), 1.6, 0.25, 1.6, pw);

  // Shops: a row with coloured awnings.
  const sh = D.shops; lawn(sh, "#d8d3c6");
  [["#ffd166", "#e0504b"], ["#bfe3ff", "#3e8fb0"], ["#ffd0e0", "#8fbf5a"]].forEach(([wall, aw], k) => {
    const z = -1.4 + k * 1.4; put(bx(1.8, 1.2, 1.2, wall), -0.6, 0.6, z, sh);
    const a = bx(0.5, 0.06, 1.2, aw); a.rotation.z = -0.35; put(a, 0.45, 0.95, z, sh);
    put(bx(0.04, 0.5, 0.8, glow("#fff1c4", 0.9)), 0.31, 0.45, z, sh);
  });
  add(sh, tree(0.6), 1.6, -1.5); add(sh, tree(0.55), 1.6, 1.4);

  // Green: a small park with a playground.
  const pk = D.park; lawn(pk, "#8ccf6e");
  for (const [x, z, s] of [[-1.3, -1.2, 1.0], [1.2, -1.4, 0.8], [-1.4, 1.3, 0.85], [0.3, 0.2, 0.7]]) add(pk, tree(s), x, z);
  put(bx(0.9, 0.06, 0.45, "#e0504b"), 1.2, 0.55, 1.0, pk); put(bx(0.06, 0.6, 0.06, "#3b4250"), 0.8, 0.3, 1.0, pk); put(bx(0.06, 0.6, 0.06, "#3b4250"), 1.6, 0.3, 1.0, pk);

  // Home: your house, garden, fence, a car in the driveway, and you.
  const hm = D.home; lawn(hm, "#86c46e");
  add(hm, house("#f6ead4", "#d0573f", 0.95), -0.7, -0.6, 0.0);
  add(hm, tree(0.9), -1.6, 1.4); for (const [x, z, c] of [[0.2, 1.2, "#ff8fb1"], [0.5, 1.4, "#ffd166"], [0.8, 1.2, "#b48cff"]]) put(sp(0.12, c, 10), x, 0.14, z, hm);
  for (let k = 0; k < 9; k++) put(bx(0.07, 0.36, 0.07, "#f3ead8"), -2.0 + k * 0.5, 0.2, 2.05, hm);
  const drive = put(bx(1.1, 0.03, 2.0, "#b9b3a6"), 1.45, 0.07, 0.6, hm); drive.castShadow = false;
  add(hm, car("#e56b6f"), 1.45, 0.4, Math.PI / 2);
  const me = person(CONFIG.playerLook.colors, { hat: "straw", hair: "#5a3a22", lanternColor: "#ffe08a" }); me.scale.setScalar(0.9); add(hm, me, 0.4, 0.5, 0.8);
  updaters.push((t, dt) => { me.userData.animate(t, dt, { wave: true }); p1.userData.animate(t, dt, { wave: true }); p2.userData.animate(t, dt, {}); });

  // Street life: cars on the roads, street lamps at the corners.
  for (const [x, z, ry, c] of [[3.35, -1.0, Math.PI / 2, "#5fb7e6"], [2.65, 4.4, -Math.PI / 2, "#ffd166"], [-1.0, 2.65, 0, "#8fe388"], [-4.2, -2.65, Math.PI, "#b48cff"], [0.6, -3.35, 0, "#ff9f6b"]]) { const k = car(c); k.position.set(x, 0.12, z); k.rotation.y = ry; scene.add(k); }
  for (const [x, z] of [[2.4, -2.4], [-2.4, 2.4], [2.4, 3.6], [3.6, 2.4], [-3.6, -2.4], [8.4, 3.6]]) lamp(x, z);
  for (const [x, z, s] of [[-9, 3, 1.3], [8, -8, 1], [-3, -15, 1.1]]) {
    const c = new THREE.Group();
    for (let i = 0; i < 5; i++) put(sp(0.9 * s * (1 - i * 0.08), m("#ffffff", { roughness: 1, transparent: true, opacity: 0.85 }), 16), i * 0.8 * s - 1.6 * s, Math.sin(i) * 0.25, Math.cos(i * 2) * 0.4, c);
    c.position.set(x, 9, z); c.traverse((o) => { o.castShadow = false; }); scene.add(c);
  }
  cam = isoCam(target, +(params.get("v") || 35));
  const lbl = (id, name, badge, color, y = 2.6) => { const p = D[id].position; return { v: new THREE.Vector3(p.x, y, p.z), name, badge, color }; };
  return mapHud([lbl("work", "Work", "3 meetings", "#b48cff", 7.6), lbl("health", "Health", "gym 18:30", "#4ee08a", 2.6), lbl("family", "Family", "call grandma", "#ff8fb1", 2.4), lbl("paperwork", "Paperwork", "2 due this week", "#ff6b6b", 3.6), lbl("home", "Home", "5 tasks", "#ffc94d", 2.6)]);
}

// =====================================================================
// SHOT: enhanced graphics study. One small part (the Home block and a lighthouse) at dusk, with
// drawn textures and relief, fuller trees, lamps that light the scene, a turning beam and foam.
// =====================================================================
async function shotDusk() {
  const rr = W.rng(5);
  const speck = (x, n, a, light = true) => { for (let i = 0; i < n; i++) { const v = light && rr() < 0.5 ? 255 : 0; x.fillStyle = `rgba(${v},${v},${v},${a * rr()})`; x.fillRect(rr() * 256, rr() * 256, 1 + rr() * 2.5, 1 + rr() * 2.5); } };
  // A surface = a colour drawing and a relief drawing (white is high) of the same pattern.
  const surf = (draw, { rough = 0.9, bump = 2.2, metal = 0 } = {}) => {
    const map = canvasTex(256, 256, (x) => draw(x, false)), bm = canvasTex(256, 256, (x) => draw(x, true)); bm.colorSpace = THREE.NoColorSpace;
    for (const t of [map, bm]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const base = new THREE.MeshStandardMaterial({ map, bumpMap: bm, bumpScale: bump, roughness: rough, metalness: metal });
    return (rx = 1, ry = 1) => { const mt = base.clone(); mt.map = map.clone(); mt.bumpMap = bm.clone(); for (const t of [mt.map, mt.bumpMap]) { t.repeat.set(rx, ry); t.needsUpdate = true; } return mt; };
  };
  const rows = (x, relief, n, cols, seam, each) => { const h = 256 / n; for (let j = 0; j < n; j++) each(j, h); };
  const brick = surf((x, relief) => {
    x.fillStyle = relief ? "#222" : "#5c4a44"; x.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const bx0 = i * 64 + (j % 2) * 32, v = rr(); x.fillStyle = relief ? "#ddd" : `hsl(${12 + v * 10},${38 + v * 14}%,${30 + v * 14}%)`; x.fillRect(bx0 + 2, j * 32 + 2, 60, 28); }
    speck(x, 500, relief ? 0.25 : 0.12);
  });
  const planks = surf((x, relief) => {
    for (let j = 0; j < 8; j++) { const v = rr(); const g = x.createLinearGradient(0, j * 32, 0, j * 32 + 32); if (relief) { g.addColorStop(0, "#fff"); g.addColorStop(0.85, "#aaa"); g.addColorStop(1, "#000"); } else { g.addColorStop(0, `hsl(30,${30 + v * 10}%,${52 + v * 8}%)`); g.addColorStop(1, `hsl(28,${30 + v * 10}%,${40 + v * 8}%)`); } x.fillStyle = g; x.fillRect(0, j * 32, 256, 32); x.fillStyle = relief ? "#000" : "rgba(40,24,12,.7)"; x.fillRect(0, j * 32 + 30, 256, 2); x.fillRect((v * 200) | 0, j * 32, 2, 30); }
    speck(x, 400, 0.1, false);
  }, { bump: 3 });
  const shingle = surf((x, relief) => {
    x.fillStyle = relief ? "#000" : "#5a1f18"; x.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 9; i++) { const cx = i * 32 + (j % 2) * 16 + 16, v = rr(); const g = x.createLinearGradient(0, j * 32, 0, j * 32 + 34); if (relief) { g.addColorStop(0, "#666"); g.addColorStop(1, "#fff"); } else { g.addColorStop(0, `hsl(${6 + v * 8},58%,${26 + v * 8}%)`); g.addColorStop(1, `hsl(${8 + v * 8},62%,${40 + v * 10}%)`); } x.fillStyle = g; x.beginPath(); x.moveTo(cx - 15, j * 32); x.lineTo(cx + 15, j * 32); x.lineTo(cx + 15, j * 32 + 22); x.quadraticCurveTo(cx, j * 32 + 38, cx - 15, j * 32 + 22); x.fill(); }
  }, { bump: 4, rough: 0.8 });
  const stone = surf((x, relief) => {
    x.fillStyle = relief ? "#111" : "#55524e"; x.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 6; j++) { let px = -(rr() * 40); while (px < 256) { const w = 34 + rr() * 44, v = rr(); x.fillStyle = relief ? `rgb(${190 + v * 60},${190 + v * 60},${190 + v * 60})` : `hsl(${30 + v * 20},${6 + v * 8}%,${52 + v * 20}%)`; x.fillRect(px + 2, j * 42.6 + 2, w - 4, 38.6); px += w; } }
    speck(x, 900, relief ? 0.3 : 0.16);
  }, { bump: 3 });
  const grass = surf((x, relief) => { x.fillStyle = relief ? "#777" : "#33562c"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const v = rr(); x.fillStyle = relief ? `rgba(255,255,255,${v * 0.5})` : `hsla(${95 + v * 30},${40 + v * 20}%,${22 + v * 22}%,.8)`; x.fillRect(rr() * 256, rr() * 256, 1.5, 3 + v * 4); } }, { bump: 1.5, rough: 1 });
  const asphalt = surf((x, relief) => { x.fillStyle = relief ? "#666" : "#2b2e36"; x.fillRect(0, 0, 256, 256); speck(x, 3000, relief ? 0.5 : 0.22); }, { bump: 1, rough: 0.85 });
  const concrete = surf((x, relief) => { x.fillStyle = relief ? "#999" : "#8d8a84"; x.fillRect(0, 0, 256, 256); speck(x, 1800, relief ? 0.3 : 0.12); x.fillStyle = relief ? "#000" : "rgba(40,40,44,.6)"; for (let i = 0; i < 4; i++) { x.fillRect(i * 64, 0, 2, 256); x.fillRect(0, i * 64, 256, 2); } }, { bump: 1.6 });
  const bark = surf((x, relief) => { x.fillStyle = relief ? "#555" : "#4a3524"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 90; i++) { x.fillStyle = relief ? "#000" : "rgba(20,12,6,.6)"; x.fillRect(rr() * 256, rr() * 256, 2 + rr() * 2, 30 + rr() * 60); } }, { bump: 3 });

  // ----- light: a blue dusk, a pale moon for shadows, warm lamps that really light things -----
  const DUSK = "#22405e";
  scene.background = new THREE.Color(DUSK); scene.fog = new THREE.Fog(DUSK, 26, 95);
  const skyM = W.makeSky({ world: { skyGradient: { top: "#0a1730", mid: "#274a70", horizon: "#4a6f8e" } } }); scene.add(skyM);
  const target = new THREE.Vector3(1.2, 1.6, -0.6);
  lights({ target, size: 14, sunOff: [-9, 14, 5], sunColor: "#a9c2ff", sun: 2.0, hemiSky: "#7f9fd6", hemiGround: "#2a2e38", hemi: 0.8 });
  const lamp = (x, y, z, c = "#ffb866", power = 9, reach = 8) => { const l = new THREE.PointLight(c, power, reach, 1.8); l.position.set(x, y, z); scene.add(l); return l; };
  const water = W.makeWater({ world: { water: { color: "#143d55", size: 160, segments: 80, waveHeight: 0.1 } } });
  water.material = new THREE.MeshStandardMaterial({ color: "#143d55", roughness: 0.16, metalness: 0.55, flatShading: true }); scene.add(water); updaters.push((t) => water.userData.update(t));

  // ----- the block: quay, road, lawn -----
  const T = 0.3;
  put(bx(11, 1.8, 8.6, concrete(6, 1)), 0, T - 0.9, 0); put(bx(11.2, 0.14, 8.8, concrete(8, 6)), 0, T - 0.02, 0);
  put(bx(2.7, 0.05, 8.6, asphalt(2, 6)), -3.9, T + 0.06, 0);
  for (let k = -2; k <= 2; k++) put(bx(0.34, 0.012, 1.5, "#d9d4c6"), -3.9 + k * 0.5, T + 0.09, 2.2); for (const z of [-3.2, -1.6, 0]) put(bx(0.1, 0.012, 0.8, "#d9d4c6"), -3.9, T + 0.09, z);
  put(bx(7.4, 0.08, 7.0, grass(5, 5)), 1.75, T + 0.08, 0.1);
  put(bx(1.5, 0.05, 2.6, concrete(1, 2)), 4.4, T + 0.13, 1.7);
  const G = T + 0.12;

  // ----- the house: plank walls, shingle roof, brick chimney, lit windows -----
  const H = new THREE.Group(); H.position.set(1.0, G, -0.9); scene.add(H);
  put(bx(3.5, 0.2, 2.9, stone(4, 1)), 0, 0.1, 0, H);
  put(bx(3.3, 1.9, 2.7, planks(1.6, 1.2)), 0, 1.15, 0, H);
  const gable = prism(3.3, 1.35, 2.7, planks(1.6, 0.8)); put(gable, 0, 2.1, 0, H);
  for (const sx of [-1, 1]) { const sl = bx(2.35, 0.1, 3.1, shingle(3.2, 2.6)); sl.rotation.z = -sx * 0.686; put(sl, sx * 0.86, 2.83, 0, H); }
  put(bx(0.16, 0.12, 3.14, "#3c1612"), 0, 3.52, 0, H);
  put(bx(0.5, 1.3, 0.5, brick(1, 2)), -0.9, 3.3, -0.5, H); put(bx(0.6, 0.1, 0.6, stone(1, 1)), -0.9, 3.98, -0.5, H);
  const win = (x, y, z, w, h, face) => { const fz = face === "z"; put(bx(fz ? w + 0.14 : 0.06, h + 0.14, fz ? 0.06 : w + 0.14, "#efe9dc"), x, y, z, H); put(bx(fz ? w : 0.08, h, fz ? 0.08 : w, glow("#ffc978", 2.6)), x, y, z, H); put(bx(fz ? 0.04 : 0.1, h, fz ? 0.1 : 0.04, "#efe9dc"), x, y, z, H); put(bx(fz ? w : 0.1, 0.04, fz ? 0.1 : w, "#efe9dc"), x, y, z, H); };
  win(-0.85, 1.25, 1.36, 0.7, 0.8, "z"); win(1.66, 1.25, -0.5, 0.7, 0.8, "x"); win(1.66, 1.25, 0.6, 0.7, 0.8, "x"); win(0, 2.6, 1.36, 0.45, 0.5, "z");
  put(bx(0.62, 1.25, 0.08, bark(1, 1)), 0.7, 0.82, 1.37, H); put(sp(0.04, glow("#ffd98a", 2), 8), 0.5, 0.85, 1.43, H);
  put(bx(1.3, 0.14, 0.9, stone(1, 1)), 0.7, 0.27, 1.75, H); put(bx(1.0, 0.1, 0.4, stone(1, 1)), 0.7, 0.15, 2.3, H);
  const porch = bx(1.5, 0.08, 1.0, shingle(2, 1)); porch.rotation.x = 0.22; put(porch, 0.7, 1.72, 1.8, H); for (const dx of [-0.6, 0.6]) put(bx(0.09, 1.3, 0.09, "#efe9dc"), 0.7 + dx, 0.95, 2.15, H);
  lamp(1.7, G + 1.5, 1.2, "#ffb060", 5, 5);
  const smoke = [0, 1, 2, 3, 4].map((k) => { const s = sp(0.22, new THREE.MeshStandardMaterial({ color: "#c9d2de", transparent: true, opacity: 0.3, roughness: 1, depthWrite: false }), 10); s.castShadow = false; H.add(s); return s; });
  updaters.push((t) => smoke.forEach((s, k) => { const u = (t * 0.22 + k / 5) % 1; s.position.set(-0.9 + Math.sin(u * 5 + k) * 0.18 + u * 0.5, 4.1 + u * 2.2, -0.5); s.scale.setScalar(0.6 + u * 1.8); s.material.opacity = 0.34 * (1 - u); }));

  // ----- fuller trees: many leaf clumps in several greens on a bark trunk -----
  const bigTree = (x, z, s = 1) => {
    const t = new THREE.Group(); put(cy(0.13 * s, 0.2 * s, 1.5 * s, bark(1, 2), 9), 0, 0.75 * s, 0, t);
    for (let k = 0; k < 20; k++) { const a = rr() * 6.283, e = rr() * 1.5 - 0.35, d = 0.75 * s * Math.cbrt(rr()), r = (0.36 + rr() * 0.3) * s; const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), W.mat(`hsl(${100 + rr() * 30},${38 + rr() * 18}%,${16 + rr() * 16}%)`)); put(leaf, Math.cos(a) * Math.cos(e) * d, (2.0 + Math.sin(e) * 0.75) * s, Math.sin(a) * Math.cos(e) * d, t); }
    t.position.set(x, G, z); scene.add(t);
  };
  bigTree(-1.4, 2.0, 1.15); bigTree(-1.5, -2.7, 1.0); bigTree(4.6, -2.5, 0.95); bigTree(3.6, 0.2, 0.8);

  // ----- picket fence, lamps, car, mailbox -----
  for (let k = 0; k < 23; k++) { const x = -1.9 + k * 0.3; if (x > 3.5 && x < 5.2) continue; put(bx(0.11, 0.62, 0.05, "#e9e4d8"), x, G + 0.33, 3.45); const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.14, 4), W.mat("#e9e4d8")); tip.rotation.y = Math.PI / 4; put(tip, x, G + 0.7, 3.45); }
  for (const y of [0.22, 0.48]) { put(bx(5.3, 0.05, 0.04, "#e9e4d8"), 0.75, G + y, 3.42); }
  const street = (x, z) => { put(cy(0.05, 0.08, 2.5, "#1f2229", 8), x, G + 1.25, z); put(bx(0.3, 0.05, 0.3, "#1f2229"), x, G + 2.52, z); put(bx(0.22, 0.3, 0.22, glow("#ffc978", 3.2)), x, G + 2.72, z); put(new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.2, 4), W.mat("#1f2229")), x, G + 2.97, z); lamp(x, G + 2.7, z, "#ffb866", 12, 9); };
  street(-2.35, 3.6); street(5.2, -0.9);
  const car = new THREE.Group(); put(bx(1.7, 0.42, 0.85, m("#8e2f2a", { roughness: 0.3, metalness: 0.5 })), 0, 0.42, 0, car); put(bx(0.95, 0.36, 0.76, m("#1b2a3a", { roughness: 0.15, metalness: 0.6 })), -0.1, 0.8, 0, car);
  for (const [x, z] of [[-0.55, -0.43], [0.55, -0.43], [-0.55, 0.43], [0.55, 0.43]]) { const w = cy(0.2, 0.2, 0.14, "#111318", 14); w.rotation.x = Math.PI / 2; put(w, x, 0.2, z, car); }
  for (const z of [-0.28, 0.28]) put(bx(0.04, 0.1, 0.16, glow("#ff4a3a", 2.2)), -0.86, 0.5, z, car);
  car.position.set(4.4, G + 0.05, 1.7); car.rotation.y = -Math.PI / 2; scene.add(car);
  put(bx(0.07, 0.8, 0.07, bark(1, 1)), 3.3, G + 0.4, 3.0); put(bx(0.4, 0.26, 0.26, m("#3f7fbf", { roughness: 0.4, metalness: 0.3 })), 3.3, G + 0.9, 3.0);

  // ----- the lighthouse on its rocks, with a turning beam and foam at the foot -----
  const L = new THREE.Group(); L.position.set(6.6, 0, -7.4); scene.add(L);
  for (let k = 0; k < 13; k++) { const a = rr() * 6.283, d = rr() * 2.3; const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7 + rr() * 0.9, 0), stone(1, 1)); rk.scale.y = 0.5 + rr() * 0.3; put(rk, Math.cos(a) * d, 0.2 + rr() * 0.3, Math.sin(a) * d, L); }
  put(cy(1.0, 1.35, 7.2, stone(7, 6), 26), 0, 4.4, 0, L); put(cy(1.2, 1.26, 1.3, brick(8, 1.5), 26), 0, 4.2, 0, L);
  put(bx(0.4, 0.8, 0.1, "#2a2118"), 0, 1.5, 1.33, L); for (const y of [3.0, 6.0]) put(bx(0.24, 0.4, 0.08, glow("#ffc978", 1.8)), 0.25, y, 1.12 - (y - 3) * 0.03, L);
  put(cy(1.45, 1.45, 0.14, "#23262e", 26), 0, 8.05, 0, L); for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283; put(cy(0.025, 0.025, 0.5, "#23262e", 5), Math.cos(a) * 1.38, 8.35, Math.sin(a) * 1.38, L); }
  const rail = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.025, 6, 32), W.mat("#23262e")); rail.rotation.x = Math.PI / 2; put(rail, 0, 8.6, 0, L);
  put(cy(0.72, 0.72, 1.1, new THREE.MeshStandardMaterial({ color: "#fff1c4", emissive: new THREE.Color("#ffcf7a"), emissiveIntensity: 1.6, transparent: true, opacity: 0.55, roughness: 0.1 }), 12), 0, 8.7, 0, L);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; put(cy(0.03, 0.03, 1.1, "#23262e", 5), Math.cos(a) * 0.74, 8.7, Math.sin(a) * 0.74, L); }
  put(sp(0.34, glow("#fff3cc", 7), 14), 0, 8.7, 0, L); put(new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.9, 12), shingle(4, 1)), 0, 9.7, 0, L); put(sp(0.1, "#23262e", 8), 0, 10.2, 0, L);
  lamp(6.6, 8.7, -7.4, "#ffd9a0", 40, 22);
  const beamTex = canvasTex(8, 128, (x) => { const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, "rgba(255,240,200,.75)"); g.addColorStop(1, "rgba(255,240,200,0)"); x.fillStyle = g; x.fillRect(0, 0, 8, 128); });
  const beams = new THREE.Group(); beams.position.set(0, 8.7, 0); L.add(beams);
  for (const s of [1, -1]) { const b = new THREE.Mesh(new THREE.ConeGeometry(1.7, 20, 24, 1, true), new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); b.rotation.z = s * Math.PI / 2; b.position.x = s * 10; beams.add(b); }
  updaters.push((t) => { beams.rotation.y = t * 0.35 + 0.6; });
  const foam = [...Array(9)].map((_, k) => { const f = sp(0.5, new THREE.MeshStandardMaterial({ color: "#eef7ff", transparent: true, opacity: 0.7, roughness: 1, depthWrite: false }), 10); f.castShadow = false; const a = (k / 9) * 6.283; f.userData.a = a; L.add(f); return f; });
  updaters.push((t) => foam.forEach((f, k) => { const u = (t * 0.5 + k * 0.37) % 1, a = f.userData.a; f.position.set(Math.cos(a) * (2.4 + u * 0.5), 0.1 + Math.sin(u * Math.PI) * (0.5 + (k % 3) * 0.35), Math.sin(a) * (2.4 + u * 0.5)); f.scale.set(1 + u, 0.5 + Math.sin(u * Math.PI) * 0.9, 1 + u); f.material.opacity = 0.75 * (1 - u); }));

  // ----- a sailing boat moored at the quay, with you on deck -----
  const B = new THREE.Group(); B.position.set(1.6, 0.05, 6.1); B.rotation.y = 0.25; scene.add(B);
  put(bx(2.6, 0.42, 0.9, m("#e8e6e0", { roughness: 0.35 })), 0, 0.2, 0, B); const bow = prism(0.9, 0.9, 0.42, m("#e8e6e0", { roughness: 0.35 })); bow.rotation.set(Math.PI / 2, 0, -Math.PI / 2); put(bow, 1.3, 0.2, 0, B);
  put(bx(2.7, 0.07, 0.96, "#28384c"), 0, 0.43, 0, B); put(bx(0.9, 0.3, 0.6, m("#f3f1ea")), -0.4, 0.6, 0, B); put(bx(0.5, 0.14, 0.04, glow("#ffc978", 1.6)), -0.4, 0.62, 0.31, B);
  put(cy(0.035, 0.045, 3.6, "#3a2b1e", 6), 0.35, 2.2, 0, B); const sail = prism(1.5, 3.1, 0.02, m("#7f93a8", { roughness: 0.9 })); put(sail, -0.45, 0.75, 0, B); put(cy(0.02, 0.02, 1.6, "#3a2b1e", 5), -0.45, 0.72, 0, B).rotation.z = Math.PI / 2;
  const me = person(CONFIG.playerLook.colors, { hat: "straw", hair: "#5a3a22", lanternColor: "#ffe08a" }); me.scale.setScalar(0.8); me.position.set(-1.0, 0.46, 0); me.rotation.y = 0.9; B.add(me);
  updaters.push((t, dt) => { B.position.y = 0.05 + Math.sin(t * 1.1) * 0.05; B.rotation.z = Math.sin(t * 0.8) * 0.04; me.userData.animate(t, dt, {}); });
  const rope = cy(0.012, 0.012, 2.0, "#c9b48a", 4); rope.rotation.z = 1.1; put(rope, 0.3, 0.55, 5.2);

  const tall = VH() > VW(), look = new THREE.Vector3(2.0, 2.0, -1.0);
  cam = new THREE.PerspectiveCamera(tall ? 50 : 34, VW() / VH(), 0.3, 400);
  cam.position.copy(look).add(new THREE.Vector3(9, 10.5, 16).normalize().multiplyScalar(tall ? 31 : 26)); cam.lookAt(look);
  return () => {
    const [x, y] = toScreen(new THREE.Vector3(1.0, G + 4.9, -0.9));
    ui.innerHTML = `
    <div class="panel" style="position:absolute;top:14px;left:12px;padding:10px 14px;font-size:13px;display:grid;gap:6px;min-width:190px">
      <b style="font-size:14px">Tasks</b>
      <span>☑ Fix the floor lamp switch</span><span style="padding-left:14px" class="muted">☑ Buy a new switch</span><span style="padding-left:14px">☐ Call the electrician</span><span>☐ Change the water filter</span>
    </div>
    <div class="label" style="left:${x}px;top:${y}px"><div class="isl">Home</div><span class="badge" style="background:#ffc94d;color:#1b2240">1 due soon</span></div>`;
  };
}


// R85 · the Money district: two options side by side. A: a bank with a golden $ on the roof.
// B: the building itself is a $ (a golden S around a glass tower).
async function shotMoney() {
  const cfg = { ...CONFIG, world: { ...CONFIG.world } };
  scene.background = new THREE.Color(cfg.world.sky); scene.fog = new THREE.Fog(cfg.world.fog.color, 90, 200);
  const target = new THREE.Vector3(0, 1.5, 0);
  sky(cfg, target); lights({ target, size: 14, sunOff: [-12, 20, 10] });
  const water = W.makeWater(cfg); scene.add(water); updaters.push((t) => water.userData.update(t));
  const P = 6, B = 4.5, Y = 0.26;
  const gold = m("#f2b632", { metalness: 0.55, roughness: 0.28, emissive: new THREE.Color("#7a4a00"), emissiveIntensity: 0.35 });
  const block = (cx) => {
    put(bx(P, 1.6, P, "#c9b48a"), cx, -0.8, 0); const r = put(bx(P, 0.12, P, "#5f6673"), cx, 0.06, 0); r.castShadow = false;
    put(bx(B, 0.14, B, "#d8d3c6"), cx, 0.19, 0); const g = new THREE.Group(); g.position.set(cx, Y, 0); scene.add(g);
    const l = put(bx(B - 0.3, 0.06, B - 0.3, "#9fd98a"), 0, 0.03, 0, g); l.castShadow = false; return g;
  };
  // The $ sign: an S drawn as a thick tube, and one straight stroke through it.
  const dollar = (h, r, matS, matBar) => {
    const g = new THREE.Group(), w = h * 0.32;
    const pts = [[w, 0.82], [0.3 * w, 0.95], [-0.75 * w, 0.85], [-w, 0.68], [-0.6 * w, 0.53], [0.6 * w, 0.47], [w, 0.32], [0.75 * w, 0.15], [-0.3 * w, 0.05], [-w, 0.18]]
      .map(([x, y]) => new THREE.Vector3(x, y * h, 0));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, r, 14, false), matS); put(tube, 0, 0, 0, g);
    for (const end of [pts[0], pts[pts.length - 1]]) put(sp(r, matS, 14), end.x, end.y, 0, g);
    put(cy(r * 0.8, r * 0.8, h * 1.12, matBar || matS, 16), 0, h * 0.5, 0, g);
    return g;
  };
  // A · a bank: stone steps, columns, a pediment, and a golden $ turning on the roof; coin stacks by the door.
  const a = block(-P / 2 - 0.6);
  const stone = m("#efe6d2"), dark = m("#cdbf9f");
  put(bx(3.4, 0.18, 2.6, dark), 0, 0.09, 0, a); put(bx(3.2, 0.18, 2.4, stone), 0, 0.27, 0, a);
  put(bx(2.8, 1.7, 1.8, stone), 0, 1.2, -0.2, a);
  for (let k = 0; k < 6; k++) put(cy(0.11, 0.13, 1.6, stone, 14), -1.25 + k * 0.5, 1.16, 0.95, a);
  put(bx(3.1, 0.22, 2.4, dark), 0, 2.07, 0, a); put(prism(3.1, 0.6, 2.4, stone), 0, 2.18, 0, a);
  put(bx(0.6, 0.95, 0.05, "#7a4a2a"), 0, 0.83, 0.72, a);
  const sa = dollar(1.5, 0.11, gold); sa.position.set(0, 2.75, 0); a.add(sa); updaters.push((t) => { sa.rotation.y = Math.sin(t * 0.6) * 0.6; });
  for (const [x, z, n] of [[-1.5, 1.6, 5], [-1.15, 1.75, 3], [1.4, 1.65, 4]]) for (let i = 0; i < n; i++) put(cy(0.15, 0.15, 0.06, gold, 18), x, 0.1 + i * 0.065, z, a);
  // B · the building is a $: a tall glass core is the stroke, the golden S wraps round it with lit windows.
  const b = block(P / 2 + 0.6);
  const glass = m("#7fb3d9", { metalness: 0.3, roughness: 0.15, emissive: new THREE.Color("#244a6a"), emissiveIntensity: 0.4 });
  const sb = dollar(5.0, 0.42, gold, glass); sb.position.set(0, 0.25, 0); b.add(sb);
  for (let y = 0.7; y < 5.3; y += 0.45) { const ring = put(cy(0.4, 0.4, 0.07, glow("#bfe3ff", 0.9), 16), 0, y, 0, b); ring.castShadow = false; }
  put(cy(1.0, 1.15, 0.3, stone, 24), 0, 0.15, 0, b);
  for (const [x, z] of [[-1.5, 1.4], [1.5, 1.4], [-1.5, -1.4], [1.5, -1.4]]) put(cy(0.05, 0.06, 1.3, "#3b4250", 8), x, 0.65, z, b), put(sp(0.1, glow("#ffe6a8", 2), 10), x, 1.35, z, b);
  const tall = VH() > VW(), look = new THREE.Vector3(0, 1.9, 0);
  cam = new THREE.PerspectiveCamera(tall ? 52 : 34, VW() / VH(), 0.3, 400);
  cam.position.copy(look).add(new THREE.Vector3(0.6, 0.62, 1).normalize().multiplyScalar(tall ? 24 : 17)); cam.lookAt(look);
  return () => {
    const [ax, ay] = toScreen(new THREE.Vector3(-P / 2 - 0.6, 4.8, 0)), [bx2, by] = toScreen(new THREE.Vector3(P / 2 + 0.6, 6.0, 0));
    ui.innerHTML = `<div class="label" style="left:${ax}px;top:${ay}px"><div class="isl">A · בנק עם $</div></div><div class="label" style="left:${bx2}px;top:${by}px"><div class="isl">B · מגדל בצורת $</div></div>`;
  };
}


// R85 · the Money tower, sharper: real letter outlines (DejaVu Sans Bold, life/proto/glyphs.json) extruded into
// buildings with lit windows on their faces. Three to compare: $, ₪ and ש״ח.
async function shotMoney2() {
  const GL = await (await fetch("./glyphs.json")).json();
  const cfg = { ...CONFIG, world: { ...CONFIG.world } };
  scene.background = new THREE.Color(cfg.world.sky); scene.fog = new THREE.Fog(cfg.world.fog.color, 90, 200);
  const target = new THREE.Vector3(0, 2, 0);
  sky(cfg, target); lights({ target, size: 22, sunOff: [-12, 20, 10] });
  const water = W.makeWater(cfg); scene.add(water); updaters.push((t) => water.userData.update(t));
  const P = 6.6, B = 5.2, Y = 0.26;
  const windows = (() => { // a façade texture: gold panels with warm lit windows, repeating every 0.3 units
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
    x.fillStyle = "#d9a23a"; x.fillRect(0, 0, 64, 64); x.fillStyle = "#b98420"; x.fillRect(0, 0, 64, 6); x.fillRect(0, 0, 6, 64);
    x.fillStyle = "#fff1c4"; x.fillRect(12, 14, 40, 34); x.fillStyle = "rgba(255,255,255,.35)"; x.fillRect(14, 16, 36, 6);
    const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; tx.repeat.set(1 / 0.3, 1 / 0.3); return tx; })();
  const face = m("#ffffff", { map: windows, metalness: 0.35, roughness: 0.35, emissive: new THREE.Color("#5a3a00"), emissiveIntensity: 0.25 });
  const side = m("#f2b632", { metalness: 0.6, roughness: 0.25, emissive: new THREE.Color("#6a4200"), emissiveIntensity: 0.3 });
  function glyph(ch, size, depth = 0.9) {
    const path = new THREE.ShapePath();
    for (const [k, ...v] of GL[ch].cmds) { const q = v.map((n) => n * size);
      if (k === "M") path.moveTo(q[0], q[1]); else if (k === "L") path.lineTo(q[0], q[1]);
      else if (k === "Q") path.quadraticCurveTo(q[0], q[1], q[2], q[3]); else if (k === "C") path.bezierCurveTo(q[0], q[1], q[2], q[3], q[4], q[5]); }
    const geo = new THREE.ExtrudeGeometry(path.toShapes(), { depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2, curveSegments: 10 });
    geo.computeBoundingBox(); const bb = geo.boundingBox; geo.translate(-(bb.min.x + bb.max.x) / 2, ch === "״" ? 0 : -bb.min.y, -depth / 2); // ״ stays up at the letters' top
    const mesh = new THREE.Mesh(geo, [face, side]); mesh.castShadow = mesh.receiveShadow = true; return { mesh, w: bb.max.x - bb.min.x };
  }
  const stone = m("#efe6d2");
  const block = (cx) => {
    put(bx(P, 1.6, P, "#c9b48a"), cx, -0.8, 0); const r = put(bx(P, 0.12, P, "#5f6673"), cx, 0.06, 0); r.castShadow = false;
    put(bx(B, 0.14, B, "#d8d3c6"), cx, 0.19, 0); const g = new THREE.Group(); g.position.set(cx, Y, 0); scene.add(g);
    const l = put(bx(B - 0.3, 0.06, B - 0.3, "#9fd98a"), 0, 0.03, 0, g); l.castShadow = false;
    put(bx(3.6, 0.22, 1.7, stone), 0, 0.11, 0, g);
    for (const [x, z] of [[-2.1, 2.0], [2.1, 2.0], [-2.1, -2.0], [2.1, -2.0]]) { put(cy(0.05, 0.06, 1.3, "#3b4250", 8), x, 0.65, z, g); put(sp(0.1, glow("#ffe6a8", 2), 10), x, 1.35, z, g); }
    return g;
  };
  const spots = [];
  // $ : one tall glyph
  { const g = block(-P); const { mesh } = glyph("$", 4.4); mesh.position.y = 0.22; g.add(mesh); spots.push([-P, 6.0, "$"]); }
  // ₪ : the shekel sign, wide, so a little lower
  { const g = block(0); const { mesh } = glyph("₪", 3.3); mesh.position.y = 0.22; g.add(mesh); spots.push([0, 4.6, "₪"]); }
  // ש״ח : three glyphs, right to left
  { const g = block(P); const parts = ["ש", "״", "ח"].map((ch) => glyph(ch, ch === "״" ? 2.6 : 2.6)); const gap = 0.12;
    const total = parts.reduce((a, p) => a + p.w, 0) + gap * 2; let x = total / 2;
    for (const p of parts) { p.mesh.position.set(x - p.w / 2, 0.22, 0); g.add(p.mesh); x -= p.w + gap; }
    spots.push([P, 4.0, "ש״ח"]); }
  const tall = VH() > VW(), look = new THREE.Vector3(0, 1.8, 0);
  cam = new THREE.PerspectiveCamera(tall ? 60 : 36, VW() / VH(), 0.3, 400);
  cam.position.copy(look).add(new THREE.Vector3(0.18, 0.42, 1).normalize().multiplyScalar(tall ? 34 : 24)); cam.lookAt(look);
  return () => { ui.innerHTML = spots.map(([x, y, n]) => { const [sx, sy] = toScreen(new THREE.Vector3(x, y, 0)); return `<div class="label" style="left:${sx}px;top:${sy}px"><div class="isl">כסף · ${n}</div></div>`; }).join(""); };
}


// R85 · the chosen Money building: ש״ח as a building, in Rubik ExtraBold (OFL) outlines. Two towers (ש and ח) on a
// shared podium, the gershayim as two glowing gold fins between them, a plaza with a coin fountain in front.
async function shotMoney3() {
  const GL = await (await fetch("./glyphs.json")).json();
  const cfg = { ...CONFIG, world: { ...CONFIG.world } };
  scene.background = new THREE.Color(cfg.world.sky); scene.fog = new THREE.Fog(cfg.world.fog.color, 90, 200);
  const target = new THREE.Vector3(0, 1.6, 0);
  sky(cfg, target); lights({ target, size: 10, sunOff: [-10, 16, 12] });
  const water = W.makeWater(cfg); scene.add(water); updaters.push((t) => water.userData.update(t));
  const P = 7.5, B = 5.4, Y = 0.26;
  const tex = (draw) => { const c = document.createElement("canvas"); c.width = c.height = 64; draw(c.getContext("2d")); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; };
  // Colourful: each letter its own colour, windows lit in warm and cool tones, gold edges.
  const facade = (base, line, glowA, glowB) => { const t = tex((x) => { x.fillStyle = base; x.fillRect(0, 0, 64, 64); x.fillStyle = line; x.fillRect(0, 0, 64, 5); x.fillRect(0, 0, 5, 64);
    x.fillStyle = "#24304a"; x.fillRect(11, 13, 42, 38); x.fillStyle = glowA; x.fillRect(13, 15, 18, 34); x.fillStyle = glowB; x.fillRect(33, 15, 18, 34); x.fillStyle = "rgba(255,255,255,.4)"; x.fillRect(13, 15, 38, 6); });
    t.repeat.set(1 / 0.34, 1 / 0.3); return m("#ffffff", { map: t, metalness: 0.2, roughness: 0.4, emissive: new THREE.Color("#202020"), emissiveIntensity: 0.2 }); };
  const shinFace = facade("#2bb3a3", "#1d8a7e", "#fff0c2", "#bff3ff"), hetFace = facade("#ef6f6c", "#c9504e", "#fff0c2", "#ffe0f0");
  const side = m("#f2b632", { metalness: 0.55, roughness: 0.3, emissive: new THREE.Color("#6a4200"), emissiveIntensity: 0.3 });
  const face = shinFace;
  const fin = m("#ffc83d", { metalness: 0.5, roughness: 0.2, emissive: new THREE.Color("#ff9a00"), emissiveIntensity: 1.0 });
  function shape(key, sx, sy) {
    const path = new THREE.ShapePath();
    for (const [k, ...v] of GL[key].cmds) { const q = v.map((n, i) => n * (i % 2 ? sy : sx));
      if (k === "M") path.moveTo(q[0], q[1]); else if (k === "L") path.lineTo(q[0], q[1]);
      else if (k === "Q") path.quadraticCurveTo(q[0], q[1], q[2], q[3]); else if (k === "C") path.bezierCurveTo(q[0], q[1], q[2], q[3], q[4], q[5]); }
    return path.toShapes();
  }
  function letter(key, sx, sy, depth, mats) {
    const geo = new THREE.ExtrudeGeometry(shape(key, sx, sy), { depth, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3, curveSegments: 14 });
    geo.computeBoundingBox(); const bb = geo.boundingBox; geo.translate(-bb.min.x, key.endsWith("״") ? 0 : -bb.min.y, -depth / 2);
    const mesh = new THREE.Mesh(geo, mats); mesh.castShadow = mesh.receiveShadow = true; return { mesh, w: bb.max.x - bb.min.x, h: bb.max.y - bb.min.y, bb };
  }
  // the block
  put(bx(P, 1.6, P, "#c9b48a"), 0, -0.8, 0); const road = put(bx(P, 0.12, P, "#5f6673"), 0, 0.06, 0); road.castShadow = false;
  put(bx(B, 0.14, B, "#d8d3c6"), 0, 0.19, 0); const g = new THREE.Group(); g.position.set(0, Y, 0); scene.add(g);
  const plaza = put(bx(B - 0.3, 0.05, B - 0.3, "#e8e0cf"), 0, 0.025, 0, g); plaza.castShadow = false;
  for (const [x, z, w, d] of [[-2.05, 0, 0.9, B - 0.4], [2.05, 0, 0.9, B - 0.4]]) { const l = put(bx(w, 0.07, d, "#93cf7d"), x, 0.04, z, g); l.castShadow = false; }
  // podium with a lit gold band
  put(bx(4.3, 0.36, 1.9, m("#3a3f4c", { roughness: 0.5 })), 0, 0.2, -0.75, g); put(bx(4.34, 0.07, 1.94, glow("#ffcf6a", 1.4)), 0, 0.33, -0.75, g);
  const flowers = ["#ff8fb1", "#ffd166", "#c8a2ff", "#ff9f6b", "#7ad1ff"];
  for (let k = 0; k < 22; k++) put(sp(0.08, flowers[k % 5], 6), (k % 2 ? 2.05 : -2.05) + Math.sin(k * 2.3) * 0.3, 0.12, -2.3 + (k >> 1) * 0.42, g);
  // the letters, right to left: ש on the right, the gershayim in the middle, ח on the left
  const H = 3.3, DEPTH = 1.35, sy = H, sx = H * 0.78;
  const sideOf = (c, e) => m(c, { metalness: 0.35, roughness: 0.35, emissive: new THREE.Color(e), emissiveIntensity: 0.35 });
  const shin = letter("rubik:ש", sx, sy, DEPTH, [shinFace, sideOf("#1f9e90", "#0b4a44")]), het = letter("rubik:ח", sx, sy, DEPTH, [hetFace, sideOf("#e0524f", "#5a1414")]);
  const ger = letter("rubik:״", sx, sy, 0.45, fin), gap = 0.16, total = het.w + gap + ger.w + gap + shin.w, sc = Math.min(1, 4.1 / total);
  let x = -total * sc / 2;
  for (const p of [het, ger, shin]) { p.mesh.scale.setScalar(sc); p.mesh.position.set(x, 0.38, -0.75 + (p === ger ? 0 : 0)); g.add(p.mesh); x += (p.w + gap) * sc; }
  updaters.push((t) => { ger.mesh.material.emissiveIntensity = 0.75 + 0.25 * Math.sin(t * 2.2); });
  // rooftop gardens and lights on the tops of the strokes
  for (let k = 0; k < 4; k++) put(sp(0.12, glow(["#ff8fb1", "#ffd166", "#7ad1ff", "#9cf0a0"][k], 2.4), 8), -1.6 + k * 1.05, 0.38 + H * sc + 0.12, -0.75, g);
  // plaza: a fountain with a turning gold coin, benches, lamps, little trees
  put(cy(0.75, 0.8, 0.22, "#d8cfbd", 28), 0, 0.12, 1.45, g); put(cy(0.62, 0.62, 0.05, m("#7fc4e6", { roughness: 0.1, metalness: 0.2 }), 28), 0, 0.22, 1.45, g);
  put(cy(0.08, 0.1, 0.5, "#d8cfbd", 10), 0, 0.45, 1.45, g);
  const coin = new THREE.Group(); const disc = cy(0.34, 0.34, 0.07, m("#f2c14e", { metalness: 0.7, roughness: 0.25, emissive: new THREE.Color("#6a4500"), emissiveIntensity: 0.3 }), 32); disc.rotation.x = Math.PI / 2; put(disc, 0, 0, 0, coin);
  coin.position.set(0, 1.05, 1.45); g.add(coin); updaters.push((t) => { coin.rotation.y = t * 1.2; coin.position.y = 1.05 + Math.sin(t * 1.6) * 0.06; });
  for (const sx2 of [-1.25, 1.25]) { const b = new THREE.Group(); put(bx(0.9, 0.06, 0.32, "#9a6b3f"), 0, 0.3, 0, b); for (const dx of [-0.38, 0.38]) put(bx(0.06, 0.3, 0.28, "#3b4250"), dx, 0.15, 0, b); b.position.set(sx2, 0, 1.75); g.add(b); }
  for (const [lx, lz] of [[-2.3, 2.3], [2.3, 2.3], [-2.3, -2.3], [2.3, -2.3]]) { put(cy(0.04, 0.05, 1.3, "#3b4250", 8), lx, 0.65, lz, g); put(sp(0.1, glow("#ffe6a8", 2), 10), lx, 1.33, lz, g); }
  for (const [tx, tz] of [[-2.05, 1.2], [2.05, 1.2], [-2.05, -1.9], [2.05, -1.9]]) { put(cy(0.05, 0.07, 0.5, "#7a5a3a", 6), tx, 0.3, tz, g); put(sp(0.34, "#5aa252", 9), tx, 0.78, tz, g); }
  const tall = VH() > VW(), look = new THREE.Vector3(0, 1.5, 0);
  cam = new THREE.PerspectiveCamera(tall ? 48 : 34, VW() / VH(), 0.3, 400);
  cam.position.copy(look).add(new THREE.Vector3(0.55, 0.6, 1).normalize().multiplyScalar(tall ? 17 : 12.5)); cam.lookAt(look);
  return () => { const [lx2, ly2] = toScreen(new THREE.Vector3(0, 0.6 + H * sc + 0.9, -0.75)); ui.innerHTML = `<div class="label" style="left:${lx2}px;top:${ly2}px"><div class="isl">כסף</div></div>`; };
}


// R85 · ש״ח, styled after the owner's reference diorama (1.12): deep rounded bevels, lit window grids (emissive maps
// with a glass highlight), coral ח and teal ש with darker painted sides, the gershayim as two floating amber yods,
// pastel rooftop orbs, a stone stage with a warm LED band, a fountain with ripples and a coin stamped ₪,
// layered trees, tall lamps, pastel pebbles and fireflies. Letter outlines: Rubik ExtraBold.
async function shotMoney4() {
  const GL = await (await fetch("./glyphs.json")).json();
  const cfg = { ...CONFIG, world: { ...CONFIG.world } };
  scene.background = new THREE.Color("#3b7e8e"); scene.fog = new THREE.Fog("#4b8f9e", 40, 140);
  const target = new THREE.Vector3(0, 1.4, 0);
  lights({ target, size: 9, sunOff: [-14, 19, 13], hemiSky: "#d7f3fa", hemiGround: "#3d4f52", hemi: 1.0, sunColor: "#fff6e5", sun: 2.6 });
  const rim = new THREE.DirectionalLight("#8ce0f5", 0.7); rim.position.set(14, 10, -12); scene.add(rim);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const canvasTex = (w, h, draw, rep = 1) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); return t; };
  // façade: rounded windows, most lit warm, a diagonal glass highlight; a matching emissive map lights only the panes
  function facade(wall) {
    let seed = wall.charCodeAt(1) * 137; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cells = [], N = 8, S = 512, cw = S / N;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) cells.push({ x: c * cw + cw * 0.22, y: r * cw + cw * 0.16, w: cw * 0.56, h: cw * 0.68, lit: rnd() > 0.08, b: 0.72 + rnd() * 0.28 });
    const map = canvasTex(S, S, (x) => { x.fillStyle = wall; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 3000; i++) { x.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,.04)" : "rgba(0,0,0,.04)"; x.fillRect(rnd() * S, rnd() * S, 2, 2); }
      for (const k of cells) { x.fillStyle = "rgba(0,0,0,.22)"; x.beginPath(); x.roundRect(k.x - 2, k.y - 2, k.w + 4, k.h + 4, 4); x.fill();
        if (k.lit) { const g = x.createLinearGradient(k.x, k.y, k.x + k.w, k.y + k.h); g.addColorStop(0, "#fffdf7"); g.addColorStop(0.6, "#fff5dc"); g.addColorStop(1, "#f3d9a4"); x.fillStyle = g; } else x.fillStyle = "#d9dfe6";
        x.beginPath(); x.roundRect(k.x, k.y, k.w, k.h, 3); x.fill();
        x.fillStyle = "rgba(255,255,255,.35)"; x.beginPath(); x.moveTo(k.x + 2, k.y + k.h * 0.45); x.lineTo(k.x + k.w * 0.55, k.y + 2); x.lineTo(k.x + k.w * 0.75, k.y + 2); x.lineTo(k.x + 2, k.y + k.h * 0.68); x.fill(); } }, 0.34);
    const emissiveMap = canvasTex(S, S, (x) => { x.fillStyle = "#000"; x.fillRect(0, 0, S, S);
      for (const k of cells) if (k.lit) { const l = Math.floor(185 * k.b); x.fillStyle = `rgb(${l + 55},${l + 42},${l + 10})`; x.beginPath(); x.roundRect(k.x, k.y, k.w, k.h, 3); x.fill(); } }, 0.34);
    return std({ map, emissive: new THREE.Color("#ffdf9e"), emissiveMap, emissiveIntensity: 0.8, roughness: 0.45, metalness: 0.05 });
  }
  const rounded = (w, h, d, r = 0.12) => { const sh = new THREE.Shape(), x = -w / 2 + r, y = -d / 2 + r, W2 = w - 2 * r, D2 = d - 2 * r;
    sh.moveTo(x - r, y); sh.lineTo(x - r, y + D2); sh.quadraticCurveTo(x - r, y + D2 + r, x, y + D2 + r); sh.lineTo(x + W2, y + D2 + r); sh.quadraticCurveTo(x + W2 + r, y + D2 + r, x + W2 + r, y + D2);
    sh.lineTo(x + W2 + r, y); sh.quadraticCurveTo(x + W2 + r, y - r, x + W2, y - r); sh.lineTo(x, y - r); sh.quadraticCurveTo(x - r, y - r, x - r, y);
    const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.04, bevelThickness: 0.04 }); g.rotateX(-Math.PI / 2); return g; };
  const at = (o, x, y, z) => (o.position.set(x, y, z), o);
  const mesh = (geo, mt) => { const o = new THREE.Mesh(geo, mt); o.castShadow = o.receiveShadow = true; return o; };
  const D = new THREE.Group(); scene.add(D);
  // plaza: a pedestal, a cream slab with a curb, a dark stage with a warm LED band
  const stone = std({ color: "#e5dfd3", roughness: 0.72 }), trim = std({ color: "#d2cabd", roughness: 0.78 });
  D.add(at(mesh(rounded(13.6, 0.42, 12.6, 0.35), std({ color: "#5a6368", roughness: 0.85 })), 0, -0.44, 0));
  D.add(at(mesh(rounded(12.2, 0.36, 11.2, 0.25), stone), 0, -0.04, 0));
  for (const [x, z, w, d] of [[0, 5.48, 12.25, 0.28], [0, -5.48, 12.25, 0.28], [-5.98, 0, 0.28, 11.25], [5.98, 0, 0.28, 11.25]]) D.add(at(mesh(rounded(w, 0.14, d, 0.06), trim), x, 0.32, z));
  const stageZ = -2.35; D.add(at(mesh(rounded(9.2, 0.72, 4.3, 0.2), std({ color: "#46423f", roughness: 0.58, metalness: 0.15 })), 0, 0.32, stageZ));
  D.add(at(new THREE.Mesh(rounded(9.34, 0.07, 4.44, 0.22), std({ color: "#fff6d6", emissive: new THREE.Color("#ffcf70"), emissiveIntensity: 2.1, roughness: 0.2 })), 0, 0.76, stageZ));
  const pl = new THREE.PointLight("#ffca68", 6, 7.5, 1.6); pl.position.set(0, 0.85, stageZ + 2.25); D.add(pl);
  // the letters (Rubik), right to left: ש, ״, ח
  const L = new THREE.Group(); L.position.set(0, 1.08, stageZ - 0.15); D.add(L);
  const outline = (key, size) => { const path = new THREE.ShapePath(); for (const [k, ...v] of GL[key].cmds) { const q = v.map((n) => n * size);
    if (k === "M") path.moveTo(q[0], q[1]); else if (k === "L") path.lineTo(q[0], q[1]); else if (k === "Q") path.quadraticCurveTo(q[0], q[1], q[2], q[3]); else if (k === "C") path.bezierCurveTo(q[0], q[1], q[2], q[3], q[4], q[5]); }
    return path.toShapes(); };
  const letter = (key, size, depth, mats, bevel = 0.14) => { const geo = new THREE.ExtrudeGeometry(outline(key, size), { depth, bevelEnabled: true, bevelSegments: 5, bevelSize: bevel, bevelThickness: bevel, curveSegments: 16 });
    geo.computeBoundingBox(); const bb = geo.boundingBox; geo.translate(-(bb.min.x + bb.max.x) / 2, key.endsWith("״") ? 0 : -bb.min.y, -depth / 2); geo.computeVertexNormals();
    const o = mesh(geo, mats); o.userData.w = bb.max.x - bb.min.x; return o; };
  const H = 4.3;
  const het = letter("rubik:ח", H, 1.55, [facade("#c95b4b"), std({ color: "#b84b3c", roughness: 0.55 })]);
  const shin = letter("rubik:ש", H, 1.55, [facade("#49927b"), std({ color: "#387a66", roughness: 0.54 })]);
  const amber = std({ color: "#f2be72", emissive: new THREE.Color("#d4822a"), emissiveIntensity: 0.2, roughness: 0.38, metalness: 0.06 });
  const ger = letter("rubik:״", H, 1.15, amber, 0.12);
  const gap = 0.35, total = het.userData.w + ger.userData.w + shin.userData.w + 2 * gap, sc = Math.min(1, 9.0 / total);
  let x = -total * sc / 2;
  for (const o of [het, ger, shin]) { o.scale.setScalar(sc); o.position.x = x + o.userData.w * sc / 2; L.add(o); x += (o.userData.w + gap) * sc; }
  const gerY = ger.position.y; updaters.push((t) => { ger.position.y = gerY + Math.sin(t * 2.1) * 0.09; });
  // rooftop orbs: pink on ח, cream on ״, blue and mint on ש
  const orbs = [];
  const orb = (px, py, c, e) => { const o = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 24), std({ color: c, emissive: new THREE.Color(e), emissiveIntensity: 2.3, roughness: 0.15 })); o.position.set(px, py, 0); L.add(o); orbs.push(o); };
  const top = H * sc + 0.45;
  orb(het.position.x - het.userData.w * sc * 0.3, top, "#fff5f7", "#ffc2d1"); orb(ger.position.x, gerY + 0.6 * H * sc, "#fffdf5", "#ffe5a3");
  orb(shin.position.x - shin.userData.w * sc * 0.36, top, "#f2fbff", "#b8e8ff"); orb(shin.position.x + shin.userData.w * sc * 0.36, top, "#f4fff8", "#b8ffd6");
  updaters.push((t) => orbs.forEach((o, i) => o.scale.setScalar(1 + Math.sin(t * 2.6 + i * 1.3) * 0.08)));
  // fountain: stone rim, water, ripples, a column and a coin stamped ₪
  const F = new THREE.Group(); F.position.set(-0.35, 0.32, 2.35); D.add(F);
  F.add(mesh(new THREE.LatheGeometry([[0, 0], [1.65, 0], [1.65, 0.34], [1.6, 0.38], [1.37, 0.38], [1.32, 0.34], [1.32, 0.08], [0, 0.08]].map(([a, b]) => new THREE.Vector2(a, b)), 48), std({ color: "#dfd8cc", roughness: 0.65 })));
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.33, 48), std({ color: "#6bb9d4", emissive: new THREE.Color("#1e5b73"), emissiveIntensity: 0.25, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.9 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.27; F.add(water);
  const ripples = [0, 1, 2].map((i) => { const r = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.26, 40), new THREE.MeshBasicMaterial({ color: "#d8f6ff", transparent: true, opacity: 0.55, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = 0.282; r.userData.p = i / 3; F.add(r); return r; });
  updaters.push((t) => ripples.forEach((r) => { const k = (t * 0.45 + r.userData.p) % 1; r.scale.setScalar(1 + k * 4.2); r.material.opacity = (1 - k) * 0.55; }));
  F.add(at(mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.15, 24), trim), 0, 0.62, 0));
  const face = std({ map: canvasTex(256, 256, (x, w) => { const g = x.createLinearGradient(0, 0, w, w); g.addColorStop(0, "#f6d365"); g.addColorStop(0.5, "#d49b27"); g.addColorStop(1, "#aa7212"); x.fillStyle = g; x.fillRect(0, 0, w, w);
    x.strokeStyle = "#ffe999"; x.lineWidth = 10; x.beginPath(); x.arc(w / 2, w / 2, w * 0.42, 0, 7); x.stroke(); x.strokeStyle = "rgba(110,68,5,.45)"; x.lineWidth = 4; x.beginPath(); x.arc(w / 2, w / 2, w * 0.36, 0, 7); x.stroke();
    x.fillStyle = "rgba(255,240,175,.75)"; x.font = "bold 110px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("₪", w / 2, w / 2 + 4); }), color: "#ffd56b", emissive: new THREE.Color("#7a4b00"), emissiveIntensity: 0.2, roughness: 0.25, metalness: 0.8 });
  const edge = std({ color: "#e5a928", roughness: 0.3, metalness: 0.85 });
  const coin = new THREE.Group(); coin.position.set(0, 1.88, 0); F.add(coin);
  const disc = mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.16, 40), [edge, face, face]); disc.rotation.x = Math.PI / 2; coin.add(disc);
  for (const z of [0.075, -0.075]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.045, 14, 40), edge); r.position.z = z; coin.add(r); }
  updaters.push((t) => { coin.rotation.y = 0.45 + t * 0.55; coin.position.y = 1.88 + Math.sin(t * 1.8) * 0.03; });
  // grass, layered trees, tall lamps, benches, pastel pebbles, fireflies
  const grass = std({ color: "#7da85b", roughness: 0.86 });
  for (const gx of [-4.25, 4.25]) D.add(at(mesh(rounded(2.55, 0.08, 4.35, 0.14), grass), gx, 0.32, 2.25));
  const trunk = std({ color: "#734d34", roughness: 0.85 }), leafA = std({ color: "#6b9449", roughness: 0.78 }), leafB = std({ color: "#7fa858", roughness: 0.75 });
  for (const [tx, tz, s2] of [[-4.15, 0.85, 1.02], [3.75, 3.05, 1.05], [4.95, -1.65, 0.96]]) { const T = new THREE.Group(); T.position.set(tx, 0.36, tz); T.scale.setScalar(s2);
    T.add(at(mesh(new THREE.CylinderGeometry(0.15, 0.21, 1.35, 16), trunk), 0, 0.67, 0));
    for (const [r, px, py, pz, mt] of [[0.78, 0, 1.72, 0, leafA], [0.46, 0.36, 1.95, 0.24, leafB], [0.42, -0.34, 1.55, -0.25, leafA]]) T.add(at(mesh(new THREE.SphereGeometry(r, 24, 24), mt), px, py, pz));
    D.add(T); }
  const pole = std({ color: "#2b2c30", roughness: 0.42, metalness: 0.65 }), bulb = std({ color: "#fffdf2", emissive: new THREE.Color("#ffdf96"), emissiveIntensity: 2.5, roughness: 0.1 });
  for (const [lx, lz] of [[-5.15, 3.85], [4.85, 4.15], [5.25, -3.55], [-5.15, -3.55]]) { const P2 = new THREE.Group(); P2.position.set(lx, 0.36, lz);
    P2.add(at(mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.22, 16), pole), 0, 0.11, 0));
    P2.add(at(mesh(new THREE.CylinderGeometry(0.065, 0.095, 2.35, 16), pole), 0, 1.28, 0));
    P2.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 24), bulb), 0, 2.68, 0));
    const pt = new THREE.PointLight("#ffd88a", 3, 5.5, 1.8); pt.position.set(0, 2.65, 0); P2.add(pt); D.add(P2); }
  const wood = std({ color: "#a87144", roughness: 0.68 }), iron = std({ color: "#2e2e32", roughness: 0.5, metalness: 0.55 });
  for (const [bx2, bz, ry] of [[-2.35, 1.55, 0.26], [1.95, 3.25, 0.26]]) { const Bn = new THREE.Group(); Bn.position.set(bx2, 0.36, bz); Bn.rotation.y = ry;
    for (const oz of [-0.15, 0.15]) Bn.add(at(mesh(rounded(1.45, 0.08, 0.25, 0.03), wood), 0, 0.38, oz));
    for (const ox of [-0.52, 0.52]) Bn.add(at(mesh(new THREE.BoxGeometry(0.1, 0.38, 0.52), iron), ox, 0.19, 0));
    D.add(Bn); }
  ["#e8969c", "#82b6d9", "#f2c179", "#b59ce0", "#96cfa6"].forEach((c, i, a) => { for (const [px, pz] of [[-4.45, 2.25], [-3.45, 2.45], [-3.25, 1.15], [-2.95, 0.25], [3.25, 3.85], [4.45, 3.35], [4.55, 1.85], [4.75, -0.55]].filter((_, k) => k % a.length === i)) {
    const pb = mesh(new THREE.SphereGeometry(0.14, 16, 16), std({ color: c, roughness: 0.55 })); pb.scale.set(1.15, 0.85, 1.05); pb.position.set(px, 0.44, pz); D.add(pb); } });
  const fl = []; for (let i = 0; i < 40; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), std({ color: "#fff2c2", emissive: new THREE.Color("#fff2c2"), emissiveIntensity: 3 })); f.position.set((Math.sin(i * 12.9) * 0.5) * 11.5, 0.8 + ((i * 0.37) % 1) * 5.2, (Math.cos(i * 7.3) * 0.5) * 10.5); f.userData.p = i; D.add(f); fl.push(f); }
  updaters.push((t) => fl.forEach((f) => { f.position.y += Math.sin(t * 0.9 + f.userData.p) * 0.0025; }));
  const tall = VH() > VW(); cam = new THREE.PerspectiveCamera(tall ? 46 : 34, VW() / VH(), 0.1, 200);
  cam.position.set(-12.5, 11.2, 16.5).multiplyScalar(tall ? 1.35 : 1); cam.lookAt(new THREE.Vector3(0.1, 1.35, 0));
  return () => { ui.innerHTML = ""; };
}


// R75 · the Studies building, in the same family as the ש״ח plaza (money4): a giant spiral notebook standing on a
// stone plaza (blue cover with a white label, metal rings on the spine, lined page block with lit windows), a pencil
// tower, benches made of stacked books, a globe, trees, lamps and pastel pebbles.
async function shotStudy() {
  scene.background = new THREE.Color("#3b7e8e"); scene.fog = new THREE.Fog("#4b8f9e", 40, 140);
  const target = new THREE.Vector3(0, 1.4, 0);
  lights({ target, size: 9, sunOff: [-14, 19, 13], hemiSky: "#d7f3fa", hemiGround: "#3d4f52", hemi: 1.0, sunColor: "#fff6e5", sun: 2.6 });
  const rimL = new THREE.DirectionalLight("#8ce0f5", 0.7); rimL.position.set(14, 10, -12); scene.add(rimL);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const canvasTex = (w, h, draw, rx = 1, ry = rx) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; };
  const at = (o, x, y, z) => (o.position.set(x, y, z), o);
  const mesh = (geo, mt) => { const o = new THREE.Mesh(geo, mt); o.castShadow = o.receiveShadow = true; return o; };
  const rounded = (w, h, d, r = 0.12) => { const sh = new THREE.Shape(), x = -w / 2 + r, y = -d / 2 + r, W2 = w - 2 * r, D2 = d - 2 * r;
    sh.moveTo(x - r, y); sh.lineTo(x - r, y + D2); sh.quadraticCurveTo(x - r, y + D2 + r, x, y + D2 + r); sh.lineTo(x + W2, y + D2 + r); sh.quadraticCurveTo(x + W2 + r, y + D2 + r, x + W2 + r, y + D2);
    sh.lineTo(x + W2 + r, y); sh.quadraticCurveTo(x + W2 + r, y - r, x + W2, y - r); sh.lineTo(x, y - r); sh.quadraticCurveTo(x - r, y - r, x - r, y);
    const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.04, bevelThickness: 0.04 }); g.rotateX(-Math.PI / 2); return g; };
  const D = new THREE.Group(); scene.add(D);
  const stone = std({ color: "#e5dfd3", roughness: 0.72 }), trim = std({ color: "#d2cabd", roughness: 0.78 });
  D.add(at(mesh(rounded(13.6, 0.42, 12.6, 0.35), std({ color: "#5a6368", roughness: 0.85 })), 0, -0.44, 0));
  D.add(at(mesh(rounded(12.2, 0.36, 11.2, 0.25), stone), 0, -0.04, 0));
  for (const [x, z, w, d] of [[0, 5.48, 12.25, 0.28], [0, -5.48, 12.25, 0.28], [-5.98, 0, 0.28, 11.25], [5.98, 0, 0.28, 11.25]]) D.add(at(mesh(rounded(w, 0.14, d, 0.06), trim), x, 0.32, z));
  // the notebook: cover (front), page block (side), spine with rings; it stands on a low dark plinth with a warm band
  D.add(at(mesh(rounded(5.2, 0.4, 3.0, 0.2), std({ color: "#46423f", roughness: 0.58, metalness: 0.15 })), -1.0, 0.32, -2.2));
  D.add(at(new THREE.Mesh(rounded(5.34, 0.06, 3.14, 0.22), std({ color: "#fff6d6", emissive: new THREE.Color("#ffcf70"), emissiveIntensity: 2.1 })), -1.0, 0.72, -2.2));
  // Open and standing, leaning back a little, like a menu on its stand or a book held up to read: two halves in a V
  // that opens toward you, the spiral at the spine, lined pages with lit windows facing out, the blue covers behind.
  const NB = new THREE.Group(); NB.position.set(-1.0, 0.76, -2.45); NB.rotation.set(-0.2, 0.18, 0); D.add(NB);
  const W0 = 2.6, H0 = 4.6, T0 = 0.32, OPEN = 0.5; // one page's width, height, page block thickness, half-opening angle
  const pageTex = (left) => canvasTex(512, 900, (x, w, h) => { x.fillStyle = "#fbf6ea"; x.fillRect(0, 0, w, h);
    x.strokeStyle = "#c9d6ea"; x.lineWidth = 3; for (let y = 60; y < h; y += 28) { x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); }
    x.strokeStyle = "#f0a0a0"; x.lineWidth = 3; x.beginPath(); x.moveTo(left ? w - 60 : 60, 0); x.lineTo(left ? w - 60 : 60, h); x.stroke(); // margin line
    if (left) { x.fillStyle = "#2a3550"; x.font = "bold 64px sans-serif"; x.textAlign = "center"; x.direction = "rtl"; x.fillText("לימודים", w / 2 - 20, 130);
      x.fillStyle = "rgba(42,53,80,.55)"; for (let r = 0; r < 9; r++) { const y = 200 + r * 56, len = 260 + ((r * 97) % 120); x.fillRect(w - 110 - len, y - 12, len, 8); } }
    for (let r = 0; r < (left ? 3 : 6); r++) for (let c = 0; c < 3; c++) { const xx = 70 + c * 130, yy = (left ? 700 : 110) + r * 125;
      x.fillStyle = "#3a4a66"; x.beginPath(); x.roundRect(xx, yy, 96, 88, 8); x.fill(); x.fillStyle = (r + c) % 4 ? "#fff0c2" : "#cfe7ff"; x.beginPath(); x.roundRect(xx + 5, yy + 5, 86, 78, 6); x.fill(); } });
  const blue = std({ color: "#2f5fc0", roughness: 0.55 }), paper = std({ color: "#fbf6ea", roughness: 0.7 });
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group(); hinge.rotation.y = -side * OPEN; NB.add(hinge);
    const pm = std({ map: pageTex(side < 0), roughness: 0.7, emissive: new THREE.Color("#ffe7b0"), emissiveMap: pageTex(side < 0), emissiveIntensity: 0.22 });
    hinge.add(at(mesh(new THREE.BoxGeometry(W0, H0, T0), [paper, paper, paper, paper, pm, paper]), side * (W0 / 2 + 0.05), H0 / 2, 0));
    hinge.add(at(mesh(new THREE.BoxGeometry(W0 + 0.1, H0 + 0.12, 0.1), blue), side * (W0 / 2 + 0.08), H0 / 2, -T0 / 2 - 0.05)); // the cover behind
  }
  const metal = std({ color: "#c9ced6", metalness: 0.85, roughness: 0.25 });
  for (let k = 0; k < 12; k++) { const ring = mesh(new THREE.TorusGeometry(0.2, 0.04, 10, 24), metal); ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.3 + k * (H0 - 0.6) / 11, -0.02); NB.add(ring); }
  NB.add(at(mesh(new THREE.BoxGeometry(0.14, 1.3, 0.02), std({ color: "#e05a5a", roughness: 0.6 })), 0.35, H0 - 0.45, T0 / 2 + 0.06)); // ribbon
  // the stand behind it, like a menu easel
  const leg = mesh(new THREE.BoxGeometry(0.16, 3.4, 0.16), std({ color: "#5a4632", roughness: 0.7 })); leg.position.set(0, 1.5, -1.0); leg.rotation.x = 0.42; NB.add(leg);
  // the pencil tower: hexagonal body, metal band, pink eraser at the bottom, sharpened wood tip and graphite at the top
  const PC = new THREE.Group(); PC.position.set(3.1, 0.36, -2.6); D.add(PC);
  PC.add(at(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 18), std({ color: "#f29bb3", roughness: 0.6 })), 0, 0.25, 0));
  PC.add(at(mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.35, 18), metal), 0, 0.67, 0));
  const yellow = std({ color: "#f6c343", roughness: 0.45, emissive: new THREE.Color("#5a3a00"), emissiveIntensity: 0.15 });
  PC.add(at(mesh(new THREE.CylinderGeometry(0.46, 0.46, 3.6, 6), yellow), 0, 2.65, 0));
  for (let k = 0; k < 6; k++) { const wl = mesh(new THREE.BoxGeometry(0.12, 0.2, 0.02), std({ color: "#fff0c2", emissive: new THREE.Color("#ffdf9e"), emissiveIntensity: 0.8 })); const a = k * Math.PI / 3 + Math.PI / 6;
    for (let r = 0; r < 5; r++) { const w2 = wl.clone(); w2.position.set(Math.cos(a) * 0.41, 1.3 + r * 0.62, Math.sin(a) * 0.41); w2.rotation.y = -a + Math.PI / 2; PC.add(w2); } }
  PC.add(at(mesh(new THREE.ConeGeometry(0.46, 1.0, 6), std({ color: "#e8c39a", roughness: 0.8 })), 0, 4.95, 0));
  PC.add(at(mesh(new THREE.ConeGeometry(0.15, 0.33, 12), std({ color: "#2b2b30", roughness: 0.5 })), 0, 5.29, 0));
  const tipGlow = mesh(new THREE.SphereGeometry(0.09, 12, 12), std({ color: "#fff", emissive: new THREE.Color("#b8e8ff"), emissiveIntensity: 2.5 })); PC.add(at(tipGlow, 0, 5.5, 0));
  // plaza: book-stack benches, a globe on a stand, grass, trees, lamps, pebbles, a few floating letters (א ב)
  const bookCol = ["#e8969c", "#82b6d9", "#f2c179", "#96cfa6", "#b59ce0"];
  for (const [bx2, bz, ry] of [[-2.6, 1.6, 0.25], [1.8, 2.9, -0.2]]) { const S2 = new THREE.Group(); S2.position.set(bx2, 0.36, bz); S2.rotation.y = ry;
    for (let k = 0; k < 3; k++) S2.add(at(mesh(new THREE.BoxGeometry(1.4 - k * 0.12, 0.16, 0.55 - k * 0.04), std({ color: bookCol[(k + (bx2 > 0 ? 2 : 0)) % 5], roughness: 0.6 })), (k % 2 ? 0.05 : -0.04), 0.08 + k * 0.16, 0));
    D.add(S2); }
  const GB = new THREE.Group(); GB.position.set(0.2, 0.36, 2.2); D.add(GB);
  GB.add(at(mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.25, 24), trim), 0, 0.12, 0));
  GB.add(at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 10), metal), 0, 0.55, 0));
  const globe = mesh(new THREE.SphereGeometry(0.62, 32, 24), std({ map: canvasTex(512, 256, (x, w, h) => { x.fillStyle = "#5aa9dc"; x.fillRect(0, 0, w, h); x.fillStyle = "#8fcf72";
    for (const [cx, cy, rx, ry] of [[90, 90, 55, 40], [150, 160, 30, 50], [270, 80, 70, 35], [300, 150, 35, 45], [420, 110, 50, 30], [440, 190, 25, 18]]) { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0.3, 0, 7); x.fill(); } }), roughness: 0.5 }));
  globe.position.y = 1.45; globe.rotation.z = 0.4; GB.add(globe); updaters.push((t) => { globe.rotation.y = t * 0.35; });
  const ringG = mesh(new THREE.TorusGeometry(0.72, 0.03, 8, 40, Math.PI * 1.2), metal); ringG.position.y = 1.45; ringG.rotation.set(0, Math.PI / 2, 0.4); GB.add(ringG);
  const grass = std({ color: "#7da85b", roughness: 0.86 });
  for (const gx of [-4.25, 4.25]) D.add(at(mesh(rounded(2.55, 0.08, 4.35, 0.14), grass), gx, 0.32, 2.25));
  const trunk = std({ color: "#734d34", roughness: 0.85 }), leafA = std({ color: "#6b9449", roughness: 0.78 }), leafB = std({ color: "#7fa858", roughness: 0.75 });
  for (const [tx, tz, s2] of [[-4.3, 0.9, 1.0], [4.2, 3.2, 1.05], [-4.9, -3.0, 0.9]]) { const T = new THREE.Group(); T.position.set(tx, 0.36, tz); T.scale.setScalar(s2);
    T.add(at(mesh(new THREE.CylinderGeometry(0.15, 0.21, 1.35, 16), trunk), 0, 0.67, 0));
    for (const [r, px, py, pz, mt] of [[0.78, 0, 1.72, 0, leafA], [0.46, 0.36, 1.95, 0.24, leafB], [0.42, -0.34, 1.55, -0.25, leafA]]) T.add(at(mesh(new THREE.SphereGeometry(r, 24, 24), mt), px, py, pz));
    D.add(T); }
  const pole = std({ color: "#2b2c30", roughness: 0.42, metalness: 0.65 }), bulb = std({ color: "#fffdf2", emissive: new THREE.Color("#ffdf96"), emissiveIntensity: 2.5, roughness: 0.1 });
  for (const [lx, lz] of [[-5.15, 3.85], [4.85, 4.15], [5.25, -4.2], [-2.6, -4.6]]) { const P2 = new THREE.Group(); P2.position.set(lx, 0.36, lz);
    P2.add(at(mesh(new THREE.CylinderGeometry(0.065, 0.095, 2.35, 16), pole), 0, 1.18, 0)); P2.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 24), bulb), 0, 2.5, 0));
    const pt = new THREE.PointLight("#ffd88a", 3, 5.5, 1.8); pt.position.set(0, 2.45, 0); P2.add(pt); D.add(P2); }
  bookCol.forEach((c, i) => { for (const [px, pz] of [[-4.45, 2.4], [-3.4, 2.6], [3.3, 3.9], [4.5, 1.9], [4.7, -0.5], [-3.3, 1.0], [4.4, 3.3], [-2.9, 0.3]].filter((_, k) => k % 5 === i)) { const pb = mesh(new THREE.SphereGeometry(0.14, 16, 16), std({ color: c, roughness: 0.55 })); pb.scale.set(1.15, 0.85, 1.05); pb.position.set(px, 0.44, pz); D.add(pb); } });
  const tall = VH() > VW(); cam = new THREE.PerspectiveCamera(tall ? 46 : 34, VW() / VH(), 0.1, 200);
  cam.position.set(-12.5, 11.2, 16.5).multiplyScalar(tall ? 1.35 : 1); cam.lookAt(new THREE.Vector3(0.1, 1.6, 0));
  return () => { ui.innerHTML = ""; };
}

// The owner's ✦ note of 9.12: tasks as a walking path seen from me into the screen (scroll or slide along it), and
// a pile of numbered stones ("mines") for things I don't know what to do with yet; drag a stone to the work table.
// ?shot=path looks down the path; ?shot=stones looks at the pile and the table. Example data only.
async function shotPath(view = "path") {
  scene.background = new THREE.Color("#f3b77e"); scene.fog = new THREE.Fog("#f0b98a", 30, 110);
  const target = new THREE.Vector3(0, 0, -8);
  lights({ target, size: 22, sunOff: [-16, 14, -22], hemiSky: "#ffe2c0", hemiGround: "#5a6a3a", hemi: 1.15, sunColor: "#ffd6a0", sun: 2.8 });
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const mesh = (geo, mt) => { const o = new THREE.Mesh(geo, mt); o.castShadow = o.receiveShadow = true; return o; };
  const at = (o, x, y, z) => (o.position.set(x, y, z), o);
  const tex = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  // sky band behind the hills
  const skyM = new THREE.Mesh(new THREE.PlaneGeometry(260, 60), new THREE.MeshBasicMaterial({ map: tex(16, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#6f8fd0"); g.addColorStop(0.55, "#f6b98a"); g.addColorStop(1, "#ffd9a8"); x.fillStyle = g; x.fillRect(0, 0, w, h); }), fog: false }));
  skyM.position.set(0, 18, -80); scene.add(skyM);
  // meadow and soft hills
  const ground = mesh(new THREE.PlaneGeometry(200, 200), std({ color: "#8fb35e", roughness: 0.95 })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
  for (const [hx, hz, r, c] of [[-26, -60, 22, "#7fa356"], [20, -66, 26, "#86aa5c"], [-4, -78, 30, "#93b468"], [34, -40, 16, "#7a9e52"], [-36, -34, 14, "#86a85a"]]) { const h = mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: c, roughness: 0.95 })); h.scale.y = 0.35; h.position.set(hx, -1, hz); scene.add(h); }
  // the path: a winding stone ribbon from my feet into the distance
  const curve = new THREE.CatmullRomCurve3([[0, 0, 5], [0.2, 0, 1], [-0.8, 0, -4], [1.4, 0, -10], [-1.2, 0, -17], [1.8, 0, -25], [-0.6, 0, -34], [1.0, 0, -45]].map((v) => new THREE.Vector3(...v)));
  const pathM = std({ color: "#e9d2a8", roughness: 0.9 }), edgeM = std({ color: "#c9a878", roughness: 0.9 });
  const N = 120, slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.08, 1), pathM, N); slabs.receiveShadow = true;
  const q = new THREE.Object3D();
  for (let i = 0; i < N; i++) { const t = i / (N - 1), p = curve.getPointAt(t), d = curve.getTangentAt(t); q.position.set(p.x, 0.04, p.z); q.rotation.set(0, Math.atan2(d.x, d.z), 0); q.scale.set(2.3 - t * 0.4, 1, 0.5); q.updateMatrix(); slabs.setMatrixAt(i, q.matrix); }
  scene.add(slabs);
  for (const side of [-1, 1]) { const e = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.12, 0.5), edgeM, N); for (let i = 0; i < N; i++) { const t = i / (N - 1), p = curve.getPointAt(t), d = curve.getTangentAt(t), n = new THREE.Vector3(d.z, 0, -d.x).normalize().multiplyScalar(side * (1.2 - t * 0.2)); q.position.set(p.x + n.x, 0.06, p.z + n.z); q.rotation.set(0, Math.atan2(d.x, d.z), 0); q.scale.set(1, 1, 1); q.updateMatrix(); e.setMatrixAt(i, q.matrix); } scene.add(e); }
  // stations along the path: a lantern post with a sign; the first one is "now" (gold, glowing)
  const steps = [["לשלם חשבון חשמל", "עכשיו · 15 דק׳", "#ffc94d"], ["להתקשר לרופא", "היום 16:00", "#ff8a6b"], ["לקנות מתנה לאמא", "מחר", "#7ad1ff"], ["לסדר את הארון", "השבוע", "#b59ce0"], ["קורס: שיעור 3", "חמישי", "#96cfa6"], ["לחדש ביטוח רכב", "בעוד 9 ימים", "#e8969c"]];
  const signTex = (title, when, color, first) => tex(512, 256, (x, w, h) => { x.fillStyle = first ? "#fff6dc" : "#fbf4e8"; x.beginPath(); x.roundRect(6, 6, w - 12, h - 12, 28); x.fill();
    x.fillStyle = color; x.fillRect(6, 6, w - 12, 22); x.direction = "rtl"; x.textAlign = "right"; x.fillStyle = "#1c2033"; x.font = "bold 54px Rubik, sans-serif"; x.fillText(title, w - 34, 112);
    x.font = "600 40px Rubik, sans-serif"; x.fillStyle = first ? "#b26a00" : "#5a6488"; x.fillText(when, w - 34, 186); if (first) { x.fillStyle = "#1c2033"; x.font = "bold 44px Rubik"; x.textAlign = "left"; x.fillText("▶", 36, 186); } });
  const post = std({ color: "#3a2f28", roughness: 0.6, metalness: 0.2 });
  const stops = [0.1, 0.24, 0.38, 0.52, 0.68, 0.84];
  steps.forEach(([title, when, color], i) => {
    const t = stops[i], p = curve.getPointAt(t), d = curve.getTangentAt(t), side = i % 2 ? 1 : -1, n = new THREE.Vector3(d.z, 0, -d.x).normalize();
    const g = new THREE.Group(); g.position.set(p.x + n.x * side * 1.75, 0, p.z + n.z * side * 1.75); g.rotation.y = Math.atan2(d.x, d.z) + Math.PI + side * 0.35; scene.add(g);
    g.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.1, 10), post), 0, 1.05, 0));
    const first = i === 0, board = mesh(new THREE.BoxGeometry(1.9, 0.95, 0.07), [post, post, post, post, std({ map: signTex(title, when, color, first), roughness: 0.6, emissive: new THREE.Color(first ? "#ffcf70" : "#ffe9c8"), emissiveMap: signTex(title, when, color, first), emissiveIntensity: first ? 0.55 : 0.28 }), post]);
    g.add(at(board, 0, 1.75, 0.06)); if (first) g.scale.setScalar(1.2);
    const lamp = at(new THREE.Mesh(new THREE.SphereGeometry(first ? 0.17 : 0.11, 16, 12), std({ color: "#fff", emissive: new THREE.Color(color), emissiveIntensity: first ? 3.2 : 2 })), 0, 2.35, 0); g.add(lamp);
    // a glowing ring on the path where the station is
    const ring = at(new THREE.Mesh(new THREE.TorusGeometry(first ? 0.75 : 0.5, 0.05, 8, 40), std({ color, emissive: new THREE.Color(color), emissiveIntensity: first ? 2.4 : 1.2 })), p.x, 0.11, p.z); ring.rotation.x = Math.PI / 2; scene.add(ring);
    if (first) updaters.push((tt) => { ring.scale.setScalar(1 + Math.sin(tt * 3) * 0.06); lamp.material.emissiveIntensity = 2.6 + Math.sin(tt * 3) * 0.8; });
  });
  // me, at the start of the path
  // the work table in the middle, near me: a wooden desk with a lamp; one stone already on it
  const wood = std({ color: "#9a6b43", roughness: 0.6 }), dark = std({ color: "#5c3f28", roughness: 0.7 });
  const desk = new THREE.Group(); desk.position.set(-0.35, 0, 4.4); desk.rotation.y = 0.12; scene.add(desk);
  desk.add(at(mesh(new THREE.BoxGeometry(1.9, 0.1, 1.0), wood), 0, 0.82, 0));
  for (const [lx, lz] of [[-0.85, -0.42], [0.85, -0.42], [-0.85, 0.42], [0.85, 0.42]]) desk.add(at(mesh(new THREE.BoxGeometry(0.08, 0.8, 0.08), dark), lx, 0.4, lz));
  desk.add(at(mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.04, 16), dark), 0.65, 0.89, -0.3));
  const arm = at(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 8), dark), 0.65, 1.18, -0.3); arm.rotation.z = 0.35; desk.add(arm);
  desk.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 16, 1, true), std({ color: "#f6c343", emissive: new THREE.Color("#ffd27a"), emissiveIntensity: 1.5, side: THREE.DoubleSide })), 0.55, 1.47, -0.3));
  const dl = new THREE.PointLight("#ffd88a", 2.5, 3.5, 1.6); dl.position.set(0.5, 1.4, -0.2); desk.add(dl);
  // stones: rounded, a little lumpy, each with a number on top
  const rockGeo = (seed) => { const g = new THREE.IcosahedronGeometry(0.42, 3), pos = g.attributes.position; for (let i = 0; i < pos.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(pos, i), k = 1 + 0.09 * Math.sin(v.x * 7 + seed) * Math.cos(v.z * 6 - seed * 1.7) + 0.05 * Math.sin(v.y * 9 + seed * 2); v.multiplyScalar(k); pos.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); g.scale(1, 0.62, 0.9); return g; };
  const rockCols = ["#8d8a86", "#a09a90", "#7b7f86", "#9a8f82", "#8a8f7c", "#a3a1a6", "#857c74", "#959189", "#7f8580"];
  const numTex = (n, hot) => tex(128, 128, (x, w, h) => { x.fillStyle = hot ? "#ff7a59" : "#fff6dc"; x.beginPath(); x.arc(64, 64, 54, 0, 7); x.fill(); x.fillStyle = hot ? "#fff" : "#2a2030"; x.font = "bold 70px Rubik, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(n), 64, 68); });
  const stone = (n, x, y, z, s = 1, hot = false, parent = scene) => { const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); parent.add(g);
    const r = mesh(rockGeo(n * 1.3), std({ color: rockCols[n % rockCols.length], roughness: 0.92 })); r.position.y = 0.24; r.rotation.y = n * 0.7; g.add(r);
    const lab = new THREE.Mesh(new THREE.CircleGeometry(0.17, 28), new THREE.MeshBasicMaterial({ map: numTex(n, hot), transparent: true })); lab.position.set(0, 0.52, 0.02); lab.rotation.x = -1.05; g.add(lab); return g; };
  // the pile, on the right of the path: a heap of 11 stones
  const pile = new THREE.Group(); pile.position.set(2.05, 0, 3.3); pile.scale.setScalar(0.85); scene.add(pile);
  const spots = [[0, 0, 0], [0.75, 0, 0.1], [-0.7, 0, 0.2], [0.35, 0, 0.75], [-0.35, 0, -0.65], [0.55, 0, -0.6], [-0.9, 0, -0.45], [0.95, 0, 0.75], [0.2, 0.42, 0.05], [-0.35, 0.4, 0.15], [0.55, 0.4, -0.15]];
  spots.forEach(([x, y, z], i) => stone(i + 1, x, y, z, 1 - (y ? 0.1 : 0), i === 3, pile));
  stone(12, 0.0, 0.87, 0.05, 0.9, false, desk); // a stone on the table being worked on
  // a dashed trail of a stone being dragged from the pile toward the table
  const dragging = stone(7, 0.95, 0.55, 4.6, 1.0, true); updaters.push((tt) => { dragging.position.y = 0.55 + Math.sin(tt * 2.4) * 0.06; });
  // trees and flowers along the way
  for (const [tx, tz, sc] of [[-5, -3, 1.2], [4.8, -7, 1.3], [-4.4, -14, 1.4], [5.5, -19, 1.5], [-5.8, -24, 1.6], [4.6, -30, 1.6], [-3.6, -38, 1.7], [6.5, -2, 1.1]]) { const T = tree(sc, "#6b9a48"); T.position.set(tx, 0, tz); scene.add(T); }
  const fl = ["#ff9fb2", "#ffd56b", "#ffffff", "#b59ce0"];
  for (let i = 0; i < 70; i++) { const a = i * 2.39996, r = 2.2 + (i % 9) * 0.6, z = -i * 0.55 + 4; const x = (i % 2 ? 1 : -1) * (2.0 + (i * 37 % 23) / 10); const f = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), std({ color: fl[i % 4], roughness: 0.6 })); f.position.set(x + Math.sin(a) * 0.3, 0.07, z); scene.add(f); }
  const tall = VH() > VW();
  cam = new THREE.PerspectiveCamera(tall ? 62 : 48, VW() / VH(), 0.1, 300);
  if (view === "path") { cam.position.set(0.3, 4.6, 11.2); cam.lookAt(new THREE.Vector3(0.1, 0.2, -6)); }
  else { cam.position.set(1.4, 5.8, 9.9); cam.lookAt(new THREE.Vector3(1.25, 0.5, 3.6)); }
  return () => {
    const S = (v) => { const [x, y] = toScreen(v); return [Math.min(VW() - 150, Math.max(70, x)), y]; }, tablePt = S(new THREE.Vector3(-0.35, 1.1, 4.4)), pilePt = S(new THREE.Vector3(2.05, 1.0, 3.3)), dragPt = S(new THREE.Vector3(0.95, 0.95, 4.6));
    const top = `<div class="panel" style="position:absolute;left:12px;right:12px;top:12px;padding:10px 14px;direction:rtl">
      <div class="row" style="justify-content:space-between"><b style="font-size:17px">${view === "path" ? "המסלול שלי · היום" : "ערימת האבנים · 11"}</b><span class="pill">${view === "path" ? "6 תחנות · 1 באיחור" : "דברים בלי החלטה"}</span></div>
      <div class="muted" style="font-size:12.5px;margin-top:4px">${view === "path" ? "החלק למעלה ללכת קדימה · הקש על שלט לפתוח" : "גרור אבן לשולחן כדי לטפל בה · אבן אדומה = מחכה הכי הרבה"}</div></div>`;
    const tags = view === "path"
      ? `<div class="tag" style="left:${tablePt[0] - 40}px;top:${tablePt[1] - 70}px;direction:rtl"><b>שולחן עבודה</b><small>אבן 12 · פתוחה</small></div>
         <div class="tag" style="left:${pilePt[0] - 30}px;top:${pilePt[1] - 74}px;direction:rtl"><b>ערימת אבנים</b><small>11 בלי החלטה</small></div>`
      : `<div class="tag" style="left:${dragPt[0] - 70}px;top:${dragPt[1] - 78}px;direction:rtl"><b>7 · "מה עם הגג?"</b><small>נגרר לשולחן…</small></div>
         <div class="tag" style="left:${tablePt[0] - 60}px;top:${tablePt[1] - 135}px;direction:rtl"><b>על השולחן: 12</b><small>"ביטוח דירה – להשוות?"</small></div>`;
    const bottom = view === "path"
      ? `<div class="sheet panel" style="direction:rtl"><div class="row" style="justify-content:space-between"><div><b style="font-size:15px">עכשיו: לשלם חשבון חשמל</b><div class="muted" style="font-size:12px">15 דק׳ · כסף</div></div><span class="btn primary" style="pointer-events:auto">▶ מתחיל</span></div>
         <div class="row" style="gap:6px;margin-top:10px"><span class="chip">✓ בוצע</span><span class="chip">אחר כך</span><span class="chip">🪨 לערימה</span><span class="chip">◀ ▶ החלקה</span></div></div>`
      : `<div class="sheet panel" style="direction:rtl"><b style="font-size:14px">מה עושים עם אבן?</b><div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap"><span class="chip">→ למסלול (עם תאריך)</span><span class="chip">→ לקטגוריה</span><span class="chip">✦ לClaude</span><span class="chip">🗑 לזרוק</span><span class="chip">↩ נשאר בערימה</span></div></div>`;
    ui.innerHTML = top + tags + bottom;
  };
}

// ---------- run ----------
const build = { path: () => shotPath("path"), stones: () => shotPath("stones"), map: shotMap, city: shotCity, money: shotMoney, money2: shotMoney2, money3: shotMoney3, money4: shotMoney4, study: shotStudy, dusk: shotDusk, home: shotHome, scan: shotScan, identify: shotIdentify, alarm: shotAlarm }[shot] || shotMap;
const drawUI = await build();
const post = new THREE.PostProcessing(renderer);
const sp0 = pass(scene, cam), col = sp0.getTextureNode("output");
post.outputNode = col.add(bloom(col, 0.45, 0.35, 0.85));
let T = 0, last = performance.now(), frames = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt;
  updaters.forEach((u) => u(T, dt));
  post.render();
  if (++frames === 3) drawUI();
  if (frames === 30) window.__ready = true;
});
window.addEventListener("resize", () => location.reload());
