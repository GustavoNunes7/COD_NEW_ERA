/*
 * COD New Era — Hero 3D
 * Nuvem volumétrica orgânica em vermelho glossy + poeira de dados.
 * Build local: npm run build:3d
 */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, Color, MeshPhysicalMaterial,
  ShaderMaterial, AdditiveBlending, PMREMGenerator, PointLight, AmbientLight,
  SRGBColorSpace, ACESFilmicToneMapping, MathUtils,
} from 'three';
import { RoomEnvironment } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js';
import { MarchingCubes } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/objects/MarchingCubes.js';

const RED = new Color('#ff2635');

function init(canvas, opts = {}) {
  const lite = !!opts.lite;
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: !lite, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { return null; }
  if (!renderer.getContext()) return null;

  const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.35 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.1, 50);
  camera.position.set(0, 0, 7.4);

  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.8;

  scene.add(new AmbientLight(0xffffff, 0.28));
  const key = new PointLight(0xff5260, 82, 16, 2);
  key.position.set(-2.8, 3.2, 4);
  scene.add(key);
  const fill = new PointLight(0xffa0a0, 34, 14, 2);
  fill.position.set(3.4, 0.4, 3.2);
  scene.add(fill);
  const rim = new PointLight(0xffffff, 24, 12, 2);
  rim.position.set(0, -2.6, 2.5);
  scene.add(rim);

  const material = new MeshPhysicalMaterial({
    color: RED, metalness: 0.18, roughness: 0.19,
    clearcoat: 1, clearcoatRoughness: 0.075,
    emissive: new Color('#65000b'), emissiveIntensity: 0.34,
  });

  // Marching Cubes cria uma superfície contínua: as partes arredondadas
  // se fundem em um único volume, sem furos, fitas ou contornos ocos.
  const resolution = lite ? 42 : 56;
  const cloud = new MarchingCubes(resolution, material, false, false, 12000);
  cloud.isolation = 78;
  cloud.position.set(0, 0, 0);
  cloud.scale.set(4.15, 2.55, 1.65);

  // Coordenadas normalizadas. Os metaballs se sobrepõem para formar
  // uma silhueta clássica de nuvem, com base larga e topo arredondado.
  const balls = [
    [0.23, 0.43, 0.50, 1.18],
    [0.39, 0.38, 0.50, 1.12],
    [0.56, 0.38, 0.50, 1.12],
    [0.73, 0.44, 0.50, 1.05],
    [0.31, 0.59, 0.50, 0.96],
    [0.49, 0.72, 0.50, 1.12],
    [0.68, 0.60, 0.50, 0.98],
  ];
  for (const [x, y, z, strength] of balls) cloud.addBall(x, y, z, strength, 12);
  cloud.update();
  scene.add(cloud);

  // Poeira de dados preservada ao redor do objeto.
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
  const N = lite ? 280 : 900;
  const positions = new Float32Array(N * 3);
  const sizes = new Float32Array(N);
  const seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const r = 2.5 + Math.pow(Math.random(), 0.7) * 4.3;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta) * 1.2;
    positions[i * 3 + 1] = r * Math.cos(phi) * 0.8;
    positions[i * 3 + 2] = Math.min(r * Math.sin(phi) * Math.sin(theta) - 1.5, 2.2);
    sizes[i] = Math.random() < 0.06 ? 2.2 + Math.random() * 2 : 0.35 + Math.random() * 0.9;
    seeds[i] = Math.random();
  }
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  dustGeometry.setAttribute('aSize', new (awaitImportFloat32BufferAttribute())(sizes, 1));
  dustGeometry.setAttribute('aSeed', new (awaitImportFloat32BufferAttribute())(seeds, 1));
  const dustMaterial = new ShaderMaterial({
    vertexShader: dustVS, fragmentShader: dustFS, transparent: true, depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: dpr * 26 }, uColor: { value: new Color('#ff5a4a') } },
  });
  const dust = new Points(dustGeometry, dustMaterial);
  scene.add(dust);

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let scrollP = 0, visible = true, running = false, raf = 0;
  let baseX = 0, baseY = 0, baseS = 1;
  const reduced = !!opts.reduced;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w / h < 0.8 ? 10.4 : w / h < 1.2 ? 8.6 : 7.4;
    const wide = w / h > 1.25;
    baseX = wide ? 1.65 : 0;
    baseY = wide ? 0.62 : (w / h < 0.8 ? 2.15 : 0.78);
    baseS = wide ? 0.82 : (w / h < 0.8 ? 0.62 : 0.82);
    camera.updateProjectionMatrix();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  const onMove = (event) => {
    mouse.tx = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.ty = (event.clientY / window.innerHeight) * 2 - 1;
  };
  if (!lite) window.addEventListener('pointermove', onMove, { passive: true });

  const startedAt = performance.now();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const t = (now - startedAt) / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.05;
    mouse.y += (mouse.ty - mouse.y) * 0.05;
    const float = reduced ? 0 : Math.sin(t * 0.8) * 0.075;
    cloud.rotation.y = mouse.x * 0.38 + (reduced ? 0 : Math.sin(t * 0.32) * 0.12);
    cloud.rotation.x = mouse.y * 0.18 + (reduced ? 0 : Math.cos(t * 0.28) * 0.045);
    cloud.position.set(baseX, baseY + float - scrollP * 0.72, 0);
    cloud.scale.set(baseS * 4.15 * (1 - scrollP * 0.18), baseS * 2.55 * (1 - scrollP * 0.18), baseS * 1.65);
    dust.rotation.y = t * 0.02 + mouse.x * 0.08;
    dust.rotation.x = mouse.y * 0.05;
    dustMaterial.uniforms.uTime.value = reduced ? 0 : t;
    key.position.x = -2.8 + mouse.x * 2;
    key.position.y = 3.2 - mouse.y * 1.4;
    renderer.render(scene, camera);
  }
  function start() {
    if (!running && visible && !document.hidden) {
      running = true;
      raf = requestAnimationFrame(frame);
    }
  }
  function stop() { running = false; cancelAnimationFrame(raf); }
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    visible ? start() : stop();
  });
  intersection.observe(canvas);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
  start();

  return {
    setScroll(value) { scrollP = MathUtils.clamp(value, 0, 1); },
    destroy() {
      stop();
      intersection.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onMove);
      cloud.geometry.dispose();
      dustGeometry.dispose();
      dustMaterial.dispose();
      material.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

// Helpers importados estaticamente abaixo para manter o bundle compacto.
