// Cinematic graphics study (preview only, not in the app): the real city from life/app/scenes.js,
// with six upgrades that can be switched on one by one:
//   erosion  · mountains from noise worn down by simulated rain (droplet erosion)
//   pbr      · physically based rock, snow and worn metal (a harbour crane), lit by the sky
//   waves    · an ocean of Gerstner waves with fresnel, sky reflection, sun glitter and foam
//   sky      · atmospheric scattering (Rayleigh + Mie) at sunset, and haze that thickens with distance
//   clouds   · ray-marched volumetric clouds (3D Perlin-Worley noise, light marched toward the sun)
//   grade    · camera motion blur, filmic tone mapping, colour grading, vignette, grain, letterbox
// Open with ?fx=all (default) | none | erosion,pbr,... and ?view=hero|fly. Add &webgl to force WebGL2.
import * as THREE from "three";
import {
  Fn, If, Loop, Break, uniform, float, int, vec2, vec3, vec4, texture, texture3D, varying, attribute, pass, rtt,
  positionWorld, positionGeometry, normalWorld, cameraPosition, screenUV, mix, smoothstep, clamp, exp, pow, max, min,
  dot, normalize, length, abs, sin, cos, fract, sqrt, atan2, asin, cross, reflect, luminance, select,
  mx_noise_float, mx_fractal_noise_float, renderOutput, acesFilmicToneMapping, sRGBTransferOETF,
} from "three/tsl";
import { bloom } from "../../quest/vendor/BloomNode.js";
import { buildMap } from "../app/scenes.js";

const params = new URLSearchParams(location.search);
const fxArg = params.get("fx") || "all";
const FX = new Set(fxArg === "all" ? ["erosion", "pbr", "waves", "sky", "clouds", "grade"] : fxArg === "none" ? [] : fxArg.split(","));
const VIEW = params.get("view") || "hero";
const FRAMES = +(params.get("frames") || 5);
const FLIP = +(params.get("flip") || 1);
const t0 = performance.now(), log = (...a) => console.log(`[cine ${((performance.now() - t0) / 1000).toFixed(1)}s]`, ...a);

// ---------------------------------------------------------------- renderer + the real city
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: params.has("webgl") });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.15;
document.getElementById("stage").append(renderer.domElement);
await renderer.init();

const city = buildMap({ quality: "enhanced" });
const scene = city.scene;
const old = { glitter: [] };
for (const o of scene.children) {
  const p = o.geometry?.parameters;
  if (o.isMesh && p?.width === 260) old.water = o;
  else if (o.isMesh && p?.radiusTop === 460) old.farSea = o;
  else if (o.isMesh && p?.radius === 180) old.sky = o;
  else if (o.isMesh && p?.radius === 22) old.sun = o;
  else if (o.isDirectionalLight) old.light = o;
  else if (o.isHemisphereLight) old.hemi = o;
  else if (o.isGroup && o.children[0]?.material?.emissive?.getHex() === 0xffd27a) old.glitter.push(o);
  else if (o.isGroup && o.position.y === 9 && o.children[0]?.material?.opacity === 0.7) (old.clouds ||= []).push(o);
  else if (o.isGroup && o.children.length) {
    const s = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    if (s.x > 200 && s.y < 30) old.hills = o;
  }
}
log("old parts", Object.keys(old).filter((k) => old[k]).join(","));

// ---------------------------------------------------------------- camera paths
const cam = new THREE.PerspectiveCamera(VIEW === "fly" ? 50 : 36, innerWidth / innerHeight, 0.5, 3000);
const PATH = VIEW === "fly"
  ? { pos: new THREE.Vector3(40, 60, 46), look: new THREE.Vector3(-2, 0, -4), vel: new THREE.Vector3(-0.35, -0.08, -0.38) }
  : { pos: new THREE.Vector3(27, 6.6, 22), look: new THREE.Vector3(-2.5, 2.6, -3.5), vel: new THREE.Vector3(0.45, 0, -0.5) };
function placeCam(f) {
  cam.position.copy(PATH.pos).addScaledVector(PATH.vel, f);
  cam.lookAt(PATH.look.clone().addScaledVector(PATH.vel, f * 0.35));
  cam.updateMatrixWorld(true);
}
placeCam(0);
const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();

// The sun: three-quarters behind the city, to the left of the view. Sunset (5°) when the sky is on.
const sunAz = Math.atan2(fwd.z, fwd.x) - (VIEW === "fly" ? 1.1 : 1.2);
// Without the sky upgrade the app's own sun stays where it is (the "before" picture is the app as it is).
const sunEl = 0.13;
const SUN = FX.has("sky") ? new THREE.Vector3(Math.cos(sunAz) * Math.cos(sunEl), Math.sin(sunEl), Math.sin(sunAz) * Math.cos(sunEl))
  : old.light.position.clone().sub(old.light.target.position).normalize();
if (FX.has("sky")) {
  old.light.position.copy(old.light.target.position).addScaledVector(SUN, 110);
  Object.assign(old.light.shadow.camera, { far: 260 }); old.light.shadow.camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- small JS noise helpers
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PERM = (() => { const r = rng(1337), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } return [...p, ...p]; })();
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function grad2(h, x, y) { const a = (h & 7) * 0.7853981; return Math.cos(a) * x + Math.sin(a) * y; }
function noise2(x, y) {
  const X = Math.floor(x), Y = Math.floor(y), xf = x - X, yf = y - Y, xi = X & 255, yi = Y & 255;
  const u = fade(xf), v = fade(yf);
  const aa = PERM[PERM[xi] + yi], ab = PERM[PERM[xi] + yi + 1], ba = PERM[PERM[xi + 1] + yi], bb = PERM[PERM[xi + 1] + yi + 1];
  const l1 = grad2(aa, xf, yf) + u * (grad2(ba, xf - 1, yf) - grad2(aa, xf, yf));
  const l2 = grad2(ab, xf, yf - 1) + u * (grad2(bb, xf - 1, yf - 1) - grad2(ab, xf, yf - 1));
  return (l1 + v * (l2 - l1)) * 1.4;
}
// 3D gradient noise that tiles with period `per` (for the cloud texture).
const G3 = [[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]];
function noise3t(x, y, z, per) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), xf = x - X, yf = y - Y, zf = z - Z;
  const h = (i, j, k) => PERM[PERM[PERM[((X + i) % per + per) % per] + ((Y + j) % per + per) % per] + ((Z + k) % per + per) % per] % 12;
  const g = (i, j, k) => { const v = G3[h(i, j, k)]; return v[0] * (xf - i) + v[1] * (yf - j) + v[2] * (zf - k); };
  const u = fade(xf), v = fade(yf), w = fade(zf), L = (a, b, t) => a + t * (b - a);
  return L(L(L(g(0,0,0), g(1,0,0), u), L(g(0,1,0), g(1,1,0), u), v), L(L(g(0,0,1), g(1,0,1), u), L(g(0,1,1), g(1,1,1), u), v), w);
}
function worleyT(x, y, z, cells, pts) { // x,y,z in 0..1, tiling
  const cx = Math.floor(x * cells), cy = Math.floor(y * cells), cz = Math.floor(z * cells); let best = 9;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const ix = cx + i, iy = cy + j, iz = cz + k, wx = ((ix % cells) + cells) % cells, wy = ((iy % cells) + cells) % cells, wz = ((iz % cells) + cells) % cells;
    const o = pts[(wz * cells + wy) * cells + wx] * 3, P = pts.off;
    const dx = (ix + P[o]) / cells - x, dy = (iy + P[o + 1]) / cells - y, dz = (iz + P[o + 2]) / cells - z;
    best = Math.min(best, dx * dx + dy * dy + dz * dz);
  }
  return 1 - Math.min(1, Math.sqrt(best) * cells);
}
function cellPts(cells, seed) { const r = rng(seed), n = cells ** 3, idx = new Int32Array(n), off = new Float32Array(n * 3); for (let i = 0; i < n; i++) { idx[i] = i; off[i * 3] = r(); off[i * 3 + 1] = r(); off[i * 3 + 2] = r(); } idx.off = off; return idx; }

// ---------------------------------------------------------------- the sky (atmospheric scattering)
// Single scattering through a spherical atmosphere (Rayleigh + Mie), computed once on the CPU into an
// HDR equirectangular map. The same map is the sky, the colour of the haze, and the reflections.
const ATM = { rP: 6371e3, rA: 6471e3, kR: [5.8e-6, 13.5e-6, 33.1e-6], kO: [0.65e-6 * 1.6, 1.881e-6 * 1.6, 0.085e-6 * 1.6], kM: 16e-6, shR: 8e3, shM: 1.2e3, g: 0.78, I: 24 };
function raySph(o, d, r) { const b = 2 * (o[0] * d[0] + o[1] * d[1] + o[2] * d[2]), c = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - r * r, D = b * b - 4 * c; if (D < 0) return null; const s = Math.sqrt(D); return [(-b - s) / 2, (-b + s) / 2]; }
function opticalTo(p, d, steps) { const hit = raySph(p, d, ATM.rA), ds = hit[1] / steps; let r = 0, m = 0; for (let j = 0; j < steps; j++) { const t = (j + 0.5) * ds, q = [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t], h = Math.hypot(...q) - ATM.rP; if (h < 0) return null; r += Math.exp(-h / ATM.shR) * ds; m += Math.exp(-h / ATM.shM) * ds; } return [r, m]; }
function atmosphere(d, s) {
  const o = [0, ATM.rP + 60, 0], hit = raySph(o, d, ATM.rA), gr = raySph(o, d, ATM.rP);
  let tMax = hit[1]; if (gr && gr[0] > 0) tMax = gr[0];
  const N = 20, ds = tMax / N, mu = d[0] * s[0] + d[1] * s[1] + d[2] * s[2], g = ATM.g;
  const pR = 3 / (16 * Math.PI) * (1 + mu * mu), pM = 3 / (8 * Math.PI) * ((1 - g * g) * (mu * mu + 1)) / (Math.pow(1 + g * g - 2 * mu * g, 1.5) * (2 + g * g));
  let oR = 0, oM = 0; const tR = [0, 0, 0], tM = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) * ds, p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], h = Math.hypot(...p) - ATM.rP;
    const dR = Math.exp(-h / ATM.shR) * ds, dM = Math.exp(-h / ATM.shM) * ds; oR += dR; oM += dM;
    const l = opticalTo(p, s, 6); if (!l) continue;
    for (let c = 0; c < 3; c++) { const a = Math.exp(-(ATM.kM * 1.1 * (oM + l[1]) + (ATM.kR[c] + ATM.kO[c]) * (oR + l[0]))); tR[c] += dR * a; tM[c] += dM * a; }
  }
  return [0, 1, 2].map((c) => ATM.I * (pR * ATM.kR[c] * tR[c] + pM * ATM.kM * tM[c]));
}
const sunT = (() => { const l = opticalTo([0, ATM.rP + 60, 0], SUN.toArray(), 32); return [0, 1, 2].map((c) => Math.exp(-(ATM.kM * 1.1 * l[1] + (ATM.kR[c] + ATM.kO[c]) * l[0]))); })();
const SKYW = 512, SKYH = 256;
function skyTexture() {
  const data = new Uint16Array(SKYW * SKYH * 4), s = SUN.toArray(), H = THREE.DataUtils.toHalfFloat;
  const horizon = [];
  for (let j = SKYH - 1; j >= 0; j--) {
    const el = ((j + 0.5) / SKYH - 0.5) * Math.PI;
    for (let i = 0; i < SKYW; i++) {
      const az = ((i + 0.5) / SKYW - 0.5) * 2 * Math.PI;
      let c;
      if (el >= 0) c = atmosphere([Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)], s);
      else { const hz = horizon[i], k = Math.pow(Math.min(1, -el / 0.6), 0.6); c = hz.map((v, n) => v * (1 - k) + [0.03, 0.05, 0.07][n] * k * (0.4 + hz[1])); }
      if (j === SKYH / 2) horizon[i] = c;
      const o = (j * SKYW + i) * 4; data[o] = H(c[0]); data[o + 1] = H(c[1]); data[o + 2] = H(c[2]); data[o + 3] = H(1);
    }
    if (j === SKYH / 2) for (let i = 0; i < SKYW; i++) horizon[i] = horizon[i] || [0, 0, 0];
  }
  const t = new THREE.DataTexture(data, SKYW, SKYH, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true;
  return t;
}
const skyTex = FX.has("sky") || FX.has("pbr") || FX.has("waves") || FX.has("clouds") ? skyTexture() : null;
log("sky map");
const uSun = uniform(SUN.clone());
const skyScale = 0.6;
const sunCol = new THREE.Color(sunT[0], sunT[1], sunT[2]); // transmittance toward the sun (orange at sunset)
const uSunCol = uniform(new THREE.Vector3(sunT[0], sunT[1], sunT[2]).multiplyScalar(FX.has("sky") ? 5.2 : 4.2));
const skyAt = Fn(([d]) => {
  const u = atan2(d.z, d.x).div(Math.PI * 2).add(0.5), v = asin(clamp(d.y, -1, 1)).div(Math.PI).add(0.5);
  return texture(skyTex, vec2(u, v)).rgb.mul(skyScale);
});
const HG = (mu, g) => { const g2 = g * g; return float(1 - g2).div(float(1 + g2).sub(mu.mul(2 * g)).pow(1.5)).mul(1 / (4 * Math.PI)); };

if (FX.has("sky")) {
  scene.fog = null;
  old.sky.visible = false; if (old.sun) old.sun.visible = false; (old.clouds || []).forEach((c) => (c.visible = false));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2500, 64, 32), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }));
  dome.material.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition)), mu = dot(d, uSun);
    const disc = smoothstep(0.99985, 0.99993, mu).mul(60).add(smoothstep(0.995, 1.0, mu).pow(8).mul(3));
    return skyAt(d).add(uSunCol.mul(disc));
  })();
  dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome);
  // Light that agrees with the sky: the sun's colour after its long path, sky-blue fill from above.
  const sc = new THREE.Color(sunT[0], sunT[1], sunT[2]); sc.multiplyScalar(1 / Math.max(sunT[0], sunT[1], sunT[2]));
  old.light.color.copy(sc); old.light.intensity = 4.6;
  const zen = atmosphere([0, 1, 0], SUN.toArray()), zc = new THREE.Color(zen[0], zen[1], zen[2]); zc.multiplyScalar(1 / Math.max(...zen));
  old.hemi.color.copy(zc).lerp(new THREE.Color("#ffd2b0"), 0.25); old.hemi.groundColor.set("#6b4a3a"); old.hemi.intensity = 1.05;
}

// ---------------------------------------------------------------- erosion: real mountains
let terrain = null;
if (FX.has("erosion")) {
  const N = 321, L = 700, cell = L / (N - 1), Hmax = 30;
  const h = new Float32Array(N * N), wear = new Float32Array(N * N), back = new THREE.Vector2(fwd.x, fwd.z);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -L / 2 + i * cell, z = -L / 2 + j * cell, r = Math.hypot(x, z);
    const side = THREE.MathUtils.smoothstep((x * back.x + z * back.y) / Math.max(r, 1), -0.55, 0.2);
    const wx = x + 40 * noise2(x * 0.004 + 3, z * 0.004), wz = z + 40 * noise2(x * 0.004, z * 0.004 + 9);
    let n = 0, a = 1, f = 0.0042, w = 1;
    for (let o = 0; o < 7; o++) { const v = 1 - Math.abs(noise2(wx * f, wz * f)); const s = v * v * w; n += s * a; w = Math.min(1, s * 1.6); a *= 0.5; f *= 2.03; }
    const m = THREE.MathUtils.smoothstep(r, 118, 215) * (1 - THREE.MathUtils.smoothstep(r, 310, 348)) * side;
    const mass = Math.pow(0.5 + 0.5 * noise2(x * 0.0075 + 11, z * 0.0075 - 4), 1.4) * 1.25 + 0.15; // a few big massifs, lower saddles
    h[j * N + i] = m * (0.08 + n * 0.75 * mass) - (1 - m) * 0.09;
  }
  // Droplet erosion (after S. Lague): each drop runs downhill, picks up sediment when fast, drops it when slow.
  const R = rng(9), rad = 3, bo = [], bw = []; let ws = 0;
  for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const d = Math.hypot(dx, dy); if (d <= rad) { bo.push([dx, dy]); bw.push(1 - d / rad); ws += 1 - d / rad; } }
  for (let k = 0; k < bw.length; k++) bw[k] /= ws;
  const hg = (x, y) => { const X = x | 0, Y = y | 0, u = x - X, v = y - Y, i = Y * N + X, a = h[i], b = h[i + 1], c = h[i + N], d = h[i + N + 1]; return [a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v, (b - a) * (1 - v) + (d - c) * v, (c - a) * (1 - u) + (d - b) * u]; };
  const DROPS = 140000;
  for (let it = 0; it < DROPS; it++) {
    let x = R() * (N - 2), y = R() * (N - 2), dx = 0, dy = 0, sp = 1, wa = 1, sed = 0;
    if (h[(y | 0) * N + (x | 0)] < 0.02) continue;
    for (let life = 0; life < 40; life++) {
      const X = x | 0, Y = y | 0, u = x - X, v = y - Y, [H0, gx, gy] = hg(x, y);
      dx = dx * 0.05 - gx * 0.95; dy = dy * 0.05 - gy * 0.95; const len = Math.hypot(dx, dy); if (len < 1e-9) break; dx /= len; dy /= len;
      x += dx; y += dy; if (x < 1 || y < 1 || x >= N - 2 || y >= N - 2) break;
      const dh = hg(x, y)[0] - H0, cap = Math.max(-dh * sp * wa * 5, 0.0004);
      if (sed > cap || dh > 0) {
        const amt = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.3; sed -= amt; const i = Y * N + X;
        h[i] += amt * (1 - u) * (1 - v); h[i + 1] += amt * u * (1 - v); h[i + N] += amt * (1 - u) * v; h[i + N + 1] += amt * u * v;
        wear[i] -= amt;
      } else {
        const amt = Math.min((cap - sed) * 0.35, -dh);
        for (let k = 0; k < bo.length; k++) { const xi = X + bo[k][0], yi = Y + bo[k][1]; if (xi < 0 || yi < 0 || xi >= N || yi >= N) continue; const i = yi * N + xi, d = Math.min(h[i] + 0.1, amt * bw[k]); h[i] -= d; sed += d; wear[i] += d; }
      }
      sp = Math.sqrt(Math.max(0, sp * sp + dh * 4)); wa *= 0.985;
    }
  }
  log("erosion", DROPS, "drops");
  const geo = new THREE.PlaneGeometry(L, L, N - 1, N - 1); geo.rotateX(-Math.PI / 2);
  const P = geo.attributes.position, wa = new Float32Array(P.count);
  for (let k = 0; k < P.count; k++) {
    const i = Math.round((P.getX(k) + L / 2) / cell), j = Math.round((P.getZ(k) + L / 2) / cell), id = j * N + i;
    P.setY(k, h[id] * Hmax - 0.6); wa[k] = wear[id] * 900;
  }
  geo.setAttribute("wear", new THREE.BufferAttribute(wa, 1)); geo.computeVertexNormals();
  terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: "#a395b4", roughness: 0.95 }));
  terrain.receiveShadow = false; terrain.castShadow = false; scene.add(terrain);
  if (old.hills) old.hills.visible = false;
}

// ---------------------------------------------------------------- PBR: rock, snow, worn metal
if (FX.has("pbr")) {
  if (terrain) {
    const mt = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
    const p = positionWorld, ny = normalWorld.y, wearA = attribute("wear", "float");
    const n1 = mx_fractal_noise_float(p.mul(0.06), 3, 2.0, 0.5), n2 = mx_noise_float(p.mul(0.45));
    const strata = sin(p.y.mul(2.2).add(n1.mul(3))).mul(0.5).add(0.5);
    const steep = smoothstep(0.92, 0.6, ny);                              // cliffs and gully walls
    const scree = mix(vec3(0.46, 0.40, 0.33), vec3(0.56, 0.49, 0.40), n2.mul(0.5).add(0.5));
    const cliff = mix(vec3(0.17, 0.145, 0.13), vec3(0.30, 0.26, 0.22), strata.mul(0.7).add(n2.mul(0.3)));
    const gully = clamp(wearA, -1, 1);
    const rock = mix(scree, cliff, steep).mul(float(1).sub(clamp(gully, 0, 1).mul(0.25))).add(vec3(0.05, 0.04, 0.02).mul(clamp(gully.negate(), 0, 1)));
    const grass = mix(vec3(0.17, 0.20, 0.09), vec3(0.28, 0.27, 0.13), n2.mul(0.5).add(0.5));
    const grassM = smoothstep(0.82, 0.92, ny).mul(smoothstep(9, 4, p.y.add(n1.mul(3))));
    const snowLine = float(20.5).add(n1.mul(3.5));
    const snowM = smoothstep(snowLine.sub(2.5), snowLine.add(2.5), p.y).mul(smoothstep(0.5, 0.72, ny.add(n2.mul(0.08))));
    const lit = smoothstep(-0.08, 0.4, dot(normalWorld, uSun)).mul(0.7).add(0.3); // faces turned from the low sun fall into shade
    mt.colorNode = mix(mix(rock, grass, grassM), vec3(0.93, 0.95, 1.0), snowM).mul(lit);
    mt.roughnessNode = mix(mix(float(0.88).add(n2.mul(0.08)), float(0.95), grassM), float(0.42), snowM);
    if (skyTex) { mt.envMap = skyTex; mt.envMapIntensity = 0.3; }
    terrain.material = mt;
  }
  // A harbour crane by the quay, in painted steel that has chipped and rusted.
  const steel = new THREE.MeshStandardNodeMaterial();
  {
    const p = positionWorld;
    const chip = mx_fractal_noise_float(p.mul(2.2), 4, 2.0, 0.55), streak = mx_noise_float(vec3(p.x.mul(5), p.y.mul(0.35), p.z.mul(5)));
    const rustN = mx_fractal_noise_float(p.mul(0.7).add(7.3), 3, 2.0, 0.5);
    const bare = smoothstep(0.18, 0.3, chip.add(streak.mul(0.12)));          // paint gone: bare steel
    const rust = smoothstep(0.08, 0.3, rustN.add(streak.mul(0.25))).mul(smoothstep(0.1, 0.25, chip.add(0.15)));
    const paint = vec3(0.5, 0.1, 0.025).mul(float(0.85).add(chip.mul(0.25)));
    const metal = vec3(0.56, 0.57, 0.58), rustC = mix(vec3(0.28, 0.11, 0.04), vec3(0.45, 0.2, 0.07), rustN.mul(0.5).add(0.5));
    steel.colorNode = mix(mix(paint, metal, bare), rustC, rust);
    steel.metalnessNode = mix(mix(float(0), float(1), bare), float(0.15), rust);
    steel.roughnessNode = mix(mix(float(0.45).add(chip.mul(0.1)), float(0.22).add(streak.mul(0.08)), bare), float(0.85), rust);
    if (skyTex) { steel.envMap = skyTex; steel.envMapIntensity = 1.2; }
  }
  const crane = new THREE.Group(), add = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(g, steel); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; crane.add(m); return m; };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), C = (r, h) => new THREE.CylinderGeometry(r, r, h, 12);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(B(0.22, 4.2, 0.22), x * 0.75, 2.1, z * 0.75);
  for (let k = 0; k < 4; k++) { const y = 0.6 + k * 1.0; add(B(1.7, 0.1, 0.1), 0, y, -0.75); add(B(1.7, 0.1, 0.1), 0, y, 0.75); add(B(0.1, 0.1, 1.7), -0.75, y, 0); add(B(0.1, 0.1, 1.7), 0.75, y, 0); add(B(0.08, 1.4, 0.08), 0, y + 0.5, -0.75, 0, 0, 0.78); add(B(0.08, 1.4, 0.08), 0, y + 0.5, 0.75, 0, 0, -0.78); }
  add(B(2.2, 1.3, 2.4), 0, 4.85, 0); add(B(1.4, 0.9, 1.0), 0.2, 5.9, 1.0);
  const jib = add(B(9.5, 0.45, 0.6), 3.4, 5.6, 0, 0, 0, 0.32); add(B(3.2, 0.5, 0.7), -2.4, 5.2, 0, 0, 0, 0.32);
  add(B(1.2, 1.0, 1.0), -3.6, 4.6, 0); add(C(0.05, 4.2), 7.3, 5.0, 0);
  add(B(0.9, 0.35, 0.9), 7.3, 2.85, 0);
  crane.position.set(12.4, 0.25, -5.2); crane.rotation.y = 0.85; crane.scale.setScalar(0.78);
  scene.add(crane);
  void jib;
}

// ---------------------------------------------------------------- the ocean: Gerstner waves
const uTime = uniform(0), uOceanOff = uniform(new THREE.Vector3());
if (FX.has("waves")) {
  old.water.visible = false; old.farSea.visible = false; old.glitter.forEach((g) => (g.visible = false));
  const R = 1300, rings = 240, segs = 460, pos = [0, 0, 0], idx = [];
  for (let i = 1; i <= rings; i++) { const r = R * Math.pow(i / rings, 3.2); for (let j = 0; j < segs; j++) { const a = (j / segs) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
  for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < segs; j++) {
    const a = 1 + i * segs + j, b = 1 + i * segs + ((j + 1) % segs), c = a + segs, d = b + segs; idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const W = [[0.62, 34, 0.15], [0.95, 21, 0.14], [0.3, 13.5, 0.13], [1.25, 8.2, 0.12], [0.75, 5.1, 0.11], [0.1, 3.3, 0.1], [1.5, 2.2, 0.08], [0.55, 1.45, 0.07]];
  const calm = (xz) => smoothstep(13.5, 70, length(xz)).mul(0.82).add(0.18);
  const gerstner = (xz) => {
    const att = calm(xz), disp = vec3(0).toVar(), tan = vec3(1, 0, 0).toVar(), bin = vec3(0, 0, 1).toVar(), crest = float(0).toVar();
    for (const [ang, Lw, s] of W) {
      const k = (2 * Math.PI) / Lw, c = Math.sqrt(9.8 / k), dx = Math.cos(ang), dz = Math.sin(ang), a = (s / k) * 0.6;
      const f = xz.x.mul(dx).add(xz.y.mul(dz)).sub(uTime.mul(c)).mul(k), sf = sin(f), cf = cos(f), sa = att.mul(s);
      disp.addAssign(vec3(cf.mul(dx * a), sf.mul(a), cf.mul(dz * a)).mul(att));
      tan.addAssign(vec3(sf.mul(-dx * dx), cf.mul(dx), sf.mul(-dx * dz)).mul(sa));
      bin.addAssign(vec3(sf.mul(-dx * dz), cf.mul(dz), sf.mul(-dz * dz)).mul(sa));
      crest.addAssign(sf.mul(sa));
    }
    return { disp, n: normalize(cross(bin, tan)), crest };
  };
  // detail ripples: a tiling height field made of sines with whole-number frequencies
  const rip = (() => {
    const S = 256, d = new Uint8Array(S * S * 4), r = rng(77), Wv = Array.from({ length: 28 }, () => { const fx = Math.round((r() - 0.5) * 22), fz = Math.round((r() - 0.5) * 22); return [fx || 1, fz, r() * 6.283, 1 / Math.hypot(fx || 1, fz)]; });
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      let gx = 0, gz = 0; for (const [fx, fz, ph, a] of Wv) { const c = Math.cos(2 * Math.PI * (fx * i + fz * j) / S + ph) * a; gx += c * fx; gz += c * fz; }
      const o = (j * S + i) * 4; d[o] = 128 + Math.max(-127, Math.min(127, gx * 9)); d[o + 1] = 128 + Math.max(-127, Math.min(127, gz * 9)); d[o + 2] = 255; d[o + 3] = 255;
    }
    const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  })();
  const mt = new THREE.MeshBasicNodeMaterial({ fog: !FX.has("sky") });
  const vXZ = varying(positionGeometry.xz.add(uOceanOff.xz));
  mt.positionNode = Fn(() => positionGeometry.add(gerstner(positionGeometry.xz.add(uOceanOff.xz)).disp).sub(vec3(0, 0.06, 0)))();
  mt.colorNode = Fn(() => {
    const g = gerstner(vXZ), P = positionWorld, V = normalize(cameraPosition.sub(P)), dist = length(cameraPosition.sub(P));
    const r1 = texture(rip, vXZ.mul(0.11).add(vec2(uTime.mul(0.021), uTime.mul(0.013)))).xy.sub(0.5);
    const r2 = texture(rip, vXZ.mul(0.047).add(vec2(uTime.mul(-0.011), uTime.mul(0.017)))).xy.sub(0.5);
    const rs = smoothstep(260, 20, dist).mul(0.5);
    const N = normalize(g.n.add(vec3(r1.x.add(r2.x), 0, r1.y.add(r2.y)).mul(rs)));
    const NV = max(dot(N, V), 0), fres = float(0.02).add(float(0.98).mul(pow(float(1).sub(NV), 5)));
    const R = reflect(V.negate(), N), Ru = vec3(R.x, abs(R.y).max(0.01), R.z);
    const refl = skyTex ? skyAt(Ru) : mix(vec3(0.98, 0.79, 0.63), vec3(0.44, 0.5, 0.78), pow(Ru.y, 0.6));
    const mu = max(dot(R, uSun), 0);
    const spec = uSunCol.mul(pow(mu, 900).mul(30).add(pow(mu, 120).mul(1.2)));
    const deep = vec3(0.012, 0.06, 0.075), body = vec3(0.04, 0.24, 0.26);
    const sss = body.mul(clamp(g.crest.mul(1.6).add(0.25), 0, 1)).mul(max(dot(V, uSun.negate()), 0).mul(0.6).add(0.4));
    const water = mix(deep.add(sss.mul(uSunCol.x.mul(0.15).add(0.25))), refl, fres);
    const shore = max(abs(vXZ.x), abs(vXZ.y)).sub(11.6), lh = length(vXZ.sub(vec2(13.4, -13.4))).sub(2.3);
    const fn = mx_noise_float(vec3(vXZ.mul(0.9), uTime.mul(0.4)));
    const shoreF = smoothstep(1.4, 0.0, min(shore, lh).add(sin(uTime.mul(1.3).add(min(shore, lh).mul(2.5))).mul(0.25))).mul(smoothstep(-0.25, 0.25, fn));
    const crestF = smoothstep(0.42, 0.7, g.crest.add(fn.mul(0.12))).mul(0.85);
    const foam = clamp(shoreF.add(crestF), 0, 1).mul(smoothstep(500, 120, dist));
    const lit = uSunCol.mul(0.12).add(vec3(0.42, 0.42, 0.45));
    return mix(water.add(spec), lit, foam);
  })();
  const ocean = new THREE.Mesh(geo, mt); ocean.frustumCulled = false; ocean.renderOrder = -1; scene.add(ocean);
  scene.userData.ocean = ocean;
}

// ---------------------------------------------------------------- volumetric clouds: a 3D noise texture
function cloudNoise() {
  const S = 64, d = new Uint8Array(S * S * S * 4), w4 = cellPts(4, 1), w8 = cellPts(8, 2), w16 = cellPts(16, 3), w32 = cellPts(32, 4);
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, w = z / S;
    let p = 0, a = 1, n = 0; for (let o = 0; o < 4; o++) { const per = 4 << o; p += noise3t(u * per, v * per, w * per, per) * a; n += a; a *= 0.5; }
    p = p / n * 0.5 + 0.5;
    const wf = worleyT(u, v, w, 4, w4) * 0.625 + worleyT(u, v, w, 8, w8) * 0.25 + worleyT(u, v, w, 16, w16) * 0.125;
    const pw = Math.max(0, Math.min(1, (p - (wf - 1)) / (2 - wf) * 1.25 - 0.18));
    const det = worleyT(u, v, w, 8, w8) * 0.625 + worleyT(u, v, w, 16, w16) * 0.25 + worleyT(u, v, w, 32, w32) * 0.125;
    const o = ((z * S + y) * S + x) * 4; d[o] = pw * 255; d[o + 1] = det * 255; d[o + 2] = wf * 255; d[o + 3] = 255;
  }
  const t = new THREE.Data3DTexture(d, S, S, S); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const noiseTex = FX.has("clouds") ? cloudNoise() : null;
if (noiseTex) log("cloud noise");

// ---------------------------------------------------------------- post: haze + clouds, then motion blur and the grade
const uProjInv = uniform(new THREE.Matrix4()), uCamWorld = uniform(new THREE.Matrix4()), uPrevVP = uniform(new THREE.Matrix4()), uCamPos = uniform(new THREE.Vector3());
const uFrame = uniform(0), uAspect = uniform(innerWidth / innerHeight);
const scenePass = pass(scene, cam), col = scenePass.getTextureNode("output"), viewZ = scenePass.getViewZNode();
const ndcOf = (u) => vec2(u.x.mul(2).sub(1), u.y.mul(2).sub(1).mul(-FLIP));
const viewRay = () => {
  const v = uProjInv.mul(vec4(ndcOf(screenUV), 1, 1)), vd = v.xyz.div(v.w);
  const wd = normalize(uCamWorld.mul(vec4(vd, 0)).xyz);
  const dist = viewZ.div(normalize(vd).z); // both negative
  return { wd, dist, vd };
};
const uHaze = uniform(0.0021), hazeK = 0.04;
// Haze colour: the sky just above the horizon, averaged all round (so the bright sun glow is not smeared on near things).
const hazeRGB = (() => { const acc = [0, 0, 0]; for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.283, c = atmosphere([Math.cos(a) * 0.998, 0.06, Math.sin(a) * 0.998], SUN.toArray()); for (let n = 0; n < 3; n++) acc[n] += c[n] / 24; } return acc; })();
const uHazeCol = uniform(new THREE.Vector3(...hazeRGB).multiplyScalar(skyScale));
log("sky", JSON.stringify({ zen: atmosphere([0, 1, 0], SUN.toArray()).map((v) => +v.toFixed(3)), hz: hazeRGB.map((v) => +v.toFixed(3)), sunT: sunT.map((v) => +v.toFixed(3)), atSun: atmosphere([SUN.x, Math.max(SUN.y, 0.06), SUN.z], SUN.toArray()).map((v) => +v.toFixed(2)), opp: atmosphere([-SUN.x, 0.06, -SUN.z], SUN.toArray()).map((v) => +v.toFixed(3)) }));
const H0 = 24, H1 = 50;
const cloudDensity = (p, detail) => {
  const wind = vec3(uTime.mul(1.8), 0, uTime.mul(0.7));
  const q = p.add(wind).mul(0.0095);
  const hf = clamp(p.y.sub(H0).div(H1 - H0), 0, 1);
  const prof = smoothstep(0.0, 0.06, hf).mul(smoothstep(1.0, 0.4, hf));
  const cov = texture3D(noiseTex, vec3(p.x.add(wind.x).mul(0.0024), 0.37, p.z.add(wind.z).mul(0.0024))).b;
  const coverage = smoothstep(0.3, 0.7, cov).mul(0.32).add(VIEW === "fly" ? 0.2 : 0.26);
  const base = texture3D(noiseTex, q).r.mul(prof).sub(hf.mul(0.18));
  const d = clamp(base.sub(float(1).sub(coverage)).mul(5), 0, 1).toVar();
  if (detail) If(d.greaterThan(0.0), () => {
    const det = texture3D(noiseTex, q.mul(4.3).add(vec3(0, uTime.mul(0.01), 0))).g;
    d.assign(clamp(d.sub(det.mul(0.55).mul(float(1).sub(d.mul(0.7)))).mul(1.4), 0, 1));
  });
  return d;
};
const clouds = Fn(([ro, rd, tScene, jit]) => {
  const T = float(1).toVar(), Lc = vec3(0).toVar();
  const ry = select(abs(rd.y).lessThan(1e-3), float(1e-3), rd.y);
  const ta = float(H0).sub(ro.y).div(ry), tb = float(H1).sub(ro.y).div(ry);
  const tA = max(min(ta, tb), 0), tB = min(min(max(ta, tb), tScene), 1400);
  const STEPS = 44;
  const dt = tB.sub(tA).div(STEPS).toVar(), t = tA.add(dt.mul(jit)).toVar();
  const mu = dot(rd, uSun), phase = mix(HG(mu, 0.55), HG(mu, -0.25), 0.3).mul(4 * Math.PI);
  const amb = skyAt(vec3(0, 1, 0)).mul(1.1).add(uHazeCol.mul(0.25));
  If(tB.greaterThan(tA), () => {
    Loop(STEPS, () => {
      const p = ro.add(rd.mul(t)), d = cloudDensity(p, true);
      If(d.greaterThan(0.002), () => {
        const od = float(0).toVar();
        Loop(5, ({ i }) => { const q = p.add(uSun.mul(float(i).add(0.5).mul(4.5))); od.addAssign(cloudDensity(q, false).mul(4.5)); });
        const sig = 0.14, ext = d.mul(sig), Ts = exp(ext.mul(dt).negate());
        const beer = exp(od.mul(-sig)), powder = float(1).sub(exp(od.mul(-sig * 2))).mul(0.7).add(0.3);
        const hf = clamp(p.y.sub(H0).div(H1 - H0), 0, 1);
        const lum = uSunCol.mul(phase).mul(beer).mul(powder).mul(2.1).add(amb.mul(hf.mul(0.6).add(0.4)));
        Lc.addAssign(lum.mul(T).mul(float(1).sub(Ts)));
        T.mulAssign(Ts);
      });
      t.addAssign(dt);
      If(T.lessThan(0.015), () => { Break(); });
    });
  });
  return vec4(Lc, T);
});
const hazeAt = Fn(([c, rd, dist, oy]) => {
  const ry = select(abs(rd.y).lessThan(1e-3), float(1e-3), rd.y);
  const amt = uHaze.mul(exp(oy.mul(-hazeK))).mul(float(1).sub(exp(dist.mul(ry).mul(-hazeK)))).div(ry.mul(hazeK));
  const Tf = exp(amt.negate());
  const mu = dot(rd, uSun);
  const ins = mix(uHazeCol, skyAt(vec3(rd.x, max(rd.y, 0.035), rd.z)), 0.25).add(uSunCol.mul(HG(mu, 0.6)).mul(0.06));
  return c.mul(Tf).add(ins.mul(float(1).sub(Tf)));
});

let lin = col;
const useCompose = FX.has("sky") || FX.has("clouds");
if (useCompose) {
  const composed = Fn(() => {
    const { wd, dist } = viewRay();
    const isSky = dist.greaterThan(2400);
    const c = vec3(col.rgb).toVar();
    if (FX.has("sky")) c.assign(select(isSky, c, hazeAt(c, wd, dist, uCamPos.y)));
    if (FX.has("clouds")) {
      const jit = fract(sin(dot(screenUV.mul(vec2(1271.3, 841.7)).add(uFrame.mul(0.137)), vec2(12.9898, 78.233))).mul(43758.5453));
      const cl = clouds(uCamPos, wd, select(isSky, float(1e5), dist), jit);
      let cc = cl.rgb;
      if (FX.has("sky")) { const far = min(dist, 900).mul(0.55); cc = hazeAt(cc, wd, far, uCamPos.y).sub(hazeAt(vec3(0), wd, far, uCamPos.y).mul(cl.a)); }
      c.assign(c.mul(cl.a).add(cc));
    }
    if (params.get("dbg") === "2") return vec4(texture3D(noiseTex, vec3(screenUV.mul(2), 0.5)).rgb, 1);
    if (params.get("dbg") === "3") { const cl = clouds(uCamPos, wd, select(isSky, float(1e5), dist), float(0.5)); return vec4(cl.a, cl.rgb.x, 0, 1); }
    if (params.has("dbg")) return vec4(max(wd.y, 0).mul(4), max(wd.y.negate(), 0).mul(4), min(dist, 300).div(300), 1);
    return vec4(c, 1);
  })();
  lin = rtt(composed, null, null, { type: THREE.HalfFloatType });
}

let out;
if (FX.has("grade")) {
  const graded = Fn(() => {
    // camera motion blur: where was this pixel's point one frame ago? smear along that path (180° shutter)
    const { wd, dist } = viewRay();
    const wp = uCamPos.add(wd.mul(min(dist, 2000)));
    const pc = uPrevVP.mul(vec4(wp, 1)), pn = pc.xy.div(pc.w);
    const prevUV = vec2(pn.x.add(1).mul(0.5), pn.y.mul(-FLIP).add(1).mul(0.5));
    const vel = screenUV.sub(prevUV).mul(0.4);
    const ca = screenUV.sub(0.5).mul(0.0035);
    const acc = vec3(0).toVar();
    const TAPS = 10;
    for (let k = 0; k < TAPS; k++) {
      const o = screenUV.sub(vel.mul(k / (TAPS - 1) - 0.5));
      acc.addAssign(vec3(lin.uv(o.add(ca)).r, lin.uv(o).g, lin.uv(o.sub(ca)).b));
    }
    let c = acc.div(TAPS);
    c = c.add(bloom(lin, 0.4, 0.4, 1.4).rgb);
    // grade: warm white balance, filmic curve, teal shadows / amber highlights, gentle saturation
    c = c.mul(vec3(1.03, 1.0, 0.97)).mul(1.05);
    let d = sRGBTransferOETF(acesFilmicToneMapping(c, float(1.0)));
    d = mix(d, d.mul(d).mul(float(3).sub(d.mul(2))), 0.3);
    const lum = luminance(d);
    d = d.add(vec3(-0.035, 0.012, 0.05).mul(pow(float(1).sub(lum), 2))).add(vec3(0.05, 0.018, -0.04).mul(pow(lum, 2)));
    d = mix(vec3(luminance(d)), d, 1.12).mul(0.96).add(0.018);
    // vignette, grain, 2.39:1 letterbox
    const cuv = screenUV.sub(0.5).mul(vec2(uAspect, 1));
    d = d.mul(mix(float(0.58), float(1), smoothstep(1.05, 0.3, length(cuv))));
    const gr = fract(sin(dot(screenUV.mul(vec2(1920, 1080)).add(uFrame.mul(7.13)), vec2(12.9898, 78.233))).mul(43758.5453));
    d = d.add(gr.sub(0.5).mul(0.04));
    const bar = abs(screenUV.y.sub(0.5)).greaterThan(uAspect.div(2.39 * 2));
    return vec4(select(bar, vec3(0), clamp(d, 0, 1)), 1);
  })();
  out = graded;
} else {
  out = renderOutput(lin.add(FX.has("sky") ? bloom(lin, 0.35, 0.3, 1.6) : bloom(lin, 0.6, 0.35, 0.85)), renderer.toneMapping, renderer.outputColorSpace);
}
const post = new THREE.PostProcessing(renderer);
post.outputColorTransform = false;
post.outputNode = out;

// ---------------------------------------------------------------- run a fixed number of frames (time is per frame, not per second)
const tag = document.getElementById("tag");
if (params.has("tag")) tag.textContent = params.get("tag");
let frame = 0; const prevVP = new THREE.Matrix4(), vp = new THREE.Matrix4();
renderer.setAnimationLoop(() => {
  placeCam(frame);
  const T = 6 + frame / 24;
  uTime.value = T; uFrame.value = frame;
  city.updaters.forEach((u) => u(T, 1 / 24));
  if (scene.userData.ocean) { scene.userData.ocean.position.set(cam.position.x, 0, cam.position.z); uOceanOff.value.set(cam.position.x, 0, cam.position.z); }
  uProjInv.value.copy(cam.projectionMatrixInverse); uCamWorld.value.copy(cam.matrixWorld); uCamPos.value.copy(cam.position);
  vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  uPrevVP.value.copy(frame === 0 ? vp : prevVP);
  post.render();
  prevVP.copy(vp);
  log("frame", frame);
  if (++frame > FRAMES) { renderer.setAnimationLoop(null); window.__ready = true; log("ready"); }
});
