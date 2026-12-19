/*
 * NVIDIA Holiday Express — a 3D HTML5 Christmas tree demo.
 * three.js r169 · bloom · particles · reflective water · gift train · 3D NVIDIA logos
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Water } from 'three/addons/objects/Water.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------------------------------------------------------------- constants
// Mobile tier: iOS Safari's compositor has a presentation bug (pure-black
// tile bands across the canvas for a few frames during gestures — see the
// screen-recording analysis: fixed full-width band, RGB(0,0,0), recovers in
// 2-4 frames). The failure scales with per-frame GPU cost, so phones get a
// reduced tier: no MSAA, lower pixel ratio, lighter reflection/shadow maps.
const IS_MOBILE = window.matchMedia('(pointer: coarse)').matches ||
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

// Bloom tiers. Desktop always gets the full chain. Phones default to
// THREE-QUARTER resolution: 2.25x the pixels of the old half-res setting
// (sharper glow) while staying ~44% cheaper than full — inside the per-frame
// budget that keeps iOS Safari's compositor out of its black-tile-bug race
// window (the bug scales with per-frame GPU cost; b9's half-res + water was
// user-confirmed stable). ?bloom=half restores the old lighter setting,
// ?bloom=full the heavy chain, ?bloom=off drops the composer entirely.
const BLOOM_PARAM = new URLSearchParams(location.search).get('bloom');
const BLOOM_MODE = !IS_MOBILE ? 'full'
  : BLOOM_PARAM === 'off' ? 'off'
  : BLOOM_PARAM === 'full' ? 'full'
  : BLOOM_PARAM === 'half' ? 'half' : 'three-quarter';
const USE_COMPOSER = BLOOM_MODE !== 'off';
const BLOOM_SCALE = BLOOM_MODE === 'half' ? 0.5
  : BLOOM_MODE === 'three-quarter' ? 0.75 : 1.0;

// Water tiers. Desktop: full 1024² real-time reflections. Phones: the same
// Water addon at a 256² reflection RT with coarser ring geometry — the
// mirror pass re-renders the scene, and at 256² it is fill-cheap, keeping
// the per-frame budget inside the range b7/b8 proved stable on iPhone.
// ?water=off falls back to the static glossy ring (guaranteed-stable look).
const WATER_PARAM = new URLSearchParams(location.search).get('water');
const USE_WATER_REFLECTION = !IS_MOBILE || WATER_PARAM !== 'off';

// MSAA: on everywhere by default (?aa=off to drop). The renderer's
// `antialias` flag only affects the DIRECT canvas path; the composer path
// needs `samples` on its render targets (see the composer block) or the
// scene is un-antialiased regardless. Phones get AA back per user request —
// tile-based Apple GPUs resolve MSAA cheaply, and the flicker bug scaled
// with overall per-frame cost, not MSAA alone.
const AA_PARAM = new URLSearchParams(location.search).get('aa');
const USE_AA = AA_PARAM !== 'off';

const NVIDIA_GREEN = 0x76b900;
const GOLD = 0xffd166;
const ISLAND_R = 30;          // island radius
const DOME_R = 43;            // snow-globe glass radius
const DOME_CY = 15;           // dome center height — equator well above the base so the glass bulges like a ball
const DOME_THETA = Math.PI / 2 + 0.62; // glass wraps far past its equator -> spherical profile, seats into the base
const WATER_OUTER = 38;   // moat outer radius — pulled in from the glass so the dome can bulge around the scene
const ISLAND_TOP = 0.6;       // y of island surface
const TREE_BASE_Y = ISLAND_TOP;
const TREE_HEIGHT = 21;       // foliage top
const TRACK_R = 20;           // train track radius
const TRAIN_Y = ISLAND_TOP;
const PALETTE = [0xff3355, 0xffd166, NVIDIA_GREEN, 0x66ccff, 0xff88dd, 0xffffff, 0xff9a3c];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// envelope radius of the tree foliage at height y (approximation of cone stack)
function treeRadiusAt(y) {
  const t = THREE.MathUtils.clamp((y - 2.2) / (TREE_HEIGHT - 1.4), 0, 1);
  return Math.max(0.5, 7.6 * Math.pow(1 - t, 1.15));
}

// ---------------------------------------------------------------- renderer / scene
const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: USE_AA, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_MOBILE ? 1.0 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !IS_MOBILE; // phones: skip the whole shadow-map pass
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.82;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060f);
scene.fog = new THREE.FogExp2(0x060a16, 0.0075);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 600);
camera.position.set(0, 20, 80);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 14, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.55;
controls.minDistance = 14;
controls.maxDistance = 110;
controls.maxPolarAngle = 1.5;

// debug/verification hook: ?cam=x,y,z[,tx,ty,tz] overrides the camera for screenshots
{
  const cam = new URLSearchParams(location.search).get('cam');
  if (cam) {
    const v = cam.split(',').map(Number);
    if (v.length >= 3 && v.every(Number.isFinite)) {
      camera.position.set(v[0], v[1], v[2]);
      controls.target.set(v[3] ?? 0, v[4] ?? 9, v[5] ?? 0);
      controls.autoRotate = false;
    }
  }
}

// environment map for reflective ornaments
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// ---------------------------------------------------------------- lights
scene.add(new THREE.HemisphereLight(0x2a3f66, 0x0a0e18, 0.16));
scene.add(new THREE.AmbientLight(0x18243c, 0.1));

const moonLight = new THREE.DirectionalLight(0xa8bcff, 1.0);
moonLight.position.set(-90, 110, -70);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(IS_MOBILE ? 1024 : 2048, IS_MOBILE ? 1024 : 2048);
moonLight.shadow.camera.left = -45;
moonLight.shadow.camera.right = 45;
moonLight.shadow.camera.top = 45;
moonLight.shadow.camera.bottom = -45;
moonLight.shadow.camera.far = 320;
moonLight.shadow.bias = -0.0004;
moonLight.shadow.normalBias = 0.02;
moonLight.shadow.radius = 7;      // VSM blur kernel -> soft penumbrae
moonLight.shadow.blurSamples = 16;
moonLight.shadow.camera.updateProjectionMatrix();
scene.add(moonLight);

// cool rim light from behind-right to separate silhouettes from the sky
const rimLight = new THREE.DirectionalLight(0x7fa8ff, 0.45);
rimLight.position.set(70, 55, 85);
scene.add(rimLight);

const treeGlow = new THREE.PointLight(0xffc46b, 70, 55, 1.8);
treeGlow.position.set(0, 10, 0);
scene.add(treeGlow);

const starLight = new THREE.PointLight(0xffe08a, 60, 70, 1.7);
starLight.position.set(0, TREE_BASE_Y + TREE_HEIGHT + 1.6, 0);
scene.add(starLight);

// ---------------------------------------------------------------- textures (procedural)
function makeSpriteTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.4, inner.replace('1)', '0.6)'));
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const snowSprite = makeSpriteTexture();

function makeSnowGroundTexture() {
  // soft mottled snow with fine grain so the ground is not a flat sheet
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#aab6ca';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const r = 20 + Math.random() * 70;
    const col = Math.random() > 0.5 ? '205,216,232' : '140,155,180';
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${col},0.08)`);
    grad.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 16000; i++) {
    const v = Math.random() > 0.5 ? 235 : 120;
    g.fillStyle = `rgba(${v},${v},${v},0.04)`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWaterNormals(size = 512) {
  // tileable value-noise octaves -> smooth, organic ripple normals
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);

  const makeLattice = (n) => {
    const a = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) a[i] = Math.random();
    return a;
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  const sample = (lat, n, u, v) => {
    // bilinear with wrap; u,v in [0,1)
    const x = u * n, y = v * n;
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = smooth(x - ix), fy = smooth(y - iy);
    const x0 = ((ix % n) + n) % n, x1 = (x0 + 1) % n;
    const y0 = ((iy % n) + n) % n, y1 = (y0 + 1) % n;
    const a = lat[y0 * n + x0], b = lat[y0 * n + x1];
    const cc = lat[y1 * n + x0], d = lat[y1 * n + x1];
    return a + (b - a) * fx + (cc - a) * fy + (a - b - cc + d) * fx * fy;
  };
  const octaves = [
    { n: 8, amp: 1.0, lat: makeLattice(8) },
    { n: 16, amp: 0.7, lat: makeLattice(16) },
    { n: 32, amp: 0.5, lat: makeLattice(32) },
    { n: 64, amp: 0.3, lat: makeLattice(64) },
  ];

  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let val = 0;
      for (const o of octaves) val += o.amp * sample(o.lat, o.n, u, v);
      h[y * size + x] = val;
    }
  }

  const s = 4.0; // slope strength
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xl = h[y * size + ((x - 1 + size) % size)];
      const xr = h[y * size + ((x + 1) % size)];
      const yu = h[((y - 1 + size) % size) * size + x];
      const yd = h[((y + 1) % size) * size + x];
      const dx = (xr - xl) * s;
      const dy = (yd - yu) * s;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * size + x) * 4;
      img.data[i] = (-dx / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (-dy / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeNeedleTexture() {
  // procedural pine-needle strokes for foliage relief
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#0e3d20';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 256, y = Math.random() * 256;
    const len = 4 + Math.random() * 7;
    const a = Math.PI / 2 + (Math.random() - 0.5) * 1.3;
    const shade = Math.random();
    g.strokeStyle = shade < 0.45 ? 'rgba(5,24,12,0.55)'
      : shade < 0.8 ? 'rgba(40,100,55,0.5)' : 'rgba(105,160,92,0.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------- soft contact shadows
// radial-gradient blob decals (moon-shadow direction) — read as soft shadows
// everywhere regardless of shadow-map support
const SHADOW_DIR = { x: 0.79, z: 0.61 }; // horizontal moon-shadow direction
const blobTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(8,14,28,0.8)');
  grad.addColorStop(0.55, 'rgba(8,14,28,0.44)');
  grad.addColorStop(1, 'rgba(8,14,28,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const blobGeo = new THREE.PlaneGeometry(1, 1);
function addBlob(parent, x, y, z, size, opacity = 1) {
  const m = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({
    map: blobTex, transparent: true, depthWrite: false, opacity,
    // decal bias: win the depth test against the ground they sit on even
    // when the depth buffer is coarse (16-bit on many mobile GPUs)
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.scale.set(size, size, 1);
  m.renderOrder = 2;
  parent.add(m);
  return m;
}

function makeCandyStripeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#e02434';
  g.lineWidth = 12;
  for (let i = -64; i < 128; i += 32) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 64, 64);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------- sky: stars + moon
{
  const starGeo = new THREE.BufferGeometry();
  const N = 1800;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const v = new THREE.Vector3().randomDirection();
    v.y = Math.abs(v.y) * 0.9 + 0.08;
    v.normalize().multiplyScalar(rand(260, 420));
    pos.set([v.x, v.y, v.z], i * 3);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xcdd8ff, size: 1.6, sizeAttenuation: false,
    transparent: true, opacity: 0.9, fog: false,
  }));
  scene.add(stars);
}
{
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(7, 32, 32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.55, 1.35), fog: false })
  );
  moon.position.set(-150, 120, -190);
  scene.add(moon);
}

// ---------------------------------------------------------------- island + water
{
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(ISLAND_R, ISLAND_R + 5, 3, 72),
    new THREE.MeshStandardMaterial({ map: makeSnowGroundTexture(), color: 0xffffff, roughness: 0.92, metalness: 0.02 })
  );
  island.position.y = ISLAND_TOP - 1.5;
  island.receiveShadow = true;
  scene.add(island);

  if (!USE_WATER_REFLECTION) {
    // ?water=off: glossy static ring (the guaranteed-stable b8 look)
    const water = new THREE.Mesh(
      new THREE.RingGeometry(ISLAND_R + 0.6, WATER_OUTER, 96, 8),
      new THREE.MeshStandardMaterial({
        color: 0x10425e, metalness: 0.95, roughness: 0.12, envMapIntensity: 1.5,
      })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.02;
    scene.add(water);
    scene.userData.water = null;
  } else {
    // real-time mirror reflections, scaled down on phones (see WATER tiers)
    const waterNormals = makeWaterNormals(IS_MOBILE ? 256 : 512);
    const water = new Water(
      new THREE.RingGeometry(ISLAND_R + 0.6, WATER_OUTER, IS_MOBILE ? 48 : 96, IS_MOBILE ? 12 : 48),
      {
        textureWidth: IS_MOBILE ? 256 : 1024,
        textureHeight: IS_MOBILE ? 256 : 1024,
        waterNormals,
        sunDirection: moonLight.position.clone().normalize(),
        sunColor: 0xd6e4ff,
        waterColor: 0x10425e,
        distortionScale: 6.0,
        alpha: 0.94,
        fog: true,
      }
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.02;
    // ripple tiling density: user preference — 1.0 (very broad, lazy swells).
    // History: 5.0 too dense, 3.0 natural, 2.0 sparse, 1.0 = current pick.
    water.material.uniforms['size'].value = 1.0;
    scene.add(water);
    scene.userData.water = water;
  }
}

// ---------------------------------------------------------------- snow-globe dome
{
  const glassMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(0x9fc4ff) },
      uLightDir: { value: new THREE.Vector3(-90, 110, -70).normalize() },
      uLightColor: { value: new THREE.Color(0xa8bcff) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vW;
      void main() {
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uLightDir;
      uniform vec3 uLightColor;
      varying vec3 vN;
      varying vec3 vW;
      void main() {
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vW);
        // Fresnel rim. NdV is clamped to [0,1] first, so (1-NdV) is never
        // negative and pow() can't NaN (the day4 black-patch bug) even on
        // fast-math GPUs where dot(normalize,normalize) rounds past 1.0.
        float NdV = clamp(dot(N, V), 0.0, 1.0);
        float fres = pow(1.0 - NdV, 3.0);
        // Fake environment reflection: cool sky above, deep night below, driven
        // by the reflection vector's height — a glossy sheen that shifts as the
        // camera orbits, which is what makes it read as glass.
        vec3 R = reflect(-V, N);
        float skyMix = smoothstep(-0.35, 0.55, R.y);
        vec3 env = mix(vec3(0.015, 0.03, 0.07), vec3(0.34, 0.50, 0.78), skyMix);
        // Moonlight: one sharp specular glint + a broad sheen.
        vec3 H = normalize(uLightDir + V);
        float ndh = clamp(dot(N, H), 0.0, 1.0);
        float spec = pow(ndh, 90.0);
        float sheen = pow(ndh, 12.0) * 0.15;
        vec3 col = uColor * 0.06
                 + env * (0.18 + 0.62 * fres)
                 + uLightColor * (spec * 1.6 + sheen);
        float a = 0.035 + fres * 0.55 + spec * 0.9 + sheen * 0.5;
        a = clamp(a, 0.0, 0.95);
        gl_FragColor = vec4(col, a);
      }`,
  });
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(DOME_R, 96, 48, 0, Math.PI * 2, 0, DOME_THETA),
    glassMat
  );
  dome.position.y = DOME_CY;
  dome.renderOrder = 20;
  scene.add(dome);

  // Snow-globe base: a solid pedestal the glass sphere seats INTO, so the globe
  // reads as a ball cradled by its base (not a dome resting on a plinth). The
  // dome wraps past its equator (DOME_THETA) and its inward-curving rim drops
  // into this drum; the top sits just under the waterline.
  const baseTopY = -1.5;
  const baseBotY = DOME_CY + DOME_R * Math.cos(DOME_THETA) - 0.6;
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(40, 42, baseTopY - baseBotY, 96),
    new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.5, metalness: 0.15 })
  );
  base.position.y = (baseTopY + baseBotY) / 2;
  scene.add(base);

  // gold trim ring where the glass meets the base
  const trim = new THREE.Mesh(
    new THREE.TorusGeometry(40, 0.4, 16, 128),
    new THREE.MeshStandardMaterial({ color: 0xd8b25a, roughness: 0.25, metalness: 0.9 })
  );
  trim.rotation.x = Math.PI / 2;
  trim.position.y = baseTopY;
  scene.add(trim);
}

// keep a particle inside the globe (center at y = DOME_CY)
function clampToDome(arr, i3, rIn) {
  const dx = arr[i3], dy = arr[i3 + 1] - DOME_CY, dz = arr[i3 + 2];
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > rIn * rIn) {
    const s = rIn / Math.sqrt(d2);
    arr[i3] = dx * s;
    arr[i3 + 1] = dy * s + DOME_CY;
    arr[i3 + 2] = dz * s;
  }
}
// spawn a flake near the top of the globe
function respawnFlakeTop(arr, i3, rMax) {
  const r = Math.sqrt(Math.random()) * rMax;
  const a = rand(0, Math.PI * 2);
  const yTop = Math.sqrt(Math.max(1, rMax * rMax - r * r));
  arr[i3] = Math.cos(a) * r;
  arr[i3 + 1] = yTop * rand(0.8, 0.98) + DOME_CY;
  arr[i3 + 2] = Math.sin(a) * r;
}

// ---------------------------------------------------------------- snow drifts on the ground
{
  const driftMat = new THREE.MeshStandardMaterial({ color: 0xb9c6da, roughness: 0.95 });
  const driftGeo = new THREE.SphereGeometry(1, 16, 12);
  const spots = [];
  for (let i = 0; i < 7; i++) {
    const a = rand(0, Math.PI * 2);
    const r = rand(2.2, 4.5);
    spots.push([Math.cos(a) * r, Math.sin(a) * r, rand(0.9, 1.9)]);
  }
  for (let i = 0; i < 14; i++) {
    const a = rand(0, Math.PI * 2);
    const r = rand(8, 28);
    spots.push([Math.cos(a) * r, Math.sin(a) * r, rand(0.7, 2.1)]);
  }
  spots.forEach(([x, z, s]) => {
    const d = new THREE.Mesh(driftGeo, driftMat);
    d.position.set(x, ISLAND_TOP - s * 0.25, z);
    d.scale.set(s, s * 0.32, s * rand(0.8, 1.3));
    d.rotation.y = rand(0, Math.PI);
    d.receiveShadow = true;
    d.castShadow = true;
    scene.add(d);
    addBlob(scene, x + SHADOW_DIR.x * s * 0.35, ISLAND_TOP + 0.06, z + SHADOW_DIR.z * s * 0.35, s * 2.6, 0.7);
  });
}

// ---------------------------------------------------------------- pine trees around the island
const needleTex = makeNeedleTexture();
{
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3320, roughness: 0.9 });
  const pineMat = new THREE.MeshStandardMaterial({ map: needleTex, color: 0x93a89a, roughness: 0.8 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xa9b8d2, roughness: 0.9 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand(-0.2, 0.2);
    const r = rand(24.5, 28);
    const s = rand(0.7, 1.5);
    const pine = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 1.6, 8), trunkMat);
    trunk.position.y = 0.8;
    pine.add(trunk);
    for (let k = 0; k < 3; k++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.9 - k * 0.5, 2.2, 10), pineMat);
      cone.position.y = 2.0 + k * 1.35;
      cone.castShadow = true;
      pine.add(cone);
      const cap = new THREE.Mesh(new THREE.ConeGeometry((1.9 - k * 0.5) * 0.55, 0.5, 10), snowMat);
      cap.position.y = 2.75 + k * 1.35;
      pine.add(cap);
    }
    pine.position.set(Math.cos(a) * r, ISLAND_TOP, Math.sin(a) * r);
    pine.scale.setScalar(s);
    scene.add(pine);
    addBlob(pine, (SHADOW_DIR.x * 1.1) / s, 0.06 / s, (SHADOW_DIR.z * 1.1) / s, 4.8 / s, 0.85);
  }
}

// ---------------------------------------------------------------- the Christmas tree
const tree = new THREE.Group();
scene.add(tree);
addBlob(tree, SHADOW_DIR.x * 2.6, ISLAND_TOP + 0.06, SHADOW_DIR.z * 2.6, 17, 0.8);
{
  // trunk
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 1.1, 3.4, 12),
    new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 0.95 })
  );
  trunk.position.y = TREE_BASE_Y + 1.7;
  trunk.castShadow = true;
  tree.add(trunk);

  // foliage: stacked cones
  const LAYERS = 7;
  const foliageMat = new THREE.MeshStandardMaterial({
    map: needleTex, bumpMap: needleTex, bumpScale: 0.3,
    color: 0xffffff, roughness: 0.72, metalness: 0.05, envMapIntensity: 0.3,
  });
  for (let i = 0; i < LAYERS; i++) {
    const t = i / (LAYERS - 1);
    const yBottom = 2.4 + t * 13.6;
    const h = 6.0 - t * 3.6;
    const r = 7.4 * (1 - t * 0.8);
    const mat = foliageMat.clone();
    mat.color.offsetHSL(rand(-0.012, 0.012), rand(-0.05, 0.05), rand(-0.02, 0.03));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 40), mat);
    cone.position.y = TREE_BASE_Y + yBottom + h / 2;
    cone.castShadow = true;
    cone.receiveShadow = true;
    tree.add(cone);
  }

  // shiny reflective ornaments, distributed at UNIFORM arc-length spacing along
  // a spiral. The old constant-angle-step spiral packed balls at the narrow top
  // (consecutive spacing fell to ~0.17 vs a 0.84 diameter -> overlapping
  // clusters + "touching pairs" from the i%2 angle offset) while leaving the
  // wide base sparse (up to ~6.3 apart). Resampling by arc length gives every
  // ball the same breathing room no matter how narrow the tree is at that height.
  const ornGeo = new THREE.SphereGeometry(0.42, 24, 20);
  const capGeo = new THREE.CylinderGeometry(0.1, 0.13, 0.18, 10);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 1, roughness: 0.25 });
  const ornColors = [0xd22b3a, GOLD, 0xc0c8d8, 0x2f6fd8, 0x2fae5e, 0xb44ae0, 0xff7a29];
  const ORN_TURNS = 6.5;
  const ORN_SPACING = 1.8;   // target center-to-center distance (ball diameter 0.84)
  // dense spiral path (no pair offset — uniform resampling handles spacing)
  const ornPts = [];
  const ORN_SAMPLES = 600;
  for (let i = 0; i <= ORN_SAMPLES; i++) {
    const t = i / ORN_SAMPLES;
    const y = TREE_BASE_Y + 3.2 + t * (TREE_HEIGHT - 4.6);
    const a = t * Math.PI * 2 * ORN_TURNS;
    const r = treeRadiusAt(y) + 0.18;
    ornPts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  // cumulative arc length along the spiral
  const ornCum = [0];
  for (let i = 1; i < ornPts.length; i++) {
    ornCum.push(ornCum[i - 1] + ornPts[i].distanceTo(ornPts[i - 1]));
  }
  const ornLen = ornCum[ornCum.length - 1];
  const ORN = Math.max(10, Math.round(ornLen / ORN_SPACING));
  let ornSeg = 0;
  for (let i = 0; i < ORN; i++) {
    const target = (i / (ORN - 1)) * ornLen;   // uniform arc-length positions
    while (ornSeg < ornCum.length - 2 && ornCum[ornSeg + 1] < target) ornSeg++;
    const span = ornCum[ornSeg + 1] - ornCum[ornSeg];
    const f = span > 0 ? (target - ornCum[ornSeg]) / span : 0;
    const p = ornPts[ornSeg].clone().lerp(ornPts[ornSeg + 1], f);
    const color = pick(ornColors);
    const mat = new THREE.MeshPhysicalMaterial({
      color, metalness: 1.0, roughness: rand(0.04, 0.16),
      clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.6,
    });
    const orb = new THREE.Mesh(ornGeo, mat);
    orb.position.copy(p);
    orb.castShadow = true;
    tree.add(orb);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(p.x, p.y + 0.46, p.z);
    tree.add(cap);
  }

  // golden helix string lights (wire + glowing bulbs)
  const helixPts = [];
  const TURNS = 9;
  const STEPS = 260;
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const y = TREE_BASE_Y + 2.8 + t * (TREE_HEIGHT - 3.4);
    const a = t * Math.PI * 2 * TURNS;
    const r = treeRadiusAt(y) + 0.3;
    helixPts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  const helixCurve = new THREE.CatmullRomCurve3(helixPts);
  const wire = new THREE.Mesh(
    new THREE.TubeGeometry(helixCurve, 520, 0.03, 6, false),
    new THREE.MeshStandardMaterial({ color: 0x3a2f14, roughness: 0.6, metalness: 0.4 })
  );
  tree.add(wire);

  const bulbGeo = new THREE.SphereGeometry(0.11, 10, 10);
  const bulbMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, 90);
  const m = new THREE.Matrix4();
  const bulbColors = [
    new THREE.Color(2.2, 1.7, 0.9),   // warm HDR white-gold
    new THREE.Color(2.4, 0.5, 0.55),  // red
    new THREE.Color(1.2, 2.3, 0.5),   // NVIDIA-ish green
    new THREE.Color(0.8, 1.6, 2.6),   // icy blue
  ];
  for (let i = 0; i < 90; i++) {
    const t = i / 89;
    const p = helixCurve.getPoint(t);
    m.makeTranslation(p.x, p.y, p.z);
    bulbs.setMatrixAt(i, m);
    bulbs.setColorAt(i, bulbColors[i % bulbColors.length]);
  }
  bulbs.instanceColor.needsUpdate = true;
  tree.add(bulbs);
  // per-instance base colors + scratch color so the animate loop can run a
  // brightness "chase" wave along the helix without allocating
  const bulbBase = [];
  for (let i = 0; i < 90; i++) bulbBase.push(bulbColors[i % bulbColors.length].clone());
  scene.userData.treeBulbs = { mesh: bulbs, base: bulbBase, tmp: new THREE.Color() };

  // star topper
  const starShape = new THREE.Shape();
  const R1 = 1.7, R2 = 0.72;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? R1 : R2;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(x, y); else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const star = new THREE.Mesh(
    new THREE.ExtrudeGeometry(starShape, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 2 }),
    new THREE.MeshStandardMaterial({
      color: 0xffdf8a, emissive: 0xffc94d, emissiveIntensity: 2.6,
      metalness: 0.8, roughness: 0.25, toneMapped: true,
    })
  );
  star.position.y = TREE_BASE_Y + TREE_HEIGHT + 1.4;
  star.geometry.center();
  tree.add(star);
  scene.userData.star = star;
}

// Day 5: the taller dome (equator y=15, top y=58) left the tree reading small —
// its star topped out at ~41% of the visible glass, so the proportions looked off.
// Scale the whole tree group so foliage, ornaments, helix lights and star grow
// together; the uniform arc-length bauble spacing is preserved because spacing and
// ball size scale as one. Base stays planted on the island; the scene-level
// starLight (not a child of the group) follows the star up.
const TREE_SCALE = 1.4;
tree.scale.setScalar(TREE_SCALE);
tree.position.y = ISLAND_TOP * (1 - TREE_SCALE);
starLight.position.y = TREE_SCALE * (TREE_BASE_Y + TREE_HEIGHT + 1.6) + ISLAND_TOP * (1 - TREE_SCALE);

// ---------------------------------------------------------------- gifts under the tree
function makeGift(w, h, d, color, ribbonColor) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25 })
  );
  box.position.y = h / 2;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  const ribMat = new THREE.MeshStandardMaterial({ color: ribbonColor, roughness: 0.3, metalness: 0.6 });
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.09), ribMat);
  r1.position.y = h / 2;
  g.add(r1);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, h + 0.02, d + 0.02), ribMat);
  r2.position.y = h / 2;
  g.add(r2);
  const bow = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), ribMat);
  bow.position.y = h + 0.08;
  g.add(bow);
  return g;
}
{
  const giftColors = [0xd22b3a, 0x2f6fd8, NVIDIA_GREEN, GOLD, 0xb44ae0, 0xff7a29, 0x18a2a2];
  for (let i = 0; i < 16; i++) {
    const a = rand(0, Math.PI * 2);
    const r = rand(2.6, 8.5);
    const s = rand(0.55, 1.25);
    const gift = makeGift(s, s * rand(0.7, 1.1), s, pick(giftColors), pick(giftColors));
    gift.position.set(Math.cos(a) * r, ISLAND_TOP, Math.sin(a) * r);
    addBlob(scene, gift.position.x + SHADOW_DIR.x * 0.35, ISLAND_TOP + 0.06, gift.position.z + SHADOW_DIR.z * 0.35, s * 2.1, 0.8);
    gift.rotation.y = rand(0, Math.PI * 2);
    scene.add(gift);
  }
}

// ---------------------------------------------------------------- candy canes + snowman
{
  const stripeTex = makeCandyStripeTexture();
  const caneMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.25, metalness: 0.1 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const cane = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.2, 12), caneMat);
    stick.position.y = 1.6;
    cane.add(stick);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.14, 10, 20, Math.PI), caneMat);
    hook.position.set(0.45, 3.2, 0);
    // NO rotation here: the default arc (u = 0..PI) is the UPPER half-ring,
    // which arches from the stick top (0, 3.2) over (0.45, 3.65) to the free
    // end at (0.9, 3.2) — a proper shepherd's crook. The old rotation.z = PI
    // flipped it into a downward-bulging "U" (upside-down candy cane).
    cane.add(hook);
    cane.position.set(Math.cos(a) * 10.5, ISLAND_TOP, Math.sin(a) * 10.5);
    addBlob(scene, cane.position.x + SHADOW_DIR.x * 0.25, ISLAND_TOP + 0.06, cane.position.z + SHADOW_DIR.z * 0.25, 1.7, 0.8);
    cane.rotation.y = rand(0, Math.PI * 2);
    cane.rotation.z = rand(-0.12, 0.12);
    cane.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(cane);
  }

  // snowman
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xc2cfe4, roughness: 0.75 });
  const sm = new THREE.Group();
  const sizes = [1.15, 0.85, 0.58];
  let sy = 0;
  sizes.forEach((r, i) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 20), snowMat);
    sy += r * (i === 0 ? 0.92 : 1.7);
    s.position.y = sy;
    s.castShadow = true;
    sm.add(s);
  });
  const headY = sy;
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.55, 10),
    new THREE.MeshStandardMaterial({ color: 0xff7a29, roughness: 0.5 })
  );
  nose.position.set(0, headY, 0.62);
  nose.rotation.x = Math.PI / 2;
  sm.add(nose);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.4 });
  [-0.2, 0.2].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeMat);
    eye.position.set(x, headY + 0.18, 0.52);
    sm.add(eye);
  });
  const armMat = new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 0.9 });
  [-1, 1].forEach((s) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.3, 6), armMat);
    // mid-torso height so both arms clear the middle snowball
    arm.position.set(s * 0.92, sizes[0] * 0.92 + sizes[1] * 1.7 + 0.25, 0);
    arm.rotation.z = s * -1.1;
    sm.add(arm);
  });
  const scarf = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.15, 10, 24),
    new THREE.MeshStandardMaterial({ color: 0xd22b3a, roughness: 0.7 })
  );
  // sits at the NECK (below the head), not buried inside the bottom snowball
  scarf.position.y = headY - 0.44;
  scarf.rotation.x = Math.PI / 2;
  sm.add(scarf);
  sm.position.set(13.5, ISLAND_TOP, 9);
  sm.rotation.y = -0.35;
  scene.add(sm);
  addBlob(scene, sm.position.x + SHADOW_DIR.x * 0.5, ISLAND_TOP + 0.06, sm.position.z + SHADOW_DIR.z * 0.5, 3.4, 0.85);
}

// ---------------------------------------------------------------- the gift train
const train = new THREE.Group();
scene.add(train);
const trainWheels = [];
let smokeOrigin = new THREE.Vector3();
{
  // track: ballast ring, sleepers, twin rails
  const ballast = new THREE.Mesh(
    new THREE.RingGeometry(TRACK_R - 1.1, TRACK_R + 1.1, 128),
    new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.95 })
  );
  ballast.rotation.x = -Math.PI / 2;
  ballast.position.y = ISLAND_TOP + 0.04;
  ballast.receiveShadow = true;
  train.add(ballast);

  const sleeperGeo = new THREE.BoxGeometry(1.7, 0.12, 0.42);
  const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x4a3624, roughness: 0.9 });
  const SLEEPERS = 110;
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, SLEEPERS);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < SLEEPERS; i++) {
    const a = (i / SLEEPERS) * Math.PI * 2;
    q.setFromAxisAngle(up, -a);
    m4.compose(
      new THREE.Vector3(Math.cos(a) * TRACK_R, ISLAND_TOP + 0.09, Math.sin(a) * TRACK_R),
      q, new THREE.Vector3(1, 1, 1)
    );
    sleepers.setMatrixAt(i, m4);
  }
  sleepers.receiveShadow = true;
  train.add(sleepers);

  const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b5, metalness: 0.95, roughness: 0.3 });
  [-0.45, 0.45].forEach((off) => {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(TRACK_R + off, 0.06, 8, 160), railMat);
    rail.rotation.x = -Math.PI / 2;
    rail.position.y = ISLAND_TOP + 0.2;
    train.add(rail);
  });

  // ---- materials
  const greenMat = new THREE.MeshStandardMaterial({ color: NVIDIA_GREEN, metalness: 0.65, roughness: 0.3 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x14181f, metalness: 0.6, roughness: 0.45 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x8a1f2b, metalness: 0.7, roughness: 0.35 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 1, roughness: 0.25 });
  const wheelGeoCache = {};
  const wheel = (r, x, y, z) => {
    const key = r.toFixed(2);
    if (!wheelGeoCache[key]) wheelGeoCache[key] = new THREE.CylinderGeometry(r, r, 0.14, 18).rotateZ(Math.PI / 2);
    const w = new THREE.Mesh(wheelGeoCache[key], wheelMat);
    w.position.set(x, y, z);
    trainWheels.push(w);
    return w;
  };

  // ---- festive train lights (HDR bulbs that feed the bloom)
  const trainLightMats = [];
  function trainBulb(r = 0.09) {
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    trainLightMats.push({ mat, hue: Math.random(), phase: rand(0, Math.PI * 2), speed: rand(0.6, 1.4) });
    return new THREE.Mesh(new THREE.SphereGeometry(r, 8, 8), mat);
  }
  function addBulbRow(parent, x, y, z0, z1, count, r) {
    for (let i = 0; i < count; i++) {
      const b = trainBulb(r);
      b.position.set(x, y, count === 1 ? (z0 + z1) / 2 : THREE.MathUtils.lerp(z0, z1, i / (count - 1)));
      parent.add(b);
    }
  }
  scene.userData.trainLightMats = trainLightMats;

  // ---- locomotive (forward = +z)
  const loco = new THREE.Group();
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.5, 4.6), darkMat);
  chassis.position.y = 0.62;
  chassis.castShadow = true;
  loco.add(chassis);
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 2.7, 20).rotateX(Math.PI / 2), greenMat);
  boiler.position.set(0, 1.35, 0.55);
  boiler.castShadow = true;
  loco.add(boiler);
  const smokebox = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.55, 20).rotateX(Math.PI / 2), darkMat);
  smokebox.position.set(0, 1.35, 2.05);
  loco.add(smokebox);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.95, 14), darkMat);
  chimney.position.set(0, 2.35, 1.95);
  loco.add(chimney);
  const chimneyRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 8, 18), goldMat);
  chimneyRim.position.set(0, 2.82, 1.95);
  chimneyRim.rotation.x = Math.PI / 2;
  loco.add(chimneyRim);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 14), goldMat);
  dome.position.set(0, 2.12, 0.6);
  loco.add(dome);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.55, 1.5), greenMat);
  cab.position.set(0, 1.72, -1.5);
  cab.castShadow = true;
  loco.add(cab);
  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.14, 1.8), darkMat);
  cabRoof.position.set(0, 2.56, -1.5);
  loco.add(cabRoof);
  // headlight
  const headlight = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 12, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 1.8), toneMapped: false })
  );
  headlight.position.set(0, 1.95, 2.35);
  loco.add(headlight);
  const headlamp = new THREE.PointLight(0xffd9a0, 14, 16, 1.8);
  headlamp.position.set(0, 1.95, 2.7);
  loco.add(headlamp);
  // golden "NVIDIA" plate on the cab side
  [-1, 1].forEach((s) => {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 1.1), goldMat);
    plate.position.set(s * 1.1, 1.75, -1.5);
    loco.add(plate);
  });
  // wheels
  loco.add(wheel(0.42, 0.95, 0.42, 1.5), wheel(0.42, -0.95, 0.42, 1.5));
  loco.add(wheel(0.42, 0.95, 0.42, 0.2), wheel(0.42, -0.95, 0.42, 0.2));
  loco.add(wheel(0.42, 0.95, 0.42, -1.1), wheel(0.42, -0.95, 0.42, -1.1));
  loco.add(wheel(0.55, 0.95, 0.55, -2.0), wheel(0.55, -0.95, 0.55, -2.0));
  // cab roof festoon rows + smokebox bulb ring
  addBulbRow(loco, 1.08, 2.66, -2.2, -0.8, 5, 0.08);
  addBulbRow(loco, -1.08, 2.66, -2.2, -0.8, 5, 0.08);
  for (let i = 0; i < 10; i++) {
    const b = trainBulb(0.07);
    const a = (i / 10) * Math.PI * 2;
    b.position.set(Math.cos(a) * 0.92, 1.35 + Math.sin(a) * 0.92, 2.34);
    loco.add(b);
  }
  addBlob(loco, 0, 0.07, 0, 5.2, 0.9);
  train.add(loco);
  train.userData.loco = loco;

  // ---- wagons with gifts
  const WAGONS = 6;
  const WAGON_LEN = 2.9;
  const GAP = 0.55;
  const wagons = [];
  for (let i = 0; i < WAGONS; i++) {
    const wagon = new THREE.Group();
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, WAGON_LEN), new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? 0x7a1f2b : 0x1f4a2b, roughness: 0.6, metalness: 0.2,
    }));
    bed.position.y = 0.78;
    bed.castShadow = true;
    wagon.add(bed);
    // hook bar
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, GAP + 0.4, 8).rotateX(Math.PI / 2), darkMat);
    bar.position.set(0, 0.6, -WAGON_LEN / 2 - GAP / 2);
    wagon.add(bar);
    // wheels
    wagon.add(wheel(0.3, 0.85, 0.3, WAGON_LEN / 2 - 0.5), wheel(0.3, -0.85, 0.3, WAGON_LEN / 2 - 0.5));
    wagon.add(wheel(0.3, 0.85, 0.3, -WAGON_LEN / 2 + 0.5), wheel(0.3, -0.85, 0.3, -WAGON_LEN / 2 + 0.5));
    // gifts on the flatbed
    const giftColors = [0xd22b3a, 0x2f6fd8, NVIDIA_GREEN, GOLD, 0xb44ae0, 0xff7a29, 0x18a2a2, 0xffffff];
    const nGifts = 3 + (i % 2);
    for (let g = 0; g < nGifts; g++) {
      const s = rand(0.45, 0.8);
      const gift = makeGift(s, s * rand(0.75, 1.15), s, pick(giftColors), pick(giftColors));
      gift.position.set(rand(-0.45, 0.45), 0.92, rand(-WAGON_LEN / 2 + 0.5, WAGON_LEN / 2 - 0.5));
      gift.rotation.y = rand(0, Math.PI * 2);
      wagon.add(gift);
    }
    // corner lanterns on poles
    [[0.9, WAGON_LEN / 2 - 0.2], [-0.9, WAGON_LEN / 2 - 0.2], [0.9, -WAGON_LEN / 2 + 0.2], [-0.9, -WAGON_LEN / 2 + 0.2]].forEach(([x, z]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6), darkMat);
      pole.position.set(x, 1.25, z);
      wagon.add(pole);
      const l = trainBulb(0.11);
      l.position.set(x, 1.62, z);
      wagon.add(l);
    });
    // festoon strings along both bed edges
    addBulbRow(wagon, 0.98, 0.98, -WAGON_LEN / 2 + 0.3, WAGON_LEN / 2 - 0.3, 4, 0.06);
    addBulbRow(wagon, -0.98, 0.98, -WAGON_LEN / 2 + 0.3, WAGON_LEN / 2 - 0.3, 4, 0.06);
    // a little glowing lantern on the last wagon
    if (i === WAGONS - 1) {
      const lantern = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 10, 10),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.2, 0.5), toneMapped: false })
      );
      lantern.position.set(0, 1.9, -WAGON_LEN / 2 + 0.2);
      wagon.add(lantern);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 6), darkMat);
      pole.position.set(0, 1.4, -WAGON_LEN / 2 + 0.2);
      wagon.add(pole);
    }
    train.add(wagon);
    addBlob(wagon, 0, 0.07, 0, 3.9, 0.9);
    wagons.push(wagon);
  }
  train.userData.wagons = wagons;
  train.userData.WAGON_LEN = WAGON_LEN;
  train.userData.GAP = GAP;
  train.userData.trainAngle = 0;
}

function updateTrain(dt) {
  const ud = train.userData;
  const speed = 0.22; // rad/s
  ud.trainAngle += speed * dt;
  const a0 = ud.trainAngle;
  const place = (obj, offset) => {
    const a = a0 - offset;
    obj.position.set(Math.cos(a) * TRACK_R, TRAIN_Y, Math.sin(a) * TRACK_R);
    obj.rotation.y = -a;
  };
  place(ud.loco, 0);
  const step = ud.WAGON_LEN + ud.GAP;
  // arc-length offset -> angle offset
  ud.wagons.forEach((w, i) => place(w, (i + 1) * step / TRACK_R));

  const linSpeed = speed * TRACK_R;
  trainWheels.forEach((w) => { w.rotation.x += (linSpeed / 0.42) * dt; });

  // smoke origin follows the chimney
  ud.loco.updateMatrixWorld();
  smokeOrigin.set(0, 2.95, 1.95);
  ud.loco.localToWorld(smokeOrigin);
}

// ---------------------------------------------------------------- snowfall
const snow = { points: null, vel: null, phase: null };
{
  const N = 2600;
  const pos = new Float32Array(N * 3);
  snow.vel = new Float32Array(N);
  snow.phase = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(Math.random()) * 40;
    const a = rand(0, Math.PI * 2);
    const yTop = Math.sqrt(Math.max(1, 1600 - r * r));
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = rand(0.3, yTop) + DOME_CY;
    pos[i * 3 + 2] = Math.sin(a) * r;
    snow.vel[i] = rand(1.6, 4.6);
    snow.phase[i] = rand(0, Math.PI * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  snow.points = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.34, map: snowSprite, transparent: true, opacity: 0.9,
    depthWrite: false, blending: THREE.NormalBlending, color: 0xffffff,
  }));
  scene.add(snow.points);

  // nearer, bigger flakes for depth
  snow.near = { points: null, vel: new Float32Array(450), phase: new Float32Array(450) };
  {
    const N = 450;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const r = Math.sqrt(Math.random()) * 38;
      const a = rand(0, Math.PI * 2);
      const yTop = Math.sqrt(Math.max(1, 1444 - r * r));
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = rand(0.3, yTop) + DOME_CY;
      pos[i * 3 + 2] = Math.sin(a) * r;
      snow.near.vel[i] = rand(3.2, 6.5);
      snow.near.phase[i] = rand(0, Math.PI * 2);
    }
    const geo2 = new THREE.BufferGeometry();
    geo2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    snow.near.points = new THREE.Points(geo2, new THREE.PointsMaterial({
      size: 0.55, map: snowSprite, transparent: true, opacity: 0.75,
      depthWrite: false, blending: THREE.NormalBlending, color: 0xffffff,
    }));
    scene.add(snow.near.points);
  }
}
function updateSnow(dt, t) {
  const gust = 0.6 + 0.5 * Math.sin(t * 0.35) + 0.25 * Math.sin(t * 0.9);
  const pos = snow.points.geometry.attributes.position;
  const arr = pos.array;
  for (let i = 0; i < snow.vel.length; i++) {
    arr[i * 3 + 1] -= snow.vel[i] * dt;
    arr[i * 3] += Math.sin(t * 0.8 + snow.phase[i]) * dt * gust;
    if (arr[i * 3 + 1] < 0) respawnFlakeTop(arr, i * 3, 40);
    else clampToDome(arr, i * 3, 40);
  }
  pos.needsUpdate = true;

  const npos = snow.near.points.geometry.attributes.position;
  const narr = npos.array;
  for (let i = 0; i < snow.near.vel.length; i++) {
    narr[i * 3 + 1] -= snow.near.vel[i] * dt;
    narr[i * 3] += Math.sin(t * 1.1 + snow.near.phase[i]) * dt * gust * 1.4;
    if (narr[i * 3 + 1] < 0) respawnFlakeTop(narr, i * 3, 38);
    else clampToDome(narr, i * 3, 38);
  }
  npos.needsUpdate = true;
}

// ---------------------------------------------------------------- twinkling ground sparkle
const groundSparkle = { pts: null, phase: null, N: 900 };
{
  const N = groundSparkle.N;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  groundSparkle.phase = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = rand(0, Math.PI * 2);
    const r = Math.sqrt(Math.random()) * 28.5;
    pos.set([Math.cos(a) * r, ISLAND_TOP + 0.05, Math.sin(a) * r], i * 3);
    groundSparkle.phase[i] = rand(0, Math.PI * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  groundSparkle.pts = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.12, map: snowSprite, vertexColors: true, transparent: true, opacity: 1,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  scene.add(groundSparkle.pts);
}
function updateGroundSparkle(t) {
  const colA = groundSparkle.pts.geometry.attributes.color;
  for (let i = 0; i < groundSparkle.N; i++) {
    const tw = Math.pow(Math.max(0, Math.sin(t * 2.2 + groundSparkle.phase[i])), 6);
    const b = tw * 1.15;
    colA.array[i * 3] = b;
    colA.array[i * 3 + 1] = b * 0.97;
    colA.array[i * 3 + 2] = b * 0.88;
  }
  colA.needsUpdate = true;
}

// ---------------------------------------------------------------- golden dust around the tree
const dust = new THREE.Group();
{
  const N = 700;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = rand(0, Math.PI * 2);
    const r = rand(3, 11);
    pos.set([Math.cos(a) * r, rand(ISLAND_TOP, TREE_HEIGHT + 3), Math.sin(a) * r], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.16, map: snowSprite, color: new THREE.Color(1.8, 1.4, 0.6),
    transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dust.add(pts);
  scene.add(dust);
}

// ---------------------------------------------------------------- fireworks
const fireworks = [];
function spawnFirework(origin, color) {
  const N = 200;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const speedBase = rand(5, 8.5);
  for (let i = 0; i < N; i++) {
    pos.set([origin.x, origin.y, origin.z], i * 3);
    const dir = new THREE.Vector3().randomDirection();
    const sp = speedBase * rand(0.35, 1);
    vel.set([dir.x * sp, dir.y * sp, dir.z * sp], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.55, map: snowSprite, color: new THREE.Color(color).multiplyScalar(2.2),
    transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);
  fireworks.push({ pts, vel, life: 0, maxLife: rand(2.2, 3.2) });
}
function updateFireworks(dt) {
  for (let i = fireworks.length - 1; i >= 0; i--) {
    const f = fireworks[i];
    f.life += dt;
    const pos = f.pts.geometry.attributes.position;
    const arr = pos.array;
    const drag = 1 - 0.55 * dt;
    for (let j = 0; j < arr.length; j += 3) {
      f.vel[j] *= drag;
      f.vel[j + 1] = f.vel[j + 1] * drag - 3.2 * dt;
      f.vel[j + 2] *= drag;
      arr[j] += f.vel[j] * dt;
      arr[j + 1] += f.vel[j + 1] * dt;
      arr[j + 2] += f.vel[j + 2] * dt;
      clampToDome(arr, j, 40);
    }
    pos.needsUpdate = true;
    f.pts.material.opacity = Math.max(0, 1 - f.life / f.maxLife);
    if (f.life >= f.maxLife) {
      scene.remove(f.pts);
      f.pts.geometry.dispose();
      f.pts.material.dispose();
      fireworks.splice(i, 1);
    }
  }
}
let nextFirework = 0.6;
function maybeSpawnFirework(dt) {
  nextFirework -= dt;
  if (nextFirework <= 0) {
    nextFirework = rand(0.9, 2.0);
    const a = rand(0, Math.PI * 2);
    const r = rand(7, 15);
    spawnFirework(
      new THREE.Vector3(Math.cos(a) * r, rand(16, 27), Math.sin(a) * r),
      pick(PALETTE)
    );
  }
}

// click to launch a firework — but NOT while orbit-dragging:
// only treat it as a click if the pointer barely moved and was held briefly
let downInfo = null;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  downInfo = { x: e.clientX, y: e.clientY, t: performance.now() };
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downInfo || e.button !== 0) return;
  const moved = Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y);
  const held = performance.now() - downInfo.t;
  downInfo = null;
  if (moved > 6 || held > 450) return; // that was an orbit drag, not a click
  const a = rand(0, Math.PI * 2);
  const r = rand(6, 14);
  spawnFirework(new THREE.Vector3(Math.cos(a) * r, rand(15, 26), Math.sin(a) * r), pick(PALETTE));
});

// ---------------------------------------------------------------- chimney smoke
const smoke = { pts: null, data: [], timer: 0 };
{
  const N = 120;
  const pos = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  smoke.pts = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 1.15, map: snowSprite, color: 0x8892a6, transparent: true, opacity: 0.45,
    depthWrite: false, blending: THREE.NormalBlending,
  }));
  scene.add(smoke.pts);
  for (let i = 0; i < N; i++) smoke.data.push({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, maxLife: 1 });
}
function updateSmoke(dt) {
  smoke.timer -= dt;
  if (smoke.timer <= 0) {
    smoke.timer = 0.09;
    const slot = smoke.data.find((s) => !s.alive);
    if (slot) {
      slot.alive = true;
      slot.p.copy(smokeOrigin).add(new THREE.Vector3(rand(-0.05, 0.05), 0, rand(-0.05, 0.05)));
      slot.v.set(rand(-0.25, 0.25), rand(1.6, 2.6), rand(-0.25, 0.25));
      slot.life = 0;
      slot.maxLife = rand(1.4, 2.4);
    }
  }
  const arr = smoke.pts.geometry.attributes.position.array;
  smoke.data.forEach((s, i) => {
    if (s.alive) {
      s.life += dt;
      s.p.addScaledVector(s.v, dt);
      s.v.x *= 1 - 0.4 * dt;
      s.v.z *= 1 - 0.4 * dt;
      if (s.life >= s.maxLife) s.alive = false;
    }
    if (s.alive) arr.set([s.p.x, s.p.y, s.p.z], i * 3);
    else arr.set([0, -100, 0], i * 3);
  });
  smoke.pts.geometry.attributes.position.needsUpdate = true;
}

// ---------------------------------------------------------------- spark trail behind the train
const sparks = { pts: null, data: [], timer: 0 };
{
  const N = 220;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  sparks.pts = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.2, map: snowSprite, vertexColors: true, transparent: true, opacity: 0.95,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  scene.add(sparks.pts);
  for (let i = 0; i < N; i++) {
    sparks.data.push({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, maxLife: 1, c: new THREE.Color() });
    pos.set([0, -100, 0], i * 3);
  }
}
const _sparkDir = new THREE.Vector3();
function updateSparks(dt) {
  const ud = train.userData;
  sparks.timer -= dt;
  const emit = ud.loco && sparks.timer <= 0;
  if (emit) {
    sparks.timer = 0.016;
    ud.loco.updateMatrixWorld();
    const a = ud.trainAngle;
    // tangent direction of travel, reversed for the trail
    _sparkDir.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(-0.35);
    for (let k = 0; k < 3; k++) {
      const slot = sparks.data.find((s) => !s.alive);
      if (!slot) break;
      slot.alive = true;
      slot.p.set(rand(-0.9, 0.9), 0.25, rand(-2.2, -1.6));
      ud.loco.localToWorld(slot.p);
      slot.v.copy(_sparkDir).multiplyScalar(8);
      slot.v.x += rand(-0.6, 0.6);
      slot.v.y += rand(0.6, 1.8);
      slot.v.z += rand(-0.6, 0.6);
      slot.life = 0;
      slot.maxLife = rand(0.8, 1.4);
      slot.c.setHSL(rand(0.08, 0.16), 1.0, 0.6);
    }
  }
  const posA = sparks.pts.geometry.attributes.position;
  const colA = sparks.pts.geometry.attributes.color;
  sparks.data.forEach((s, i) => {
    if (s.alive) {
      s.life += dt;
      s.p.addScaledVector(s.v, dt);
      s.v.y -= 2.2 * dt;
      if (s.life >= s.maxLife) s.alive = false;
    }
    if (s.alive) {
      posA.array.set([s.p.x, s.p.y, s.p.z], i * 3);
      const f = Math.max(0, 1 - s.life / s.maxLife);
      colA.array.set([s.c.r * f * 1.5, s.c.g * f * 1.5, s.c.b * f * 1.5], i * 3);
    } else {
      posA.array.set([0, -100, 0], i * 3);
      colA.array.set([0, 0, 0], i * 3);
    }
  });
  posA.needsUpdate = true;
  colA.needsUpdate = true;
}

// ---------------------------------------------------------------- 3D NVIDIA logos
const logoGroup = new THREE.Group();
scene.add(logoGroup);
const orbitingLogos = [];
let logoReady = false;

function extrudeLogo(shapes, depth = 0.5) {
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, curveSegments: 24,
  });
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const size = new THREE.Vector3();
  bb.getSize(size);
  const center = new THREE.Vector3();
  bb.getCenter(center);
  // normalize to ~2 units wide, center at origin
  const scale = 2 / Math.max(size.x, size.y);
  geo.translate(-center.x, -center.y, -depth / 2);
  geo.scale(scale, scale, scale);
  return geo;
}

function logoMaterial(emissiveIntensity = 0.85) {
  return new THREE.MeshStandardMaterial({
    color: NVIDIA_GREEN,
    emissive: NVIDIA_GREEN,
    emissiveIntensity,
    metalness: 0.55,
    roughness: 0.28,
  });
}

async function loadNvidiaLogo() {
  try {
    const loader = new SVGLoader();
    const svgText = await (await fetch('./assets/nvidia.svg')).text();
    const svg = loader.parse(svgText);
    const shapes = [];
    svg.paths.forEach((p) => shapes.push(...SVGLoader.createShapes(p)));
    const geo = extrudeLogo(shapes, 0.5);
    // SVG y-axis points down -> rotate 180deg about X (keeps winding order)
    geo.rotateX(Math.PI);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, logoMaterial(0.9));
    mesh.scale.setScalar(5.6);
    mesh.position.set(11, 25.6, -14);
    mesh.rotation.y = -0.35;
    mesh.castShadow = true;
    logoGroup.add(mesh);

    // "NVIDIA" wordmark under the eye
    try {
      const font = await new FontLoader().loadAsync('./node_modules/three/examples/fonts/helvetiker_bold.typeface.json');
      const textGeo = new TextGeometry('NVIDIA', {
        font, size: 1.3, depth: 0.35, curveSegments: 8,
        bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2,
      });
      textGeo.computeBoundingBox();
      textGeo.center();
      const text = new THREE.Mesh(textGeo, new THREE.MeshStandardMaterial({
        color: 0xe8ffe0, emissive: 0x9fd45a, emissiveIntensity: 0.7, metalness: 0.6, roughness: 0.3,
      }));
      text.position.set(11, 20.4, -14);
      text.rotation.y = -0.35;
      logoGroup.add(text);
    } catch (e) {
      console.warn('wordmark font failed, skipping text', e);
    }

    // mini logos orbiting the tree
    const miniGeo = geo.clone();
    for (let i = 0; i < 5; i++) {
      const mini = new THREE.Mesh(miniGeo, logoMaterial(1.4));
      mini.scale.setScalar(1.15);
      logoGroup.add(mini);
      orbitingLogos.push({
        mesh: mini,
        radius: rand(10.5, 13.5),
        height: rand(9, 20),
        speed: rand(0.25, 0.5) * (i % 2 === 0 ? 1 : -1),
        phase: rand(0, Math.PI * 2),
        spin: rand(0.6, 1.4),
      });
    }
    logoReady = true;
  } catch (err) {
    console.warn('NVIDIA logo load failed, using fallback knot', err);
    const fallback = new THREE.Mesh(
      new THREE.TorusKnotGeometry(2.4, 0.7, 120, 16),
      logoMaterial(1.2)
    );
    fallback.position.set(11, 22, -14);
    logoGroup.add(fallback);
    logoReady = true;
  }
}
loadNvidiaLogo();

function updateLogos(t, dt) {
  logoGroup.children.forEach((c) => {
    if (c.scale.x === 5.6) {
      c.position.y = 25.6 + Math.sin(t * 0.8) * 0.5;
      c.rotation.y = -0.35 + Math.sin(t * 0.5) * 0.18;
    }
  });
  orbitingLogos.forEach((o) => {
    const a = o.phase + t * o.speed;
    o.mesh.position.set(Math.cos(a) * o.radius, o.height + Math.sin(t * 1.3 + o.phase) * 0.6, Math.sin(a) * o.radius);
    o.mesh.rotation.y += o.spin * dt;
    o.mesh.rotation.z = Math.sin(t + o.phase) * 0.15;
    // never let a mini logo fly through the camera's near field — zoomed in,
    // one passing a unit or two from the lens would blot out the view
    o.mesh.visible = o.mesh.position.distanceTo(camera.position) > 4.5;
  });
}

// ---------------------------------------------------------------- aurora borealis
// two slow-flowing light curtains high inside the dome (additive shader ribbons)
const auroraMats = [];
const auroraMeshes = [];
{
  const vertexShader = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform float uSeed;
    varying vec2 vUv;
    void main() {
      float x = vUv.x, y = vUv.y;
      float flow  = sin(x * 9.0  + uSeed + uTime * 0.50 + sin(y * 2.5 + uTime * 0.35) * 1.8) * 0.5 + 0.5;
      float flow2 = sin(x * 17.0 - uSeed + uTime * 0.80 + y * 4.0) * 0.5 + 0.5;
      float curtain = pow(flow, 1.8) * (0.5 + 0.5 * flow2);
      float rays = 0.4 + 0.6 * sin(x * 46.0 + uTime * 1.1 + sin(x * 13.0 + uSeed) * 3.0);
      // sharp lower boundary + soft top, like a real aurora curtain.
      // NOTE: spec-safe form — smoothstep(1.0, 0.5, y) has edge0 > edge1,
      // which is UNDEFINED per the GLSL ES spec; desktop GPUs tolerate it,
      // mobile drivers may emit garbage/NaN (which bloom then smears into
      // square patches). Always write 1.0 - smoothstep(lo, hi, y).
      float edge = smoothstep(0.0, 0.07, y) * (1.0 - smoothstep(0.5, 1.0, y));
      vec3 green  = vec3(0.25, 1.00, 0.55);
      vec3 violet = vec3(0.65, 0.35, 1.00);
      vec3 col = mix(green, violet, clamp(y * 0.9 + 0.25 * sin(x * 6.0 + uTime * 0.3 + uSeed), 0.0, 1.0));
      // hash dither: breaks 8-bit banding in the soft gradients (banding can
      // read as patchy squares on phone panels) without being visible
      float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      float a = curtain * edge * rays * 0.50 + dither * 0.012 * edge;
      gl_FragColor = vec4(col * (0.8 + 0.6 * curtain), max(a, 0.0));
    }`;
  const bands = [
    { rTop: 30, rBot: 32, h: 16, y: 18.0, thetaStart: 0.4, thetaLength: 2.9, seed: 0.0 },
    { rTop: 30, rBot: 32, h: 14, y: 19.0, thetaStart: 3.5, thetaLength: 2.9, seed: 2.1 },
  ];
  bands.forEach((b) => {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uSeed: { value: b.seed } },
      vertexShader, fragmentShader,
    });
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(b.rTop, b.rBot, b.h, 96, 1, true, b.thetaStart, b.thetaLength),
      mat
    );
    mesh.position.y = b.y;
    mesh.renderOrder = 5;
    scene.add(mesh);
    auroraMats.push(mat);
    auroraMeshes.push(mesh);
  });
}
// debug hook: ?noaurora=1 hides the aurora bands — A/B test on devices where
// the aurora is suspected of rendering artifacts
if (new URLSearchParams(location.search).get('noaurora') === '1') {
  auroraMeshes.forEach((m) => { m.visible = false; });
}

// ---------------------------------------------------------------- Santa's sleigh
// flies a banked circle high inside the dome, trailing sparkles;
// Rudolph's nose is an HDR beacon that feeds the bloom
const santa = new THREE.Group();
scene.add(santa);
const santaState = { a: 0, R: 29, speed: 0.32, beacon: null };
{
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc22b3a, roughness: 0.55 });
  const suitMat = new THREE.MeshStandardMaterial({ color: 0xd22b3a, roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.7 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f6fb, roughness: 0.85 });
  const brownMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
  const deerMat = new THREE.MeshStandardMaterial({ color: 0x8a6240, roughness: 0.85 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 1, roughness: 0.3 });

  // ---- sleigh (forward = +z)
  const sleigh = new THREE.Group();
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 2.6), redMat);
  bed.position.y = 0.55;
  sleigh.add(bed);
  const backRest = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 0.25), redMat);
  backRest.position.set(0, 1.05, -1.2);
  sleigh.add(backRest);
  const nosePlate = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.75, 0.28), redMat);
  nosePlate.position.set(0, 0.9, 1.32);
  nosePlate.rotation.x = -0.45;
  sleigh.add(nosePlate);
  // gold trim along both sides
  [-0.76, 0.76].forEach((x) => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 2.62), goldMat);
    trim.position.set(x, 0.82, 0);
    sleigh.add(trim);
  });
  // runners: straight blade + up-curved tip
  [-0.6, 0.6].forEach((x) => {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 2.9), goldMat);
    blade.position.set(x, 0.12, 0);
    sleigh.add(blade);
    const curl = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 18, Math.PI * 0.85), goldMat);
    curl.position.set(x, 0.32, 1.42);
    curl.rotation.y = Math.PI / 2;
    curl.rotation.x = Math.PI * 0.55;
    sleigh.add(curl);
  });
  // Santa: body, head, beard, hat, arms
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.42, 6, 12), suitMat);
  body.position.set(0, 1.12, -0.55);
  sleigh.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 14), skinMat);
  head.position.set(0, 1.72, -0.55);
  sleigh.add(head);
  const beard = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), whiteMat);
  beard.position.set(0, 1.6, -0.38);
  beard.scale.set(1.15, 0.9, 0.8);
  sleigh.add(beard);
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 8, 18), whiteMat);
  hatBrim.position.set(0, 1.9, -0.55);
  hatBrim.rotation.x = Math.PI / 2;
  sleigh.add(hatBrim);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 12), suitMat);
  hat.position.set(0, 2.12, -0.62);
  hat.rotation.x = -0.35;
  sleigh.add(hat);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), whiteMat);
  pom.position.set(0, 2.28, -0.78);
  sleigh.add(pom);
  [-1, 1].forEach((s) => {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.3, 4, 8), suitMat);
    arm.position.set(s * 0.36, 1.25, -0.35);
    arm.rotation.z = s * -0.9;
    arm.rotation.x = -0.5;
    sleigh.add(arm);
  });
  // sack of presents
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), brownMat);
  sack.position.set(0, 1.05, -1.05);
  sack.scale.set(1, 1.1, 0.85);
  sleigh.add(sack);
  // blinking beacon on the back of the sleigh (HDR -> bloom)
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.4, 0.35), toneMapped: false });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), beaconMat);
  beacon.position.set(0, 1.62, -1.32);
  sleigh.add(beacon);
  santaState.beacon = beaconMat;
  santa.add(sleigh);

  // ---- two reindeer ahead, side by side
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 });
  function strap(from, to) {
    const d = new THREE.Vector3().subVectors(to, from);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, d.length(), 6), strapMat);
    m.position.copy(from).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    return m;
  }
  [-0.75, 0.75].forEach((x, i) => {
    const deer = new THREE.Group();
    const dBody = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), deerMat);
    dBody.scale.set(1, 1, 1.9);
    deer.add(dBody);
    const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), deerMat);
    dHead.position.set(0, 0.28, 0.62);
    deer.add(dHead);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), deerMat);
    snout.position.set(0, 0.22, 0.8);
    snout.scale.set(1, 0.85, 1.3);
    deer.add(snout);
    // Rudolph's nose — the left-hand deer leads with a glowing red nose
    if (i === 0) {
      const noseMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.35, 0.3), toneMapped: false });
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), noseMat);
      nose.position.set(0, 0.22, 0.96);
      deer.add(nose);
    }
    // antlers: two crossed tines per side
    [-1, 1].forEach((s) => {
      const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.42, 6), brownMat);
      antler.position.set(s * 0.1, 0.5, 0.55);
      antler.rotation.z = s * -0.5;
      antler.rotation.x = -0.3;
      deer.add(antler);
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.2, 6), brownMat);
      tine.position.set(s * 0.2, 0.66, 0.5);
      tine.rotation.z = s * -1.1;
      deer.add(tine);
    });
    // ears
    [-1, 1].forEach((s) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), deerMat);
      ear.position.set(s * 0.16, 0.42, 0.5);
      ear.rotation.z = s * -0.8;
      deer.add(ear);
    });
    // folded flying legs
    [-0.18, 0.18].forEach((lx) => {
      [-0.3, 0.3].forEach((lz) => {
        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.26, 4, 8), deerMat);
        leg.position.set(lx, -0.3, lz);
        leg.rotation.x = lz > 0 ? 0.9 : -0.9;
        deer.add(leg);
      });
    });
    // tail
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), whiteMat);
    tail.position.set(0, 0.12, -0.62);
    deer.add(tail);
    deer.position.set(x, 1.05, 3.3);
    santa.add(deer);
    // harness straps from sleigh front to each deer
    santa.add(strap(new THREE.Vector3(x * 0.6, 0.75, 1.35), new THREE.Vector3(x, 1.0, 2.95)));
    santa.add(strap(new THREE.Vector3(x * 0.6, 1.15, 1.35), new THREE.Vector3(x, 1.25, 2.95)));
  });
  santa.scale.setScalar(1.15);
}

// sparkle trail behind the sleigh (pooled particles, additive, dome-clamped)
const santaTrail = { pts: null, data: [], N: 240, timer: 0 };
{
  const pos = new Float32Array(santaTrail.N * 3);
  const col = new Float32Array(santaTrail.N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  santaTrail.pts = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.3, map: snowSprite, vertexColors: true, transparent: true, opacity: 0.95,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  scene.add(santaTrail.pts);
  for (let i = 0; i < santaTrail.N; i++) {
    santaTrail.data.push({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, maxLife: 1, c: new THREE.Color() });
    pos.set([0, -100, 0], i * 3);
  }
}
const _santaTail = new THREE.Vector3();
function updateSanta(dt, t) {
  const st = santaState;
  st.a += st.speed * dt;
  const a = st.a;
  const yAt = (ang) => 23.5 + Math.sin(ang * 2) * 2.2;
  santa.position.set(Math.cos(a) * st.R, yAt(a) + Math.sin(t * 1.7) * 0.3, Math.sin(a) * st.R);
  // face along the tangent of the circle, slightly ahead
  const ahead = new THREE.Vector3(
    Math.cos(a + 0.06) * st.R,
    yAt(a + 0.06) + Math.sin(t * 1.7) * 0.3,
    Math.sin(a + 0.06) * st.R
  );
  santa.lookAt(ahead);
  santa.rotateZ(0.38); // bank into the turn (local +x points radially outward,
                       // so a positive roll tips the top toward the circle center)
  // blink the beacon
  if (st.beacon) {
    const on = Math.sin(t * 5.5) > 0;
    st.beacon.color.setRGB(on ? 3.0 : 0.35, on ? 0.4 : 0.05, on ? 0.35 : 0.04);
  }
  // emit sparkles from the tail
  santa.updateMatrixWorld();
  santaTrail.timer -= dt;
  if (santaTrail.timer <= 0) {
    santaTrail.timer = 0.03;
    _santaTail.set(rand(-0.3, 0.3), rand(0.3, 0.8), -1.7);
    santa.localToWorld(_santaTail);
    for (let k = 0; k < 2; k++) {
      const slot = santaTrail.data.find((s) => !s.alive);
      if (!slot) break;
      slot.alive = true;
      slot.p.copy(_santaTail);
      slot.v.set(rand(-0.5, 0.5), rand(-0.2, 0.5), rand(-0.5, 0.5));
      slot.life = 0;
      slot.maxLife = rand(0.7, 1.3);
      slot.c.setHSL(rand(0.07, 0.12), 1.0, rand(0.55, 0.7)); // amber-gold, not pink
    }
  }
}
function updateSantaTrail(dt) {
  const posA = santaTrail.pts.geometry.attributes.position;
  const colA = santaTrail.pts.geometry.attributes.color;
  santaTrail.data.forEach((s, i) => {
    if (s.alive) {
      s.life += dt;
      s.p.addScaledVector(s.v, dt);
      s.v.y -= 0.6 * dt;
      if (s.life >= s.maxLife) s.alive = false;
    }
    if (s.alive) {
      posA.array.set([s.p.x, s.p.y, s.p.z], i * 3);
      clampToDome(posA.array, i * 3, 40);
      const f = Math.max(0, 1 - s.life / s.maxLife);
      colA.array.set([s.c.r * f * 1.35, s.c.g * f * 1.35, s.c.b * f * 1.35], i * 3);
    } else {
      posA.array.set([0, -100, 0], i * 3);
      colA.array.set([0, 0, 0], i * 3);
    }
  });
  posA.needsUpdate = true;
  colA.needsUpdate = true;
}

// ---------------------------------------------------------------- post-processing (bloom)
// Phones run the composer with a resolution-scaled bloom (see BLOOM_MODE);
// ?bloom=off drops the composer entirely (the proven-stable b7 lite path).
// The composer gets a custom render target WITH MSAA samples: the renderer's
// `antialias` flag never reaches this path — without `samples` here the
// scene renders un-antialiased into the composer's targets no matter what
// the flag says. ?aa=off drops multisampling.
let composer = null;
if (USE_COMPOSER) {
  const dbs = renderer.getDrawingBufferSize(new THREE.Vector2());
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(dbs.x, dbs.y, {
    type: THREE.HalfFloatType,
    samples: USE_AA ? 4 : 0,
  }));
  // with a custom RT the constructor takes its raw dimensions as
  // _width/_height (breaking the CSS convention) — re-sync via setSize so
  // every pass gets CSS-relative sizes (RT resize is a no-op here)
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.85,  // strength
    0.6,   // radius
    0.95   // threshold
  );
  // EffectComposer.setSize forwards to every pass, so scale the bloom's
  // internal mips by patching its setSize (constructor resolution is
  // overwritten by addPass)
  if (BLOOM_SCALE !== 1.0) {
    const baseSetSize = bloom.setSize.bind(bloom);
    bloom.setSize = (w, h) => baseSetSize(w * BLOOM_SCALE, h * BLOOM_SCALE);
  }
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

// ---------------------------------------------------------------- resize
// iOS Safari changes the layout/visual viewport when toolbars collapse, on
// rotation, and during/after pinch gestures — sometimes without a timely
// window.resize. A stale canvas size then leaves black bands (page
// background) beside/below the rendered scene, flickering as the toolbar
// animates. Listen to every viewport signal and apply at most one resize
// per frame.
let lastW = window.innerWidth;
let lastH = window.innerHeight;
let resizePending = false;
function applyResize() {
  resizePending = false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w === 0 || h === 0 || (w === lastW && h === lastH)) return;
  lastW = w;
  lastH = h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (composer) composer.setSize(w, h);
}
function requestResize() {
  if (!resizePending) {
    resizePending = true;
    requestAnimationFrame(applyResize);
  }
}
window.addEventListener('resize', requestResize);
window.addEventListener('orientationchange', () => setTimeout(requestResize, 250));
if (window.visualViewport) {
  // fires when the visual viewport changes (toolbar collapse, pinch)
  window.visualViewport.addEventListener('resize', requestResize);
}
if (window.ResizeObserver) {
  // #app is position:fixed inset:0 — its box tracks the layout viewport,
  // so this fires exactly when the canvas target size changes
  new ResizeObserver(requestResize).observe(container);
}

// ---------------------------------------------------------------- HUD: fps, toggles, synth music
const fpsEl = document.getElementById('fps');
let fpsFrames = 0;
let fpsTime = 0;

// depth-buffer diagnostic: iOS Safari may hand WebGL a coarse (16-bit) depth
// buffer, which makes the tiny ground-decal offsets z-fight while the camera
// moves. The HUD shows the device's actual value so reports are unambiguous.
{
  const gl = renderer.getContext();
  const el = document.getElementById('depth');
  if (el) el.textContent = 'depth ' + gl.getParameter(gl.DEPTH_BITS);
}

// surface any runtime error right on the page (also handy for headless checks)
window.addEventListener('error', (e) => {
  const el = document.getElementById('err');
  if (el) {
    el.style.display = 'block';
    el.textContent = '⚠ ' + (e.message || 'script error');
  }
});

const rotateBtn = document.getElementById('btn-rotate');
function syncRotateBtn() {
  rotateBtn.textContent = controls.autoRotate ? '🔄 Auto-rotate: on' : '🔄 Auto-rotate: off';
  rotateBtn.classList.toggle('off', !controls.autoRotate);
}
rotateBtn.addEventListener('click', () => {
  controls.autoRotate = !controls.autoRotate;
  syncRotateBtn();
});
syncRotateBtn();

// ---- "Jingle Bells" chiptune, synthesized with WebAudio (no audio assets).
// Off by default; the toggle is a user gesture, so autoplay policies are happy.
const NOTE = { C5: 523.25, D5: 587.33, E5: 659.26, F5: 698.46, G5: 783.99 };
const MELODY = [
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1], ['F5', 0.5],
  ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
  ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 2],
];
const BEAT = 0.22; // seconds per beat
let audioCtx = null;
let musicOn = false;
let musicTimer = null;

function playBell(freq, t, dur) {
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur * 0.92, 0.05));
  g.connect(audioCtx.destination);
  // fundamental + soft octave partial = music-box / bell timbre
  [[1, 'triangle', 1.0], [2, 'sine', 0.35]].forEach(([mult, type, amp]) => {
    const o = audioCtx.createOscillator();
    o.type = type;
    o.frequency.value = freq * mult;
    const og = audioCtx.createGain();
    og.gain.value = amp;
    o.connect(og);
    og.connect(g);
    o.start(t);
    o.stop(t + dur + 0.05);
  });
}

function scheduleLoop() {
  if (!musicOn || !audioCtx) return;
  let t = audioCtx.currentTime + 0.12;
  for (const [n, b] of MELODY) {
    const dur = b * BEAT;
    playBell(NOTE[n], t, Math.min(dur * 0.95, 1.2));
    t += dur;
  }
  const loopDur = t - audioCtx.currentTime;
  musicTimer = setTimeout(scheduleLoop, Math.max(0, (loopDur - 0.4) * 1000));
}

const musicBtn = document.getElementById('btn-music');
musicBtn.addEventListener('click', () => {
  if (!musicOn) {
    musicOn = true;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    musicBtn.textContent = '🔔 Music: on';
    musicBtn.classList.remove('off');
    scheduleLoop();
  } else {
    musicOn = false;
    clearTimeout(musicTimer);
    if (audioCtx) audioCtx.close();
    audioCtx = null;
    musicBtn.textContent = '🔔 Music: off';
    musicBtn.classList.add('off');
  }
});

// debug/verification hook (mirrors the ?cam / ?ff URL hooks): lets automated
// checks read live state from the console, e.g. __holiday.fireworks
window.__holiday = {
  get fireworks() { return fireworks.length; },
  get fpsText() { return fpsEl ? fpsEl.textContent : null; },
  get musicOn() { return musicOn; },
  get autoRotate() { return controls.autoRotate; },
  get santa() { return santa; },
  get scene() { return scene; },
  get composer() { return composer; },
  controls,
};

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
let elapsed = 0;
let started = false;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  // NaN watchdog: a degenerate two-finger pinch (both fingers landing on the
  // same point) can poison the camera with NaN inside OrbitControls, blanking
  // the scene forever while the fps counter keeps ticking. The vendored
  // controls now guard the division; this reset is the second line of defense.
  {
    const p = camera.position;
    const t = controls.target;
    if (!Number.isFinite(p.x + p.y + p.z) || !Number.isFinite(t.x + t.y + t.z)) {
      camera.position.set(0, 20, 80);
      controls.target.set(0, 14, 0);
    }
  }

  controls.update();
  updateTrain(dt);
  updateSnow(dt, elapsed);
  updateGroundSparkle(elapsed);
  updateFireworks(dt);
  maybeSpawnFirework(dt);
  updateSmoke(dt);
  updateSparks(dt);
  updateLogos(elapsed, dt);
  updateSanta(dt, elapsed);
  updateSantaTrail(dt);
  dust.rotation.y += dt * 0.05;

  // aurora flow
  auroraMats.forEach((m) => { m.uniforms.uTime.value = elapsed; });

  // tree helix bulbs: brightness chase wave running along the spiral
  {
    const tb = scene.userData.treeBulbs;
    if (tb) {
      for (let i = 0; i < tb.base.length; i++) {
        const wave = 0.72 + 0.55 * Math.sin(elapsed * 2.6 - i * 0.42);
        tb.tmp.copy(tb.base[i]).multiplyScalar(Math.max(0.15, wave));
        tb.mesh.setColorAt(i, tb.tmp);
      }
      tb.mesh.instanceColor.needsUpdate = true;
    }
  }

  // fps readout
  fpsFrames++;
  fpsTime += dt;
  if (fpsTime >= 0.5 && fpsEl) {
    fpsEl.textContent = Math.round(fpsFrames / fpsTime);
    fpsFrames = 0;
    fpsTime = 0;
  }

  // star spin + pulse
  const star = scene.userData.star;
  if (star) {
    star.rotation.y += dt * 0.8;
    const pulse = 2.4 + Math.sin(elapsed * 2.2) * 0.7;
    star.material.emissiveIntensity = pulse;
    starLight.intensity = 55 + Math.sin(elapsed * 2.2) * 15;
  }
  // tree glow shimmer
  treeGlow.intensity = 40 + Math.sin(elapsed * 1.7) * 6 + Math.sin(elapsed * 4.3) * 3;

  // water
  const water = scene.userData.water;
  if (water) water.material.uniforms['time'].value += dt * 1.6;

  // train bulbs: hue wave + bloom pulse
  scene.userData.trainLightMats.forEach((L) => {
    L.mat.color.setHSL(
      (L.hue + elapsed * 0.04 * L.speed + Math.sin(elapsed * L.speed + L.phase) * 0.05) % 1,
      0.95, 0.6
    );
    L.mat.color.multiplyScalar(1.9 + Math.sin(elapsed * 3 * L.speed + L.phase) * 0.8);
  });

  if (composer) composer.render();
  else renderer.render(scene, camera);

  if (!started) {
    started = true;
    document.getElementById('loading').classList.add('done');
  }
}
// debug/verification hook: ?ff=<seconds> fast-forwards the simulation before first render
{
  const ff = parseFloat(new URLSearchParams(location.search).get('ff') || '0');
  if (ff > 0) {
    const step = 1 / 60;
    for (let s = 0; s < Math.floor(ff * 60); s++) {
      elapsed += step;
      updateTrain(step);
      updateSnow(step, elapsed);
      updateGroundSparkle(elapsed);
      updateFireworks(step);
      maybeSpawnFirework(step);
      updateSmoke(step);
      updateSparks(step);
      updateLogos(elapsed, step);
      updateSanta(step, elapsed);
      updateSantaTrail(step);
    }
  }
}
animate();