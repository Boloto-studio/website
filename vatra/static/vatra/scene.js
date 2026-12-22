import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Sounds sit next to this file, wherever static files are served from.
const SND_BASE = new URL('./snd/', import.meta.url).href;

const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pick = a => a[R() * a.length | 0];

/* ---------- tent measurements (metres) ---------- */
const W = 1.65, HR = 2.3, D = 2.0;          // half width, ridge height, half depth
const PPM = 32;                              // texels per metre, everywhere

/* ---------- textures ---------- */
function tex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
/* chunky woven blotches, the way hand-made pixel cloth looks */
function fabric(g, w, h, pal, o = {}) {
  g.fillStyle = pal[0]; g.fillRect(0, 0, w, h);
  const n = w * h / (o.dense || 5);
  for (let i = 0; i < n; i++) { g.fillStyle = pick(pal); const bw = 1 + (R() * (o.bw || 5) | 0), bh = 1 + (R() * (o.bh || 2) | 0); g.fillRect(R() * w | 0, R() * h | 0, bw, bh); }
  if (o.seam) { g.fillStyle = o.seamCol; for (let x = o.seam; x < w; x += o.seam) for (let y = 0; y < h; y++) if (R() < 0.8) g.fillRect(x + (R() < 0.15 ? 1 : 0), y, 1, 1); }
}
const CANVAS_PAL = ['#a8643f', '#a35f3b', '#ad6943', '#9e5b38', '#a8643f', '#a6623d', '#b06c46'];
function sheetTex(flip) { return tex(134, 90, (g, w, h) => {
  fabric(g, w, h, CANVAS_PAL, { bw: 7, bh: 2, seam: 28, seamCol: '#8f5030' });
  for (let y = 0; y < h; y++) { const a = (R() * R() * 4) | 0, b = (R() * R() * 4) | 0; g.clearRect(0, y, a, 1); g.clearRect(w - b, y, b, 1); }             // ragged ends
  if (flip) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(60,20,5,.06)'; g.fillRect(0, 0, w, h); }
}); }
function endTex(laced) { return tex(106, 74, (g, w, h) => {
  fabric(g, w, h, ['#a05a38', '#985434', '#a8613e', '#904e30', '#a05a38'], { bw: 6, bh: 2 });
  if (laced) { const cx = w / 2 | 0; for (let j = 0; j < h; j++) { const o = Math.round(Math.sin(j * 0.21) * 1.2); g.fillStyle = '#5a2c18'; g.fillRect(cx + o, j, 1, 1); g.fillStyle = '#b97048'; g.fillRect(cx + o + 1, j, 2, 1); g.fillStyle = '#8a4a2c'; g.fillRect(cx + o - 2, j, 2, 1);
      if (j % 6 === 3 && j > 14) { g.fillStyle = '#d8c49a'; g.fillRect(cx + o - 2, j, 5, 1); g.fillStyle = '#5a2c18'; g.fillRect(cx + o - 2, j + 1, 5, 1); } } }
  for (let j = 0; j < h; j++) { const y = (h - j - 0.5) / h * HR; for (let i = 0; i < w; i++) { const x = (i + 0.5) / w * 2 * W - W; if (y > HR * (1 - Math.abs(x) / W) + 0.04) g.clearRect(i, j, 1, 1); } }
}); }
const floorTex = tex(112, 134, (g, w, h) => { fabric(g, w, h, ['#a2603a', '#9a5935', '#aa6740', '#935331', '#a2603a'], { bw: 3, bh: 3, dense: 4 }); g.fillStyle = '#7c4528'; for (let y = 33; y < h; y += 34) for (let x = 0; x < w; x++) if (R() < 0.85) g.fillRect(x, y, 1, 1); });
const rugTex = tex(44, 30, (g, w, h) => { const band = ['#8a2f26', '#8a2f26', '#2a1c16', '#c79a4a', '#8a2f26', '#8a2f26', '#3d6044', '#d9c9a0', '#3d6044', '#8a2f26', '#8a2f26', '#c79a4a', '#2a1c16', '#8a2f26', '#8a2f26'];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let c = band[(y / 2 | 0) % band.length]; if ((y / 2 | 0) % band.length === 7 && (x % 6 < 3)) c = '#8a2f26'; g.fillStyle = R() < 0.12 ? '#6e241d' : c; g.fillRect(x, y, 1, 1); }
  for (let y = 0; y < h; y++) { if (y % 2) { g.clearRect(0, y, 2, 1); g.clearRect(w - 2, y, 2, 1); } else { g.fillStyle = '#d9c9a0'; g.fillRect(0, y, 2, 1); g.fillRect(w - 2, y, 2, 1); } } });
const tile = (pal, extra, o) => tex(32, 32, (g, w, h) => { fabric(g, w, h, pal, o); extra && extra(g, w, h); }, true);
const T = {
  wood: tile(['#8f5a34', '#85522e', '#99633a', '#7a4a29'], g => { g.fillStyle = '#4e2e18'; for (let y = 7; y < 32; y += 8) g.fillRect(0, y, 32, 1); for (let r = 0; r < 4; r++) g.fillRect((r * 13 + 5) % 32, r * 8, 1, 7); }, { bw: 7, bh: 1 }),
  pole: tile(['#6b4a28', '#5e4022', '#77542e', '#523819'], g => { g.fillStyle = '#3d2a12'; for (let i = 0; i < 9; i++) g.fillRect(R() * 32 | 0, R() * 32 | 0, 1, 3 + (R() * 5 | 0)); }, { bw: 1, bh: 6 }),
  iron: tile(['#4a4d55', '#40434a', '#565a63', '#383b41'], null, { bw: 3, bh: 2 }),
  leather: tile(['#7a4a2a', '#6c4024', '#865430', '#5e371e'], null, { bw: 3, bh: 2 }),
  bag: tile(['#66728f', '#606c88', '#6d7996', '#5a6682'], g => { g.fillStyle = '#434d66'; for (let y = 8; y < 32; y += 9) for (let x = 0; x < 32; x++) if (x % 3) g.fillRect(x, y, 1, 1); }, { bw: 3, bh: 2 }),
  linen: tile(['#e6dcc0', '#ddd2b4', '#ece3ca'], g => { for (let x = 0; x < 32; x++) { g.fillStyle = (x % 4 < 2) ? '#a8322a' : '#1f1712'; g.fillRect(x, 3, 1, 1); g.fillRect(x, 28, 1, 1); if (x % 4 === 1) { g.fillStyle = '#a8322a'; g.fillRect(x, 5, 1, 1); g.fillRect(x, 26, 1, 1); } } }, { bw: 3, bh: 2 }),
  brass: tile(['#c9a04a', '#b88f3c', '#dab45c', '#a67e30'], null, { bw: 3, bh: 1 }),
  tin: tile(['#9aa0aa', '#8c929c', '#a8aeb8'], null, { bw: 2, bh: 3 }),
  dark: tile(['#4a3020', '#40281a', '#553826', '#382216'], null, { bw: 3, bh: 2 }),
  blue: tile(['#252c5e', '#202755', '#2a3268'], null, { bw: 3, bh: 2 }),
  bone: tile(['#d8cfb8', '#ccc2a8', '#e2dac6'], null, { bw: 2, bh: 3 }),
  shroud: tile(['#3b2c3c', '#342635', '#433244', '#2e212f'], null, { bw: 3, bh: 2 }),
  steel: tile(['#b9c0cb', '#aab1bc', '#c8ced8'], null, { bw: 1, bh: 5 }),
  wool: tile(['#d2c6a6', '#c6b998', '#ddd2b4', '#b9ac8a'], null, { bw: 2, bh: 2, dense: 3 }),
  blanket: tile(['#9a2a22', '#8a241d', '#a83228'], g => { for (const [y, c] of [[3, '#e3bd55'], [4, '#1c1410'], [11, '#2f6b3a'], [12, '#2f6b3a'], [19, '#1c1410'], [20, '#e3bd55'], [27, '#efe2b8']]) { g.fillStyle = c; g.fillRect(0, y, 32, 1); } }, { bw: 3, bh: 1 }),
  wax: tile(['#efe6cc', '#e4d9bb', '#f6eed8'], null, { bw: 2, bh: 3 }),
};
const pageTex = side => tex(20, 28, (g, w, h) => { fabric(g, w, h, ['#eadbb0', '#e2d2a4', '#f0e2ba'], { bw: 3, bh: 2 }); g.fillStyle = '#4b3824';
  const lines = side ? 5 : 11; for (let l = 0; l < lines; l++) { const y = 3 + l * 2, end = (side && l === lines - 1) ? 8 : 15 + (R() * 3 | 0); for (let x = 2 + (l === 0 ? 2 : 0); x < end; x++) if (R() < 0.82) g.fillRect(x, y, 1, 1); } });
const flameTex = tex(8, 12, g => { const rows = ['...xx...', '...xx...', '..xXXx..', '..xXXx..', '.xXWWXx.', '.xXWWXx.', '.xXWWXx.', 'xXWWWWXx', 'xXWWWWXx', '.xXWWXx.', '..xXXx..', '...oo...'];
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = ch === 'W' ? '#fff8dc' : ch === 'X' ? '#ffd45e' : ch === 'x' ? '#f08a1c' : '#3a5cc0'; g.fillRect(x, y, 1, 1); })); });
const furTex = tex(30, 70, (g, w, h) => { fabric(g, w, h, ['#e2d8bc', '#d8cdae', '#ebe2c8', '#cbbf9e'], { bw: 1, bh: 3, dense: 2 }); for (let y = 0; y < h; y++) { const a = (R() * 3) | 0, b = (R() * 3) | 0; g.clearRect(0, y, a, 1); g.clearRect(w - b, y, b, 1); } for (let x = 0; x < w; x++) { const a = (R() * 4) | 0, b = (R() * 4) | 0; g.clearRect(x, 0, 1, a); g.clearRect(x, h - b, 1, b); } [[0, 0], [w - 5, 0], [0, h - 6], [w - 5, h - 6]].forEach(c => g.clearRect(c[0], c[1], 5, 6)); });
const quillTex = tex(28, 8, g => { g.fillStyle = '#e9e2cf'; for (let x = 6; x < 28; x++) { const hgt = Math.round(3 * Math.sin((x - 6) / 22 * Math.PI) + 0.5); g.fillRect(x, 4 - hgt, 1, hgt * 2); } g.fillStyle = '#b8ad92'; g.fillRect(0, 4, 28, 1); for (let x = 9; x < 27; x += 3) g.clearRect(x, R() < 0.5 ? 1 : 6, 1, 2); });
const mapTex = tex(64, 44, (g, w, h) => { fabric(g, w, h, ['#e3d3a6', '#dccb9c', '#e9dab0'], { bw: 3, bh: 2 });
  g.fillStyle = '#7d9bb0'; for (let y = 26; y < h; y++) for (let x = 36; x < w; x++) if ((x - 36) + (y - 26) * 1.6 > 22) g.fillRect(x, y, 1, 1); g.fillStyle = '#e3d3a6'; g.fillRect(50, 35, 5, 3);
  g.fillStyle = '#6d5c44'; for (let i = 0; i < 9; i++) { const x = 8 + i * 4, y = 30 - i * 1.6 | 0; g.fillRect(x, y, 3, 1); g.fillRect(x + 1, y - 1, 1, 1); }
  g.fillStyle = '#2e2218'; for (let x = 4; x < 60; x += 2) g.fillRect(x, 17 + Math.round(Math.sin(x * 0.12) * 2), 1, 1); g.fillStyle = '#a8322a'; g.fillRect(29, 18, 2, 2); g.fillRect(51, 36, 2, 1);
  g.fillStyle = 'rgba(70,40,15,.35)'; g.fillRect(21, 0, 1, h); g.fillRect(42, 0, 1, h); g.fillRect(0, 22, w, 1); });
const noteTex = tex(10, 13, (g, w, h) => { fabric(g, w, h, ['#eadbb0', '#e2d2a4'], { bw: 2, bh: 2 }); g.fillStyle = '#4b3824'; for (let y = 2; y < 12; y += 2) g.fillRect(1, y, 5 + (R() * 3 | 0), 1); });
const glyphTex = tex(7, 7, g => { g.fillStyle = '#bfe4ff'; [[3, 0], [2, 1], [4, 1], [1, 2], [5, 2], [0, 3], [6, 3], [1, 4], [5, 4], [2, 5], [4, 5], [3, 6], [3, 3]].forEach(p => g.fillRect(p[0], p[1], 1, 1)); });
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.85)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

/* ---------- renderer ---------- */
const canvas = document.getElementById('scene');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { document.getElementById('msg').hidden = false; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x070504);
const camera = new THREE.PerspectiveCamera(62, 1, 0.03, 200);

/* pixel-art shading: light, shadow and normal are sampled once per texture pixel, then stepped into bands with a per-pixel dither */
const LIT = THREE.ShaderChunk.lights_fragment_begin
  .replace('vec3 geometryPosition = - vViewPosition;', 'vec3 geometryPosition = - ( vViewPosition + dFdx( vViewPosition ) * texelD.x + dFdy( vViewPosition ) * texelD.y );')
  .replace('pointLightShadow.shadowRadius, vPointShadowCoord[ i ],', 'pointLightShadow.shadowRadius, vPointShadowCoord[ i ] + dFdx( vPointShadowCoord[ i ] ) * texelD.x + dFdy( vPointShadowCoord[ i ] ) * texelD.y,');
function texelLit(mat) { const img = mat.map.image; mat.onBeforeCompile = sh => { sh.uniforms.uTexSize = { value: new THREE.Vector2(img.width, img.height) };
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec2 uTexSize;\nvoid main() {')
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      vec2 tUv = vMapUv * uTexSize; vec2 tOff = ( floor( tUv ) + 0.5 - tUv ) / uTexSize; vec2 tdx = dFdx( vMapUv ), tdy = dFdy( vMapUv ); float tdet = tdx.x * tdy.y - tdy.x * tdx.y;
      vec2 texelD = abs( tdet ) < 1e-14 ? vec2( 0.0 ) : clamp( vec2( tdy.y * tOff.x - tdy.x * tOff.y, - tdx.y * tOff.x + tdx.x * tOff.y ) / tdet, -2.0, 2.0 );`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize( normal + dFdx( normal ) * texelD.x + dFdy( normal ) * texelD.y );')
    .replace('#include <lights_fragment_begin>', LIT)
    .replace('#include <opaque_fragment>', `{ float lum = max( max( outgoingLight.r, outgoingLight.g ), outgoingLight.b ); if ( lum > 1e-4 ) { float l = pow( lum, 0.4 ); vec2 tc = mod( floor( tUv ), 2.0 ); float hh = tc.x * 0.5 + tc.y * 0.75 - tc.x * tc.y; float lq = max( floor( l * 17.0 + 0.5 + ( hh - 0.375 ) * 0.22 ), 3.0 ) / 17.0; outgoingLight *= pow( lq, 2.5 ) / lum; } }
      #include <opaque_fragment>`); };
  mat.customProgramCacheKey = () => 'texelLit'; return mat; }
const std = (map, o = {}) => texelLit(new THREE.MeshStandardMaterial(Object.assign({ map, roughness: 1, metalness: 0 }, o)));
const M = {
  wood: std(T.wood), pole: std(T.pole), iron: std(T.iron, { roughness: 0.6, metalness: 0.5 }), leather: std(T.leather), bag: std(T.bag), wool: std(T.wool), blanket: std(T.blanket), linen: std(T.linen), blue: std(T.blue, { emissive: 0x0a1030 }), bone: std(T.bone), shroud: std(T.shroud), steel: std(T.steel, { roughness: 0.45, metalness: 0.5 }), brass: std(T.brass, { roughness: 0.55, metalness: 0.35 }), tin: std(T.tin, { roughness: 0.5, metalness: 0.4 }), dark: std(T.dark), wax: std(T.wax, { emissive: 0x3a2410 }),
};
/* box with texture coordinates in metres, so every surface has the same grain */
function box(w, h, d, mat, x, y, z, parent) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]); }
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; (parent || scene).add(m); return m;
}
/* sweep a cross-section along z: soft, non-boxy shapes (bedding, book pages, chest lid) */
function loft(profile, len, nz, mat, parent) {
  const pos = [], uv = [], idx = [], rows = [];
  for (let k = 0; k <= nz; k++) { const t = k / nz, pts = profile(t), row = []; let s = 0;
    pts.forEach((p, i) => { if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); row.push(pos.length / 3); pos.push(p[0], p[1], (t - 0.5) * len); uv.push(s, t * len); }); rows.push(row); }
  for (let k = 0; k < nz; k++) for (let i = 0; i < rows[k].length - 1; i++) { const a = rows[k][i], b = rows[k][i + 1], c = rows[k + 1][i + 1], d = rows[k + 1][i]; idx.push(a, d, b, b, d, c); }
  for (const k of [0, nz]) { const pts = profile(k / nz), c0 = pos.length / 3; let cx = 0, cy = 0; pts.forEach(p => { cx += p[0]; cy += p[1]; }); cx /= pts.length; cy /= pts.length;
    pos.push(cx, cy, (k / nz - 0.5) * len); uv.push(cx, cy); pts.forEach(p => { pos.push(p[0], p[1], (k / nz - 0.5) * len); uv.push(p[0], p[1]); });
    for (let i = 0; i < pts.length - 1; i++) k ? idx.push(c0, c0 + 2 + i, c0 + 1 + i) : idx.push(c0, c0 + 1 + i, c0 + 2 + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; (parent || scene).add(m); return m;
}
const arch = (w, h, n, pow, y0 = 0) => { const pts = []; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; pts.push([-Math.cos(a) * w / 2, y0 + Math.pow(Math.sin(a), pow) * h]); } return pts; };
const blob = (w, d, x, z, o = 0.6) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: o, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); scene.add(m); return m; };

/* ---------- ground ---------- */
const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2 * W + 0.3, 2 * D + 0.3), std(floorTex)); cloth.rotation.x = -Math.PI / 2; cloth.receiveShadow = true; scene.add(cloth);
const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.94), std(rugTex, { alphaTest: 0.5 })); rug.rotation.x = -Math.PI / 2; rug.rotation.z = 0.12; rug.position.set(-0.02, 0.008, -0.45); rug.receiveShadow = true; scene.add(rug);

/* ---------- canvas: two thin sagging sheets and two end pieces ---------- */
function sheet(side) {
  const nu = 26, nv = 16, len = 2 * D + 0.16, L = Math.hypot(W, HR), nx = -side * HR / L, ny = -W / L, pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv;
    const sag = 0.085 * Math.sin(Math.PI * v) * (0.55 + 0.45 * Math.sin(Math.PI * u)) + 0.014 * Math.sin(u * 19 + side * 2) * Math.sin(v * 3.1) + 0.01 * Math.sin(u * 7 + v * 9);
    pos.push(side * (W + 0.03) * (1 - v) * (1 + 0.012 * Math.sin(u * 11)) + nx * sag, HR * v - 0.05 * (1 - v) + ny * sag, (u - 0.5) * len); uv.push(u, v); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const t = sheetTex(side > 0), m = new THREE.Mesh(g, texelLit(new THREE.MeshStandardMaterial({ map: t, roughness: 1, side: THREE.DoubleSide, alphaTest: 0.5, emissive: 0x24130a, emissiveMap: t, emissiveIntensity: 0.6 })));
  m.castShadow = false; m.receiveShadow = true; scene.add(m); m.userData = { base: Float32Array.from(pos), nx, ny, nu, nv, side }; return m;
}
const sheets = [sheet(1), sheet(-1)];
function endWall(z, open) { const t = endTex(open), m = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, HR, 6, 4), texelLit(new THREE.MeshStandardMaterial({ map: t, roughness: 1, side: THREE.DoubleSide, alphaTest: 0.5, emissive: 0x24130a, emissiveMap: t, emissiveIntensity: 0.6 })));
  const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, (z < 0 ? -1 : 1) * 0.06 * Math.sin(p.getX(i) * 1.9 + 1.57) * Math.sin(p.getY(i) * 1.37)); m.geometry.computeVertexNormals();
  m.position.set(0, HR / 2, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; }
const farWall = endWall(-D, true); endWall(D, false);
/* morning: a sliver of light where two laces have come loose, and one ray through a small hole in the canvas */
const dawnG = new THREE.Group(); dawnG.visible = false; scene.add(dawnG);
const rayTex = tex(8, 32, (g, w2, h2) => { for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const e = 1 - Math.abs(x - 3.5) / 4, v = 0.35 + 0.65 * (y / h2); g.fillStyle = `rgba(255,236,190,${(e * v * (0.75 + 0.25 * ((x * 7 + y * 3) % 5) / 4)).toFixed(3)})`; g.fillRect(x, y, 1, 1); } });
const spotTex = tex(16, 16, (g, w2, h2) => { for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const d = Math.hypot(x - 7.5, y - 7.5) / 7.5; g.fillStyle = `rgba(255,236,190,${d < 0.55 ? 1 : d < 0.8 ? 0.55 : d < 1 ? 0.2 : 0})`; g.fillRect(x, y, 1, 1); } });
const addM = (map, o = {}) => new THREE.MeshBasicMaterial(Object.assign({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0, fog: false }, o));
const HOLE = new THREE.Vector3(0.65, 1.5, -0.56), SPOT = new THREE.Vector3(-0.12, 0.03, -0.3);
const rayM = addM(rayTex), spotM = addM(spotTex), slitM = addM(null, { color: 0xffd9a0 }), holeM = new THREE.MeshBasicMaterial({ color: 0xfff2cc, transparent: true, opacity: 0, fog: false });
{ const len = HOLE.distanceTo(SPOT), mid = HOLE.clone().add(SPOT).multiplyScalar(0.5), up = new THREE.Vector3().subVectors(HOLE, SPOT).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  for (const r of [0, Math.PI / 2]) { const g = new THREE.PlaneGeometry(1, len, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (p.getY(i) > 0 ? 0.05 : 0.2)); const m = new THREE.Mesh(g, rayM); m.position.copy(mid); m.quaternion.copy(q); m.rotateY(r + 0.5); dawnG.add(m); }
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.24), spotM); sp.rotation.x = -Math.PI / 2; sp.rotation.z = 0.5; sp.position.copy(SPOT); dawnG.add(sp);
  const ho = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.045), holeM); ho.position.copy(HOLE).add(new THREE.Vector3(-0.02, -0.02, 0)); ho.rotation.y = -Math.PI / 2 + 0.6; dawnG.add(ho);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-0.012, 0.02, 0, 0.012, 0.02, 0, 0.05, 0.62, 0, -0.012, 0.02, 0, 0.05, 0.62, 0, -0.02, 0.78, 0], 3)); const sl = new THREE.Mesh(sg, slitM); sl.position.set(0.2, 0, -D + 0.075); sl.scale.set(1.8, 1.25, 1); dawnG.add(sl);
  for (const [x, y, r] of [[0.3, 0.62, 0.6], [0.14, 0.36, -0.4]]) { const l = box(0.012, 0.16, 0.012, M.wax, x, y, -D + 0.085, dawnG); l.rotation.z = r; l.castShadow = false; } }
/* the whole door panel lit from behind by the morning */
const doorTex = tex(24, 40, (g, w2, h2) => { for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const fx = Math.abs(x - 11.5) / 12, fy = y / h2, half = 0.25 + 0.75 * fy, a = Math.max(0, 1 - fx / half) * (0.35 + 0.65 * fy); const q = Math.floor(a * 5 + ((x + y) % 2) * 0.5) / 5; g.fillStyle = `rgba(255,224,170,${Math.min(1, q).toFixed(2)})`; g.fillRect(x, y, 1, 1); } });
const doorM = addM(doorTex); { const dg2 = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.9), doorM); dg2.position.set(0, 0.95, -D + 0.07); dawnG.add(dg2); }
/* and, for anyone still sitting there, the door drawn in light */
const lineM = new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
{ const P = [[-0.62, 0.04], [-0.14, 1.72], [0.14, 1.72], [0.62, 0.04]]; for (let i = 0; i < 3; i++) { const [x0, y0] = P[i], [x1, y1] = P[i + 1], l = Math.hypot(x1 - x0, y1 - y0), m = new THREE.Mesh(new THREE.PlaneGeometry(l + 0.03, 0.03), lineM); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -D + 0.1); m.rotation.z = Math.atan2(y1 - y0, x1 - x0); dawnG.add(m); } }
const sunLight = new THREE.PointLight(0xffe2ae, 0, 2.4, 1.6); sunLight.position.set(SPOT.x, 0.35, SPOT.z); scene.add(sunLight);
const doorLight = new THREE.PointLight(0xfff0d0, 0, 3, 1.5); doorLight.position.set(0, 0.7, -D + 0.45); scene.add(doorLight);
/* poles: a ridge pole on two uprights, none of them quite straight */
const ridge = box(0.06, 0.06, 2 * D + 0.5, M.pole, 0, HR - 0.035, 0); ridge.castShadow = false; ridge.rotation.z = 0.03; ridge.rotation.y = 0.006;
const upF = box(0.055, HR + 0.18, 0.055, M.pole, 0.02, (HR + 0.18) / 2, -D + 0.06); upF.rotation.z = -0.022;
const upB = box(0.055, HR + 0.18, 0.055, M.pole, -0.02, (HR + 0.18) / 2, D - 0.06); upB.rotation.z = 0.02;

/* ---------- lantern, hung from the ridge pole ---------- */
const hang = new THREE.Group(); hang.position.set(0, HR - 0.07, -0.8); scene.add(hang);
box(0.012, 0.42, 0.012, M.iron, 0, -0.21, 0, hang).castShadow = false;
const lan = new THREE.Group(); lan.position.y = -0.42; hang.add(lan);
const lw = 0.15, lh = 0.19;
box(lw + 0.012, 0.016, lw + 0.012, M.iron, 0, 0, 0, lan).castShadow = false; box(lw + 0.03, 0.02, lw + 0.03, M.iron, 0, -lh, 0, lan); box(0.08, 0.03, 0.08, M.iron, 0, 0.022, 0, lan).castShadow = false;
{ const cap = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.06, 4), M.iron); cap.rotation.y = Math.PI / 4; cap.position.y = 0.035; lan.add(cap); }
for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.014, lh, 0.014, M.iron, sx * lw / 2, -lh / 2, sz * lw / 2, lan);
const glassT = tex(5, 6, g => { g.fillStyle = '#ffb648'; g.fillRect(0, 0, 5, 6); g.fillStyle = '#ffd98a'; g.fillRect(1, 1, 3, 4); g.fillStyle = '#fff3c4'; g.fillRect(2, 2, 1, 2); });
const glass = new THREE.Mesh(new THREE.BoxGeometry(lw - 0.012, lh - 0.02, lw - 0.012), new THREE.MeshBasicMaterial({ map: glassT, color: new THREE.Color(3.0, 2.2, 1.3), transparent: true, opacity: 0.92 })); glass.position.y = -lh / 2; lan.add(glass);
const lanLight = new THREE.PointLight(0xffd8aa, 3.1, 11, 1.4); lanLight.position.set(0, -lh / 2, 0); lanLight.castShadow = true; lanLight.shadow.mapSize.set(1024, 1024); lanLight.shadow.camera.near = 0.11; lanLight.shadow.camera.far = 8; lanLight.shadow.bias = -0.004; lanLight.shadow.normalBias = 0.03; lanLight.shadow.radius = 2; lan.add(lanLight);

/* ---------- bedroll along the left side: sheepskin, quilted bag, pillow, a blanket thrown over ---------- */
const bed = new THREE.Group(); bed.position.set(-0.95, 0, -0.8); bed.rotation.y = -0.04; bed.scale.setScalar(1.12); scene.add(bed);
const fur = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 2.2), std(furTex, { alphaTest: 0.5 })); fur.rotation.x = -Math.PI / 2; fur.position.set(0, 0.012, 0.1); fur.receiveShadow = true; bed.add(fur);
const quilt = t => 0.12 + 0.055 * Math.pow(Math.abs(Math.sin(t * Math.PI * 7)), 0.55);
loft(t => arch(0.5 + 0.12 * Math.min(1, t * 2.4), quilt(t), 12, 0.5, 0.02), 1.62, 42, M.bag, bed).position.z = -0.05;
const lining = loft(t => arch(0.64, 0.05 + 0.015 * Math.sin(t * 5), 10, 0.45, 0.02), 0.2, 3, M.wool, bed); lining.position.z = 0.84;
const turn = loft(t => arch(0.64, 0.05 + 0.03 * t, 10, 0.5, 0.13 - 0.04 * t), 0.12, 3, M.wool, bed); turn.position.z = 0.75;
const pillow = loft(t => arch(0.5 * (0.86 + 0.14 * Math.sin(t * Math.PI)), 0.12 * (0.55 + 0.45 * Math.sin(t * Math.PI)), 10, 0.5, 0.03), 0.32, 8, M.linen, bed); pillow.position.z = 1.04;
const drape = loft(t => { const w = 0.76 + 0.03 * Math.sin(t * 9), hgt = 0.215 + 0.02 * Math.sin(t * 6 + 1), pts = [[-w / 2 - 0.02, 0.0 + 0.03 * t]]; arch(w, hgt, 12, 0.42, 0.03).forEach(p => pts.push(p)); pts.push([w / 2 + 0.05, 0.0]); return pts; }, 0.56, 6, M.blanket, bed); drape.position.z = -0.32; drape.rotation.y = 0.07;

/* ---------- travel chest as a desk, with the diary ---------- */
const chest = new THREE.Group(); chest.position.set(0.56, 0, -1.7); chest.rotation.y = 0.05; chest.scale.setScalar(1.1); scene.add(chest);
const cw = 0.66, ch = 0.3, cd = 0.4;
box(cw, ch, cd, M.wood, 0, ch / 2, 0, chest);
const lid = loft(() => [[-cd / 2 - 0.012, 0], [-cd / 2 - 0.012, 0.03], [-cd / 4, 0.042], [0, 0.045], [cd / 4, 0.042], [cd / 2 + 0.012, 0.03], [cd / 2 + 0.012, 0]], cw + 0.024, 2, M.wood, chest); lid.rotation.y = Math.PI / 2; lid.position.y = ch;
for (const sx of [-0.25, 0.25]) { box(0.04, ch + 0.004, cd + 0.01, M.brass, sx, ch / 2, 0, chest); const st = loft(() => [[-cd / 2 - 0.016, 0], [-cd / 2 - 0.016, 0.032], [-cd / 4, 0.045], [0, 0.048], [cd / 4, 0.045], [cd / 2 + 0.016, 0.032], [cd / 2 + 0.016, 0]], 0.04, 1, M.brass, chest); st.rotation.y = Math.PI / 2; st.position.set(sx, ch, 0); }
box(0.06, 0.07, 0.012, M.brass, 0, ch - 0.03, cd / 2 + 0.008, chest);
blob(1.1, 0.8, 0.56, -1.7, 0.6);
const top = ch + 0.043;
const book = new THREE.Group(); book.position.set(-0.03, top, 0.03); book.rotation.y = -0.14; book.scale.setScalar(1.22); chest.add(book);
box(0.3, 0.012, 0.21, M.leather, 0, 0.004, 0, book);
[0, 1].forEach(side => { const pm = std(pageTex(side), { emissive: 0x1a120a }), s = side ? 1 : -1;
  const pg = loft(() => { const pts = []; for (let i = 0; i <= 6; i++) { const u = i / 6; pts.push([s * u * 0.14, 0.012 + 0.02 * Math.sin(Math.PI * Math.pow(u, 0.6)) * (1 - u * 0.35)]); } pts.push([s * 0.14, 0.008], [0, 0.008]); return s > 0 ? pts : pts.reverse(); }, 0.19, 1, pm, book);
  const uv = pg.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, clamp(uv.getX(i) / 0.15, 0, 1), clamp(1 - uv.getY(i) / 0.19, 0, 1)); });
/* ink, quill, candle */
const ink = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.04, 8), M.iron); ink.position.set(0.24, top + 0.012, -0.1); ink.castShadow = true; chest.add(ink);
const quill = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.07), texelLit(new THREE.MeshStandardMaterial({ map: quillTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 }))); quill.position.set(0.275, top + 0.11, -0.085); quill.rotation.set(0.2, 0.5, 1.05); quill.castShadow = true; chest.add(quill);
const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.012, 10), M.iron); dish.position.set(-0.27, top - 0.004, -0.1); chest.add(dish);
const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.085, 8), M.wax); candle.position.set(-0.27, top + 0.043, -0.1); chest.add(candle);
const flameMat = new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, alphaTest: 0.3, color: new THREE.Color(3.2, 2.6, 1.7), side: THREE.DoubleSide, depthWrite: false });
const flame = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.045), flameMat); flame.position.set(-0.27, top + 0.108, -0.1); chest.add(flame);
const candleLight = new THREE.PointLight(0xffb060, 0.22, 3, 2); candleLight.position.set(-0.27, top + 0.14, -0.1); chest.add(candleLight);
const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.075, 10), M.tin); mug.position.set(0.27, top + 0.03, 0.11); mug.castShadow = true; chest.add(mug); box(0.012, 0.04, 0.03, M.tin, 0.31, top + 0.035, 0.11, chest);
const NST = 7, stp = new Float32Array(NST * 3), stg = new THREE.BufferGeometry(); stg.setAttribute('position', new THREE.BufferAttribute(stp, 3));
const steam = new THREE.Points(stg, new THREE.PointsMaterial({ size: 0.018, color: 0xffe2c0, transparent: true, opacity: 0.32, depthWrite: false })); steam.frustumCulled = false; chest.add(steam);

/* ---------- things a traveller leaves lying about ---------- */
const pack = new THREE.Group(); pack.position.set(1.02, 0, 0.1); pack.rotation.y = -1.3; scene.add(pack);
loft(t => arch(0.46 - 0.05 * t, 0.42 - 0.04 * Math.sin(t * 3), 10, 0.62, 0), 0.3, 4, M.leather, pack);
box(0.3, 0.16, 0.05, M.dark, 0, 0.14, 0.165, pack); box(0.34, 0.03, 0.06, M.dark, 0, 0.235, 0.165, pack);
box(0.025, 0.36, 0.012, M.dark, -0.12, 0.2, 0.152, pack); box(0.025, 0.36, 0.012, M.dark, 0.12, 0.2, 0.152, pack); box(0.03, 0.03, 0.014, M.brass, -0.12, 0.3, 0.158, pack); box(0.03, 0.03, 0.014, M.brass, 0.12, 0.3, 0.158, pack);
const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.5, 10), M.blanket); roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.47, 0); roll.castShadow = roll.receiveShadow = true; pack.add(roll);
blob(0.7, 0.8, 1.02, 0.1, 0.6);
function boot(x, z, ry, fallen) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; if (fallen) { g.rotation.z = Math.PI / 2; g.position.y = 0.05; } scene.add(g); box(0.1, 0.07, 0.25, M.dark, 0, 0.035, 0.03, g); box(0.095, 0.24, 0.11, M.dark, 0, 0.17, -0.04, g); box(0.1, 0.03, 0.115, M.wool, 0, 0.3, -0.04, g); }
boot(-0.36, -1.76, 0.3, false); boot(-0.17, -1.68, -0.5, true);

scene.add(new THREE.HemisphereLight(0x8a6a58, 0x5a2c14, 0.5));
const fill = new THREE.PointLight(0xffb070, 0.8, 6, 1.5); fill.position.set(0.25, 1.25, 1.75); scene.add(fill);

/* ---------- the rest of what the traveller carries ---------- */
/* map: folded paper, opened on the floor */
const crate = new THREE.Group(); crate.position.set(1.13, 0, -0.98); crate.rotation.y = 0.05; scene.add(crate);
box(0.46, 0.33, 0.64, M.wood, 0, 0.165, 0, crate); box(0.5, 0.03, 0.68, M.dark, 0, 0.345, 0, crate);
for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.05, 0.34, 0.05, M.dark, sx * 0.22, 0.17, sz * 0.31, crate);
box(0.47, 0.05, 0.03, M.dark, 0, 0.1, 0.325, crate); box(0.47, 0.05, 0.03, M.dark, 0, 0.26, 0.325, crate); blob(0.8, 0.95, 1.13, -0.98, 0.6);
const mapG = new THREE.Group(); mapG.position.set(1.1, 0.365, -0.98); mapG.rotation.y = Math.PI / 2 + 0.12; scene.add(mapG);
{ const g = new THREE.PlaneGeometry(0.56, 0.38, 3, 2); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, (Math.abs(x) > 0.2 ? 0.035 : Math.abs(x) > 0.05 ? 0.004 : 0.018) + (Math.abs(z) < 0.01 ? 0.012 : 0)); } g.computeVertexNormals();
  const m = new THREE.Mesh(g, texelLit(new THREE.MeshStandardMaterial({ map: mapTex, roughness: 1, side: THREE.DoubleSide }))); m.castShadow = m.receiveShadow = true; mapG.add(m); }
/* short sword in its scabbard, leaning on the canvas, with a note tied to the hilt */
const swordG = new THREE.Group(); swordG.position.set(-0.33, 0.03, -0.5); swordG.rotation.set(Math.PI / 2, 0.14, 0, 'YXZ'); scene.add(swordG);
{ const y = new THREE.Group(); y.scale.setScalar(1.15); swordG.add(y);
  box(0.055, 0.46, 0.022, M.dark, 0, 0.23, 0, y); box(0.06, 0.05, 0.027, M.brass, 0, 0.03, 0, y); box(0.06, 0.04, 0.027, M.brass, 0, 0.45, 0, y);
  box(0.15, 0.022, 0.03, M.brass, 0, 0.485, 0, y); box(0.03, 0.11, 0.026, M.leather, 0, 0.55, 0, y); box(0.045, 0.04, 0.035, M.brass, 0, 0.62, 0, y);
  const n = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.11), texelLit(new THREE.MeshStandardMaterial({ map: noteTex, roughness: 1, side: THREE.DoubleSide }))); n.position.set(0.085, 0.47, -0.012); n.rotation.set(0, 0, 0.5); n.castShadow = true; y.add(n); }
/* spellbook, slid half out against the pack */
const spellG = new THREE.Group(); spellG.position.set(0.74, 0, 0.2); spellG.rotation.y = -1.15; scene.add(spellG);
{ const t = new THREE.Group(); t.rotation.x = -0.3; t.position.y = 0.01; spellG.add(t);
  box(0.21, 0.28, 0.05, M.blue, 0, 0.14, 0, t); box(0.19, 0.26, 0.04, M.wax, 0.012, 0.14, 0, t).castShadow = false; box(0.215, 0.03, 0.054, M.brass, 0, 0.015, 0, t); box(0.215, 0.03, 0.054, M.brass, 0, 0.265, 0, t);
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), new THREE.MeshBasicMaterial({ map: glyphTex, transparent: true, alphaTest: 0.3, color: new THREE.Color(0.9, 1.5, 2.4) })); gl.position.set(0, 0.15, 0.027); t.add(gl); spellG.userData.glyph = gl; }
const spellLight = new THREE.PointLight(0x6fb0ff, 0.1, 1.6, 2); spellLight.position.set(0.66, 0.22, 0.26); scene.add(spellLight);
/* a surveyor's brass level in its case */
const toolG = new THREE.Group(); toolG.position.set(-1.02, 0, 1.12); toolG.rotation.y = 1.05; toolG.scale.setScalar(1.25); scene.add(toolG);
box(0.34, 0.07, 0.2, M.dark, 0, 0.035, 0, toolG); { const l = box(0.34, 0.2, 0.014, M.dark, 0, 0.16, -0.125, toolG); l.rotation.x = -0.32; }
{ const d = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.018, 12), M.brass); d.position.set(-0.07, 0.08, 0.01); d.castShadow = true; toolG.add(d);
  const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.22, 8), M.brass); tb.rotation.z = Math.PI / 2; tb.position.set(0.04, 0.125, 0.0); tb.castShadow = true; toolG.add(tb);
  box(0.02, 0.05, 0.02, M.brass, -0.07, 0.105, 0.01, toolG); box(0.012, 0.006, 0.1, M.steel, -0.07, 0.092, 0.01, toolG); }
/* beside it: a pair of brass goggles on a leather tool roll, and rolled drawings */
{ const fr = new THREE.Group(); fr.position.set(0.42, 0, 0.04); fr.rotation.y = -0.5; toolG.add(fr);
  box(0.42, 0.03, 0.24, M.leather, 0, 0.015, 0, fr); const rl = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 8), M.leather); rl.rotation.x = Math.PI / 2; rl.position.set(0.2, 0.045, 0); rl.castShadow = true; fr.add(rl);
  box(0.02, 0.012, 0.2, M.iron, -0.13, 0.036, 0, fr); box(0.02, 0.012, 0.16, M.iron, -0.08, 0.036, 0.01, fr);
  const gg = new THREE.Group(); gg.position.set(0.0, 0.085, 0.0); gg.rotation.set(-1.05, 0, 0); fr.add(gg);
  const glass = new THREE.MeshStandardMaterial({ color: 0x2a5a4a, emissive: 0x9fd8b0, emissiveIntensity: 0.35, roughness: 0.2 });
  for (const sx of [-1, 1]) { const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.06, 10), M.brass); rim.rotation.x = Math.PI / 2; rim.position.set(sx * 0.075, 0, 0); rim.castShadow = true; gg.add(rim);
    const ln = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.064, 10), glass); ln.rotation.x = Math.PI / 2; ln.position.set(sx * 0.075, 0, 0.002); gg.add(ln);
    box(0.02, 0.05, 0.05, M.leather, sx * 0.145, 0, -0.01, gg); const st = box(0.11, 0.04, 0.012, M.leather, sx * 0.19, -0.02, -0.05, gg); st.rotation.y = sx * 0.6; }
  box(0.03, 0.02, 0.03, M.brass, 0, 0.01, 0, gg);
  for (const [x, z, r, l] of [[-0.12, 0.3, 0.3, 0.5], [-0.02, 0.36, -0.15, 0.42], [-0.2, 0.36, 0.5, 0.46]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, l, 8), M.wax); c.rotation.set(Math.PI / 2, r, 0, 'YXZ'); c.position.set(x, 0.03, z); c.castShadow = c.receiveShadow = true; toolG.add(c); } }
/* warm clothes, folded, with a thermometer propped against them */
const warmG = new THREE.Group(); warmG.position.set(1.0, 0, 0.92); warmG.rotation.y = -1.25; scene.add(warmG);
{ box(0.54, 0.035, 0.4, M.wool, 0, 0.018, 0, warmG); box(0.5, 0.09, 0.36, M.leather, 0, 0.075, 0, warmG); box(0.5, 0.05, 0.09, M.wool, 0, 0.14, -0.14, warmG);
  box(0.46, 0.07, 0.27, M.leather, 0.01, 0.155, 0.03, warmG); box(0.462, 0.072, 0.045, M.blanket, 0.01, 0.155, 0.11, warmG);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.11, 10), M.wool); hat.position.set(-0.12, 0.245, 0); hat.castShadow = true; warmG.add(hat);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 10), M.leather); top.position.set(-0.12, 0.305, 0); warmG.add(top);
  for (const [x, r] of [[0.1, 0.25], [0.2, -0.2]]) { const m = new THREE.Group(); m.position.set(x, 0.215, 0.02); m.rotation.y = r; warmG.add(m); box(0.085, 0.05, 0.15, M.blanket, 0, 0, 0, m); box(0.09, 0.055, 0.045, M.wool, 0, 0, 0.075, m); box(0.03, 0.04, 0.06, M.blanket, 0.055, 0, -0.01, m); }
  const th = new THREE.Group(); th.position.set(0.05, 0, 0.245); th.rotation.x = -0.3; warmG.add(th);
  box(0.095, 0.4, 0.018, M.wood, 0, 0.2, 0, th); box(0.1, 0.025, 0.022, M.brass, 0, 0.39, 0, th); box(0.1, 0.025, 0.022, M.brass, 0, 0.012, 0, th);
  const tube = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 0.01), new THREE.MeshStandardMaterial({ color: 0xcfd8d8, emissive: 0x8a9a9a, emissiveIntensity: 0.35, roughness: 0.3 })); tube.position.set(0, 0.21, 0.012); th.add(tube);
  const red = new THREE.MeshStandardMaterial({ color: 0xb02018, emissive: 0xb02018, emissiveIntensity: 0.6 });
  const col = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.012), red); col.position.set(0, 0.105, 0.013); th.add(col); const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.014), red); bulb.position.set(0, 0.05, 0.013); th.add(bulb);
  for (let i = 0; i < 8; i++) box(i % 2 ? 0.012 : 0.02, 0.005, 0.004, M.dark, 0.03, 0.08 + i * 0.036, 0.011, th); }
blob(0.75, 0.6, 1.0, 0.92, 0.5);
/* a farmer's almanac, a seed pouch, a few ears of wheat */
const almG = new THREE.Group(); almG.position.set(0.5, 0, 0.8); almG.rotation.y = 0.5; scene.add(almG);
{ const green = std(T.wax, { color: 0x3f6b34 }), straw = std(T.wax, { color: 0xd9a93a });
  box(0.25, 0.05, 0.33, green, 0, 0.025, 0, almG); box(0.235, 0.036, 0.315, M.wax, 0.012, 0.025, 0, almG).castShadow = false; box(0.252, 0.052, 0.03, M.brass, 0, 0.025, -0.13, almG); box(0.1, 0.004, 0.14, straw, 0, 0.052, -0.02, almG);
  for (let i = 0; i < 5; i++) { const w = new THREE.Group(); w.position.set(-0.02 + i * 0.012, 0.062, 0.02); w.rotation.y = -0.5 + i * 0.22; almG.add(w); box(0.008, 0.008, 0.3, straw, 0, 0, 0, w); box(0.022, 0.018, 0.08, straw, 0, 0.002, -0.16, w); }
  const pouch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.12, 8), M.bag); pouch.position.set(0.24, 0.06, 0.1); pouch.castShadow = true; almG.add(pouch); const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.03, 0.035, 8), M.bag); neck.position.set(0.24, 0.135, 0.1); almG.add(neck); box(0.07, 0.012, 0.07, M.dark, 0.24, 0.118, 0.1, almG); }
blob(0.5, 0.5, 0.55, 0.8, 0.4);
/* something small, half wrapped in a dark cloth */
const cultG = new THREE.Group(); cultG.position.set(1.02, 0, -0.42); cultG.rotation.y = -0.9; scene.add(cultG);
loft(t => arch(0.3 - 0.06 * t, 0.045 + 0.02 * Math.sin(t * 4), 8, 0.5, 0.008), 0.3, 5, M.shroud, cultG); { const f = loft(t => arch(0.16, 0.05, 6, 0.5, 0.03), 0.14, 2, M.shroud, cultG); f.position.set(0.06, 0, -0.1); f.rotation.y = 0.6; }
{ const hg = new THREE.Group(); hg.position.set(-0.03, 0.055, 0.03); hg.rotation.z = 0.12; cultG.add(hg);
  box(0.09, 0.012, 0.09, M.bone, 0, 0.006, 0, hg); box(0.09, 0.012, 0.09, M.bone, 0, 0.154, 0, hg); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.009, 0.14, 0.009, M.bone, sx * 0.036, 0.08, sz * 0.036, hg);
  for (const up of [1, -1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.066, 6), M.tin); c.position.y = 0.08 + up * 0.035; c.rotation.x = up > 0 ? Math.PI : 0; c.castShadow = true; hg.add(c); } }

/* =====================================================================
   OUTSIDE: a ledge on a wooded hillside above a frozen lake, late twilight, storm on its way
   ===================================================================== */
const out = new THREE.Scene(); out.background = new THREE.Color(0x0f1720); out.fog = new THREE.FogExp2(0x1e273a, 0.00033);
const camOut = new THREE.PerspectiveCamera(58, 1, 0.08, 14000);
const lite = innerWidth < 720;
const sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const h2 = (x, z) => { let n = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const vn = (x, z) => { const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz); return (h2(xi, zi) * (1 - u) + h2(xi + 1, zi) * u) * (1 - v) + (h2(xi, zi + 1) * (1 - u) + h2(xi + 1, zi + 1) * u) * v; };
const fb = (x, z) => vn(x, z) * 0.55 + vn(x * 2.1, z * 2.1) * 0.3 + vn(x * 4.3, z * 4.3) * 0.15;
const LAKE = -200;
function HT(x, z) { const d = 0.6 - z, ax = Math.abs(x); let hh;
  if (d > 0) hh = -215 * (1 - Math.exp(-d / 240)) + 300 * sm(1500, 3400, d) + (fb(x * 0.006, z * 0.006) - 0.5) * 38 * sm(40, 400, d) + (fb(x * 0.03, z * 0.03) - 0.5) * 5 * sm(10, 80, d); else hh = Math.min(3, -d * 0.1) + (fb(x * 0.2, z * 0.2) - 0.5) * 0.12;
  hh += Math.min(560, 0.0009 * Math.pow(Math.max(0, ax - 230 + (fb(x * 0.003 + 7, z * 0.003) - 0.5) * 160), 2)) * sm(-30, 300, d);
  if (d < 4) hh += (fb(x * 0.6, z * 0.6) - 0.5) * 0.1; return hh; }
const snowG = tile(['#f2f4fb', '#e9edf8', '#f8f9fd', '#dfe5f3'], null, { bw: 4, bh: 3, dense: 4 });
/* seen from far above, the forest is a dark pelt dusted with snow */
const forestG = tile(['#1b3027', '#21392e', '#172920', '#263f33', '#1b3027'], g => { for (let i = 0; i < 70; i++) { g.fillStyle = R() < 0.5 ? '#c9d4e8' : '#8fa0b8'; g.fillRect(R() * 32 | 0, R() * 32 | 0, 1 + (R() * 2 | 0), 1); } }, { bw: 2, bh: 2, dense: 3 });
function ground(size, seg, cx, cz, mat, uvs, drop) { const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2); const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + cx, z = p.getZ(i) + cz; let y = HT(x, z); if (drop && Math.abs(x - drop[0]) < drop[2] && Math.abs(z - drop[1]) < drop[2]) y -= drop[3]; p.setXYZ(i, x, y, z); uv.setXY(i, x / uvs, z / uvs); }
  g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; out.add(m); return m; }
const forestM = std(forestG);
ground(6400, lite ? 180 : 280, 0, -2800, forestM, 7, [0, -70, 96, 9]); ground(200, 160, 0, -70, forestM, 7, [0, -9, 19, 0.8]); ground(44, 110, 0, -9, std(snowG), 1, null);
const iceT = tile(['#b9c9e2', '#aebfdb', '#c4d2e8', '#a6b8d6'], null, { bw: 6, bh: 2, dense: 4 }); iceT.repeat.set(260, 260);
const lake = new THREE.Mesh(new THREE.PlaneGeometry(3400, 3400), new THREE.MeshStandardMaterial({ map: iceT, roughness: 0.4, metalness: 0.1 })); lake.rotation.x = -Math.PI / 2; lake.position.set(0, LAKE, -1300); out.add(lake);

/* a village on the left shore, and a cart track climbing away from it through the trees */
const houseMat = new THREE.MeshLambertMaterial({ color: 0x3a2a22 }), roofMat = new THREE.MeshLambertMaterial({ color: 0xcfd8ea }), winMats = [0, 1, 2, 3, 4].map(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.0, 0.9), fog: false })), village = [];
for (let i = 0, tries = 0; i < 56 && tries < 4000; tries++) { const x = -330 + h2(tries, 11) * 400, z = -1960 + h2(tries, 23) * 300, hh = HT(x, z);
  if (hh < LAKE + 1 || hh > LAKE + 30 || village.some(v => Math.hypot(v[0] - x, v[1] - z) < 30)) continue; village.push([x, z]);
  const g = new THREE.Group(), big = i === 0, S = 2.7; g.position.set(x, hh - 0.5, z); g.rotation.y = h2(i, 5) * 3; g.scale.setScalar(S); out.add(g);
  const w = big ? 8 : 6 + h2(i, 1) * 3, hgt = big ? 8 : 3.6, dd = big ? 14 : 7 + h2(i, 2) * 4; const b = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, dd), houseMat); b.position.y = hgt / 2; g.add(b);
  const r = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, dd) * 0.56, big ? 6 : 3.4, 4), roofMat); r.rotation.y = Math.PI / 4; r.position.y = hgt + (big ? 3 : 1.7); g.add(r);
  if (big) { const t = new THREE.Mesh(new THREE.BoxGeometry(3.4, 18, 3.4), houseMat); t.position.set(0, 9, -7); g.add(t); const tr = new THREE.Mesh(new THREE.ConeGeometry(3, 8, 4), roofMat); tr.rotation.y = Math.PI / 4; tr.position.set(0, 22, -7); g.add(tr); }
  for (let k = 0; k < 4; k++) { const wn = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, 2.4), winMats[(i + k) % 5]); const sx = k % 2 ? 1 : -1, sz = k < 2 ? 1 : -1; wn.position.set(sx * (w / 2 - 0.6), 2, sz * dd * 0.28); g.add(wn); } i++; }
const vc = village.reduce((a, v) => [a[0] + v[0] / village.length, a[1] + v[1] / village.length], [0, 0]);
const ROAD = [[vc[0], vc[1]], [vc[0] - 260, vc[1] + 40], [vc[0] - 420, vc[1] + 260], [vc[0] - 560, vc[1] + 520], [vc[0] - 640, vc[1] + 820], [vc[0] - 820, vc[1] + 1050]], roadPts = [];
for (let i = 0; i < ROAD.length - 1; i++) for (let t = 0; t < 1; t += 0.04) roadPts.push([ROAD[i][0] + (ROAD[i + 1][0] - ROAD[i][0]) * t + Math.sin(i * 3 + t * 6) * 22, ROAD[i][1] + (ROAD[i + 1][1] - ROAD[i][1]) * t + Math.cos(i * 2 + t * 5) * 14]);
{ const pos = [], idx = []; roadPts.forEach((q, i) => { const n = roadPts[Math.min(i + 1, roadPts.length - 1)], pv = roadPts[Math.max(i - 1, 0)], dx = n[0] - pv[0], dz = n[1] - pv[1], l = Math.hypot(dx, dz) || 1, px = -dz / l * 2.2, pz = dx / l * 2.2;
    pos.push(q[0] + px, Math.max(HT(q[0] + px, q[1] + pz), LAKE) + 1.2, q[1] + pz, q[0] - px, Math.max(HT(q[0] - px, q[1] - pz), LAKE) + 1.2, q[1] - pz); if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); out.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x9aa6c2, side: THREE.DoubleSide }))); }

/* spruce: stacked snow-capped cones. Thousands of them. */
const needleT = tex(32, 48, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const edge = 20 + Math.round(Math.sin(x * 0.8) * 3 + Math.sin(x * 2.3) * 2); g.fillStyle = y < edge - 7 ? pick(['#eef2fb', '#e2e8f6', '#f6f8fd']) : y < edge ? (R() < 0.55 ? '#dfe6f4' : pick(['#27473a', '#1f3b30'])) : pick(['#1e382d', '#27473a', '#18301f', '#2f5443', '#1e382d', '#223f33']); g.fillRect(x, y, 1, 1); }
  for (let x = 0; x < w; x++) { const n = (x % 4 === 0 ? 5 : x % 4 === 2 ? 2 : 3) + (R() * 2 | 0); g.clearRect(x, h - 2 - n, 1, n); } g.fillStyle = '#3a2a1c'; g.fillRect(0, h - 2, w, 2); }, true);
needleT.wrapT = THREE.ClampToEdgeWrapping;
const spruceGeo = (() => { const parts = [], tk = new THREE.CylinderGeometry(0.12, 0.2, 2.6, 5); tk.translate(0, 1.3, 0); { const uv = tk.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), 0.015); } parts.push(tk);
  for (let i = 0; i < 8; i++) { const r = 1.6 * (1 - i / 8.6) + 0.14, c = new THREE.ConeGeometry(r, 2.3, 8, 1, true); c.rotateY(i * 0.7); c.translate(0, 2.0 + i * 1.12, 0); const uv = c.attributes.uv, rep = Math.max(2, Math.round(6.283 * r / 1.1)); for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * rep, 0.06 + uv.getY(k) * 0.93); parts.push(c); }
  return mergeGeometries(parts); })();
const treeMat = new THREE.MeshLambertMaterial({ map: needleT, alphaTest: 0.5, side: THREE.DoubleSide });
const TREES = [], nearT = [], rng = (() => { let q = 99; return () => { q = (q * 16807) % 2147483647; return q / 2147483647; }; })();
[[-7.0, -2.2, 1.5], [-9.4, -6.5, 1.7], [-11.5, 0.2, 1.4], [-5.6, -8.5, 1.1], [7.0, -3.0, 1.55], [9.6, -7.2, 1.75], [10.8, 0.2, 1.45], [5.8, -9.5, 1.15], [-14, -4, 1.6], [13.5, -4.5, 1.7], [-9, 5.5, 1.5], [9.5, 6, 1.6], [-12, 9, 1.6], [12.5, 10, 1.6], [6.6, 4.8, 1.25], [8.4, 2.4, 1.45], [5.6, 7.6, 1.35], [7.8, -1.0, 1.2], [11.4, 4.2, 1.6], [6.2, 10, 1.5]].forEach(t => nearT.push(t));
const NT = lite ? 2400 : 5600, NFAR = lite ? 2600 : 6400;
const blocked = (x, z) => roadPts.some(q => Math.abs(q[0] - x) + Math.abs(q[1] - z) < 9) || village.some(v => Math.hypot(v[0] - x, v[1] - z) < 22);
for (let i = 0, guard = 0; i < NT && guard < NT * 12; guard++) { const x = (rng() - 0.5) * 700, z = 45 - rng() * 520, d = 0.6 - z, hh = HT(x, z);
  if (hh < LAKE + 1) continue; if (Math.hypot(x, z - 3) < 11) continue; if (d > 0 && d < 30 && Math.abs(x) < 6 + d * 0.3) continue;
  const sc = (0.75 + rng() * 0.8) * (d > 0 && d < 70 && Math.abs(x) < 16 ? 0.6 : 1); (Math.hypot(x, z) < 34 ? nearT : TREES).push([x, z, sc]); i++; }
for (let i = 0, guard = 0; i < NFAR && guard < NFAR * 12; guard++) { const u = rng(), x = (rng() - 0.5) * (900 + u * 4300), z = -380 - u * u * 4300, hh = HT(x, z); if (hh < LAKE + 1.5 || blocked(x, z)) continue;
  TREES.push([x, z, clamp(Math.hypot(x, z) / 150, 2.2, 7) * (0.8 + rng() * 0.5)]); i++; }
function plant(list, shadow) { const im = new THREE.InstancedMesh(spruceGeo, treeMat, list.length), o = new THREE.Object3D(), col = new THREE.Color();
  list.forEach((t, i) => { o.position.set(t[0], HT(t[0], t[1]) - 0.3 * t[2], t[1]); o.rotation.y = h2(i, 3) * 6.3; o.scale.set(t[2], t[2] * (0.9 + h2(i, 8) * 0.35), t[2]); o.updateMatrix(); im.setMatrixAt(i, o.matrix); const v = 0.8 + h2(i, 4) * 0.35; im.setColorAt(i, col.setRGB(v, v, v)); });
  im.castShadow = shadow; im.receiveShadow = false; im.frustumCulled = false; out.add(im); return im; }
plant(TREES, false); plant(nearT, true);

/* far ridges: long rolling Carpathian backs, each paler and bluer */
const ridges = [[-4300, 40, 300, 0x18243a, 0.0], [-5200, 230, 380, 0x223049, 1.7], [-6400, 430, 480, 0x2d3d5a, 3.1], [-7900, 660, 600, 0x394a6b, 4.4], [-9600, 900, 800, 0x47597c, 0.9]].map(([z, base, amp, col, k]) => { const sh = new THREE.Shape(); sh.moveTo(-14000, -900);
  for (let x = -14000; x <= 14000; x += 40) sh.lineTo(x, base + amp * (0.5 + 0.34 * Math.sin(x * 0.00042 + k) + 0.22 * Math.sin(x * 0.0011 + k * 2.3) + 0.12 * Math.sin(x * 0.0027 + k) + 0.05 * Math.sin(x * 0.0071 + k * 3.0)) + Math.abs(Math.sin(x * 0.045 + k)) * 12); sh.lineTo(14000, -900);
  const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: col, fog: false })); m.position.z = z; m.userData.col = new THREE.Color(col); out.add(m); return m; });

/* sky: dusk glow, stars, a little aurora, and the cloud that eats them */
const skyU = { uDawn: { value: 0 }, uStorm: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uZen: { value: new THREE.Color(0x0f1720) }, uHaze: { value: new THREE.Color(0x26324c) }, uGlow: { value: new THREE.Color(0xd09a7a) } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(11500, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 vDir; uniform float uStorm, uFlash, uTime, uDawn; uniform vec3 uZen, uHaze, uGlow;
    float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ return ns(p)*.5 + ns(p*2.1)*.27 + ns(p*4.3)*.15 + ns(p*8.7)*.08; }
    void main(){ vec3 d = normalize(vDir); float az = atan(d.x, -d.z), y = d.y; vec2 q = vec2(floor(az*170.)/170., floor(y*170.)/170.); float qy = q.y;
      vec3 col = mix(uHaze, uZen, smoothstep(0.0, 0.6, qy));
      float g = exp(-max(qy, 0.) * 7.5) * (0.5 + 0.5 * cos(q.x - 0.45)); col = mix(col, uGlow, g * 0.8 * (1. - uStorm * 0.95));
      col = mix(col, mix(vec3(0.62, 0.36, 0.26), vec3(0.13, 0.2, 0.38), smoothstep(0.0, 0.5, qy)), uDawn * 0.85); col += vec3(0.95, 0.55, 0.22) * g * uDawn * 0.9;
      { vec2 sd = vec2((q.x - 0.03) * 0.9, qy - (uDawn * 0.27 - 0.07)); float r = length(sd); col += (step(r, 0.034) * vec3(2.4, 1.9, 1.1) + exp(-r * 9.) * vec3(0.9, 0.55, 0.25)) * smoothstep(0.15, 0.6, uDawn); }
      vec2 sp = floor(vec2(az * 260., y * 260.)); float st = step(0.9972, hs(sp)) * smoothstep(0.06, 0.35, y); col += st * vec3(0.9, 0.95, 1.2) * (0.6 + 0.4 * sin(uTime * 2. + hs(sp + 1.) * 40.)) * (1. - uStorm) * (1. - uDawn);
      float a = fbm(vec2(q.x * 2.4 + uTime * 0.015, 3.)); float band = (1. - smoothstep(0.0, 0.17, abs(qy - 0.46 - 0.22 * (a - 0.5) - 0.07 * sin(q.x * 3.)))) * smoothstep(0.25, 0.7, fbm(vec2(q.x * 5., uTime * 0.05)));
      col += band * mix(vec3(0.25, 0.75, 0.7), vec3(0.3, 0.28, 0.7), fbm(vec2(q.x * 3. + 9., 1.))) * 0.42 * (1. - uStorm) * (1. - uDawn);
      vec2 cp = vec2(sin(q.x), -cos(q.x)) * sqrt(max(1. - qy*qy, 0.)) / (qy + 0.2) * 1.1; float c = fbm(cp * 1.25 + vec2(uTime * 0.012, 0.));
      float front = clamp(uStorm * 1.9 - (0.5 + 0.5 * sin(q.x + 1.1)) * 0.75, 0., 1.); float thr = mix(0.7, 0.1, front); float cl = smoothstep(thr, thr + 0.16, c) * smoothstep(-0.03, 0.1, qy);
      vec3 cc = mix(vec3(0.034, 0.036, 0.046), vec3(0.013, 0.015, 0.02), uStorm) + vec3(0.5, 0.28, 0.22) * uDawn * (0.35 + 0.65 * g) + uGlow * 0.12 * g * (1. - uStorm) + vec3(0.5, 0.62, 1.0) * uFlash * (0.25 + fbm(cp * 0.6));
      col = mix(col, cc, cl); col += vec3(0.35, 0.45, 0.8) * uFlash * 0.18;
      vec2 b = floor(gl_FragCoord.xy / 3.); float dth = mod(b.x, 2.) * 0.5 + mod(b.y, 2.) * 0.75 - mod(b.x, 2.) * mod(b.y, 2.) - 0.375; col = floor(sqrt(max(col, 0.)) * 40. + 0.5 + dth * 0.7) / 40.; col *= col;
      gl_FragColor = vec4(col, 1.0); }` })); out.add(sky);

/* light outside: cold sky, weak moon, one strong fire */
const hemiO = new THREE.HemisphereLight(0x5a70a8, 0x2a3350, 1.15); out.add(hemiO);
const moon = new THREE.DirectionalLight(0x9fb4e6, 0.5); moon.position.set(-60, 90, 40); out.add(moon);
const FX = 2.0, FZ = 1.5;
const fireLight = new THREE.PointLight(0xff9548, 13, 60, 1.7); fireLight.position.set(FX, 0.75, FZ); fireLight.castShadow = true; fireLight.shadow.mapSize.set(1024, 1024); fireLight.shadow.camera.near = 0.2; fireLight.shadow.camera.far = 40; fireLight.shadow.bias = -0.01; fireLight.shadow.normalBias = 0.06; out.add(fireLight);

/* the camp itself */
const camp = new THREE.Group(); out.add(camp);
const stoneT = tile(['#7d7f88', '#71737c', '#8a8c95', '#65676f'], null, { bw: 3, bh: 2 }), M2 = { stone: std(stoneT), snow: std(snowG) };
for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, st = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), M2.stone); st.position.set(FX + Math.cos(a) * 0.62, 0.08, FZ + Math.sin(a) * 0.62); st.scale.set(1 + h2(i, 1) * 0.5, 0.7 + h2(i, 2) * 0.4, 1 + h2(i, 3) * 0.4); st.rotation.set(h2(i, 4) * 3, h2(i, 5) * 3, 0); st.castShadow = st.receiveShadow = true; camp.add(st); }
for (let i = 0; i < 4; i++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 1.0, 6), M.pole); lg.position.set(FX, 0.12 + i * 0.05, FZ); lg.rotation.set(Math.PI / 2 - 0.25, i * 0.82, 0, 'YXZ'); lg.castShadow = true; camp.add(lg); }
const fireC = document.createElement('canvas'); fireC.width = 16; fireC.height = 22; const fgx = fireC.getContext('2d'), heat = new Uint8Array(16 * 23), FP = ['', '#5a0d05', '#7a1505', '#a52408', '#c9380a', '#e2540c', '#f0760f', '#f89a1c', '#fcb832', '#fed35a', '#ffe88c', '#fff6c8'];
const fireTex = new THREE.CanvasTexture(fireC); fireTex.magFilter = fireTex.minFilter = THREE.NearestFilter; fireTex.generateMipmaps = false; fireTex.colorSpace = THREE.SRGBColorSpace;
function fireTick(str) { for (let x = 0; x < 16; x++) heat[22 * 16 + x] = (x > 2 && x < 13) ? 36 * str * (0.7 + Math.random() * 0.3) : 0;
  for (let y = 0; y < 22; y++) for (let x = 0; x < 16; x++) { const sx = clamp(x + (Math.random() * 3 | 0) - 1, 0, 15); heat[y * 16 + x] = Math.max(0, heat[(y + 1) * 16 + sx] - (Math.random() * 4.2 | 0) - (Math.abs(x - 7.5) > 5 ? 3 : 0)); }
  fgx.clearRect(0, 0, 16, 22); for (let y = 0; y < 22; y++) for (let x = 0; x < 16; x++) { const v = heat[y * 16 + x] / 36 * 11 | 0; if (v > 0) { fgx.fillStyle = FP[v]; fgx.fillRect(x, y, 1, 1); } } fireTex.needsUpdate = true; }
for (let i = 0; i < 24; i++) fireTick(1);
const flames = new THREE.Group(); flames.position.set(FX, 0.1, FZ); camp.add(flames);
for (const r of [0.3, 1.35, 2.4]) { const g = new THREE.PlaneGeometry(0.8, 1.1); g.translate(0, 0.55, 0); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: fireTex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, color: new THREE.Color(2.6, 2.1, 1.5), fog: false, depthWrite: false })); m.rotation.y = r; flames.add(m); }
const puffT = tex(8, 8, g => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const r = Math.hypot(x - 3.5, y - 3.5); if (r < 3.9) { g.fillStyle = r < 2.4 ? '#ffffff' : '#c8c8c8'; g.fillRect(x, y, 1, 1); } } });
const NSM = 46, smP = new Float32Array(NSM * 3), smC = new Float32Array(NSM * 3), smL = Float32Array.from({ length: NSM }, () => Math.random()), smG = new THREE.BufferGeometry(); smG.setAttribute('position', new THREE.BufferAttribute(smP, 3)); smG.setAttribute('color', new THREE.BufferAttribute(smC, 3));
const smoke = new THREE.Points(smG, new THREE.PointsMaterial({ map: puffT, size: 0.36, vertexColors: true, transparent: true, opacity: 0.55, alphaTest: 0.1, depthWrite: false })); smoke.frustumCulled = false; out.add(smoke);
const NEM = 26, emP = new Float32Array(NEM * 3), emL = Float32Array.from({ length: NEM }, () => Math.random()), emG = new THREE.BufferGeometry(); emG.setAttribute('position', new THREE.BufferAttribute(emP, 3));
const embers = new THREE.Points(emG, new THREE.PointsMaterial({ size: 0.035, color: new THREE.Color(3, 1.6, 0.5), fog: false })); embers.frustumCulled = false; out.add(embers);
/* supplies, left of the fire, and a cart at the edge of the trees */
const supplies = [];
function crateAt(x, z, ry, sc, snowTop) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; g.scale.setScalar(sc); camp.add(g); supplies.push(g); box(0.6, 0.5, 0.6, M.wood, 0, 0.25, 0, g); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.06, 0.52, 0.06, M.dark, sx * 0.29, 0.26, sz * 0.29, g); box(0.62, 0.05, 0.05, M.dark, 0, 0.14, 0.3, g); box(0.62, 0.05, 0.05, M.dark, 0, 0.38, 0.3, g); if (snowTop) box(0.56, 0.05, 0.56, M2.snow, 0, 0.525, 0, g); return g; }
crateAt(-2.0, 1.75, 0.3, 1.1, true); crateAt(-2.75, 2.2, -0.2, 0.9, true); crateAt(-2.15, 1.85, 0.9, 0.7, false).position.y = 0.6;
{ const b = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.72, 10), M.wood); b.position.set(-1.25, 0.36, 1.25); b.castShadow = b.receiveShadow = true; camp.add(b); supplies.push(b); for (const y of [0.16, 0.56]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 10), M.iron); r.position.set(-1.25, y, 1.25); camp.add(r); } const sn = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.05, 10), M2.snow); sn.position.set(-1.25, 0.74, 1.25); camp.add(sn);
  const sack = loft(t => arch(0.5 - 0.1 * t, 0.3 + 0.05 * Math.sin(t * 4), 9, 0.6, 0), 0.5, 4, M.linen, camp); sack.position.set(-3.0, 0, 1.2); sack.rotation.y = 0.8; supplies.push(sack); }
const cart = new THREE.Group(); cart.position.set(-4.6, 0, 0.9); cart.rotation.y = 0.75; camp.add(cart); supplies.push(cart);
box(1.25, 0.08, 2.3, M.dark, 0, 0.72, 0, cart); for (const sx of [-1, 1]) box(0.06, 0.4, 2.3, M.dark, sx * 0.6, 0.95, 0, cart); box(1.25, 0.4, 0.06, M.dark, 0, 0.95, -1.13, cart);
for (const sx of [-1, 1]) { const wl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 14), M.dark); wl.rotation.z = Math.PI / 2; wl.position.set(sx * 0.72, 0.62, -0.1); wl.castShadow = true; cart.add(wl); const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.14, 8), M.iron); hb.rotation.z = Math.PI / 2; hb.position.copy(wl.position); cart.add(hb); box(0.05, 0.05, 1.9, M.dark, sx * 0.45, 0.6, 1.9, cart).rotation.x = 0.18; }
{ const tarp = loft(t => arch(1.2, 0.55 + 0.1 * Math.sin(t * 5), 10, 0.55, 0.76), 1.9, 6, M.shroud, cart); tarp.position.z = -0.1; const sn = loft(t => arch(0.9, 0.12, 8, 0.6, 1.3 + 0.1 * Math.sin(t * 5)), 1.6, 5, M2.snow, cart); sn.position.z = -0.1; }

/* the fire's side of the camp: a boulder, a log to sit on, stacked firewood */
function rock(x, y, z, sx, sy, sz, ry, cap) { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i), k = 0.82 + 0.36 * h2(Math.round(vx * 7) + 40, Math.round(vy * 7 + vz * 13) + 40); p.setXYZ(i, vx * k, vy * k, vz * k); } g.computeVertexNormals();
  { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6 * sx, uv.getY(i) * 3 * sy); }
  const m = new THREE.Mesh(g, M2.stone); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; camp.add(m);
  if (cap) { const c = new THREE.Mesh(g, M2.snow); c.position.set(x, y + sy * 0.42, z); c.scale.set(sx * 0.86, sy * 0.62, sz * 0.86); c.rotation.y = ry; c.receiveShadow = true; camp.add(c); } }
rock(4.7, 0.45, 0.7, 1.45, 1.05, 1.15, 0.4, true); rock(5.9, 0.2, 1.9, 0.7, 0.5, 0.6, 1.3, true); rock(3.9, 0.12, -0.1, 0.4, 0.28, 0.35, 2.2, false); rock(6.6, 0.15, 0.2, 0.5, 0.4, 0.55, 0.2, true);
{ const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 1.9, 8), M.pole); lg.rotation.set(Math.PI / 2, 0, 0); lg.rotation.y = 0; lg.rotation.order = 'YXZ'; lg.rotation.set(Math.PI / 2, -0.9, 0); lg.position.set(3.2, 0.2, 3.1); lg.castShadow = lg.receiveShadow = true; camp.add(lg);
  const sn = box(0.26, 0.05, 1.7, M2.snow, 3.2, 0.41, 3.1, camp); sn.rotation.y = -0.9;
  for (let i = 0; i < 9; i++) { const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = i < 4 ? i : i < 7 ? i - 4 : i - 7, w = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.75, 6), M.pole); w.rotation.order = 'YXZ'; w.rotation.set(Math.PI / 2, 0.5, 0); w.position.set(4.4 + (k - (3 - row) / 2 + 0.5) * 0.17 * Math.cos(0.5) + 0.0, 0.09 + row * 0.15, 2.6 - (k - (3 - row) / 2 + 0.5) * 0.17 * Math.sin(0.5)); w.castShadow = true; camp.add(w); } }

/* snow in the air */
const NF = lite ? 2200 : 6000, flk = new Float32Array(NF * 3), flB = Float32Array.from({ length: NF * 3 }, () => Math.random()), flG = new THREE.BufferGeometry(); flG.setAttribute('position', new THREE.BufferAttribute(flk, 3));
const flakes = new THREE.Points(flG, new THREE.PointsMaterial({ size: 0.045, color: 0xdfe8fb, transparent: true, opacity: 0.9, depthWrite: false })); flakes.frustumCulled = false; out.add(flakes); const flOff = [0, 0, 0];

/* ---------- post: bloom on flames only, filmic tone curve ---------- */
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt); const rpass = new RenderPass(out, camOut); composer.addPass(rpass);
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 1.3); composer.addPass(bloom); composer.addPass(new OutputPass());

/* ---------- camera: sits at the back and only turns ---------- */
const EYE = new THREE.Vector3(0.08, 0.98, 1.72), LOOK = new THREE.Vector3(0.0, 0.8, -2.0);
let mx = 0, my = 0, smx = 0, smy = 0, w = 1, h = 1, down = null, dragged = false;
function resize() { w = innerWidth; h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.fov = camera.aspect < 0.8 ? 84 : camera.aspect < 1.3 ? 70 : 58; camera.updateProjectionMatrix(); camOut.aspect = w / h; camOut.fov = camera.fov; camOut.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

/* ---------- the things you can pick up ---------- */
const ITEMS = [
  { id: 'diary', name: 'The diary', obj: chest, view: 'diary' },
  { id: 'map', name: 'A folded map', obj: mapG, view: 'map' },
  { id: 'sword', name: 'A short sword, and a note', obj: swordG, view: 'sword' },
  { id: 'spell', name: 'A spellbook', obj: spellG, view: 'spell' },
  { id: 'tool', name: 'An engineer\'s kit', obj: toolG, view: 'tool' },
  { id: 'warm', name: 'Winter clothes, and a thermometer', obj: warmG, view: 'warm' },
  { id: 'alm', name: 'A farmer\'s almanac', obj: almG, view: 'alm' },
  { id: 'cult', name: 'Something wrapped in cloth', obj: cultG, view: null },
  { id: 'bed', name: 'The bedroll', obj: bed, view: 'dream' },
  { id: 'out', name: 'The way out', obj: farWall, view: 'out' },
];
const hitMat = new THREE.MeshBasicMaterial({ visible: false }), hits = [], bx = new THREE.Box3(), v3 = new THREE.Vector3();
scene.updateMatrixWorld(true);
ITEMS.forEach(it => { bx.setFromObject(it.obj).expandByScalar(0.03); const sz = bx.getSize(new THREE.Vector3()), c = bx.getCenter(new THREE.Vector3()); const m = new THREE.Mesh(new THREE.BoxGeometry(sz.x, sz.y, sz.z), hitMat); m.position.copy(c); m.userData.it = it; scene.add(m); hits.push(m);
  it.center = c; it.top = c.y + sz.y / 2; it.baseY = it.obj.position.y; it.lift = 0;
  const b = document.createElement('button'); b.type = 'button'; b.textContent = it.name; b.addEventListener('click', () => use(it)); b.addEventListener('focus', () => setHover(it)); document.getElementById('keys').appendChild(b); });
const hoverLight = new THREE.PointLight(0xffc890, 0, 2.2, 1.6); scene.add(hoverLight);
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), cap = document.getElementById('cap');
let prompted = false, hover = null, reading = null, idle = 0, nudge = null, nudgeT = 9, nIdx = 0; const seen = new Set();
const nudgeLight = new THREE.PointLight(0xffd29a, 0, 2.2, 1.6); scene.add(nudgeLight);
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => { idle = 0; }, true);
/* outside: the supplies and the cart are a way to leave */
const outHits = supplies.map(o => { bx.setFromObject(o).expandByScalar(0.06); const sz = bx.getSize(new THREE.Vector3()), m = new THREE.Mesh(new THREE.BoxGeometry(sz.x, sz.y, sz.z), hitMat); bx.getCenter(m.position); out.add(m); return m; });
const fireHit = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.7, 1.5), hitMat); fireHit.position.set(FX, 0.85, FZ); out.add(fireHit);
let lit = false, litK = 0, stormT = 0, fireOver = false, fireStare = 0, fireCool = 0;
function pickFire(cx, cy) { ndc.set(cx / w * 2 - 1, -(cy / h) * 2 + 1); ray.setFromCamera(ndc, camOut); return ray.intersectObject(fireHit).length > 0; }
function lightFire() { if (lit) return; lit = true; audioStart(); setTimeout(() => sfx('sp_fire', 0.6, 0, SND.outBus), SND.buf.sp_fire ? 0 : 1500); cap.classList.remove('on'); canvas.style.cursor = ''; setTimeout(() => document.getElementById('title').classList.add('on'), 1300); }
setTimeout(() => { if (!lit && mode === 'out' && !reading) { cap.textContent = 'Light the fire'; cap.classList.add('on'); } }, 3800); setTimeout(lightFire, 15000);
function pickOut(cx, cy) { ndc.set(cx / w * 2 - 1, -(cy / h) * 2 + 1); ray.setFromCamera(ndc, camOut); return ray.intersectObjects(outHits).length > 0; }
function pickAt(cx, cy) { ndc.set(cx / w * 2 - 1, -(cy / h) * 2 + 1); ray.setFromCamera(ndc, camera); const r = ray.intersectObjects(hits)[0]; return r ? r.object.userData.it : null; }
const hoverTo = new THREE.Vector3();
function setHover(it) { if (hover === it) return; hover = it; canvas.style.cursor = it ? 'pointer' : ''; if (it) { cap.textContent = it.name; cap.classList.add('on'); hoverTo.set(it.center.x * 0.8, it.top + 0.3, it.center.z + 0.25); if (hoverLight.intensity < 0.03) hoverLight.position.copy(hoverTo); } else cap.classList.remove('on'); }
let mode = 'out', moving = false; const glowEl = document.getElementById('glow');
function go(inside) { if (moving || (inside ? mode === 'in' : mode === 'out')) return; lightFire(); fireOver = false; moving = true; sfx('flap', 0.6, 0.15); setHover(null); glowEl.classList.remove('on'); cap.classList.remove('on'); document.getElementById('fade').classList.add('on');
  setTimeout(() => { mode = inside ? 'in' : 'out'; rpass.scene = inside ? scene : out; rpass.camera = inside ? camera : camOut; document.body.classList.toggle('inside', inside); mx = my = smx = smy = 0; idle = 0; document.getElementById('fade').classList.remove('on'); moving = false; }, 1100); }
document.getElementById('inbtn').addEventListener('click', () => go(true)); document.getElementById('outbtn').addEventListener('click', () => go(false));
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, mx, my, t: e.pointerType }; dragged = false; if (e.pointerType !== 'mouse' && mode === 'out' && lit) fireOver = pickFire(e.clientX, e.clientY); });
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') fireOver = false; }, true);
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { mx = e.clientX / w * 2 - 1; my = e.clientY / h * 2 - 1; if (mode === 'in') { if (!reading) setHover(e.target === canvas ? pickAt(e.clientX, e.clientY) : null); } else if (!lit) { canvas.style.cursor = e.target === canvas ? 'pointer' : ''; } else if (!moving && !reading) { fireOver = e.target === canvas && pickFire(e.clientX, e.clientY); const sup = e.target === canvas && pickOut(e.clientX, e.clientY), z = !sup && e.target === canvas && e.clientY > h * 0.76; glowEl.classList.toggle('on', z); canvas.style.cursor = z || sup ? 'pointer' : ''; if (sup) { cap.textContent = 'Head out'; cap.classList.add('on'); } else if (z) { cap.textContent = 'Go inside'; cap.classList.add('on'); } else if (prompted && !stormOff) cap.textContent = 'The storm is here. Go inside.'; else cap.classList.remove('on'); } }
  else if (down) { const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.abs(dx) + Math.abs(dy) > 8) dragged = true; mx = clamp(down.mx - dx / w * 2.4, -1, 1); my = clamp(down.my - dy / h * 2, -1, 1); } });
addEventListener('pointerup', e => { if (down && !dragged && e.target === canvas && !reading && !moving) { if (mode === 'out') { if (!lit) lightFire(); else if (pickOut(e.clientX, e.clientY)) headOut(); else if (e.clientY > h * 0.76) go(true); } else { const it = pickAt(e.clientX, e.clientY); if (it) use(it); } } down = null; });

/* ---------- opening an object: it grows out of where it lies until it is the page ---------- */
const page = document.getElementById('page'), leaf = document.getElementById('sheet'), $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const THINGS = ITEMS.filter(i => i.id !== 'out'), foundEl = document.getElementById('found'), thinkEl = document.getElementById('think'); let dawn = false, dawnAt = 0, dawnK = 0;
function tally() { const n = THINGS.filter(i => seen.has(i.id)).length; foundEl.textContent = n ? n + ' of ' + THINGS.length + ' found' : ''; return n; }
function think(lines, i = 0) { thinkEl.textContent = lines[i]; thinkEl.classList.add('on'); setTimeout(() => { thinkEl.classList.remove('on'); if (i + 1 < lines.length) setTimeout(() => think(lines, i + 1), 1300); }, 4200 + lines[i].length * 45); }
function startDawn() { if (dawn) return; dawn = true; dawnAt = performance.now() + 2500; stormOff = true; dawnG.visible = true; setTimeout(() => document.body.classList.add('dawn'), 7000); setTimeout(() => think(['The storm has blown itself out.', 'Time to go.']), 5000); }
function headOut() { if (reading || moving) return; lightFire(); seen.add('out'); cap.classList.remove('on'); glowEl.classList.remove('on'); open(ITEMS.find(i => i.id === 'out')); }
document.getElementById('getbtn').addEventListener('click', headOut);
function use(it) { if (reading) return; setHover(null); seen.add(it.id); tally();
  if (it.id === 'cult') return touchCult();
  if (it.id === 'bed') { SND.asleep = true; document.getElementById('fade').classList.add('on'); setTimeout(() => { open(it); document.getElementById('fade').classList.remove('on'); }, 1400); return; }
  open(it); }
function open(it) { reading = it; sfx(['diary', 'spell', 'alm', 'tool'].includes(it.view) ? 'book' : it.view === 'map' || it.view === 'sword' || it.view === 'warm' ? 'paper' : '', 0.5); $$('.view').forEach(v => v.hidden = v.id !== 'v-' + it.view); page.hidden = false; document.body.classList.add('reading');
  v3.copy(it.center).project(camera); const r = page.getBoundingClientRect(); leaf.style.transition = 'none'; leaf.classList.add('small'); 
  leaf.style.transformOrigin = `${(v3.x * 0.5 + 0.5) * w - (r.width - leaf.offsetWidth) / 2 - 14}px ${(-v3.y * 0.5 + 0.5) * h - leaf.offsetTop}px`;
  void leaf.offsetWidth; leaf.style.transition = ''; leaf.classList.remove('small');
  $('#back').textContent = it.view === 'dream' ? 'Wake up' : it.view === 'out' ? (mode === 'out' ? 'Not yet' : 'Stay in the tent') : 'Put it back'; $('#back').focus();
  if (it.view === 'diary') showSpread(sp); if (it.view === 'tool') showEng(0); if (it.view === 'alm') showAlm(0); if (it.view === 'spell') { showSpell(0); $('#sout').textContent = "Magic in Vatra runs on Iron's Spellbooks."; }
  const kid = [...leaf.querySelectorAll('.view:not([hidden]) > *')][0]; leaf.style.setProperty('--cw', kid && kid.offsetWidth ? kid.offsetWidth + 'px' : '100%'); }
function close() { if (!reading) return; SND.asleep = false; sfx(['diary', 'spell', 'alm', 'tool'].includes(reading.view) ? 'putdown' : reading.view === 'map' || reading.view === 'sword' || reading.view === 'warm' ? 'paper' : '', 0.4); if (!dawn && tally() >= Math.ceil(THINGS.length * 0.75)) startDawn(); if (window.mapHush) mapHush(); leaf.classList.add('small'); document.body.classList.remove('reading'); stopParry(); const was = reading; reading = null; setTimeout(() => { if (!reading) page.hidden = true; }, 420); void was; }
$('#back').addEventListener('click', close); page.addEventListener('click', e => { if (e.target === page) close(); });
addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (reading && reading.id === 'sword' && !e.repeat) { const a = { j: 'strike', k: 'guard', l: 'roll' }[e.key.toLowerCase()]; if (a) { e.preventDefault(); duelAct(a); } } });

/* paper grain for the pages */
{ const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { g.fillStyle = `rgba(90,60,20,${Math.random() * 0.07})`; g.fillRect(x, y, 1, 1); } document.documentElement.style.setProperty('--grain', `url(${c.toDataURL()})`); }

/* the open book itself, drawn pixel by pixel: leather cover, page stack, gutter, a ribbon */
function bookImg(cov, covDark, covLight, ribbon, leftCover, rightCover) { const BW = 220, BH = 140, c = document.createElement('canvas'); c.width = BW; c.height = BH; const g = c.getContext('2d'), P = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  P(2, 1, BW - 4, BH - 2, covDark); P(1, 2, BW - 2, BH - 4, covDark); P(3, 2, BW - 6, BH - 4, cov); P(2, 3, BW - 4, BH - 6, cov); P(4, 3, BW - 8, 1, covLight); P(3, 4, 1, BH - 9, covLight);
  P(BW / 2 - 3, 1, 6, BH - 2, covDark); P(BW / 2 - 2, 2, 4, BH - 4, cov);
  if (leftCover) { for (let y = 6; y < BH - 6; y++) for (let x = 7; x < BW / 2 - 3; x++) { const d = (Math.abs((x % 12) - 6) + Math.abs((y % 12) - 6)); P(x, y, 1, 1, d === 6 ? covLight : d < 2 ? covDark : cov); } P(9, 8, BW / 2 - 14, 1, '#c9a04a'); P(9, BH - 9, BW / 2 - 14, 1, '#c9a04a'); P(9, 8, 1, BH - 16, '#c9a04a'); P(BW / 2 - 6, 8, 1, BH - 16, '#c9a04a'); }
  if (rightCover) { for (let y = 6; y < BH - 6; y++) for (let x = BW / 2 + 3; x < BW - 7; x++) { const d = (Math.abs((x % 12) - 6) + Math.abs((y % 12) - 6)); P(x, y, 1, 1, d === 6 ? covLight : d < 2 ? covDark : cov); } P(BW / 2 + 5, 8, BW / 2 - 14, 1, '#c9a04a'); P(BW / 2 + 5, BH - 9, BW / 2 - 14, 1, '#c9a04a'); P(BW / 2 + 5, 8, 1, BH - 16, '#c9a04a'); P(BW - 10, 8, 1, BH - 16, '#c9a04a'); }
  for (const side of leftCover ? [1] : rightCover ? [0] : [0, 1]) { const x0 = side ? BW / 2 + 1 : 7, pw = BW / 2 - 8;
    for (let k = 3; k >= 0; k--) { const col = k % 2 ? '#cdbf9c' : '#efe5c8', ox = side ? k : -k; P(x0 + ox, 6 + k, pw, BH - 14, col); }
    for (let x = 0; x < pw; x++) { const u = side ? x / pw : 1 - x / pw, dip = Math.round(2.2 * Math.pow(1 - u, 4)), sh = u < 0.012 ? '#b9a67c' : u < 0.03 ? '#d2c39c' : u < 0.055 ? '#e2d5b2' : u < 0.09 ? '#ecdfc0' : u < 0.14 ? '#f1e7cb' : '#f5ecd3'; P(x0 + x, 6 + dip, 1, BH - 18, sh); }
    for (let i = 0; i < 260; i++) { const x = x0 + 3 + Math.random() * (pw - 6) | 0, y = 9 + Math.random() * (BH - 24) | 0; P(x, y, 1, 1, 'rgba(120,90,40,.10)'); }
    const cx = side ? x0 + pw - 1 : x0; for (let k = 0; k < 6; k++) P(side ? cx - k : cx + k, BH - 13 - (5 - k), 1, 1, '#b9a67c'); for (let k = 0; k < 5; k++) for (let j = 0; j <= k; j++) P(side ? cx - j : cx + j, BH - 12 - (4 - k), 1, 1, '#d6c8a2'); }
  P(BW / 2 - 1, 5, 2, BH - 15, '#8f7a52'); P(BW / 2 + 2, 4, 3, BH - 4, ribbon); P(BW / 2 + 2, 4, 1, BH - 4, 'rgba(0,0,0,.25)'); P(BW / 2 + 3, BH - 2, 1, 2, cov);
  return `url(${c.toDataURL()})`; }
document.documentElement.style.setProperty('--bookimg', bookImg('#7a4a2a', '#3a2010', '#9a6238', '#a8322a'));
document.documentElement.style.setProperty('--bookimg5', bookImg('#3f6b34', '#1c3418', '#5a8a48', '#d9a93a'));
document.documentElement.style.setProperty('--bookimg6', bookImg('#4a4038', '#221c18', '#6a5a4c', '#b8763a'));
document.documentElement.style.setProperty('--bookimg7', bookImg('#4a4038', '#221c18', '#6a5a4c', '#b8763a', true));
document.documentElement.style.setProperty('--bookimg2', bookImg('#2a3268', '#12173a', '#3c4686', '#c9a04a'));
document.documentElement.style.setProperty('--bookimg3', bookImg('#2a3268', '#12173a', '#3c4686', '#c9a04a', true));
document.documentElement.style.setProperty('--bookimg4', bookImg('#2a3268', '#12173a', '#3c4686', '#c9a04a', false, true));
/* what is left of the pages someone tore out: ragged stubs, and the marks that were too close to the spine to go with them */
{ const c = document.createElement('canvas'); c.width = 44; c.height = 130; const g = c.getContext('2d'), P = (x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); }; let q = 4242; const rr = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  const edges = [[30, '#d9cba4', '#efe4c4'], [22, '#e6dab6', '#f8f0d8'], [15, '#f1e7cb', '#fffaea']].map(([base, col, fib]) => { const e = []; let x = base; for (let y = 0; y < 130; y++) { x += (rr() < 0.5 ? -1 : 1) * (rr() < 0.75 ? 1 : 0); if (rr() < 0.06) x += (rr() < 0.5 ? -1 : 1) * (2 + (rr() * 4 | 0)); x = clamp(x, base - 7, base + 9); e.push(Math.round(x + Math.sin(y * 0.11 + base) * 3)); } return { e, col, fib }; });
  const GL = ['..###....#.....#.#...#...#..#.#...#.....#....###.', '.#...#..###...#####..#...#...#...#####...#...#.#.', '#.#.#.#.#.#....#.#...#####..#.#....#....###..#...', '.#...#...#....#####....#...#...#...#...#.#.#..###', '..###...#.#...#.#.#...###...###...###.....#......'];
  edges.forEach((L, li) => { for (let y = 0; y < 130; y++) { for (let x = 0; x <= L.e[y]; x++) P(x, y, x > L.e[y] - 2 ? L.fib : (rr() < 0.06 ? '#cdbf9c' : L.col)); P(L.e[y] + 1, y, 'rgba(8,10,30,.45)'); if (rr() < 0.25) P(L.e[y] + 2, y, 'rgba(8,10,30,.2)'); if (rr() < 0.12) P(L.e[y] + 1, y, L.fib); }
    for (let k = 0; k < 7; k++) { const gy = 6 + k * 17 + li * 5, gi = (k + li * 2) % 7, ox = L.e[gy + 2] - 6 - (li === 2 ? 0 : 3); GL.forEach((row, ry) => { for (let cx = 0; cx < 7; cx++) if (row[gi * 7 + cx] === '#' && ox + cx <= L.e[gy + ry] - 1 && ox + cx > (li < 2 ? edges[li + 1].e[gy + ry] + 1 : 2)) { P(ox + cx, gy + ry, li === 2 ? '#141a2c' : '#3a4258'); if (li === 2 && rr() < 0.5) P(ox + cx + (rr() < 0.5 ? 1 : -1), gy + ry + 1, 'rgba(63,160,150,.35)'); } }); } });
  document.documentElement.style.setProperty('--rip', `url(${c.toDataURL()})`); }
const ICON = {}; { const BM = {
  fire: ['.....#.....', '....#o#....', '....#o#....', '...#oo#.#..', '..#ooo##o#.', '..#o+oooo#.', '.#oo++ooo#.', '.#o+++oo+#.', '.#o++++o+#.', '..#o+++o#..', '...#####...'],
  ice: ['.....#.....', '..#..#..#..', '...#.#.#...', '....#o#....', '.###o+o###.', '....#o#....', '...#.#.#...', '..#..#..#..', '.....#.....'],
  storm: ['......###..', '.....#o#...', '....#o#....', '...#oo####.', '..#ooooo#..', '.####oo#...', '....#o#....', '...#o#.....', '..#o#......', '..##.......'],
  holy: ['.....#.....', '.....#.....', '..#..o..#..', '...#ooo#...', '....o+o....', '##oo+++oo##', '....o+o....', '...#ooo#...', '..#..o..#..', '.....#.....', '.....#.....'],
  ender: ['...#####...', '..#ooooo#..', '.#oo+++oo#.', '.#o+###+o#.', '.#o+#+#+o#.', '.#o+###+o#.', '.#oo+++oo#.', '..#ooooo#..', '...#####...'],
  blood: ['.....#.....', '....#o#....', '....#o#....', '...#ooo#...', '..#ooooo#..', '.#oo+oooo#.', '.#o+ooooo#.', '.#o+ooooo#.', '..#ooooo#..', '...#####...'],
  evoke: ['..#######..', '.#o+ooooo#.', '#o+ooooooo#', '.#ooooooo#.', '..#ooooo#..', '...#ooo#...', '....#o#....', '.....#.....'],
  nature: ['......###..', '....##oo#..', '...#ooo+#..', '..#oo+oo#..', '..#o+ooo#..', '..#+ooo#...', '..#ooo#....', '...###.....', '..#........', '.#.#.......', '#...#......'] },
  COL = { fire: '#d9541e', ice: '#8fd0f0', storm: '#f2d64a', holy: '#f0dc8a', ender: '#8a4fd0', blood: '#a3161a', evoke: '#3fae6a', nature: '#6f8f2e' };
  for (const k in BM) { const c = document.createElement('canvas'); c.width = c.height = 13; const g = c.getContext('2d'), rows = BM[k], oy = (13 - rows.length) >> 1; rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = ch === '#' ? '#232a55' : ch === 'o' ? COL[k] : '#fff6d0'; g.fillRect(x + 1, y + oy, 1, 1); })); ICON[k] = c.toDataURL(); } }
const SCHOOLS = [['Fire', '#d9541e'], ['Ice', '#8fd0f0'], ['Lightning', '#f2d64a'], ['Holy', '#f3e6b0'], ['Ender', '#8a4fd0'], ['Blood', '#a3161a'], ['Evocation', '#3fae6a'], ['Nature', '#6f8f2e'], ['Eldritch', '#2e3a4a']];
{ const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), P = (x, y, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), 1, 1); };
  for (let a = 0; a < 720; a++) { const t = a / 720 * 6.2832; P(32 + Math.cos(t) * 26, 32 + Math.sin(t) * 26, '#232a55'); if (a % 2) P(32 + Math.cos(t) * 23, 32 + Math.sin(t) * 23, '#7f8fd0'); }
  SCHOOLS.forEach((sc, i) => { const t = i / 9 * 6.2832 - 1.5708, cx = 32 + Math.cos(t) * 26, cy = 32 + Math.sin(t) * 26; for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const d = Math.abs(x) + Math.abs(y); if (d <= 3) P(cx + x, cy + y, d === 3 ? '#232a55' : sc[1]); }
    for (let k = 0; k < 20; k++) if (k % 2) P(32 + Math.cos(t) * (4 + k), 32 + Math.sin(t) * (4 + k), '#9aa6d8'); });
  ['....XX....', '...XooX...', '...XooX...', '..XoOOoX..', '..XoOOoX..', '.XoOWWOoX.', '.XoOWWOoX.', '.XoOWWOoX.', '..XoOOoX..', '...XXXX...'].forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') P(27 + x, 26 + y, ch === 'X' ? '#232a55' : ch === 'o' ? '#c9a04a' : ch === 'O' ? '#f0c95e' : '#fff3c0'); }));
  document.documentElement.style.setProperty('--illo', `url(${c.toDataURL()})`); }

/* turning a page: six stepped frames, the new spread arrives as the leaf crosses the gutter */
let flipping = false;
function pageTurn(view, dir, fn) { const book = $('#v-' + view + ' .book'); if (flipping) return; sfx('page', 0.55); if (innerWidth <= 760 || matchMedia('(prefers-reduced-motion: reduce)').matches) return fn();
  flipping = true; const leaf = document.createElement('div'), a = dir > 0 ? 'r' : 'l', b = dir > 0 ? 'l' : 'r', F = [[a, 0.82, 5], [a, 0.5, 11], [a, 0.16, 16], [b, 0.16, -16], [b, 0.5, -11], [b, 0.82, -5]]; book.appendChild(leaf); let i = 0;
  (function step() { if (i === 3) fn(); if (i >= F.length) { leaf.remove(); flipping = false; return; } const [side, k, sk] = F[i++]; leaf.className = 'flip ' + side; leaf.style.transform = `scaleX(${k}) skewY(${(side === 'r' ? -1 : 1) * Math.abs(sk) * 0.5}deg)`; setTimeout(step, 62); })(); }
/* diary */
const SPREADS = [
  [`<h2>Seventeenth day out of Ternopil</h2><p>The rails reach the foothills now. The surveyors call it progress. The women at the well have another word for it.</p><p>Camped above the valley. Storm coming off the peaks. The horse smelled it an hour before I did.</p>`,
   `<h2>Seen this month</h2><ul><li>One dragon. Far off, thank God.</li><li>Something very old, asleep under a hill. I did not wake it.</li><li>First frost, two weeks early. Half the valley lost its harvest.</li><li>A lamp-lit train crossing the pass at night as if it owned it.</li></ul>`],
  [`<h2>The man on the road</h2><p>He paid for bread with a coin two hundred years out of date, and asked me the way to his village.</p><p>I know that village. It is a lake.</p>`, `<p>He is the third this year.</p><p>Nobody in Ternopil wants to hear about it.</p><p>The wind has changed. I will finish this when</p>`],
  [`<h2>For my own memory</h2><p>The Polish Kingdom pays better. The Russian Empire asks fewer questions. Neither has told me why they want the maps.</p><p>A molfar in the hills laughed when I showed her the school's spellbook. Then she asked to borrow it.</p>`,
   `<div class="bill"><h3>VATRA</h3><p>A modpack for Minecraft 1.20.1</p><p>Souls-like combat</p><p>Spellcraft, and a school for it</p><p>Steam, rails and ships</p><p>Towns to raise, soldiers to hire</p><p>Dragons, old bosses, seasons, farming</p><p>Alone or with friends</p><p><a data-get href="https://boloto.studio" target="_blank" rel="noopener">Get Vatra</a></p></div>`]];
let sp = 0;
function showSpread(n) { sp = clamp(n, 0, SPREADS.length - 1); $('#dl').innerHTML = SPREADS[sp][0]; $('#dr').innerHTML = SPREADS[sp][1]; { const a = $('#dr [data-get]'); if (a) a.href = document.body.dataset.getUrl; } $('#dnum').textContent = (sp + 1) + ' / ' + SPREADS.length; $('#dprev').disabled = sp === 0; $('#dnext').disabled = sp === SPREADS.length - 1; fitPages(); }
$('#dprev').addEventListener('click', () => pageTurn('diary', -1, () => showSpread(sp - 1))); $('#dnext').addEventListener('click', () => pageTurn('diary', 1, () => showSpread(sp + 1)));

/* engineer's handbook: small pixel figures drawn in code */
function fig(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw((x, y, ww, hh, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), ww, hh); }); return `<img class="fig" alt="" width="${w}" height="${h}" src="${c.toDataURL()}">`; }
const INK = '#3a2a1c', RUST = '#a8532a', BRASS = '#c9a04a', WASH = '#9db3b8';
const ring = (P, cx, cy, r, col, n = 200) => { for (let a = 0; a < n; a++) { const t = a / n * 6.2832; P(cx + Math.cos(t) * r, cy + Math.sin(t) * r, 1, 1, col); } };
const FIG = {
  cog: fig(48, 48, P => { ring(P, 24, 24, 17, INK); ring(P, 24, 24, 16, BRASS); ring(P, 24, 24, 5, INK, 60); for (let i = 0; i < 12; i++) { const t = i / 12 * 6.2832; P(24 + Math.cos(t) * 20 - 1.5, 24 + Math.sin(t) * 20 - 1.5, 4, 4, INK); P(24 + Math.cos(t) * 20 - 0.5, 24 + Math.sin(t) * 20 - 0.5, 2, 2, BRASS); } for (let k = 6; k < 16; k++) for (let i = 0; i < 6; i++) { const t = i / 6 * 6.2832; P(24 + Math.cos(t) * k, 24 + Math.sin(t) * k, 1, 1, INK); } P(22, 22, 4, 4, RUST); }),
  wheel: fig(72, 40, P => { P(0, 33, 72, 1, INK); for (let x = 0; x < 72; x += 3) P(x, 35 + (x % 2), 2, 1, WASH); P(40, 6, 32, 2, INK); P(40, 8, 30, 1, WASH); for (let y = 9; y < 33; y += 2) P(40, y, 1, 1, WASH);
    ring(P, 26, 20, 14, INK); ring(P, 26, 20, 3, INK, 40); for (let i = 0; i < 8; i++) { const t = i / 8 * 6.2832; for (let k = 3; k < 14; k++) P(26 + Math.cos(t) * k, 20 + Math.sin(t) * k, 1, 1, RUST); P(26 + Math.cos(t) * 15 - 1, 20 + Math.sin(t) * 15 - 1, 3, 3, INK); } P(4, 19, 20, 2, INK); P(2, 16, 3, 8, BRASS); }),
  boiler: fig(72, 40, P => { P(0, 37, 72, 1, INK); P(20, 8, 22, 26, INK); P(21, 9, 20, 24, '#b8763a'); for (let y = 12; y < 32; y += 6) P(21, y, 20, 1, INK); for (let x = 24; x < 40; x += 5) for (let y = 10; y < 32; y += 6) P(x, y, 1, 1, INK); P(18, 34, 26, 3, INK); for (let x = 21; x < 41; x += 4) { P(x, 35, 2, 1, '#ff8a3a'); } P(28, 2, 6, 6, INK); for (const [x, y] of [[30, 0], [33, -1], [36, 1]]) P(x, y, 2, 1, WASH);
    P(42, 16, 12, 2, INK); P(54, 12, 8, 10, INK); P(55, 13, 6, 8, BRASS); ring(P, 58, 28, 6, INK, 60); P(57, 22, 2, 6, INK); P(2, 20, 18, 2, INK); P(2, 22, 1, 12, INK); P(4, 23, 14, 1, WASH); }),
  train: fig(72, 36, P => { P(0, 32, 72, 1, INK); for (let x = 1; x < 72; x += 5) P(x, 33, 3, 1, RUST); P(8, 14, 30, 12, INK); P(9, 15, 28, 10, '#4a4038'); P(38, 8, 16, 18, INK); P(39, 9, 14, 16, RUST); P(42, 11, 8, 6, WASH); P(12, 6, 5, 8, INK); P(11, 5, 7, 2, INK); for (const [x, y] of [[13, 2], [16, 0], [20, 1]]) P(x, y, 3, 2, WASH); P(22, 10, 5, 4, BRASS); P(4, 22, 5, 4, INK); P(2, 26, 6, 3, INK);
    for (const cx of [15, 28, 46]) { ring(P, cx, 27, 5, INK, 60); P(cx - 1, 26, 2, 2, BRASS); } P(15, 27, 14, 1, BRASS); P(56, 20, 4, 2, INK); P(60, 12, 12, 14, INK); P(61, 13, 10, 12, '#6b4526'); ring(P, 66, 28, 4, INK, 50); }),
  ship: fig(72, 44, P => { for (let x = 0; x < 72; x += 4) P(x, 37 + (x % 8 ? 0 : 1), 3, 1, WASH); for (let y = 0; y < 8; y++) { P(10 + y, 28 + y, 50 - y * 2 + (y < 3 ? 6 : 0), 1, y % 3 === 2 ? INK : '#6b4526'); } P(8, 27, 58, 1, INK); P(50, 20, 12, 7, INK); P(51, 21, 10, 6, '#8a5a34'); P(54, 22, 4, 2, WASH);
    P(30, 2, 2, 25, INK); for (let y = 0; y < 16; y++) P(33, 5 + y, 3 + Math.round(Math.sin(y / 15 * 3.14) * 9), 1, y % 5 === 4 ? '#c9b890' : '#efe3c4'); P(32, 4, 14, 1, INK); P(32, 21, 14, 1, INK); P(16, 8, 2, 19, INK); for (let y = 0; y < 11; y++) P(19, 10 + y, 2 + Math.round(Math.sin(y / 10 * 3.14) * 6), 1, y % 4 === 3 ? '#c9b890' : '#efe3c4'); P(18, 9, 10, 1, INK); P(18, 21, 10, 1, INK); P(40, 31, 6, 3, '#221c18'); P(58, 33, 3, 4, INK); }),
};
const ENG = [
  ['', `<div class="tp">${FIG.cog.replace('class="fig"', 'class="fig" style="width:34%;margin-top:4%"')}<h1>The Engineer's Pocket Companion</h1><p class="sub">Motion, steam, rail and hull</p><p class="imp">Carpathian Railway Company<br>Ternopil works</p></div>`],
  [`<h2>Everything turns</h2><p>There is no wire and no spark in this book. Work travels as rotation: along shafts, through cogwheels, over belts.</p><p>A large cog driving a small one doubles the speed. The other way round halves it. Mesh two and the second turns backwards.</p><label for="crank">Turn the crank</label><input type="range" id="crank" min="0" max="100" value="30"><canvas id="gears" width="260" height="110"></canvas>`,
   `<h2>Speed and stress</h2><p>Two numbers decide whether a machine runs.</p><p><b>Speed</b> is how fast the line turns. Faster shafts make faster machines.</p><p><b>Stress</b> is what the work costs. Every machine on a line adds its load, and it adds more the faster it runs. Every source adds capacity.</p><p>Ask for more than the line can give and the whole line stops. Not slows. Stops.</p><p><i>Wear the goggles. They show what a line gives and what it takes.</i></p>`],
  [`<h2>Where motion comes from</h2>${FIG.wheel}<p><b>A hand crank.</b> Honest, and tiring.</p><p><b>A water wheel.</b> Slow and steady, wherever water runs past it.</p><p><b>A windmill.</b> A bearing and at least eight sails. More sail, more capacity.</p>`,
   `<h2>Steam</h2>${FIG.boiler}<p>A boiler is a tank kept fed with water and kept hot from below. Bolt engines to its side and they turn for as long as both hold.</p><p>Nothing else in this book is as strong. A big boiler well fired will run a whole works.</p><p><i>It wants water without pause. Plan the pump before the fire.</i></p>`],
  [`<h2>What it does</h2><p>Put a shaft into a machine and it works.</p><ul class="crops"><li>Millstones and crushing wheels grind</li><li>Presses stamp plate</li><li>Mixers stir, over heat if needed</li><li>Saws cut timber and stone</li><li>Fans blow, wash, smoke and smelt</li><li>Belts and funnels carry between them</li><li>Mechanical arms sort</li><li>and more...</li></ul><p><i>Chain them and nobody has to stand there.</i></p>`,
   `<h2>Things that move</h2><p>Glue blocks together and a machine can carry them as one piece.</p><p>A bearing turns them. A piston pushes them. A pulley lowers them down a shaft. A cart takes them along a rail.</p><p>Mount drills on the front and you have a tunnel borer. Mount harvesters and you have a reaper. Mount a door and you have a gate that opens itself.</p>`],
  [`<h2>Rail</h2>${FIG.train}<p>Lay track. It bends, climbs, and crosses a valley on its own trestles.</p><p>Build the engine and carriages out of blocks on the rails, however you like them. A station makes them a train.</p>`,
   `<h2>Running a line</h2><p>Drive it yourself from the controls.</p><p>Or seat a driver, hand him a schedule, and let him run the route without you: wait here until loaded, go there, come back.</p><p>Signals divide the track into blocks. One train to a block. This is the whole secret of not having two trains in one place.</p><p><i>Freight, passengers and whole machines can ride.</i></p>`],
  [`<h2>Ships off the slip</h2><p>A wooden sailing ship can be made ready in one piece. Set it on the water, raise the sails, go.</p><p>There are four kinds. All of them carry cargo and can mount cannon.</p><p><i>Nothing to design. Nothing to blame but the wind.</i></p>`,
   `<h2>The four hulls</h2><p><b>Cog.</b> A sturdy trader with plenty of room below.</p><p><b>Brigg.</b> The largest, toughest and fastest, and it holds the most.</p><p><b>Galley.</b> Lighter, with less in the hold.</p><p><b>Drakkar.</b> A light longship of the northern kind.</p><p><i>Lower the sails before the pier, not at it.</i></p>`],
  [`<h2>Build your own</h2>${FIG.ship}<p>Or draw nothing and ask nobody. Build the ship yourself, block by block, in any shape you like. Some thirty-two thousand blocks is the limit, which is a great deal of ship.</p><p>Set a helm on it. From that moment the whole build is a vessel: it moves, and you can walk its deck while it does.</p><p>Tired of the sea, turn it back into a building.</p>`,
   `<h2>What a ship needs</h2><ul class="crops"><li><b>Helm.</b> Makes the build a ship, and steers it</li><li><b>Floaters.</b> Help it stay afloat</li><li><b>Ballast.</b> Adds weight</li><li><b>Anchor.</b> Holds it where you left it</li></ul><p>That is the whole list. The rest is timber and nerve.</p><p><i>For those who think a ship's cannon small, there are far larger guns, built from parts.</i></p>`]];
let ep = 0;
function showEng(n) { ep = clamp(n, 0, ENG.length - 1); $('#el').innerHTML = ENG[ep][0]; $('#er').innerHTML = ENG[ep][1]; $('#ebook').classList.toggle('cover', ep === 0); $('#enum').textContent = ep ? ep + ' / ' + (ENG.length - 1) : ''; $('#eprev').disabled = ep === 0; $('#enext').disabled = ep === ENG.length - 1; $('#enext').textContent = ep === 0 ? 'Open it' : 'Turn the page'; fitPages(); if (ep === 1) gearLoop(); }
$('#eprev').addEventListener('click', () => pageTurn('tool', -1, () => showEng(ep - 1))); $('#enext').addEventListener('click', () => pageTurn('tool', 1, () => showEng(ep + 1)));
/* almanac */
const crops = a => '<ul class="crops">' + a.map(x => '<li>' + x + '</li>').join('') + '</ul>';
const ALM = [
  [`<div class="tp" style="justify-content:center"><h1>The Carpathian Farmer's Almanac</h1><p><i>What to sow, and when to leave the field alone</i></p><p>Printed in Ternopil</p></div>`,
   `<div class="lg"><h2>The year turns</h2><p>Four seasons, each with an early, a middle and a late part. The grass changes colour before the calendar admits it.</p><p>Every crop has its seasons. Sown in the wrong one, it sits in the ground and sulks.</p><p>Watch the leaves. They know before you do.</p></div>`],
  [`<div class="lg"><h2>Spring</h2><p>Thaw, mud, and the first green. Rain most days.</p><p>Fertile now:</p>` + crops(['Potatoes', 'Carrots', 'Sweet berries', 'and more...']) + `<p><i>Do not trust a warm week in early spring.</i></p></div>`,
   `<div class="lg"><h2>Summer</h2><p>Long days, dry roads, thunder in the afternoons.</p><p>Fertile now:</p>` + crops(['Wheat', 'Melons', 'Sugar cane', 'and more...']) + `<p><i>Work early. Drink often. The noon sun is not your friend.</i></p></div>`],
  [`<div class="lg"><h2>Autumn</h2><p>The forest goes to copper and the mornings bite.</p><p>Fertile now:</p>` + crops(['Pumpkins', 'Beetroot', 'Wheat, if you were late', 'Mushrooms', 'and more...']) + `<p><i>Fill the cellar. Then fill it again.</i></p></div>`,
   `<div class="lg"><h2>Winter</h2><p>Snow lies where rain would fall. Water freezes. Nothing grows in open ground.</p><p>Fertile now:</p>` + crops(['Whatever you put under glass']) + `<p><i>A roof of glass keeps a bed growing all year. Build one before the first frost, not after.</i></p></div>`]];
let ap = 0;
function showAlm(n) { ap = clamp(n, 0, ALM.length - 1); $('#al').innerHTML = ALM[ap][0]; $('#ar').innerHTML = ALM[ap][1]; $('#anum').textContent = (ap + 1) + ' / ' + ALM.length; $('#aprev').disabled = ap === 0; $('#anext').disabled = ap === ALM.length - 1; fitPages(); }
$('#aprev').addEventListener('click', () => pageTurn('alm', -1, () => showAlm(ap - 1))); $('#anext').addEventListener('click', () => pageTurn('alm', 1, () => showAlm(ap + 1)));
/* thermometer */
{ const g = $('#thermo').getContext('2d'), P = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  P(4, 0, 22, 100, '#6b4526'); P(5, 1, 20, 98, '#8a5a34'); P(4, 0, 22, 3, '#c9a04a'); P(4, 97, 22, 3, '#c9a04a');
  P(13, 8, 4, 76, '#e6ecec'); P(12, 82, 6, 8, '#b02018'); P(11, 84, 8, 4, '#b02018');
  for (let i = 0; i <= 8; i++) { const y = 12 + i * 8; P(19, y, i % 2 ? 3 : 5, 1, '#2a1a0e'); if (i === 4) P(6, y, 5, 1, '#2a1a0e'); }
  P(14, 52, 2, 32, '#d0281c'); P(14, 52, 2, 1, '#ff6a50'); }

/* map: a wide country that runs off every edge of the paper */
{ const c = $('#mapc'), g = c.getContext('2d'), MW = 240, MH = 140; let s2 = 77; const r = () => { s2 = (s2 * 16807) % 2147483647; return s2 / 2147483647; };
  const nz = (x, y) => Math.sin(x * 0.13 + 2) * Math.sin(y * 0.17 + 1) + 0.5 * Math.sin(x * 0.31 + y * 0.23);
  const px = (x, y, col) => { g.fillStyle = col; g.fillRect(x | 0, y | 0, 1, 1); };
  const land = (x, y) => { const coast = 128 - (x - 120) * 0.75 + Math.sin(x * 0.11) * 5 + Math.sin(x * 0.37) * 2.5, isl = Math.hypot((x - 183) / 15, (y - 117) / 8.5) + Math.sin(x * 0.5 + y * 0.3) * 0.12; return y < coast || isl < 1; };
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { if (land(x, y)) px(x, y, r() < 0.08 ? '#d3c08c' : '#e0cf9c'); else px(x, y, (x + y * 2) % 9 === 0 ? '#8aa7b8' : '#7896a8'); }
  for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) if (land(x, y) && (!land(x + 1, y) || !land(x - 1, y) || !land(x, y + 1) || !land(x, y - 1))) px(x, y, '#5e4a2e');
  const mtn = (x, y) => { for (let k = 0; k < 5; k++) for (let i = -k; i <= k; i++) px(x + i, y + k, k < 2 ? '#f4f0e4' : (i < 0 ? '#8a7a5e' : '#6a5a44')); };
  for (let i = 0; i < 26; i++) { const t = i / 25, x = 22 + t * 150 + (r() - 0.5) * 8, y = 118 - t * 62 - Math.sin(t * 3.1) * 16 + (r() - 0.5) * 9; if (land(x, y + 6)) mtn(x, y); }
  for (let i = 0; i < 260; i++) { const x = r() * MW, y = r() * MH; if (land(x, y) && land(x + 2, y + 2) && nz(x, y) > 0.25) { px(x, y, '#46664a'); px(x, y + 1, '#2f4a34'); } }
  let rx = 96, ry = 78; for (let i = 0; i < 70 && land(rx, ry); i++) { px(rx, ry, '#5f86a0'); rx += 1; ry += r() < 0.62 ? 1 : 0; }
  for (let x = 0; x < 240; x++) { const y = 62 + Math.sin(x * 0.03) * 10 - (x > 113 ? (x - 113) * 0.12 : 0); if (x % 5 < 3) px(x, y, '#2a2018'); if (x % 5 === 1) { px(x, y - 1, '#2a2018'); px(x, y + 1, '#2a2018'); } }
  for (let y = 0; y < 132; y += 3) { px(62 + Math.sin(y * 0.07) * 9, y, '#a3161a'); px(172 + Math.sin(y * 0.05 + 2) * 10, y, '#22252e'); }
  const pins = $$('.pin, .rg'), note = $('#mapnote'), box = note.firstElementChild; let timer = 0;
  const hush = () => { clearTimeout(timer); note.style.height = '0px'; box.querySelectorAll('p').forEach(q => q.classList.remove('in')); pins.forEach(q => q.setAttribute('aria-pressed', false)); timer = setTimeout(() => { box.textContent = ''; }, 650); };
  const say = (lines, i) => { const q = document.createElement('p'); q.textContent = lines[i]; box.appendChild(q); note.style.height = box.offsetHeight + 'px'; void q.offsetWidth; q.classList.add('in');
    timer = setTimeout(() => i + 1 < lines.length ? say(lines, i + 1) : hush(), (i + 1 < lines.length ? 2200 : 4200) + lines[i].length * 55); };
  pins.forEach(p => p.addEventListener('click', () => { clearTimeout(timer); const was = p.getAttribute('aria-pressed') === 'true'; pins.forEach(q => q.setAttribute('aria-pressed', q === p)); if (was) return hush(); box.textContent = ''; say(p.dataset.n.split('|'), 0); }));
  window.mapHush = hush; }

/* the note's advice, to try */
const DU = { on: false, raf: 0, last: 0, me: { st: 'idle', t: 0, hp: 3, sta: 5 }, un: { st: 'idle', t: 0, dur: 1.2, hp: 3, heavy: false, ext: 0 }, shake: 0 };
const dg = $('#duel').getContext('2d'), DINK = '#2e2218', DRED = '#a8322a';
const dsay = m => { $('#pout').textContent = m; };
function dline(x0, y0, x1, y1, col) { x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1); const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy; dg.fillStyle = col;
  for (let n = 0; n < 200; n++) { dg.fillRect(x0, y0, 1, 1); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } } }
function dfig(x, dir, o) { const col = o.red ? DRED : DINK, G = 78; if (o.ball) { dg.fillStyle = col; for (let a = 0; a < 40; a++) { const t = a / 40 * 6.2832; dg.fillRect(Math.round(x + Math.cos(t) * 6), Math.round(G - 7 + Math.sin(t) * 6), 1, 1); } dline(x - 3, G - 7, x + 3, G - 7, col); return; }
  const hx = x, hy = G - 20 + (o.crouch || 0), nx = hx + dir * (o.lean || 0), ny = hy - 17; dline(hx, hy, hx - dir * 5, G, col); dline(hx, hy, hx + dir * 6, G, col); dline(hx, hy, nx, ny, col); dline(hx + 1, hy, nx + 1, ny, col);
  const cx = nx + dir * (o.lean || 0) * 0.25, cy = ny - 5; dg.fillStyle = col; dg.fillRect(Math.round(cx) - 3, Math.round(cy) - 3, 6, 6); dg.fillStyle = '#eadfbe'; dg.fillRect(Math.round(cx) - 2, Math.round(cy) - 2, 4, 4);
  const ax = nx + dir * Math.cos(o.arm) * 9, ay = ny + 3 - Math.sin(o.arm) * 9; dline(nx, ny + 3, ax, ay, col); const sx = ax + dir * Math.cos(o.sw) * 17, sy = ay - Math.sin(o.sw) * 17; dline(ax, ay, sx, sy, o.red ? DRED : '#6b4526'); dline(ax, ay + 1, sx, sy + 1, o.red ? DRED : '#6b4526'); }
function duelDraw() { const m = DU.me, u = DU.un, W = 160, H = 92; dg.fillStyle = '#eadfbe'; dg.fillRect(0, 0, W, H); dg.fillStyle = 'rgba(90,60,20,.10)'; for (let i = 0; i < 90; i++) dg.fillRect((i * 53) % W, (i * 29) % H, 1, 1);
  const sh = DU.shake > 0 ? Math.round(Math.sin(DU.shake * 90) * 1.5) : 0; dg.save(); dg.translate(sh, 0);
  for (let x = 14; x < 146; x += 2) { dg.fillStyle = DINK; dg.fillRect(x, 79 + ((x * 7) % 5 === 0 ? 1 : 0), 1, 1); }
  let mo = { lean: 2, arm: 0.3, sw: 0.9 }, mx = 58; const mt = m.t;
  if (m.st === 'strike') { const k = Math.sin(Math.PI * Math.min(1, mt / 0.32)); mx += 9 * k; mo = { lean: 2 + 5 * k, arm: 0.3 - 0.3 * k, sw: 0.9 - 0.85 * k }; }
  else if (m.st === 'guard') mo = { lean: 0, arm: 0.25, sw: 1.5, crouch: 1 };
  else if (m.st === 'roll') { mx += 15 * Math.sin(Math.PI * Math.min(1, mt / 0.5)); mo = { ball: true }; }
  else if (m.st === 'hurt') { mx -= 4; mo = { lean: -5, arm: 1.0, sw: 1.9, red: true }; }
  else if (m.st === 'down') { mo = { lean: -9, arm: 1.6, sw: 2.6, crouch: 6, red: true }; mx -= 5; }
  let uo = { lean: 2, arm: 0.3, sw: 0.8 + Math.sin(u.t * 3) * 0.05 }, ux = 104; const p = Math.min(1, u.t / u.dur);
  if (u.st === 'wind') { if (u.heavy) { uo = { lean: -1 - 4 * p, arm: 0.3 + 1.2 * p, sw: 0.8 + 1.5 * p }; ux += 2 * p + (p > 0.6 ? Math.sin(u.t * 60) * 0.6 : 0); } else { uo = { lean: -2 * p, arm: 0.3 - 0.6 * p, sw: 0.8 - 0.6 * p }; ux += 4 * p; } }
  else if (u.st === 'hit' || u.st === 'rec') { const k = u.st === 'hit' ? p : 1, r = u.st === 'rec' ? p : 0; ux -= 12 * k - 3 * r; uo = { lean: 3 + 4 * k, arm: 0.1 - 0.3 * r, sw: (u.heavy ? -0.5 : 0.05) - 0.4 * r }; }
  else if (u.st === 'parry') uo = { lean: 0, arm: 0.25, sw: 1.5 };
  else if (u.st === 'stag') { ux += 4; uo = { lean: -6, arm: 1.0, sw: 1.9, red: true }; }
  else if (u.st === 'down') { ux += 5; uo = { lean: -9, arm: 1.6, sw: 2.6, crouch: 6, red: true }; }
  dfig(mx, 1, mo); dfig(ux, -1, uo); dg.restore();
  for (let i = 0; i < 3; i++) { dg.fillStyle = DINK; dg.fillRect(6 + i * 8, 6, 6, 6); dg.fillRect(W - 12 - i * 8, 6, 6, 6); dg.fillStyle = i < m.hp ? DRED : '#eadfbe'; dg.fillRect(7 + i * 8, 7, 4, 4); dg.fillStyle = i < u.hp ? DRED : '#eadfbe'; dg.fillRect(W - 11 - i * 8, 7, 4, 4); }
  for (let i = 0; i < 5; i++) { dg.fillStyle = DINK; dg.fillRect(6 + i * 5, 15, 4, 3); dg.fillStyle = i < Math.floor(m.sta + 0.001) ? '#4a7a4a' : '#eadfbe'; dg.fillRect(7 + i * 5, 16, 2, 1); } }
function duelStep(dt) { const m = DU.me, u = DU.un; if (!DU.on) return; m.t += dt; u.t += dt; DU.shake = Math.max(0, DU.shake - dt);
  if (m.st === 'idle') m.sta = Math.min(5, m.sta + dt * 1.15);
  if (m.st === 'strike' && !m.done && m.t >= 0.13) { m.done = true; if (u.st === 'rec') { u.hp--; u.st = u.hp ? 'stag' : 'down'; u.t = 0; u.dur = 0.55; DU.shake = 0.18; sfx('thud', 0.6); dsay(u.hp ? ['A touch.', 'Another.'][2 - u.hp] || 'A touch.' : 'Three touches. Uncle would nod, once.'); if (!u.hp) return duelEnd(); } else if (u.st === 'idle') { u.st = 'parry'; u.t = 0; u.dur = 0.3; sfx('clack', 0.55); dsay('He turns it aside. Wait for him to commit.'); } }
  const md = { strike: 0.32, guard: 0.55, roll: 0.5, hurt: 0.5 }[m.st]; if (md && m.t >= md) { m.st = 'idle'; m.t = 0; }
  if (u.t >= u.dur) { if (u.st === 'idle' || u.st === 'parry' || u.st === 'stag') { if (u.st === 'idle') { u.st = 'wind'; u.heavy = Math.random() < 0.45; u.dur = u.heavy ? 0.9 : 0.45; } else { u.st = 'idle'; u.dur = 0.5 + Math.random() * 0.8; } u.t = 0; }
    else if (u.st === 'wind') { u.st = 'hit'; u.t = 0; u.dur = 0.12; u.ext = 0; sfx('whoosh', u.heavy ? 0.5 : 0.35);
      if (m.st === 'roll' && m.t < 0.4) { u.ext = 0.45; dsay('Through. Now.'); }
      else if (m.st === 'guard' && !u.heavy) { m.sta = Math.max(0, m.sta - 1); sfx('clack', 0.6); dsay('Blocked.'); }
      else { m.hp--; DU.shake = 0.22; sfx('thud', 0.7); dsay(m.st === 'guard' ? 'Guard broken. The slow ones hit hardest.' : m.st === 'strike' ? 'Greedy.' : m.st === 'roll' ? 'Rolled too early.' : m.sta < 1 ? 'A tired man blocks with his face.' : 'Watch the shoulders, never the steel.'); m.st = m.hp ? 'hurt' : 'down'; m.t = 0; if (!m.hp) { dsay('Read the note again.'); return duelEnd(); } } }
    else if (u.st === 'hit') { u.st = 'rec'; u.t = 0; u.dur = (u.heavy ? 0.95 : 0.5) + u.ext; }
    else if (u.st === 'rec') { u.st = 'idle'; u.t = 0; u.dur = 0.7 + Math.random() * 0.9; } } }
function duelAct(a) { const m = DU.me; if (!DU.on || m.st !== 'idle') return; const cost = { strike: 2, guard: 1, roll: 2 }[a]; if (m.sta < cost) return dsay('Nothing left in the legs. Breathe.'); if (a !== 'guard') sfx('whoosh', a === 'roll' ? 0.25 : 0.45); m.sta -= cost; m.st = a; m.t = 0; m.done = false; }
function duelEnd() { DU.on = false; $('#dstart').hidden = false; $('#dstart').textContent = 'Again'; duelDraw(); }
function duelLoop(now) { if (!DU.on || !reading || reading.id !== 'sword') return; const dt = Math.min(0.05, (now - DU.last) / 1000); DU.last = now; duelStep(dt); duelDraw(); if (DU.on) DU.raf = requestAnimationFrame(duelLoop); }
function duelStart() { Object.assign(DU.me, { st: 'idle', t: 0, hp: 3, sta: 5 }); Object.assign(DU.un, { st: 'idle', t: 0, dur: 1.4, hp: 3 }); DU.on = true; DU.last = performance.now(); $('#dstart').hidden = true; dsay('Watch how he stands before he swings.'); cancelAnimationFrame(DU.raf); DU.raf = requestAnimationFrame(duelLoop); }
function stopParry() { DU.on = false; cancelAnimationFrame(DU.raf); Object.assign(DU.me, { st: 'idle', t: 0, hp: 3, sta: 5 }); Object.assign(DU.un, { st: 'idle', t: 0, hp: 3 }); $('#dstart').hidden = false; $('#dstart').textContent = 'Pick up the stick'; duelDraw(); }
$('#dstart').addEventListener('click', duelStart); $$('.dbtns .pb').forEach(b => b.addEventListener('click', () => duelAct(b.dataset.act))); duelDraw(); window.DUEL = { D: DU, step: duelStep, draw: duelDraw, act: duelAct, start: duelStart };

/* gears on the survey sheet */
let gearA = 0, gearRaf = 0, gearLast = 0;
function gearLoop() { cancelAnimationFrame(gearRaf); gearLast = performance.now(); if (!$('#gears')) return; const g = $('#gears').getContext('2d');
  const gear = (cx, cy, r, n, a, spike) => { g.save(); g.translate(cx, cy); g.rotate(a); g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 2.5, 0, 7); g.stroke();
    for (let i = 0; i < n; i++) { g.rotate(Math.PI * 2 / n); if (spike) { g.beginPath(); g.moveTo(r, -2); g.lineTo(r + 5, 0); g.lineTo(r, 3); g.stroke(); } else g.strokeRect(r, -2, 4, 4); if (i % 2 === 0) { g.beginPath(); g.moveTo(3, 0); g.lineTo(r, 0); g.stroke(); } } g.restore(); };
  (function f(now) { if (!reading || reading.id !== 'tool' || !$('#crank')) return; const dt = (now - gearLast) / 1000; gearLast = now; gearA += dt * (+$('#crank').value / 100) * 3.2;
    g.clearRect(0, 0, 260, 110); g.strokeStyle = '#3a2a1c'; g.lineWidth = 1.5;
    gear(38, 58, 26, 10, gearA, false); g.strokeRect(38, 56, 72, 4); gear(110, 58, 17, 12, gearA, false); gear(136.5, 44, 9, 6, -gearA * 2 - 0.2, false); g.strokeRect(136, 42, 70, 4); gear(212, 44, 22, 16, -gearA * 2, true);
    g.beginPath(); g.moveTo(8, 92); g.lineTo(70, 92); g.moveTo(180, 74); g.lineTo(252, 74); g.stroke(); gearRaf = requestAnimationFrame(f); })(gearLast); }

/* the spellbook: a printed primer. Each school has one thing to try, and each does something real to the tent or the night outside. */
let boost = 0, chill = 0, chillUntil = 0, flash = 0, frozenUntil = 0, cultTouches = 0, stormOff = false, stormMul = 1, fireBoost = 0, steadyUntil = 0, pulseUntil = 0, hideUntil = 0, rootUntil = 0;
const sch = (i, style, focus, spells, tryHtml) => `<div class="sch"><h2><span class="sig" style="--c:${SCHOOLS[i][1]}"></span>${SCHOOLS[i][0]}</h2><p class="style">${style}</p><dl><dt>Focus</dt><dd>${focus}</dd><dt>Spells</dt><dd>${spells}</dd></dl>${tryHtml || ''}</div>`;
const tryB = (k, label, note) => `<button class="try" type="button" data-spell="${k}"><span class="ic" style="background-image:url(${ICON[k]})"></span><b>${label}</b><small>${note}</small></button>`;
const SPELLBOOK = [
  ['', `<div class="tp"><div class="illo"></div><h2>First Principles of Spellcraft</h2><p class="sub">A primer in nine schools</p><div class="stamp">Library of the Chernivtsi School of Magic</div></div>`],
  [`<div class="lg"><h2>Scroll, book, mana</h2><p>Magic is carried, not born. A spell lives on a scroll. Cast straight from the scroll and it costs nothing, but the scroll is gone.</p><p>Inscribe the scroll into a spell book at an Inscription Table and you may cast it again and again, for mana, with a pause between. Better books hold more spells.</p><p>Scrolls turn up in chests, on spellcasters, and in places a strong mage is usually guarding.</p></div>`,
   `<div class="lg"><h2>Making your own</h2><p>A Scroll Forge takes paper, ink and a focus. The focus chooses the school. Rarer ink writes a stronger spell.</p><p>An Arcane Anvil raises a scroll's level, sets a spell into a weapon, and improves armour and books. Armour of a school strengthens that school.</p><p>There are no classes. Keep to one school or carry several.</p><p class="hand">Nine schools. Ninety-four spells, by my count.</p></div>`],
  [sch(0, 'Direct damage and burning.', 'Blaze rod', 'Fireball, Wall of Fire, and more', tryB('fire', 'Kindle', 'feeds every flame nearby')), sch(1, 'Damage, slowing and freezing.', 'Frozen bone', 'Cone of Cold, Ice Block, and more', tryB('ice', 'Rime', 'the air goes still and cold'))],
  [sch(2, 'Concentrated damage.', "Bottle o' Lightning", 'Lightning Lance, Chain Lightning, and more', tryB('storm', 'Ground the storm', 'send it away, or call it back')), sch(3, 'Healing and helping allies.', 'Divine pearl', 'Greater Heal, Angel Wings, and more', tryB('holy', 'Steady', 'the light stops shaking'))],
  [sch(4, 'Arcane damage, movement and utility.', 'Ender pearl', 'Teleport, Black Hole, Counterspell, and more', tryB('ender', 'Step through', 'to the other side of the canvas')), sch(5, 'Life steal and necromancy.', 'Blood vial', 'Raise Dead, Devour, and more', tryB('blood', 'Pulse', 'the lantern finds a heartbeat'))],
  [sch(6, 'Illager tricks and summoning.', 'Emerald', 'Summon Vex, Invisibility, and more', tryB('evoke', 'Unseen', 'the lantern, briefly')), sch(7, 'Poison and weakening.', 'Poisonous potato', 'Root, Acid Orb, and more', tryB('nature', 'Root', 'holds the canvas down'))],
  [sch(8, 'Rare. Forbidden.', 'Echo shard', 'Sonic Boom, Telekinesis, and others', `<p style="font-size:1.15em">These cannot be cast or forged until they are learned. Each is learned from a lost manuscript, repaired with an echo shard. One manuscript, one spell.</p>`), `<div class="rip"></div>`]];
/* shrink a page's type until everything on it fits, so no page ever needs a scrollbar */
function fitPages() { if (innerWidth <= 760) return; const pgs = [...document.querySelectorAll('.view:not([hidden]) .book .pg')]; let k = 1; pgs.forEach(pg => pg.style.setProperty('--k', 1)); while (k > 0.5 && pgs.some(pg => pg.scrollHeight > pg.clientHeight + 1)) { k -= 0.03; pgs.forEach(pg => pg.style.setProperty('--k', k.toFixed(2))); } }
addEventListener('resize', () => { if (reading) fitPages(); }); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (reading) fitPages(); });
let ssp = 0;
function showSpell(n) { ssp = clamp(n, 0, SPELLBOOK.length - 1); $('#sl').innerHTML = SPELLBOOK[ssp][0]; $('#sr').innerHTML = SPELLBOOK[ssp][1]; $('#sbook').classList.toggle('cover', ssp === 0); $('#sbook').classList.toggle('gone', ssp === SPELLBOOK.length - 1); $('#snum').textContent = ssp ? ssp + ' / ' + (SPELLBOOK.length - 1) : ''; $('#sprev').disabled = ssp === 0; $('#snext').disabled = ssp === SPELLBOOK.length - 1; $('#snext').textContent = ssp === 0 ? 'Open it' : 'Turn the page'; fitPages(); }
$('#sprev').addEventListener('click', () => pageTurn('spell', -1, () => showSpell(ssp - 1))); $('#snext').addEventListener('click', () => pageTurn('spell', 1, () => showSpell(ssp + 1)));
const SPELL = { fire: 'Every flame leans in. The fire outside will have noticed too.', ice: 'Your breath hangs in the air and stays there.', holy: 'The lantern holds perfectly still.', blood: 'The light beats. Yours, or its own.', evoke: 'There is light, and nothing making it.', nature: 'The canvas goes taut and quiet.', ender: '' };
$('#v-spell').addEventListener('click', e => { const b = e.target.closest('[data-spell]'); if (!b) return; const k = b.dataset.spell, now = performance.now(); sfx('sp_' + k, 0.55);
  if (k === 'fire') { boost = 1; fireBoost = 1; } if (k === 'ice') chillUntil = now + 3200; if (k === 'holy') steadyUntil = now + 6000; if (k === 'blood') pulseUntil = now + 5500; if (k === 'evoke') hideUntil = now + 4500; if (k === 'nature') rootUntil = now + 7000;
  if (k === 'storm') { stormOff = !stormOff; if (!reduced) flash = 1; thunder(0.9, 0.25); $('#sout').textContent = stormOff ? 'One last crack, and the wind lets go. Step outside and look.' : 'It comes back over the ridge as if it had only been waiting.'; }
  else if (k === 'ender') { close(); setTimeout(() => go(false), 350); return; } else $('#sout').textContent = SPELL[k];
  document.body.classList.remove('reading'); clearTimeout(SPELL.t); SPELL.t = setTimeout(() => { if (reading) document.body.classList.add('reading'); }, 2600); });

/* the wrapped thing has no page. It just does something. */
const CULT = ['The lantern has stopped swinging.', 'It is colder than it was a moment ago.', 'The wind has stopped. All of it.'];
function touchCult() { const n = Math.min(cultTouches++, 2); sfx('drone', 0.6); frozenUntil = performance.now() + 3600 + n * 900; cap.textContent = CULT[n]; cap.classList.add('on'); setTimeout(() => { if (!hover) cap.classList.remove('on'); }, 3800 + n * 900); }

/* ---------- frame ---------- */
const canvasMats = []; scene.traverse(o => { if (o.material && o.material.emissiveMap) canvasMats.push(o.material); });
const warmE = new THREE.Color(0x24130a), coldE = new THREE.Color(0x3a4c86), lanWarm = new THREE.Color(0xffd8aa), lanCold = new THREE.Color(0x9fc4ff);
const dir = new THREE.Vector3(), tgt = new THREE.Vector3();
let dawnWait = 0, outlined = false, lineK = 0;
let tiltX = 0, tiltY = 0, tilt0 = null, tiltA = -1;
let last = performance.now(), T0 = 0, ts = 1, nextFlash = 0, clock = 0, dim = 1, hl = 0, storm = 0, stormSet = null, fireAcc = 0, osx = 0, osy = 0;
const moonC = moon.color.clone(), sunC = new THREE.Color(0xffc48a), moonP = moon.position.clone(), sunP = new THREE.Vector3(4, 24, -100), hemiC = hemiO.color.clone();
const EYEO = new THREE.Vector3(0, 1.25, 4.6), LOOKO = new THREE.Vector3(0, 0.7, -6), fogCalm = new THREE.Color(0x1e273a), fogStorm = new THREE.Color().setRGB(0.016, 0.019, 0.026), cTmp = new THREE.Color();
function stepOut(rdt, dt) {
  const s15 = Math.pow(storm, 1.5), gust = 0.6 + 0.4 * Math.sin(T0 * 1.3) * Math.sin(T0 * 0.47 + 1);
  skyU.uStorm.value = storm; skyU.uFlash.value = flash; skyU.uTime.value = T0;
  out.fog.color.copy(fogCalm).lerp(fogStorm, sm(0, 0.55, storm)); out.fog.density = 0.00033 + 0.02 * Math.pow(storm, 2.2); cTmp.setRGB(0.3, 0.38, 0.6).multiplyScalar(flash * 0.5); out.fog.color.add(cTmp);
  ridges.forEach((r, i) => { const t = sm(0.08 + 0.12 * (4 - i), 0.3 + 0.12 * (4 - i), storm); r.material.color.copy(r.userData.col).lerp(fogStorm, t).add(cTmp.setRGB(0.2, 0.26, 0.45).multiplyScalar(flash * (1 - t * 0.6))); });
  winMats.forEach((m, i) => m.color.setRGB(3.2, 2.0, 0.9).multiplyScalar((0.7 + 0.3 * Math.sin(T0 * (2.6 + i * 1.3) + i * 2.1) * Math.sin(T0 * 0.7 + i)) * (1 - 0.65 * storm)));
  hemiO.intensity = 1.15 * (1 - 0.5 * storm) + flash * 2.5 + dawnK * 0.3; moon.intensity = 0.5 * (1 - storm) + dawnK * 0.75;
  if (dawnK > 0) { skyU.uDawn.value = dawnK; out.fog.color.lerp(cTmp.setRGB(0.2, 0.2, 0.3), dawnK * 0.8); moon.color.copy(moonC).lerp(sunC, dawnK); moon.position.copy(moonP).lerp(sunP, dawnK); hemiO.color.copy(hemiC).lerp(cTmp.setRGB(0.55, 0.6, 0.85), dawnK);
    ridges.forEach(r => r.material.color.lerp(cTmp.setRGB(0.3, 0.27, 0.36), dawnK * 0.45)); winMats.forEach(m => m.color.multiplyScalar(1 - 0.75 * dawnK)); }
  fireAcc += dt; if (fireAcc > 0.07) { fireAcc = 0; fireTick(1 - 0.25 * storm); }
  { const k = litK * litK; flames.visible = embers.visible = litK > 0.02; smoke.visible = litK > 0.4; fireCool = Math.max(0, fireCool - rdt);
    if (fireOver && lit && !reading && !moving && fireCool <= 0 && performance.now() > frozenUntil) { fireStare += rdt; if (fireStare > 3) { fireStare = 0; fireCool = 20; frozenUntil = performance.now() + 4600; sfx('drone', 0.6); } } else fireStare = 0; }
  flames.scale.set(1 + 0.25 * storm + fireBoost * 0.4, (1 - 0.35 * storm * gust) * (1 + fireBoost * 0.7), 1 + fireBoost * 0.4); flames.rotation.z = -0.5 * storm * gust; flames.scale.multiplyScalar(Math.max(0.001, litK));
  fireLight.intensity = litK * litK * (13 + fireBoost * 14) * (0.86 + 0.09 * Math.sin(T0 * 9.7) + 0.06 * Math.sin(T0 * 23.3 + 1) + 0.05 * Math.sin(T0 * 4.1)) * (1 - 0.2 * storm * gust); fireLight.position.x = FX + Math.sin(T0 * 7) * 0.04;
  const wx = 0.4 + storm * 7 * gust, wz = 0.2 + storm * 2.5;
  for (let i = 0; i < NSM; i++) { smL[i] += dt * 0.2; if (smL[i] > 1) smL[i] -= 1; const l = smL[i], j = i * 3, lit = Math.pow(1 - l, 3);
    smP[j] = FX + Math.sin(i * 2.4 + l * 4) * 0.12 + l * l * wx * 1.6; smP[j + 1] = 0.9 + l * 6.5 * (1 - 0.5 * storm); smP[j + 2] = FZ + Math.cos(i * 1.7 + l * 3) * 0.12 + l * l * wz * 1.6;
    smC[j] = 0.13 + lit * 0.75; smC[j + 1] = 0.14 + lit * 0.3; smC[j + 2] = 0.17 + lit * 0.08; }
  smG.attributes.position.needsUpdate = true; smG.attributes.color.needsUpdate = true;
  for (let i = 0; i < NEM; i++) { emL[i] += dt * (0.45 + (i % 5) * 0.1) * (1 + storm); if (emL[i] > 1) emL[i] -= 1; const l = emL[i], j = i * 3; emP[j] = FX + Math.sin(i * 5 + l * 7) * 0.25 + l * wx * 0.9; emP[j + 1] = 0.5 + l * (2.4 - storm); emP[j + 2] = FZ + Math.cos(i * 3 + l * 6) * 0.25 + l * wz * 0.9; }
  emG.attributes.position.needsUpdate = true;
  flOff[0] += dt * (0.4 + storm * 11 * gust); flOff[1] -= dt * (0.9 + storm * 2.2); flOff[2] += dt * (0.2 + storm * 4);
  const n = Math.floor(500 + (NF - 500) * Math.pow(storm, 1.2)), BX = 34, BY = 18; flG.setDrawRange(0, n);
  for (let i = 0; i < n; i++) { const j = i * 3; let x = (flB[j] * BX + flOff[0] + Math.sin(T0 + i) * 0.25) % BX, y = (flB[j + 1] * BY + flOff[1]) % BY, z = (flB[j + 2] * BX + flOff[2]) % BX; if (y < 0) y += BY; const fx = x - BX / 2, fz = z - BX * 0.75; flk[j] = fx; flk[j + 1] = (Math.abs(fx) < 1.6 && Math.abs(fz) < 1.6) ? -60 : y - 4; flk[j + 2] = EYEO.z + fz; }
  flG.attributes.position.needsUpdate = true;
  if (!prompted && storm > 0.8 && !moving && !stormOff) { prompted = true; cap.textContent = 'The storm is here. Go inside.'; cap.classList.add('on'); }
  osx += (mx - osx) * Math.min(1, rdt * 4); osy += (my - osy) * Math.min(1, rdt * 4);
  camOut.position.copy(EYEO); if (!reduced) { camOut.position.y += Math.sin(T0 * 0.5) * 0.008; camOut.position.x += Math.sin(T0 * 3.1) * 0.006 * storm; }
  dir.copy(LOOKO).sub(EYEO); const yaw = -osx * 0.7, c = Math.cos(yaw), sn = Math.sin(yaw), len = dir.length();
  tgt.set(dir.x * c + dir.z * sn, dir.y - osy * len * 0.32, -dir.x * sn + dir.z * c).add(EYEO); camOut.lookAt(tgt);
}
function step(now) {
  const rdt = Math.min(0.05, (now - last) / 1000); last = now; clock += rdt;
  const frozen = now < frozenUntil; ts += ((frozen ? 0 : 1) - ts) * Math.min(1, rdt * 6); const dt = rdt * ts; T0 += dt;
  const sway = reduced ? 0 : 1;
  boost = Math.max(0, boost - rdt * 0.6); flash = Math.max(0, flash - rdt * 4.5); chill += (((now < chillUntil) ? 0.7 : frozen ? 1 : 0) - chill) * Math.min(1, rdt * 4);
  stormMul += ((stormOff ? 0 : 1) - stormMul) * Math.min(1, rdt * 0.35); fireBoost = Math.max(0, fireBoost - rdt * 0.06);
  if (lit) stormT += rdt; litK += ((lit ? 1 : 0) - litK) * Math.min(1, rdt * 0.9); storm = (stormSet !== null ? stormSet : sm(6, 42, stormT)) * stormMul;
  if (!reduced && clock > nextFlash && !frozen && storm > 0.3) { nextFlash = clock + 9 + Math.random() * 14; flash = 1; setTimeout(() => { flash = Math.max(flash, 0.7); }, 130); thunder(0.35 + 0.5 * storm, 0.6 + Math.random() * 2.2); }
  if (dawn) dawnK += ((now > dawnAt ? 1 : 0) - dawnK) * Math.min(1, rdt * 0.22);
  audioTick(now);
  if (mode === 'out') { stepOut(rdt, dt); composer.render(); return; }
  hang.rotation.z = sway * (0.05 * Math.sin(T0 * 1.25) + 0.018 * Math.sin(T0 * 2.9)); hang.rotation.x = sway * 0.03 * Math.sin(T0 * 0.9 + 1);
  const fl = 1 + sway * (0.05 * Math.sin(T0 * 11.3) + 0.035 * Math.sin(T0 * 23.7 + 2) + 0.03 * Math.sin(T0 * 5.1));
  dim += (((hover && hover.id === 'cult') ? 0.62 : 1) - dim) * Math.min(1, rdt * 3);
  const steady = now < steadyUntil, pulsing = now < pulseUntil, rooted = now < rootUntil, beat = pulsing ? 0.55 + 0.45 * Math.pow(Math.abs(Math.sin(clock * 3.6)), 6) + 0.25 * Math.pow(Math.abs(Math.sin(clock * 3.6 - 0.5)), 10) : 1;
  lanLight.intensity = 3.1 * (steady ? 1.2 : fl) * dim * (1 - chill * 0.45) * beat + boost * 3; lanLight.color.copy(lanWarm).lerp(lanCold, chill * 0.8); if (pulsing) lanLight.color.lerp(cTmp.setRGB(1, 0.18, 0.12), 0.7); if (rooted) lanLight.color.lerp(cTmp.setRGB(0.55, 1, 0.5), 0.35);
  if (steady) { hang.rotation.z *= 0.05; hang.rotation.x *= 0.05; } { const show = !(now < hideUntil); for (const c of lan.children) if (!c.isLight) c.visible = show; hang.children[0].visible = show; }
  candleLight.intensity = 0.22 * dim * (1 + sway * (0.12 * Math.sin(T0 * 13.1) + 0.08 * Math.sin(T0 * 29)));
  flame.scale.set(1, 1 + sway * 0.12 * Math.sin(T0 * 15), 1); flame.rotation.y = Math.atan2(EYE.x - 0.3, EYE.z + 1.75) - chest.rotation.y;
  if (dawn) { const shim = 0.9 + 0.1 * Math.sin(T0 * 0.8); rayM.opacity = dawnK * 0.3 * shim; spotM.opacity = dawnK * 0.5 * shim; slitM.opacity = dawnK * 0.55; holeM.opacity = dawnK; sunLight.intensity = dawnK * 0.55; doorLight.intensity = dawnK * (0.9 + 0.35 * Math.sin(T0 * 1.6)); doorM.opacity = dawnK * (0.62 + 0.22 * Math.sin(T0 * 1.6));
    if (!seen.has('out') && !reading && dawnK > 0.8) { dawnWait += rdt; if (dawnWait > 20 && !outlined) { outlined = true; think(['I should start heading out through that door in the back.']); } }
    lineK += ((outlined && !seen.has('out') ? 1 : 0) - lineK) * Math.min(1, rdt * 1.5); lineM.opacity = lineK * (0.55 + 0.35 * Math.sin(T0 * 2.4)); }
  for (const m of canvasMats) { m.emissive.copy(warmE).lerp(coldE, Math.max(flash, chill * 0.5)); if (dawnK > 0) m.emissive.lerp(cTmp.setRGB(0.3, 0.2, 0.12), dawnK * 0.3); m.emissiveIntensity = 0.6 + flash * 2.4 + dawnK * 0.1; }
  hl += ((hover ? 1 : 0) - hl) * Math.min(1, rdt * 6); hoverLight.intensity = hl * 0.55; hoverLight.position.lerp(hoverTo, Math.min(1, rdt * 7));
  idle += rdt; if (!reading && !reduced && idle > (dawn ? 5 : 11)) { nudgeT += rdt; if (nudgeT > 2.6) { nudgeT = 0; const un = dawn && !seen.has('out') ? ITEMS.filter(i => i.id === 'out') : ITEMS.filter(i => !seen.has(i.id)); nudge = un.length ? un[nIdx++ % un.length] : null; if (nudge) nudgeLight.position.set(nudge.center.x * 0.8, Math.min(nudge.top + 0.3, 1.5), nudge.center.z + 0.3); } } else { nudge = null; nudgeT = 9; }
  const ne = nudge ? Math.sin(Math.min(1, nudgeT / 2.6) * Math.PI) : 0; nudgeLight.intensity += (ne * 0.8 - nudgeLight.intensity) * Math.min(1, rdt * 8);
  for (const it of ITEMS) { it.lift += ((it === hover ? 1 : it === nudge ? ne * 0.8 : 0) - it.lift) * Math.min(1, rdt * 8); if (it.id !== 'bed' && it.id !== 'diary' && it.id !== 'out') it.obj.position.y = it.baseY + it.lift * 0.02; }
  spellG.userData.glyph.material.color.setRGB(0.9, 1.5, 2.4).multiplyScalar(0.75 + 0.25 * Math.sin(T0 * 1.7)); spellLight.intensity = 0.1 + 0.04 * Math.sin(T0 * 1.7);
  if (sway) { const gust = (0.35 + 0.4 * Math.sin(T0 * 0.37) + 0.25 * Math.sin(T0 * 0.83 + 2)) * (0.2 + 0.8 * storm) * (now < rootUntil ? 0 : 1);
    for (const sh of sheets) { const d = sh.userData, p = sh.geometry.attributes.position; let k = 0;
      for (let j = 0; j <= d.nv; j++) for (let i = 0; i <= d.nu; i++, k++) { const u = i / d.nu, v = j / d.nv, a = 0.022 * gust * Math.sin(Math.PI * v) * Math.sin(u * 8.5 + T0 * 2.6 + d.side * 1.3) + 0.008 * gust * Math.sin(u * 21 - T0 * 4.1) * Math.sin(Math.PI * v);
        p.setXYZ(k, d.base[k * 3] + d.nx * a, d.base[k * 3 + 1] + d.ny * a, d.base[k * 3 + 2]); }
      p.needsUpdate = true; } }
  for (let i = 0; i < NST; i++) { const l = (T0 * 0.35 + i / NST) % 1; stp[i * 3] = 0.27 + Math.sin(i * 2.1 + l * 5) * 0.015 * l; stp[i * 3 + 1] = top + 0.08 + l * 0.22; stp[i * 3 + 2] = 0.11 + Math.cos(i * 1.3 + l * 4) * 0.015 * l; }
  stg.attributes.position.needsUpdate = true;
  const amt = reading ? 0.2 : 1; smx += (clamp(mx + tiltX, -1, 1) * amt - smx) * Math.min(1, rdt * 4); smy += (clamp(my + tiltY, -1, 1) * amt - smy) * Math.min(1, rdt * 4);
  camera.position.copy(EYE); if (sway) camera.position.y += Math.sin(T0 * 0.55) * 0.006;
  dir.copy(LOOK).sub(EYE); const yaw = -smx * 0.95, c = Math.cos(yaw), s = Math.sin(yaw), len = dir.length();
  tgt.set(dir.x * c + dir.z * s, dir.y - smy * len * 0.5, -dir.x * s + dir.z * c).add(EYE); camera.lookAt(tgt);
  composer.render();
}
/* ---------- sound: real recordings, quiet, and only after the first click ---------- */
const SND = { ctx: null, on: true, buf: {}, g: {}, horseAt: 0 }, LOOPS = ['breeze', 'blizzard', 'fire', 'birds', 'canvas'], SHOTS = ['thunder', 'horse', 'page1', 'page2', 'page3', 'page4', 'drone', 'book', 'paper', 'putdown', 'flap', 'whoosh', 'clack', 'thud', 'sp_fire', 'sp_ice', 'sp_storm', 'sp_holy', 'sp_ender', 'sp_blood', 'sp_evoke', 'sp_nature'];
function audioStart() { if (SND.ctx || !SND.on) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = SND.ctx = new AC();
  SND.master = c.createGain(); SND.master.gain.value = 0; SND.master.connect(c.destination); SND.master.gain.setTargetAtTime(0.55, c.currentTime, 1.5);
  SND.lp = c.createBiquadFilter(); SND.lp.type = 'lowpass'; SND.lp.frequency.value = 18000; SND.lp.Q.value = 0.3; SND.outBus = c.createGain(); SND.outBus.connect(SND.lp); SND.lp.connect(SND.master); SND.inBus = c.createGain(); SND.inBus.connect(SND.master);
  for (const n of [...LOOPS, ...SHOTS]) fetch(SND_BASE + n + '.mp3').then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b)).then(b => { SND.buf[n] = b; if (LOOPS.includes(n)) { const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.loop = true; src.loopStart = 0.5; src.loopEnd = b.duration - 0.5 - 0.03; g.gain.value = 0; src.connect(g); g.connect(n === 'canvas' ? SND.inBus : SND.outBus); src.start(0, 0.5 + Math.random() * 10); SND.g[n] = g; } }).catch(() => {});
  SND.music = c.createGain(); SND.music.gain.value = 0; SND.music.connect(SND.master);
  fetch(SND_BASE + 'music.mp3').then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b)).then(b => { SND.buf.music = b; const play = () => { const src = c.createBufferSource(); src.buffer = b; src.connect(SND.music); src.start(); src.onended = () => setTimeout(play, 9000); }; setTimeout(play, 3500); }).catch(() => {});
  SND.horseAt = performance.now() + 9000 + Math.random() * 9000; }
function sfx(n, vol, delay = 0, bus) { if (n === 'page') { let i; do i = 1 + Math.floor(Math.random() * 4); while (i === SND.lastPage); SND.lastPage = i; n = 'page' + i; } const c = SND.ctx; if (!c || !SND.on || !SND.buf[n]) return; const src = c.createBufferSource(), g = c.createGain(); src.buffer = SND.buf[n]; g.gain.value = vol; src.playbackRate.value = 0.94 + Math.random() * 0.12; src.connect(g); g.connect(bus || SND.inBus); src.start(c.currentTime + delay); }
function thunder(vol, delay) { sfx('thunder', vol, delay, SND.outBus); }
function audioTick(now) { const c = SND.ctx; if (!c) return; const t = c.currentTime, inside = mode === 'in', froz = now < frozenUntil, set = (n, v) => { if (SND.g[n]) SND.g[n].gain.setTargetAtTime(v, t, 0.4); };
  SND.master.gain.setTargetAtTime(SND.on && !document.hidden && !SND.asleep ? 0.55 : 0, t, SND.asleep ? 0.45 : 0.25);
  SND.music.gain.setTargetAtTime(froz ? 0 : 0.5 * (1 - 0.25 * storm), t, froz ? 0.1 : 1.2);
  SND.lp.frequency.setTargetAtTime(inside ? 620 : 18000, t, 0.25); SND.outBus.gain.setTargetAtTime((inside ? 0.55 : 1) * (froz ? 0.04 : 1), t, froz ? 0.08 : 0.5); SND.inBus.gain.setTargetAtTime(1, t, 0.3);
  set('breeze', 0.75 * (1 - storm) * (1 - 0.5 * dawnK)); set('blizzard', 0.8 * Math.pow(storm, 1.3)); set('fire', (inside ? 0.35 : 0.8) * litK); set('birds', 0.7 * dawnK * (1 - storm)); set('canvas', inside && !froz ? 0.6 * storm : 0);
  if (now > SND.horseAt) { SND.horseAt = now + 22000 + Math.random() * 30000; if (!froz) sfx('horse', 0.4, 0, SND.outBus); } }
{ const b = document.getElementById('sndbtn'); b.addEventListener('click', e => { SND.on = !SND.on; b.textContent = SND.on ? 'Sound: on' : 'Sound: off'; b.setAttribute('aria-pressed', SND.on); if (SND.on) { audioStart(); if (SND.ctx) { SND.ctx.resume(); SND.master.gain.setTargetAtTime(0.55, SND.ctx.currentTime, 0.3); } } else if (SND.ctx) SND.master.gain.setTargetAtTime(0, SND.ctx.currentTime, 0.15); });
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { audioStart(); if (SND.ctx && SND.ctx.state === 'suspended' && SND.on) SND.ctx.resume(); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (SND.ctx && SND.on) SND.master.gain.setTargetAtTime(document.hidden ? 0 : 0.55, SND.ctx.currentTime, 0.2); }); }
let running = true; (function loop(now) { if (running) step(now); requestAnimationFrame(loop); })(performance.now());
/* the page opens from black instead of cutting in */
{ const f = document.getElementById('fade'); if (reduced) f.classList.remove('on'); else setTimeout(() => { f.style.transitionDuration = '3s'; f.classList.remove('on'); setTimeout(() => { f.style.transitionDuration = ''; }, 3200); }, 500); }

/* tilt the phone to look around: the first reading is taken as straight ahead */
function onTilt(e) { if (e.beta === null || e.gamma === null || reduced) return; const a = (screen.orientation && screen.orientation.angle) || 0, x = a === 90 ? e.beta : a === 270 ? -e.beta : e.gamma, y = a === 90 ? -e.gamma : a === 270 ? e.gamma : e.beta;
  if (tilt0 === null || tiltA !== a) { tilt0 = [x, y]; tiltA = a; } tiltX = clamp((x - tilt0[0]) / 24, -1, 1); tiltY = clamp((y - tilt0[1]) / 24, -1, 1); }
if (window.DeviceOrientationEvent && matchMedia('(pointer: coarse)').matches) { const DO = DeviceOrientationEvent;
  if (typeof DO.requestPermission === 'function') addEventListener('pointerup', function ask() { removeEventListener('pointerup', ask); DO.requestPermission().then(r => { if (r === 'granted') addEventListener('deviceorientation', onTilt); }).catch(() => {}); });
  else addEventListener('deviceorientation', onTilt); }
window.TENT = { light: lightFire, lit: () => [lit, +litK.toFixed(2)], fire(v) { fireOver = v; }, stare: () => [+fireStare.toFixed(2), +fireCool.toFixed(1)], frozen: () => performance.now() < frozenUntil, snd: () => ({ state: SND.ctx && SND.ctx.state, bufs: Object.keys(SND.buf).sort().join(','), gains: Object.fromEntries(Object.entries(SND.g).map(([k, g]) => [k, +g.gain.value.toFixed(2)])), lp: SND.ctx && Math.round(SND.lp.frequency.value), master: SND.ctx && +SND.master.gain.value.toFixed(2) }), dawn(k, o) { startDawn(); if (k !== undefined) { dawnAt = 0; dawnK = k; if (k > 0.6) document.body.classList.add('dawn'); } if (o) { outlined = true; lineK = 1; } }, headOut, pickOut, page(n) { showSpell(n); }, storm(v) { stormSet = v; }, go, mode: () => mode, jumpIn() { lightFire(); litK = 1; mode = 'in'; rpass.scene = scene; rpass.camera = camera; document.body.classList.add('inside'); }, idle(v) { idle = v; }, stop() { running = false; }, step, look(x, y) { mx = smx = x; my = smy = y; }, use: id => use(ITEMS.find(i => i.id === id)), close, hover: id => setHover(ITEMS.find(i => i.id === id) || null), flash() { flash = 1; }, freeze() { frozenUntil = performance.now() + 4000; } };
