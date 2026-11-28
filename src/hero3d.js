/*
 * COD New Era — Hero 3D
 * Uma nuvem 3D vermelha, sólida e glossy (eco da marca) + poeira de dados.
 * Bundle: `npm run build` (esbuild) -> js/hero3d.js (IIFE, expõe window.CODHero).
 */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Points, BufferGeometry,
  Float32BufferAttribute, Color,
  MeshPhysicalMaterial, ShaderMaterial, AdditiveBlending, PMREMGenerator,
  PointLight, AmbientLight, SRGBColorSpace, ACESFilmicToneMapping, MathUtils,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/* Nuvem 3D sólida: união suave de esferas (campo de distância) -> malha fechada e contínua */
const CLOUD_BLOBS = [
  [-1.2, -0.4, 0.0, 0.55], [-0.45, -0.45, 0.05, 0.6], [0.4, -0.45, -0.05, 0.6], [1.15, -0.4, 0.0, 0.55],
  [-1.7, -0.05, 0.0, 0.45], [1.75, -0.05, 0.0, 0.45],
  [-1.2, 0.4, 0.05, 0.52], [1.2, 0.4, 0.05, 0.55],
  [-0.75, 0.72, 0.0, 0.58], [0.8, 0.7, 0.0, 0.62], [0.0, 1.0, 0.0, 0.68],
  [-0.4, -0.1, 0.3, 0.5], [0.45, -0.12, 0.3, 0.5], [0.0, 0.1, 0.0, 0.8],
];
const CLOUD_FLAT = new Float64Array(CLOUD_BLOBS.flat());
function cloudSdf(x, y, z) {
  const B = CLOUD_FLAT, K = 0.13;
  let d = 0;
  for (let i = 0, n = B.length; i < n; i += 4) {
    const dx = x - B[i], dy = y - B[i + 1], dz = (z - B[i + 2]) * 1.17647;
    const s = Math.sqrt(dx * dx + dy * dy + dz * dz) - B[i + 3];
    if (i === 0) { d = s; continue; }
    const h = Math.max(K - Math.abs(d - s), 0) / K; // união suave (smin polinomial)
    d = (d < s ? d : s) - h * h * K * 0.25;
  }
  // base inferior larga e achatada (max suave com um plano)
  const p = y + 0.92, k2 = 0.16, h2 = Math.max(k2 - Math.abs(-d - p), 0) / k2;
  return -((-d < p ? -d : p) - h2 * h2 * k2 * 0.25);
}
function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function cloudBuild(lite) {
  const nu = lite ? 72 : 120, nv = lite ? 44 : 76;
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), nor = new Float32Array(pos.length), col = new Float32Array(pos.length);
  const idx = [];
  // paleta (sRGB -> linear): vermelho escuro -> vermelho vivo -> vermelho claro
  const pal = [[0.36, 0.0, 0.04], [0.72, 0.03, 0.08], [0.93, 0.1, 0.14], [1.0, 0.34, 0.36]].map((c) => c.map(srgbToLin));
  const oy = 0.05, e = 0.006;
  let n = 0;
  for (let j = 0; j <= nv; j++) {
    const th = (j / nv) * Math.PI, st = Math.sin(th), ct = Math.cos(th);
    for (let i = 0; i <= nu; i++, n++) {
      const ph = (i / nu) * Math.PI * 2;
      // direções esticadas em X: amostragem mais densa nas laterais da nuvem (que é larga)
      let dx = st * Math.cos(ph) * 1.8, dy = ct, dz = st * Math.sin(ph);
      const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
      let t = 0;
      for (let s = 0; s < 90; s++) { // sphere tracing a partir do interior
        const d = cloudSdf(dx * t, oy + dy * t, dz * t);
        if (d > -2e-4) break;
        t += Math.max(-d * 0.8, 0.003);
        if (t > 5) break;
      }
      const x = dx * t, y = oy + dy * t, z = dz * t;
      let gx = cloudSdf(x + e, y, z) - cloudSdf(x - e, y, z), gy = cloudSdf(x, y + e, z) - cloudSdf(x, y - e, z), gz = cloudSdf(x, y, z + e) - cloudSdf(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
      pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
      nor[n * 3] = gx; nor[n * 3 + 1] = gy; nor[n * 3 + 2] = gz;
      // variação de cor: claro no topo/frente, escuro na base e no verso
      let u = (y + 0.95) / 2.55 + gy * 0.18 + gz * 0.1;
      u = Math.min(1, Math.max(0, u)) * 3;
      const k = Math.min(2, Math.floor(u)), f = u - k, a = pal[k], b = pal[k + 1];
      col[n * 3] = a[0] + (b[0] - a[0]) * f; col[n * 3 + 1] = a[1] + (b[1] - a[1]) * f; col[n * 3 + 2] = a[2] + (b[2] - a[2]) * f;
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  return { pos, nor, col, idx };
}
function cloudGeometry(lite) {
  const m = cloudBuild(lite);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(m.nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(m.col, 3));
  g.setIndex(m.idx);
  return g;
}

const dustVS = `
  attribute float aSize; attribute float aSeed;
  uniform float uTime; uniform float uPx;
  varying float vA;
  void main(){
    vec3 p = position;
    p.y += sin(uTime*.4 + aSeed*6.28)*.08;
    p.x += cos(uTime*.3 + aSeed*12.5)*.06;
    vec4 mv = modelViewMatrix * vec4(p,1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPx * (4.2 / -mv.z);
    vA = .25 + .75 * fract(aSeed*7.13);
  }`;
const dustFS = `
  precision mediump float; varying float vA; uniform vec3 uColor;
  void main(){
    float d = length(gl_PointCoord-.5);
    float a = smoothstep(.5,.0,d) * vA;
    if(a<.01) discard;
    gl_FragColor = vec4(uColor, a);
  }`;

function init(canvas, opts = {}) {
  const lite = !!opts.lite;
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: !lite, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { return null; }
  if (!renderer.getContext()) return null;

  const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.1, 50);
  camera.position.set(0, 0, 7.2);

  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 1.0;

  scene.add(new AmbientLight(0xffffff, 0.15));
  const key = new PointLight(0xffe8e4, 60, 14, 2); key.position.set(-2.6, 2.4, 3.4); scene.add(key);
  const rim = new PointLight(0xffe2d6, 28, 14, 2); rim.position.set(3.2, -1.4, 2.2); scene.add(rim);

  // vidro/plástico polido: cor por vértice (claro -> escuro) + verniz transparente + reflexos do ambiente
  const mat = new MeshPhysicalMaterial({
    color: 0xffffff, vertexColors: true, metalness: 0.0, roughness: 0.16,
    clearcoat: 1, clearcoatRoughness: 0.04, reflectivity: 0.7, envMapIntensity: 1.1,
    emissive: new Color('#4a0008'), emissiveIntensity: 0.55,
  });
  const g = new Group();
  const cloud = new Mesh(cloudGeometry(lite), mat);
  cloud.scale.setScalar(0.9); cloud.position.y = 0.1;
  g.add(cloud);
  g.rotation.set(0.12, -0.35, 0);
  scene.add(g);

  // poeira de dados
  const N = lite ? 380 : 1100;
  const pos = new Float32Array(N * 3), size = new Float32Array(N), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const r = 2.4 + Math.pow(Math.random(), 0.7) * 4.6;
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th) * 1.25;
    pos[i * 3 + 1] = r * Math.cos(ph) * 0.8;
    pos[i * 3 + 2] = Math.min(r * Math.sin(ph) * Math.sin(th) - 1.5, 2.2);
    size[i] = Math.random() < 0.06 ? 2.2 + Math.random() * 2 : 0.35 + Math.random() * 0.9; seed[i] = Math.random();
  }
  const dg = new BufferGeometry();
  dg.setAttribute('position', new Float32BufferAttribute(pos, 3));
  dg.setAttribute('aSize', new Float32BufferAttribute(size, 1));
  dg.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  const dm = new ShaderMaterial({
    vertexShader: dustVS, fragmentShader: dustFS, transparent: true, depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: dpr * 26 }, uColor: { value: new Color('#ff5a4a') } },
  });
  const dust = new Points(dg, dm);
  scene.add(dust);

  // estado
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let baseX = 0, baseY = 0, baseS = 1;
  let scrollP = 0, visible = true, running = false, raf = 0, w = 0, h = 0;
  const reduced = !!opts.reduced;

  function resize() {
    const r = canvas.getBoundingClientRect();
    w = Math.max(1, r.width); h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // em telas estreitas afasta a câmera para a nuvem caber inteira
    camera.position.z = w / h < 0.8 ? 10.2 : w / h < 1.2 ? 8.4 : 7.2;
    const wide = w / h > 1.25;
    baseX = wide ? 1.75 : 0; baseY = wide ? 0.7 : (w / h < 0.8 ? 2.35 : 0.9); baseS = wide ? 0.78 : (w / h < 0.8 ? 0.6 : 0.8);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  const onMove = (e) => {
    mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
  };
  if (!lite) window.addEventListener('pointermove', onMove, { passive: true });

  let t0 = performance.now();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const t = (now - t0) / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05;
    const float = reduced ? 0 : Math.sin(t * 0.8) * 0.08;
    g.rotation.y = -0.35 + mouse.x * 0.5 + (reduced ? 0 : Math.sin(t * 0.35) * 0.18);
    g.rotation.x = 0.12 + mouse.y * 0.25 + (reduced ? 0 : Math.cos(t * 0.3) * 0.06);
    g.position.y = baseY + float - scrollP * 0.8;
    g.position.x = baseX;
    cloud.scale.setScalar(0.9 * (1 + (reduced ? 0 : Math.sin(t * 0.9) * 0.012)));
    g.scale.setScalar(baseS * (1 - scrollP * 0.25));
    dust.rotation.y = t * 0.02 + mouse.x * 0.08;
    dust.rotation.x = mouse.y * 0.05;
    dm.uniforms.uTime.value = reduced ? 0 : t;
    key.position.x = -2.6 + mouse.x * 2.2; key.position.y = 2.4 - mouse.y * 1.6;
    renderer.render(scene, camera);
  }
  function start() { if (!running && visible && !document.hidden) { running = true; raf = requestAnimationFrame(frame); } }
  function stop() { running = false; cancelAnimationFrame(raf); }

  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; visible ? start() : stop(); });
  io.observe(canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  start();

  return {
    setScroll(p) { scrollP = MathUtils.clamp(p, 0, 1); },
    destroy() {
      stop(); io.disconnect(); ro.disconnect(); window.removeEventListener('pointermove', onMove);
      dg.dispose(); dm.dispose(); mat.dispose(); cloud.geometry.dispose();
      pmrem.dispose(); renderer.dispose();
    },
  };
}

window.CODHero = { init };