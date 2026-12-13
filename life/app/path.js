// The path (owner's ✦ note of 9.12, preview approved): my tasks as a walking path seen from me into the screen,
// one lantern sign per task ("now" first, gold), and a pile of numbered stones beside a work table for the things
// without a decision yet (the bag). Slide to walk along the path; drag a stone (or tap it) onto the table.
// Only the 3D part lives here; app.js gives it data and draws the bars and buttons over it.
import * as THREE from "three";

const std = (o) => new THREE.MeshStandardMaterial(o);
const mesh = (geo, mt, shadow = true) => { const o = new THREE.Mesh(geo, mt); o.castShadow = o.receiveShadow = shadow; return o; };
const at = (o, x, y, z) => (o.position.set(x, y, z), o);
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// Long titles: cut to what fits on the sign, with "…".
function fitText(x, text, max) { if (x.measureText(text).width <= max) return text; let s = text; while (s.length > 1 && x.measureText(s + "…").width > max) s = s.slice(0, -1); return s + "…"; }

export const DESK = new THREE.Vector3(-0.35, 0, 4.4);
const PILE = new THREE.Vector3(1.75, 0, 3.0); // beside the path, still inside a phone screen
const SPOTS = [[0, 0, 0], [0.75, 0, 0.1], [-0.7, 0, 0.2], [0.35, 0, 0.75], [-0.35, 0, -0.65], [0.55, 0, -0.6], [-0.9, 0, -0.45], [0.95, 0, 0.75], [-0.2, 0, 0.9], [1.1, 0, -0.2],
  [0.2, 0.42, 0.05], [-0.35, 0.4, 0.15], [0.55, 0.4, -0.15], [0.1, 0.78, 0.0]];
export const MAX_STONES = SPOTS.length;

export function createPath({ rtl = true } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f3b77e"); scene.fog = new THREE.Fog("#f0b98a", 30, 110);
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 300);
  // light: low golden sun from the far end of the path
  scene.add(new THREE.HemisphereLight("#ffe2c0", "#5a6a3a", 1.15));
  const sun = new THREE.DirectionalLight("#ffd6a0", 2.8); sun.position.set(-16, 14, -30); sun.target.position.set(0, 0, -8);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(1024); Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 0.5, far: 120 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(260, 60), new THREE.MeshBasicMaterial({ fog: false, map: canvasTex(16, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#6f8fd0"); g.addColorStop(0.55, "#f6b98a"); g.addColorStop(1, "#ffd9a8"); x.fillStyle = g; x.fillRect(0, 0, w, h); }) }));
  sky.position.set(0, 18, -80); scene.add(sky);
  const ground = mesh(new THREE.PlaneGeometry(200, 200), std({ color: "#8fb35e", roughness: 0.95 })); ground.rotation.x = -Math.PI / 2; ground.castShadow = false; scene.add(ground);
  for (const [hx, hz, r, c] of [[-26, -60, 22, "#7fa356"], [20, -66, 26, "#86aa5c"], [-4, -78, 30, "#93b468"], [34, -40, 16, "#7a9e52"], [-36, -34, 14, "#86a85a"]]) {
    const h = mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: c, roughness: 0.95 }), false); h.scale.y = 0.35; h.position.set(hx, -1, hz); scene.add(h);
  }
  // the path: a winding stone ribbon from the table into the distance
  const curve = new THREE.CatmullRomCurve3([[0, 0, 5], [0.2, 0, 1], [-0.8, 0, -4], [1.4, 0, -10], [-1.2, 0, -17], [1.8, 0, -25], [-0.6, 0, -34], [1.0, 0, -45]].map((v) => new THREE.Vector3(...v)));
  const N = 110, q = new THREE.Object3D();
  const slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.08, 1), std({ color: "#e9d2a8", roughness: 0.9 }), N); slabs.receiveShadow = true;
  for (let i = 0; i < N; i++) { const t = i / (N - 1), p = curve.getPointAt(t), d = curve.getTangentAt(t); q.position.set(p.x, 0.04, p.z); q.rotation.set(0, Math.atan2(d.x, d.z), 0); q.scale.set(2.3 - t * 0.4, 1, 0.5); q.updateMatrix(); slabs.setMatrixAt(i, q.matrix); }
  scene.add(slabs);
  for (const side of [-1, 1]) {
    const e = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.12, 0.5), std({ color: "#c9a878", roughness: 0.9 }), N);
    for (let i = 0; i < N; i++) { const t = i / (N - 1), p = curve.getPointAt(t), d = curve.getTangentAt(t), n = new THREE.Vector3(d.z, 0, -d.x).normalize().multiplyScalar(side * (1.2 - t * 0.2)); q.position.set(p.x + n.x, 0.06, p.z + n.z); q.rotation.set(0, Math.atan2(d.x, d.z), 0); q.scale.set(1, 1, 1); q.updateMatrix(); e.setMatrixAt(i, q.matrix); }
    scene.add(e);
  }
  // trees and flowers along the way (a few merged-looking groups; cheap on phones)
  const trunkM = std({ color: "#7a5232", roughness: 0.85 }), leafM = std({ color: "#6b9a48", roughness: 0.8, flatShading: true }), leaf2 = std({ color: "#7fa858", roughness: 0.8, flatShading: true });
  for (const [tx, tz, s] of [[-5, -3, 1.2], [4.8, -7, 1.3], [-4.4, -14, 1.4], [5.5, -19, 1.5], [-5.8, -24, 1.6], [4.6, -30, 1.6], [-3.6, -38, 1.7], [6.5, -2, 1.1], [-6.2, 6, 1.2]]) {
    const T = new THREE.Group(); T.position.set(tx, 0, tz); scene.add(T);
    T.add(at(mesh(new THREE.CylinderGeometry(0.1 * s, 0.16 * s, 1.0 * s, 8), trunkM), 0, 0.5 * s, 0));
    T.add(at(mesh(new THREE.IcosahedronGeometry(0.75 * s, 1), leafM), 0, 1.35 * s, 0));
    T.add(at(mesh(new THREE.IcosahedronGeometry(0.5 * s, 1), leaf2), 0.25 * s, 1.75 * s, 0.15 * s));
  }
  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), std({ color: "#ffffff", roughness: 0.6 }), 70), fc = ["#ff9fb2", "#ffd56b", "#ffffff", "#b59ce0"].map((c) => new THREE.Color(c));
  for (let i = 0; i < 70; i++) { const z = -i * 0.6 + 6, x = (i % 2 ? 1 : -1) * (2.0 + (i * 37 % 23) / 10); q.position.set(x + Math.sin(i * 2.4) * 0.3, 0.07, z); q.rotation.set(0, 0, 0); q.updateMatrix(); flowers.setMatrixAt(i, q.matrix); flowers.setColorAt(i, fc[i % 4]); }
  scene.add(flowers);

  // the work table
  const wood = std({ color: "#9a6b43", roughness: 0.6 }), dark = std({ color: "#5c3f28", roughness: 0.7 });
  const desk = new THREE.Group(); desk.position.copy(DESK); desk.rotation.y = 0.12; scene.add(desk);
  desk.add(at(mesh(new THREE.BoxGeometry(1.9, 0.1, 1.0), wood), 0, 0.82, 0));
  for (const [lx, lz] of [[-0.85, -0.42], [0.85, -0.42], [-0.85, 0.42], [0.85, 0.42]]) desk.add(at(mesh(new THREE.BoxGeometry(0.08, 0.8, 0.08), dark), lx, 0.4, lz));
  desk.add(at(mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.04, 16), dark), 0.65, 0.89, -0.3));
  const arm = at(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 8), dark), 0.65, 1.18, -0.3); arm.rotation.z = 0.35; desk.add(arm);
  desk.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 16, 1, true), std({ color: "#f6c343", emissive: new THREE.Color("#ffd27a"), emissiveIntensity: 1.5, side: THREE.DoubleSide })), 0.55, 1.47, -0.3));
  const deskLight = new THREE.PointLight("#ffd88a", 2.5, 3.5, 1.6); deskLight.position.set(0.5, 1.4, -0.2); desk.add(deskLight);
  const deskGlow = at(new THREE.Mesh(new THREE.RingGeometry(1.2, 1.35, 48), new THREE.MeshBasicMaterial({ color: "#ffd56b", transparent: true, opacity: 0, side: THREE.DoubleSide })), 0, 0.02, 0); deskGlow.rotation.x = -Math.PI / 2; desk.add(deskGlow);

  // ---------- stations (signs) ----------
  const postM = std({ color: "#3a2f28", roughness: 0.6, metalness: 0.2 });
  let stations = [], stationGroup = new THREE.Group(); scene.add(stationGroup);
  const stopsFor = (n) => Array.from({ length: n }, (_, i) => 0.1 + (n === 1 ? 0 : (i * 0.78) / (n - 1)));
  const MK = { bad: ["#c62f22", "#fff"], soon: ["#e09a00", "#2a1a00"], money: ["#1f9a55", "#fff"], act: ["#2f5fd0", "#fff"], cl: ["#7446c9", "#fff"], "": ["#5a5f78", "#fff"] };
  const signTex = (s) => canvasTex(512, 320, (x, w, h) => {
    x.fillStyle = s.now ? "#fff6dc" : "#fbf4e8"; x.beginPath(); x.roundRect(6, 6, w - 12, h - 12, 28); x.fill();
    x.fillStyle = s.color; x.fillRect(6, 6, w - 12, 22);
    x.direction = rtl ? "rtl" : "ltr"; x.textAlign = rtl ? "right" : "left"; const tx = rtl ? w - 34 : 34;
    x.fillStyle = "#1c2033"; x.font = "bold 50px Rubik, system-ui, sans-serif"; x.fillText(fitText(x, s.title, w - 70), tx, 100);
    x.font = "600 38px Rubik, system-ui, sans-serif"; x.fillStyle = s.late ? "#c0392b" : s.now ? "#b26a00" : "#5a6488"; x.fillText(fitText(x, s.when, w - 110), tx, 168);
    if (s.now) { x.fillStyle = "#1c2033"; x.font = "bold 44px sans-serif"; x.textAlign = rtl ? "left" : "right"; x.fillText("▶", rtl ? 36 : w - 36, 168); }
    // R108 · the same marks as on the board's cards: chips along the bottom (📞 number, ⏳, 💰, ✦…)
    x.font = "bold 34px Rubik, system-ui, sans-serif"; x.textAlign = "left"; x.direction = "ltr";
    const fit = []; let used = 0; // the chips that fit, in order of importance; laid out from the reading side
    for (const m of s.marks || []) { const cw = x.measureText(m.text).width + 30; if (used + cw <= w - 56) { fit.push({ ...m, w: cw }); used += cw + 10; } }
    let cx = rtl ? w - 28 : 28;
    for (const c of fit) { const [bg, fg] = MK[c.cls] || MK[""]; const left = rtl ? cx - c.w : cx; x.fillStyle = bg; x.beginPath(); x.roundRect(left, 210, c.w, 56, 28); x.fill(); x.fillStyle = fg; x.fillText(c.text, left + 15, 250); cx += rtl ? -(c.w + 10) : c.w + 10; }
  });
  const pulse = [];
  function setStations(list) {
    for (const o of [...stationGroup.children]) { o.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); for (const mt of [].concat(m.material)) { if (mt !== postM) { mt.map?.dispose(); mt.dispose(); } } } }); stationGroup.remove(o); }
    pulse.length = 0;
    const ts = stopsFor(list.length);
    stations = list.map((s, i) => {
      const t = ts[i], p = curve.getPointAt(t), d = curve.getTangentAt(t), side = i % 2 ? 1 : -1, n = new THREE.Vector3(d.z, 0, -d.x).normalize();
      const g = new THREE.Group(); g.position.set(p.x + n.x * side * 1.75, 0, p.z + n.z * side * 1.75); g.rotation.y = Math.atan2(d.x, d.z) + Math.PI + side * 0.35; stationGroup.add(g);
      g.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.1, 10), postM), 0, 1.05, 0));
      const tex = signTex(s), face = std({ map: tex, roughness: 0.6, emissive: new THREE.Color(s.now ? "#ffcf70" : "#ffe9c8"), emissiveMap: tex, emissiveIntensity: s.now ? 0.55 : 0.28 });
      const board = mesh(new THREE.BoxGeometry(1.9, 1.19, 0.07), [postM, postM, postM, postM, face, postM]); board.userData.station = s.id; g.add(at(board, 0, 1.82, 0.06));
      if (s.now) g.scale.setScalar(1.2);
      const lamp = at(new THREE.Mesh(new THREE.SphereGeometry(s.now ? 0.17 : 0.11, 16, 12), std({ color: "#fff", emissive: new THREE.Color(s.color), emissiveIntensity: s.now ? 3 : 2 })), 0, 2.55, 0); g.add(lamp);
      const ring = at(new THREE.Mesh(new THREE.TorusGeometry(s.now ? 0.75 : 0.5, 0.05, 8, 40), std({ color: s.color, emissive: new THREE.Color(s.color), emissiveIntensity: s.now ? 2.4 : 1.2 })), p.x, 0.11, p.z); ring.rotation.x = Math.PI / 2; stationGroup.add(ring);
      if (s.now) pulse.push({ ring, lamp });
      return { ...s, t, board };
    });
  }

  // ---------- stones ----------
  const rockCols = ["#8d8a86", "#a09a90", "#7b7f86", "#9a8f82", "#8a8f7c", "#a3a1a6", "#857c74", "#959189", "#7f8580"];
  const rockGeo = (seed) => { const g = new THREE.IcosahedronGeometry(0.42, 2), pos = g.attributes.position; for (let i = 0; i < pos.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(pos, i), k = 1 + 0.09 * Math.sin(v.x * 7 + seed) * Math.cos(v.z * 6 - seed * 1.7) + 0.05 * Math.sin(v.y * 9 + seed * 2); v.multiplyScalar(k); pos.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); g.scale(1, 0.62, 0.9); return g; };
  const numTex = (n, hot) => canvasTex(128, 128, (x) => { x.fillStyle = hot ? "#ff7a59" : "#fff6dc"; x.beginPath(); x.arc(64, 64, 54, 0, 7); x.fill(); x.fillStyle = hot ? "#fff" : "#2a2030"; x.font = "bold 68px Rubik, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(n), 64, 68); });
  const pile = new THREE.Group(); pile.position.copy(PILE); pile.scale.setScalar(0.85); scene.add(pile);
  let stones = [], tableId = null;
  function makeStone(s) {
    const g = new THREE.Group();
    const r = mesh(rockGeo(s.n * 1.3), std({ color: rockCols[s.n % rockCols.length], roughness: 0.92 })); r.position.y = 0.24; r.rotation.y = s.n * 0.7; r.userData.stone = s.id; g.add(r);
    const lab = new THREE.Mesh(new THREE.CircleGeometry(0.17, 24), new THREE.MeshBasicMaterial({ map: numTex(s.n, s.hot), transparent: true })); lab.position.set(0, 0.52, 0.02); lab.rotation.x = -1.05; lab.userData.stone = s.id; g.add(lab);
    g.userData.stone = s.id; return g;
  }
  function disposeGroup(g) { g.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } }); g.parent?.remove(g); }
  function setStones(list, table = null) {
    for (const s of stones) disposeGroup(s.g);
    tableId = table;
    let k = 0;
    stones = list.slice(0, MAX_STONES + (table ? 1 : 0)).map((s) => {
      const g = makeStone(s);
      if (s.id === table) { desk.add(g); g.position.set(0, 0.87, 0.05); g.scale.setScalar(0.95); }
      else { const sp = SPOTS[k++] || SPOTS[0]; g.position.set(sp[0], sp[1], sp[2]); if (sp[1]) g.scale.setScalar(0.9); pile.add(g); }
      g.userData.home = g.position.clone(); g.userData.parent = g.parent;
      return { ...s, g };
    });
  }

  // ---------- camera: walk along the path (s 0…1) or look at the pile and the table ----------
  let mode = "path", s = 0, sGoal = 0; const camPos = new THREE.Vector3(0.3, 4.6, 11.2), camLook = new THREE.Vector3(0.1, 0.2, -6);
  const want = () => {
    if (mode === "stones") return [new THREE.Vector3(1.0, 6.4, 10.4), new THREE.Vector3(0.9, -0.6, 5.9)]; // the pile and the table sit in the upper half, above the card
    const tc = s * 0.88, p = curve.getPointAt(tc), d = curve.getTangentAt(tc);
    const pos = p.clone().addScaledVector(d, -6.4).add(new THREE.Vector3(0.3, 4.5, 0)), look = curve.getPointAt(Math.min(1, tc + 0.16)).add(new THREE.Vector3(0, 0.3, 0));
    return [pos, look];
  };
  [camPos, camLook].forEach((v, i) => v.copy(want()[i]));
  function resize(w, h) { cam.aspect = w / h; cam.fov = w < h ? 62 : 48; cam.updateProjectionMatrix(); }
  let T = 0;
  function frame(real) {
    T += real; const k = 1 - Math.exp(-6 * Math.min(0.3, real));
    s += (sGoal - s) * k;
    const [p, l] = want(); camPos.lerp(p, k); camLook.lerp(l, k);
    cam.position.copy(camPos); cam.lookAt(camLook);
    for (const { ring, lamp } of pulse) { ring.scale.setScalar(1 + Math.sin(T * 3) * 0.06); lamp.material.emissiveIntensity = 2.6 + Math.sin(T * 3) * 0.8; }
    deskGlow.material.opacity += ((drag ? 0.9 : 0) - deskGlow.material.opacity) * k;
    if (drag) drag.g.position.y = drag.y + Math.sin(T * 6) * 0.04;
  }
  // which station is in front of the camera now (the bottom bar shows it)
  function focused() { if (!stations.length) return null; const tc = s * 0.88; let best = stations[0]; for (const st of stations) if (st.t <= tc + 0.12) best = st; return best.id; }
  function walk(dy) { sGoal = Math.max(0, Math.min(1, sGoal + dy)); }
  function goTo(id) { const st = stations.find((x) => x.id === id); if (st) { mode = "path"; sGoal = Math.max(0, Math.min(1, (st.t - 0.1) / 0.88)); } }

  // ---------- picking and dragging ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const hit = (x, y, w, h, objs) => { ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1); ray.setFromCamera(ndc, cam); return ray.intersectObjects(objs, true)[0] || null; };
  function pick(x, y, w, h) {
    const objs = [...stations.map((st) => st.board), ...stones.map((st) => st.g)];
    const o = hit(x, y, w, h, objs); if (!o) return null;
    let m = o.object; while (m && m.userData.stone == null && m.userData.station == null) m = m.parent;
    if (!m) return null;
    return m.userData.stone != null ? { kind: "stone", id: m.userData.stone } : { kind: "station", id: m.userData.station };
  }
  let drag = null; const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6), pt = new THREE.Vector3();
  function startDrag(id) { const st = stones.find((x) => x.id === id); if (!st) return false; const wp = st.g.getWorldPosition(new THREE.Vector3()); scene.attach(st.g); st.g.position.copy(wp); drag = { ...st, y: 0.6 }; return true; }
  function dragTo(x, y, w, h) { if (!drag) return; ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1); ray.setFromCamera(ndc, cam); if (ray.ray.intersectPlane(plane, pt)) drag.g.position.set(pt.x, drag.y, pt.z); }
  function nearDesk() { return !!drag && Math.hypot(drag.g.position.x - DESK.x, drag.g.position.z - DESK.z) < 1.5; }
  function endDrag() {
    if (!drag) return null; const onDesk = nearDesk(), g = drag.g, id = drag.id; drag = null;
    if (!onDesk) { g.userData.parent.add(g); g.position.copy(g.userData.home); }
    return onDesk ? { id, to: "table" } : { id, to: "pile" };
  }
  return { scene, cam, resize, frame, setStations, setStones, walk, goTo, focused, pick, startDrag, dragTo, endDrag, nearDesk,
    get mode() { return mode; }, set mode(m) { mode = m; }, get s() { return s; }, dragging: () => !!drag,
    count: () => ({ stations: stations.length, stones: stones.length, table: tableId, signs: stations.map((x) => (x.marks || []).map((m) => m.text)) }) };
}
