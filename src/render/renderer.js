// Renderer, post-processing, sky, sun, day/night cycle and pooled dynamic lights.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Settings } from '../core/settings.js';
import { clamp, lerp, smooth } from '../core/util.js';

export const G = {
  renderer: null,
  scene: null,
  camera: null,
  composer: null,
  bloom: null,
  grade: null,
  sun: null,
  hemi: null,
  sky: null,
  time: 17.2, // hour of day, starts golden hour
  dayLength: 20 * 60, // real seconds per in-game day
  lights: [], // registered world light sources
  pool: [],
  night: 0, // 0 day .. 1 full night
  shake: 0,
  drunk: 0,
};

const QUALITY = {
  low: { scale: 0.6, shadow: 1024, pool: 4, bloom: false, maxPixelRatio: 1 },
  medium: { scale: 0.85, shadow: 2048, pool: 8, bloom: true, maxPixelRatio: 1 },
  high: { scale: 1.0, shadow: 2048, pool: 12, bloom: true, maxPixelRatio: 1.5 },
  ultra: { scale: 1.0, shadow: 4096, pool: 16, bloom: true, maxPixelRatio: 2 },
};
export const quality = () => QUALITY[Settings.quality] || QUALITY.high;

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    vignette: { value: 0.35 },
    grain: { value: 0.035 },
    warm: { value: 0.0 },
    drunk: { value: 0.0 },
    hurt: { value: 0.0 },
    sat: { value: 1.12 },
    contrast: { value: 1.06 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time,vignette,grain,warm,drunk,hurt,sat,contrast; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv=vUv;
      if(drunk>0.0){
        uv+=vec2(sin(time*1.3+uv.y*6.0),cos(time*1.1+uv.x*5.0))*0.006*drunk;
      }
      vec2 dir=uv-0.5; float d=length(dir);
      float ca=0.0018+0.004*drunk;
      vec3 c;
      c.r=texture2D(tDiffuse,uv+dir*ca).r;
      c.g=texture2D(tDiffuse,uv).g;
      c.b=texture2D(tDiffuse,uv-dir*ca).b;
      if(drunk>0.0){
        vec3 g=texture2D(tDiffuse,uv+vec2(sin(time*0.7),cos(time*0.9))*0.012*drunk).rgb;
        c=mix(c,g,0.35*drunk);
      }
      float l=dot(c,vec3(0.299,0.587,0.114));
      c=mix(vec3(l),c,sat);
      c=(c-0.5)*contrast+0.5;
      c*=mix(vec3(1.0),vec3(1.06,1.0,0.9),warm);
      c=mix(c,c*vec3(1.4,0.5,0.45),hurt*smoothstep(0.2,0.8,d));
      c*=1.0-vignette*smoothstep(0.35,0.85,d);
      c+=(rnd(uv*vec2(1920.0,1080.0)+fract(time))-0.5)*grain;
      gl_FragColor=vec4(c,1.0);
    }`,
};

const skyVert = `varying vec3 vDir; void main(){ vDir=normalize((modelMatrix*vec4(position,0.0)).xyz); vec4 p=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0); gl_Position=p.xyww; }`;
const skyFrag = `
  uniform vec3 top,horizon,bottom,sunDir,sunColor; uniform float night,time;
  varying vec3 vDir;
  float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
  void main(){
    vec3 d=normalize(vDir);
    float y=d.y;
    vec3 c=mix(horizon,top,pow(clamp(y,0.0,1.0),0.55));
    c=mix(c,bottom,smoothstep(0.0,-0.25,y));
    float s=max(dot(d,sunDir),0.0);
    c+=sunColor*(pow(s,900.0)*6.0+pow(s,14.0)*0.45+pow(s,3.0)*0.12)*(1.0-night*0.9);
    // stars
    if(night>0.01 && y>0.0){
      vec3 q=floor(d*420.0);
      float st=step(0.9975,h(q));
      float tw=0.6+0.4*sin(time*3.0+h(q+1.0)*40.0);
      c+=vec3(st*tw*night*1.6);
    }
    // moon
    vec3 md=normalize(vec3(-sunDir.x,abs(sunDir.y)+0.25,-sunDir.z));
    float m=max(dot(d,md),0.0);
    c+=vec3(0.75,0.82,1.0)*(smoothstep(0.9993,0.9996,m)*1.4+pow(m,60.0)*0.08)*night;
    gl_FragColor=vec4(c,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Sky colour keyframes by hour
const SKY = [
  // hour, top, horizon, sunColor, sunIntensity, hemiIntensity, fog
  [0, 0x050818, 0x141a34, 0x5566aa, 0.0, 0.25, 0x0c1022],
  [5, 0x0d1230, 0x3a2a4a, 0xff8a50, 0.0, 0.3, 0x2a2238],
  [6.5, 0x3a5a9a, 0xffa070, 0xffa060, 1.2, 0.6, 0xd09a80],
  [9, 0x3f7fd0, 0xbfe0ff, 0xfff1d8, 2.6, 0.95, 0xbcd6ee],
  [13, 0x2f74d8, 0xb8dcff, 0xffffff, 3.0, 1.0, 0xb8d4ee],
  [16.5, 0x3a6fc0, 0xffd4a0, 0xffd090, 2.6, 0.9, 0xe8c8a0],
  [18.6, 0x4a3a80, 0xff7a3a, 0xff7030, 1.6, 0.65, 0xd88050],
  [19.8, 0x1e1a48, 0x8a3a50, 0xff4020, 0.25, 0.4, 0x4a2a40],
  [21, 0x070b22, 0x1c1a38, 0x5566aa, 0.0, 0.28, 0x10142a],
  [24, 0x050818, 0x141a34, 0x5566aa, 0.0, 0.25, 0x0c1022],
];
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function lerpKey(hour, idx) {
  let i = 0;
  while (i < SKY.length - 2 && SKY[i + 1][0] <= hour) i++;
  const a = SKY[i], b = SKY[i + 1];
  const t = smooth(clamp((hour - a[0]) / (b[0] - a[0]), 0, 1));
  if (typeof a[idx] === 'number' && idx >= 4 && idx <= 5) return lerp(a[idx], b[idx], t);
  return _c1.setHex(a[idx]).lerp(_c2.setHex(b[idx]), t).clone();
}

export function initRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.0;
  r.outputColorSpace = THREE.SRGBColorSpace;
  G.renderer = r;

  const scene = new THREE.Scene();
  G.scene = scene;
  scene.fog = new THREE.FogExp2(0xbcd6ee, 0.0042);

  const camera = new THREE.PerspectiveCamera(Settings.fov, innerWidth / innerHeight, 0.08, 900);
  camera.rotation.order = 'YXZ';
  G.camera = camera;
  scene.add(camera);

  // Sky dome
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      bottom: { value: new THREE.Color(0x3a3a3a) },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunColor: { value: new THREE.Color() },
      night: { value: 0 },
      time: { value: 0 },
    },
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  G.sky = sky;

  const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x5a4630, 1.0);
  scene.add(hemi);
  G.hemi = hemi;

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  const sc = sun.shadow.camera;
  sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);
  G.sun = sun;

  // pooled point lights (fixed count so shaders never recompile)
  for (let i = 0; i < 16; i++) {
    const p = new THREE.PointLight(0xffffff, 0, 18, 2);
    p.castShadow = false;
    scene.add(p);
    G.pool.push(p);
  }

  // pooled vehicle headlight spots (fixed count, always in the scene: no shader recompiles)
  G.spots = [];
  for (let i = 0; i < 2; i++) {
    const sl = new THREE.SpotLight(0xfff0d0, 0, 40, 0.5, 0.5, 1.5);
    sl.castShadow = false;
    scene.add(sl);
    scene.add(sl.target);
    G.spots.push(sl);
  }

  setupComposer();
  applyQuality();
  addEventListener('resize', resize);
  resize();
  return G;
}

function setupComposer() {
  const r = G.renderer;
  const composer = new EffectComposer(r);
  composer.addPass(new RenderPass(G.scene, G.camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  G.composer = composer;
  G.bloom = bloom;
  G.grade = grade;
}

export function applyQuality() {
  const q = quality();
  const r = G.renderer;
  r.setPixelRatio(Math.min(devicePixelRatio || 1, q.maxPixelRatio) * q.scale * (G.dynScale || 1));
  r.shadowMap.enabled = Settings.shadows;
  G.sun.castShadow = Settings.shadows;
  if (G.sun.shadow.mapSize.x !== q.shadow) {
    G.sun.shadow.mapSize.set(q.shadow, q.shadow);
    if (G.sun.shadow.map) {
      G.sun.shadow.map.dispose();
      G.sun.shadow.map = null;
    }
  }
  G.bloom.enabled = Settings.bloom && q.bloom;
  G.camera.fov = Settings.fov;
  G.camera.updateProjectionMatrix();
  resize();
}

function resize() {
  const w = innerWidth, h = innerHeight;
  G.renderer.setSize(w, h, false);
  G.composer.setPixelRatio(G.renderer.getPixelRatio());
  G.composer.setSize(w, h);
  G.camera.aspect = w / h;
  G.camera.updateProjectionMatrix();
}

export function registerLight(pos, color, intensity = 4, range = 14, flicker = 0, nightOnly = true) {
  const l = { pos: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z), color: new THREE.Color(color), intensity, range, flicker, nightOnly, on: true, seed: Math.random() * 100 };
  G.lights.push(l);
  return l;
}

const _v = new THREE.Vector3();
let lightTimer = 0;
let ranked = [];
function updateLightPool(dt, t) {
  const cam = G.camera.position;
  lightTimer -= dt;
  if (lightTimer <= 0) {
    lightTimer = 0.25;
    ranked = [];
    for (const l of G.lights) {
      if (!l.on) continue;
      if (l.nightOnly && G.night < 0.08) continue;
      const d = l.pos.distanceToSquared(cam);
      if (d > 90 * 90) continue;
      // frustum-ish bias: lights in front of camera are more important
      _v.copy(l.pos).sub(cam);
      const fwd = -Math.sin(G.camera.rotation.y) * _v.x - Math.cos(G.camera.rotation.y) * _v.z;
      const score = d / (l.intensity * l.range) * (fwd < -l.range ? 4 : 1);
      ranked.push([score, l]);
    }
    ranked.sort((a, b) => a[0] - b[0]);
  }
  const n = quality().pool;
  for (let i = 0; i < G.pool.length; i++) {
    const p = G.pool[i];
    const e = i < n ? ranked[i] : null;
    if (!e) {
      p.intensity = 0;
      continue;
    }
    const l = e[1];
    p.position.copy(l.pos);
    p.color.copy(l.color);
    p.distance = l.range;
    let k = l.nightOnly ? clamp((G.night - 0.05) * 2.5, 0, 1) : 1;
    if (l.flicker) k *= 1 - l.flicker * (0.5 + 0.5 * Math.sin(t * 17 + l.seed) * Math.sin(t * 7.3 + l.seed * 2));
    p.intensity = l.intensity * k * 6;
  }
}

const sunDir = new THREE.Vector3();
export function updateWorldLighting(dt, t, focus) {
  G.time = (G.time + (dt * 24) / G.dayLength) % 24;
  const h = G.time;
  // sun path
  const a = ((h - 6) / 12) * Math.PI; // 0 at 6h, PI at 18h
  sunDir.set(Math.cos(a) * 0.8, Math.sin(a), 0.45).normalize();
  const night = 1 - smooth(clamp((sunDir.y + 0.12) / 0.3, 0, 1));
  G.night = night;
  const top = lerpKey(h, 1), hor = lerpKey(h, 2), sunC = lerpKey(h, 3), fog = lerpKey(h, 6);
  const sunI = lerpKey(h, 4), hemiI = lerpKey(h, 5);
  const u = G.sky.material.uniforms;
  u.top.value.copy(top);
  u.horizon.value.copy(hor);
  u.bottom.value.copy(fog).multiplyScalar(0.6);
  u.sunDir.value.copy(sunDir);
  u.sunColor.value.copy(sunC);
  u.night.value = night;
  u.time.value = t;
  G.sky.position.copy(G.camera.position);
  G.scene.fog.color.copy(fog);
  if (G.mountains) G.mountains.material.color.copy(fog).lerp(top, 0.25).multiplyScalar(0.72);
  G.scene.fog.density = 0.0024 + night * 0.0016;
  // directional: sun by day, moon by night
  const dir = sunDir.y > -0.05 ? sunDir : _v.set(-sunDir.x, Math.max(0.35, -sunDir.y), -sunDir.z).normalize();
  G.sun.position.copy(focus).addScaledVector(dir, 150);
  G.sun.target.position.copy(focus);
  G.sun.color.copy(sunDir.y > -0.05 ? sunC : _c1.setHex(0x8aa0e0));
  G.sun.intensity = sunDir.y > -0.05 ? sunI : 0.35 * night;
  G.hemi.intensity = hemiI * 1.1;
  G.hemi.color.copy(top).lerp(_c2.setHex(0xffffff), 0.45);
  G.hemi.groundColor.setHex(night > 0.5 ? 0x1a1420 : 0x5a4630);
  G.renderer.toneMappingExposure = 1.0 + night * 0.35;
  G.grade.uniforms.warm.value = 0.35 + 0.4 * (1 - night) * clamp(Math.abs(h - 12) / 6 - 0.4, 0, 1);
  G.grade.uniforms.time.value = t;
  G.grade.uniforms.drunk.value = G.drunk;
  G.bloom.strength = 0.45 + night * 0.55;
  G.bloom.threshold = 0.85 - night * 0.25;
  updateLightPool(dt, t);
}

let _lastRT = performance.now();
export function renderFrame() {
  if (G.noRender) return;
  const now = performance.now(), dt = Math.min(0.1, (now - _lastRT) / 1000);
  _lastRT = now;
  const h = G.grade.uniforms.hurt;
  if (h.value > 0) h.value = Math.max(0, h.value - dt * 1.4);
  const info = G.renderer.info;
  info.autoReset = false;
  info.reset();
  G.composer.render();
  G.stats = { calls: info.render.calls, tris: info.render.triangles };
}

// Adaptive resolution: when the frame rate stays low, render fewer pixels.
// It only steps down (each step reallocates render targets, so going back up would cause hitches).
let dynAcc = 0, dynN = 0, dynCool = 4;
export function adaptResolution(rdt) {
  dynAcc += rdt;
  dynN++;
  dynCool -= rdt;
  if (dynAcc < 2) return;
  const fps = dynN / dynAcc;
  dynAcc = dynN = 0;
  const s = G.dynScale || 1;
  if (dynCool > 0 || document.hidden || fps >= 42 || s <= 0.55) return;
  G.dynScale = Math.max(0.55, s - 0.15);
  dynCool = 4;
  applyQuality();
}
