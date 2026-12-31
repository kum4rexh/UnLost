import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import type { XY } from "./campus-map";

/** Shared by every effect, so one write per frame drives them all. */
export interface Clock { time: { value: number }; night: { value: number } }

export function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** Tiling noise: height in red, its slope in green and blue. Surfaces, water and grass all read it. */
export function noiseTexture(size = 256) {
  const rnd = random(97), h = new Float32Array(size * size);
  for (let cells = 8, amp = 0.5; cells <= 128; cells *= 2, amp *= 0.55) {
    const grid = Float32Array.from({ length: cells * cells }, rnd);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x / size) * cells, v = (y / size) * cells, i = Math.floor(u), j = Math.floor(v);
      const f = u - i, g = v - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), i1 = (i + 1) % cells, j1 = ((j + 1) % cells) * cells, j0 = j * cells;
      h[y * size + x] += amp * ((grid[j0 + i] * (1 - a) + grid[j0 + i1] * a) * (1 - b) + (grid[j1 + i] * (1 - a) + grid[j1 + i1] * a) * b);
    }
  }
  const low = h.reduce((m, v) => Math.min(m, v), 9), high = h.reduce((m, v) => Math.max(m, v), 0), data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => (h[((y + size) % size) * size + ((x + size) % size)] - low) / (high - low);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    data[i] = at(x, y) * 255;
    data[i + 1] = THREE.MathUtils.clamp(128 + (at(x + 1, y) - at(x - 1, y)) * 560, 0, 255);
    data[i + 2] = THREE.MathUtils.clamp(128 + (at(x, y + 1) - at(x, y - 1)) * 560, 0, 255);
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Image-based light from an HDR sky painted in a shader, once for day and once for night. */
export function skyLight(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
  const paint = (night: number) => {
    const pmrem = new THREE.PMREMGenerator(renderer), scene = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { sun: { value: sun.clone().normalize() }, night: { value: night } },
      vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec3 d; uniform vec3 sun; uniform float night;
        void main(){
          vec3 n = normalize(d); float up = max(n.y, 0.0), s = max(dot(n, sun), 0.0);
          vec3 day = mix(vec3(1.05, 0.98, 0.86), vec3(0.2, 0.43, 0.92), pow(up, 0.5));
          day = mix(day, vec3(0.13, 0.17, 0.09), smoothstep(0.02, -0.12, n.y));
          day += vec3(1.0, 0.78, 0.5) * (pow(s, 6.0) * 0.5 + pow(s, 260.0) * 26.0);
          vec3 dark = mix(vec3(0.16, 0.15, 0.2), vec3(0.03, 0.055, 0.16), pow(up, 0.45));
          dark = mix(dark, vec3(0.03, 0.035, 0.05), smoothstep(0.02, -0.12, n.y));
          dark += vec3(0.6, 0.75, 1.0) * (pow(s, 8.0) * 0.12 + pow(s, 400.0) * 9.0);
          gl_FragColor = vec4(mix(day, dark, night), 1.0);
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat);
    scene.add(dome);
    const rt = pmrem.fromScene(scene, 0.01, 0.1, 100);
    dome.geometry.dispose(); mat.dispose(); pmrem.dispose();
    return rt;
  };
  const day = paint(0), dark = paint(1);
  return { day: day.texture, night: dark.texture, dispose() { day.dispose(); dark.dispose(); } };
}

type Surface = "plaster" | "tile" | "stone" | "asphalt" | "glass" | "leaf" | "ground" | "plain";
/** Roughness and metalness for each Blender material, and which surface detail it gets. */
const LOOK: Record<string, [Surface, number, number]> = {
  wall: ["plaster", 0.86, 0], buff: ["plaster", 0.84, 0], trim: ["plaster", 0.74, 0], red: ["plain", 0.5, 0],
  dome: ["tile", 0.62, 0], roof: ["stone", 0.94, 0], concrete: ["stone", 0.9, 0], path: ["stone", 0.93, 0],
  asphalt: ["asphalt", 0.88, 0], glass: ["glass", 0.07, 0.35], solar: ["glass", 0.16, 0.5], metal: ["plain", 0.34, 0.8],
  blue: ["plain", 0.32, 0.05], gold: ["plain", 0.4, 0.45], paint: ["plain", 0.3, 0.15], lawn: ["leaf", 0.95, 0], leaf: ["leaf", 0.82, 0],
};

const DETAIL: Record<Surface, string> = {
  plain: "",
  // Weathered plaster: broad stains, a fine grain, and dust near the ground
  plaster: `diffuseColor.rgb *= 0.86 + 0.28 * big.r; diffuseColor.rgb *= mix(vec3(0.8, 0.76, 0.7), vec3(1.0), smoothstep(-0.2, 1.8, vW.y + big.r));
    roughnessFactor = clamp(roughnessFactor + (fine.r - 0.5) * 0.22, 0.0, 1.0); bump = (fine.gb - 0.5) * 0.35;`,
  tile: `float row = fract(vW.y * 1.7), slope = smoothstep(0.98, 0.9, abs(wn.y));
    diffuseColor.rgb *= mix(1.0, 0.72 + 0.4 * smoothstep(0.0, 0.3, row), slope * near) * (0.86 + 0.28 * big.r); bump = (fine.gb - 0.5) * 0.4;`,
  stone: `diffuseColor.rgb *= 0.78 + 0.42 * big.r; roughnessFactor = clamp(0.98 - big.r * 0.3, 0.0, 1.0); bump = (fine.gb - 0.5) * 0.45;`,
  asphalt: `diffuseColor.rgb *= mix(1.0, 0.72 + 0.56 * fine.r, near) * (0.86 + 0.28 * big.r); roughnessFactor = 0.95 - 0.3 * smoothstep(0.5, 0.8, big.r); bump = (fine.gb - 0.5) * 0.6;`,
  // Panes lean a little differently, so each one catches its own bit of sky
  glass: `bump = (big.gb - 0.5) * 0.16;`,
  leaf: `diffuseColor.rgb *= (0.7 + 0.6 * fine.r) * mix(0.72, 1.12, wn.y * 0.5 + 0.5); bump = (fine.gb - 0.5) * 0.9;`,
  ground: `float grass = smoothstep(0.0, 0.05, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.97);
    diffuseColor.rgb *= mix(1.0, mix(0.8 + 0.4 * fine.r, 0.52 + 0.96 * fine.r, grass), near) * (0.9 + 0.2 * big.r);
    roughnessFactor = mix(0.94 - 0.24 * smoothstep(0.45, 0.8, big.r), 1.0, grass); bump = (fine.gb - 0.5) * mix(0.35, 0.9, grass);`,
};

/** Turns a flat Blender colour into a physically based surface. Shapes are not touched. */
export function physical(m: THREE.MeshStandardMaterial, name: string, noise: THREE.Texture) {
  const [surface, rough, metal] = name === "ground" ? (["ground", 1, 0] as const) : LOOK[name] ?? (["plain", m.roughness, m.metalness] as const);
  m.roughness = rough;
  m.metalness = metal;
  const code = DETAIL[surface];
  if (!code) return m;
  m.onBeforeCompile = (s) => {
    s.uniforms.noiseMap = { value: noise };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vW;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 inWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          inWorld = instanceMatrix * inWorld;
        #endif
        vW = (modelMatrix * inWorld).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vW;\nuniform sampler2D noiseMap;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          vec3 wn = inverseTransformDirection(normal, viewMatrix), an = abs(wn);
          vec3 side = an.y > 0.6 ? vec3(1, 0, 0) : an.x > an.z ? vec3(0, 0, 1) : vec3(1, 0, 0), rise = an.y > 0.6 ? vec3(0, 0, 1) : vec3(0, 1, 0);
          vec2 at = vec2(dot(vW, side), dot(vW, rise)), bump = vec2(0.0);
          vec4 big = texture2D(noiseMap, at * 0.021), fine = texture2D(noiseMap, at * 0.31 + 0.37);
          float near = 1.0 - smoothstep(90.0, 480.0, length(vViewPosition));
          ${code}
          normal = normalize(normal - (viewMatrix * vec4(side * bump.x + rise * bump.y, 0.0)).xyz * mix(0.25, 1.0, near));
        }`);
  };
  m.customProgramCacheKey = () => "campus-" + surface;
  return m;
}

/** A soft closed outline through a drawn one, as the ground picture has it. */
export function rounded(g: XY[], steps = 5): XY[] {
  const mid = (a: XY, b: XY): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return g.flatMap((p, i) => {
    const a = mid(g[(i + g.length - 1) % g.length], p), b = mid(p, g[(i + 1) % g.length]);
    return Array.from({ length: steps }, (_, k): XY => {
      const t = k / steps, u = 1 - t;
      return [u * u * a[0] + 2 * u * t * p[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p[1] + t * t * b[1]];
    });
  });
}

const FAR = 460;
/** One mirror draws at a time: ponds do not reflect each other's reflections. */
let mirroring = false;

/** Rippling water with a true mirrored view of the campus. `shape` holds world-space triangles. */
export function water(shape: THREE.BufferGeometry, level: number, sun: THREE.Vector3, clock: Clock, noise: THREE.Texture, size: number) {
  // Reflector expects its surface to face +z before it is laid flat
  const pos = shape.getAttribute("position");
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i), -pos.getZ(i), pos.getY(i) - level);
  shape.computeBoundingSphere();
  const pool = new Reflector(shape, {
    textureWidth: size, textureHeight: size, clipBias: 0.002, multisample: 0,
    shader: {
      name: "campus-water",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, sun: { value: sun.clone().normalize() }, mirror: { value: 0 } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
        void main(){ vUv = textureMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse, noiseMap; uniform vec3 sun; uniform float time, night, mirror; varying vec4 vUv; varying vec3 vW;
        void main(){
          vec2 a = texture2D(noiseMap, vW.xz * 0.055 + vec2(time * 0.012, time * 0.008)).gb - 0.5;
          vec2 b = texture2D(noiseMap, vW.zx * 0.14 - vec2(time * 0.017, time * 0.011)).gb - 0.5;
          vec2 tilt = a * 0.42 + b * 0.3;
          vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y)), eye = normalize(cameraPosition - vW), r = reflect(-eye, n);
          float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(eye, n), 0.0), 4.0);
          vec3 sky = mix(mix(vec3(0.95, 0.92, 0.84), vec3(0.24, 0.47, 0.88), pow(max(r.y, 0.0), 0.5)), mix(vec3(0.14, 0.14, 0.2), vec3(0.03, 0.055, 0.15), max(r.y, 0.0)), night);
          vec4 seen = texture2D(tDiffuse, vUv.xy / vUv.w + tilt * 0.16);
          vec3 image = mix(sky, seen.rgb + sky * (1.0 - seen.a), mirror);
          vec3 deep = mix(vec3(0.02, 0.13, 0.125), vec3(0.002, 0.012, 0.022), night);
          vec3 col = mix(deep, image, clamp(fresnel * 1.6 + 0.3, 0.0, 1.0));
          col += mix(vec3(1.0, 0.82, 0.58) * 5.0, vec3(0.5, 0.65, 1.0) * 1.2, night) * pow(max(dot(r, sun), 0.0), 220.0);
          gl_FragColor = vec4(col, 1.0);
        }`,
    },
  });
  const mat = pool.material as THREE.ShaderMaterial;
  Object.assign(mat.uniforms, { noiseMap: { value: noise }, time: clock.time, night: clock.night });
  mat.side = THREE.DoubleSide;
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = level;
  // The campus stands still, so the mirror is only redrawn when the view or the light changes
  const redraw = pool.onBeforeRender, seen = new THREE.Matrix4(), mid = new THREE.Vector3();
  let dark = -1;
  const state = { on: true, stale: true };
  pool.onBeforeRender = function (...args) {
    const camera = args[2];
    if (mirroring) return;
    mid.copy(shape.boundingSphere!.center).applyMatrix4(pool.matrixWorld);
    const away = camera.position.distanceTo(mid);
    mat.uniforms.mirror.value = state.on ? 1 - THREE.MathUtils.smoothstep(away, FAR * 0.7, FAR) : 0;
    if (!mat.uniforms.mirror.value || (!state.stale && dark === clock.night.value && seen.equals(camera.matrixWorld))) return;
    state.stale = false;
    dark = clock.night.value;
    seen.copy(camera.matrixWorld);
    mirroring = true;
    try { redraw.apply(pool, args); } finally { mirroring = false; }
  };
  return { pool, state };
}

/** Reeds, stones and lily pads, grown from the outline of each pond. */
export function pondLife(ponds: XY[][], level: number, noise: THREE.Texture) {
  const rnd = random(311), group = new THREE.Group(), one = new THREE.Object3D(), tone = new THREE.Color();
  const blades: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = rnd() * 6.283, r = rnd() * 0.45, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 1.1 + rnd() * 1.3, lean = 0.25 + rnd() * 0.4, w = 0.07;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    blades.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
  }
  const reed = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(blades, 3));
  const stone = new THREE.IcosahedronGeometry(0.55, 1), sp = stone.getAttribute("position");
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = 0.85 + 0.3 * Math.abs(Math.sin(x * 7.1 + y * 5.3 + z * 9.7));
    sp.setXYZ(i, x * k, y * k * 0.62, z * k);
  }
  const pad = new THREE.CircleGeometry(0.62, 12, 0.35, 5.6).rotateX(-Math.PI / 2);
  const spots = ponds.map((g) => rounded(g));
  const place = (geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, n: number, put: (g: XY[], c: XY) => [number, number, number, number], colour: () => THREE.Color) => {
    const mesh = new THREE.InstancedMesh(geo, mat, n * spots.length);
    let i = 0;
    for (const g of spots) {
      const c: XY = [g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length];
      for (let k = 0; k < n; k++, i++) {
        const [x, y, z, s] = put(g, c);
        one.position.set(x, y, z); one.rotation.y = rnd() * 6.283; one.scale.setScalar(s); one.updateMatrix();
        mesh.setMatrixAt(i, one.matrix); mesh.setColorAt(i, colour());
      }
    }
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  const rim = (out: number) => (g: XY[], c: XY): [number, number, number, number] => {
    const p = g[Math.floor(rnd() * g.length)], k = 1 + (out + rnd() * 1.4) / Math.max(4, Math.hypot(p[0] - c[0], p[1] - c[1]));
    return [c[0] + (p[0] - c[0]) * k, 0, c[1] + (p[1] - c[1]) * k, 0.6 + rnd() * 0.7];
  };
  const flat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ flatShading: true, side: THREE.DoubleSide, ...o });
  place(reed, flat({ roughness: 0.8 }), 70, rim(-0.6), () => tone.setHSL(0.2 + rnd() * 0.08, 0.42, 0.17 + rnd() * 0.12));
  place(stone, physical(flat({}), "concrete", noise), 16, rim(0.2), () => tone.setHSL(0.09, 0.08, 0.3 + rnd() * 0.2));
  place(pad, flat({ roughness: 0.55 }), 12, (g, c) => {
    const p = g[Math.floor(rnd() * g.length)], k = 0.45 + rnd() * 0.4;
    return [c[0] + (p[0] - c[0]) * k, level + 0.05, c[1] + (p[1] - c[1]) * k, 0.6 + rnd() * 0.8];
  }, () => tone.setHSL(0.28, 0.45, 0.2 + rnd() * 0.08));
  return group;
}

/** Pollen by day and fireflies by night, falling leaves, and spray over a fountain. All motion runs on the GPU. */
export function particles(trees: [number, number, number, number][], fountains: THREE.Vector3[], clock: Clock, share: number) {
  const rnd = random(523), base: number[] = [], seed: number[] = [], kind: number[] = [];
  const add = (x: number, y: number, z: number, k: number) => { base.push(x, y, z); seed.push(rnd(), rnd(), rnd(), rnd()); kind.push(k); };
  const near = () => { const t = trees[Math.floor(rnd() * trees.length)]; return [t[0] + (rnd() - 0.5) * 14, t[1] + (rnd() - 0.5) * 14]; };
  for (let i = 0; i < 1500 * share; i++) { const [x, z] = near(); add(x, 1 + rnd() * 7, z, 0); }
  for (let i = 0; i < 700 * share; i++) { const [x, z] = near(); add(x, 5 + rnd() * 4, z, 1); }
  for (const f of fountains) for (let i = 0; i < 220 * share; i++) add(f.x, f.y, f.z, 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(base, 3));
  geo.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 4));
  geo.setAttribute("kind", new THREE.Float32BufferAttribute(kind, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { time: clock.time, night: clock.night, scale: { value: 1000 } },
    vertexShader: `attribute vec4 seed; attribute float kind; uniform float time, night, scale; varying vec4 vCol; varying float vKind;
      void main(){
        vec3 p = position; float size, t = time; vKind = kind;
        if (kind < 0.5) {
          p += vec3(sin(t * (0.2 + seed.x * 0.3) + seed.y * 40.0), sin(t * 0.5 + seed.z * 40.0) * 0.5, cos(t * (0.2 + seed.w * 0.3) + seed.x * 40.0)) * 2.4;
          float blink = smoothstep(0.35, 1.0, sin(t * (0.9 + seed.y) + seed.w * 40.0));
          size = mix(0.13, 0.42, night);
          vCol = mix(vec4(vec3(1.0, 0.93, 0.75) * 0.8, 0.4), vec4(vec3(1.7, 2.6, 0.5) * blink, blink * 0.5), night);
        } else if (kind < 1.5) {
          float fall = fract(t * (0.035 + seed.x * 0.03) + seed.y);
          p.y = mix(position.y, 0.2, fall);
          p.xz += vec2(sin(t * 0.9 + seed.z * 30.0) + fall * 5.0, cos(t * 0.7 + seed.w * 30.0));
          size = 0.34 * (0.55 + 0.45 * abs(sin(t * 2.2 + seed.x * 20.0)));
          vCol = vec4(mix(vec3(0.62, 0.36, 0.06), vec3(0.3, 0.42, 0.08), seed.z) * mix(1.0, 0.12, night), 1.0) * smoothstep(0.0, 0.05, fall) * smoothstep(1.0, 0.93, fall);
        } else {
          float life = fract(t * 0.85 + seed.x) * 1.05, a = seed.y * 6.283, v = 0.7 + seed.z * 0.5;
          p += vec3(cos(a) * v * life, 3.6 * (0.85 + seed.w * 0.3) * life - 4.6 * life * life, sin(a) * v * life);
          size = 0.11 + life * 0.1;
          vCol = vec4(vec3(0.85, 0.95, 1.0) * mix(1.0, 0.4, night), 1.0) * 0.5 * (1.0 - life * 0.8);
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float px = size * scale / -mv.z;
        // Too small to draw honestly: hold at one pixel and fade instead
        vCol *= clamp(px / 1.4, 0.0, 1.0);
        gl_PointSize = max(px, 1.4) * (kind < 0.5 ? 2.0 : 1.0);
      }`,
    fragmentShader: `varying vec4 vCol; varying float vKind;
      void main(){
        vec2 c = gl_PointCoord * 2.0 - 1.0; float r = vKind > 0.5 && vKind < 1.5 ? length(vec2(c.x * 1.8 + c.y * 0.7, c.y)) : length(c);
        float a = vKind < 0.5 ? exp(-r * r * 5.0) * step(r, 1.0) : smoothstep(1.0, 0.7, r);
        if (a < 0.01) discard;
        gl_FragColor = vCol * a;
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }";

/** HDR frame, bloom, tone mapping and colour grading. The page's own backdrop still shows around the campus. */
export function finish(renderer: THREE.WebGLRenderer, clock: Clock, samples: number) {
  const half = { type: THREE.HalfFloatType, depthBuffer: false };
  const frame = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
  const mips = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, half));
  const make = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, blending: THREE.Blending = THREE.NoBlending) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, blending, depthTest: false, depthWrite: false, toneMapped: false });
  const down = make({ map: { value: null }, texel: { value: new THREE.Vector2() }, first: { value: 1 }, night: clock.night }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 texel; uniform float first, night;
    vec3 tap(float x, float y){ return min(texture2D(map, vUv + vec2(x, y) * texel).rgb, vec3(12.0)); }
    void main(){
      vec3 c = tap(0.0, 0.0) * 0.25 + (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0)) * 0.125 + (tap(-2.0, 0.0) + tap(2.0, 0.0) + tap(0.0, -2.0) + tap(0.0, 2.0)) * 0.0625;
      if (first > 0.5) { float l = max(c.r, max(c.g, c.b)), edge = mix(1.15, 0.7, night); c *= smoothstep(edge, edge + 0.8, l); }
      gl_FragColor = vec4(c, 1.0);
    }`);
  const up = make({ map: { value: null }, texel: { value: new THREE.Vector2() } }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec2 texel;
    vec3 tap(float x, float y){ return texture2D(map, vUv + vec2(x, y) * texel).rgb; }
    void main(){
      vec3 c = tap(0.0, 0.0) * 4.0 + (tap(-1.0, 0.0) + tap(1.0, 0.0) + tap(0.0, -1.0) + tap(0.0, 1.0)) * 2.0 + tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0);
      gl_FragColor = vec4(c / 16.0, 1.0);
    }`, THREE.CustomBlending);
  Object.assign(up, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const grade = make({ map: { value: frame.texture }, glow: { value: mips[0].texture }, night: clock.night, bloom: { value: 1 } }, `
    varying vec2 vUv; uniform sampler2D map, glow; uniform float night, bloom;
    vec3 film(vec3 c){
      c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
      c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
    }
    void main(){
      vec4 s = texture2D(map, vUv);
      vec3 c = s.rgb + texture2D(glow, vUv).rgb * bloom * mix(0.1, 0.34, night);
      c = film(c * mix(1.62, 2.15, night));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Warm lights over teal shade by day, moonlit blue by night
      vec3 shade = mix(vec3(0.93, 1.02, 1.05), vec3(0.9, 0.99, 1.1), night), light = mix(vec3(1.045, 1.0, 0.94), vec3(1.06, 1.0, 0.92), night);
      c *= mix(shade, light, smoothstep(0.04, 0.62, l));
      c = mix(vec3(l), c, mix(1.14, 0.9, night));
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
      vec2 v = vUv - 0.5;
      c *= 1.0 - dot(v, v) * 0.34;
      c = clamp(c, 0.0, 1.0);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0 * s.a;
      gl_FragColor = vec4(c, clamp(s.a + max(c.r, max(c.g, c.b)) * (1.0 - s.a), 0.0, 1.0));
    }`);
  const quad = new FullScreenQuad();
  const pass = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => { quad.material = m; renderer.setRenderTarget(to); quad.render(renderer); };
  return {
    frame,
    size(w: number, h: number) {
      frame.setSize(w, h);
      mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    },
    render(scene: THREE.Scene, camera: THREE.Camera, bloom: boolean) {
      renderer.setRenderTarget(frame);
      renderer.clear();
      renderer.render(scene, camera);
      grade.uniforms.bloom.value = bloom ? 1 : 0;
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      if (bloom) {
        let from = frame;
        mips.forEach((m, i) => {
          down.uniforms.map.value = from.texture;
          down.uniforms.texel.value.set(1 / from.width, 1 / from.height);
          down.uniforms.first.value = i ? 0 : 1;
          pass(down, m);
          from = m;
        });
        for (let i = mips.length - 1; i > 0; i--) {
          up.uniforms.map.value = mips[i].texture;
          up.uniforms.texel.value.set(1 / mips[i].width, 1 / mips[i].height);
          pass(up, mips[i - 1]);
        }
      }
      pass(grade, null);
      renderer.autoClear = auto;
    },
    dispose() { frame.dispose(); for (const m of mips) m.dispose(); for (const m of [down, up, grade]) m.dispose(); quad.dispose(); },
  };
}
