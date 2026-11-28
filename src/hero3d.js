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

/* Nuvem 3D: contorno de ícone clássico de nuvem (poucas curvas grandes, base reta) "inflado" em volume liso.
   Corpo único e fechado: face frontal + face traseira unidas no contorno, sem esferas nem fitas. */
function cloudSdf(x, y) { // distância assinada do contorno (negativa dentro), união suave de 3 arcos + base
  const bx = Math.abs(x) - 1.07, by = Math.abs(y + 0.52); // caixa arredondada (meia-largura 1.55, raio .48)
  const base = Math.hypot(Math.max(bx, 0), Math.max(by, 0)) + Math.min(Math.max(bx, by), 0) - 0.48;
  const K = 0.16;
  const sm = (a, b) => { const h = Math.max(K - Math.abs(a - b), 0) / K; return Math.min(a, b) - h * h * K * 0.25; };
  let d = base;
  d = sm(d, Math.hypot(x + 1.0, y - 0.08) - 0.66);   // arco esquerdo
  d = sm(d, Math.hypot(x + 0.02, y - 0.56) - 0.95);  // arco central (maior)
  d = sm(d, Math.hypot(x - 1.02, y - 0.04) - 0.72);  // arco direito
  return d;
}
function cloudHeight(dd, x, y) { // meia-espessura: borda arredondada + abaulado suave (saturação exponencial, sem degraus)
  const T = 0.5;
  const s = 1 - Math.exp(-dd * 2.4), q = 1 - s;
  const fall = Math.max(1 - 0.5 * ((x / 1.9) * (x / 1.9) + ((y - 0.25) / 1.4) * ((y - 0.25) / 1.4)), 0.25);
  return T * Math.sqrt(Math.max(1 - q * q, 0)) + 0.2 * s * s * fall;
}
function srgbToLin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function cloudBuild(lite) {
  const nu = lite ? 120 : 200, K = lite ? 22 : 34, cy = -0.1;
  const rim = new Float32Array(nu);
  for (let i = 0; i < nu; i++) { // raio do contorno em cada direção (sphere tracing 2D a partir do centro)
    const a = (i / nu) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    let t = 0;
    for (let s = 0; s < 120; s++) {
      const d = cloudSdf(dx * t, cy + dy * t);
      if (d > -1e-5) break;
      t += Math.max(-d * 0.9, 1e-4);
    }
    rim[i] = t;
  }
  const rings = (2 * K - 1) * nu + 2, pos = new Float32Array(rings * 3), col = new Float32Array(rings * 3), idx = [];
  const pal = [[0.26, 0.0, 0.03], [0.6, 0.0, 0.05], [0.88, 0.02, 0.07], [1.0, 0.14, 0.15]].map((c) => c.map(srgbToLin));
  let n = 0;
  const put = (x, y, z) => {
    pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
    let u = (y + 1.0) / 2.5 + z * 0.12; u = Math.min(1, Math.max(0, u)) * 3; // claro no topo/frente, escuro na base/verso
    const k = Math.min(2, Math.floor(u)), f = u - k, a = pal[k], b = pal[k + 1];
    col[n * 3] = a[0] + (b[0] - a[0]) * f; col[n * 3 + 1] = a[1] + (b[1] - a[1]) * f; col[n * 3 + 2] = a[2] + (b[2] - a[2]) * f;
    return n++;
  };
  // contorno como polilinha: profundidade = distância real até a borda (campo suave, sem vales entre os arcos)
  const ox = new Float32Array(nu), oy = new Float32Array(nu);
  for (let i = 0; i < nu; i++) { const a = (i / nu) * Math.PI * 2; ox[i] = Math.cos(a) * rim[i]; oy[i] = cy + Math.sin(a) * rim[i]; }
  const depth = (x, y) => {
    let m = 1e9;
    for (let i = 0; i < nu; i++) {
      const j = (i + 1) % nu, ex = ox[j] - ox[i], ey = oy[j] - oy[i];
      const u = Math.min(1, Math.max(0, ((x - ox[i]) * ex + (y - oy[i]) * ey) / (ex * ex + ey * ey + 1e-12)));
      const dx = x - ox[i] - ex * u, dy = y - oy[i] - ey * u, d2 = dx * dx + dy * dy;
      if (d2 < m) m = d2;
    }
    return Math.sqrt(m);
  };
  const ringAt = (k) => { // anel k (1..K); anel K = contorno (compartilhado pela frente e pelo verso)
    const rho = Math.sin((k / K) * Math.PI / 2), f = [], b = [];
    for (let i = 0; i < nu; i++) {
      const a = (i / nu) * Math.PI * 2, r = rim[i] * rho, x = Math.cos(a) * r, y = cy + Math.sin(a) * r;
      const h = k === K ? 0 : cloudHeight(depth(x, y), x, y);
      f.push(put(x, y, h)); b.push(k === K ? f[i] : put(x, y, -h));
    }
    return [f, b];
  };
  const hc = cloudHeight(depth(0, cy), 0, cy);
  const cF = put(0, cy, hc);
  const cB = put(0, cy, -hc);
  const F = [null], B = [null];
  for (let k = 1; k <= K; k++) { const r = ringAt(k); F[k] = r[0]; B[k] = r[1]; }
  for (let i = 0; i < nu; i++) {
    const j = (i + 1) % nu;
    idx.push(cF, F[1][i], F[1][j]); idx.push(cB, B[1][j], B[1][i]);
    for (let k = 1; k < K; k++) {
      let a = F[k][i], b = F[k][j], c = F[k + 1][i], d = F[k + 1][j]; idx.push(a, c, b, b, c, d);
      a = B[k][i]; b = B[k][j]; c = B[k + 1][i]; d = B[k + 1][j]; idx.push(a, b, c, b, d, c);
    }
  }
  return { pos, col, idx };
}
function cloudGeometry(lite) {
  const m = cloudBuild(lite);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(m.pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(m.col, 3));
  g.setIndex(m.idx);
  g.computeVertexNormals(); // vértices compartilhados e sem emenda: normais contínuas e suaves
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
  scene.environmentIntensity = 0.6;

  scene.add(new AmbientLight(0xffffff, 0.15));
  const key = new PointLight(0xffe8e4, 60, 14, 2); key.position.set(-2.6, 2.4, 3.4); scene.add(key);
  const rim = new PointLight(0xffe2d6, 28, 14, 2); rim.position.set(3.2, -1.4, 2.2); scene.add(rim);

  // vidro/plástico polido: cor por vértice (claro -> escuro) + verniz transparente + reflexos do ambiente
  const mat = new MeshPhysicalMaterial({
    color: 0xffffff, vertexColors: true, metalness: 0.0, roughness: 0.14,
    clearcoat: 1, clearcoatRoughness: 0.03, reflectivity: 0.5, envMapIntensity: 0.7,
    emissive: new Color('#7a0010'), emissiveIntensity: 0.45,
  });
  const g = new Group();
  const cloud = new Mesh(cloudGeometry(lite), mat);
  cloud.scale.setScalar(0.86); cloud.position.y = 0.1;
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
    baseX = wide ? 1.75 : 0; baseY = wide ? 0.7 : (w / h < 0.8 ? 2.35 : 0.9); baseS = wide ? 0.78 : (w / h < 0.8 ? 0.5 : 0.8);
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
    cloud.scale.setScalar(0.86 * (1 + (reduced ? 0 : Math.sin(t * 0.9) * 0.012)));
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