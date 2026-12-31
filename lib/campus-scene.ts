import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { finish, noiseTexture, particles, physical, pondLife, rounded, skyLight, water } from "./campus-fx";
import { AREAS, PLACES, type CampusData, type Place, type XY } from "./campus-map";
import type { CustomMapObject, PlaceTransform } from "./config-shared";

export interface CampusMapOptions {
  showLabels?: boolean;
  showAreas?: boolean;
  sunIntensity?: number;
  markerColor?: string;
  places?: (Place & { custom?: boolean; x?: number; y?: number })[];
  hiddenIds?: string[];
  placeTransforms?: Record<string, PlaceTransform>;
  customObjects?: CustomMapObject[];
}

const HOT = new THREE.Color("#ff6a3d"), WARM = new THREE.Color("#ffc477");
const HOME = { eye: new THREE.Vector3(800, 690, -250), at: new THREE.Vector3(185, 0, 110) };
const TINTED = ["wall", "buff", "roof", "trim", "dome", "blue", "concrete", "lawn", "asphalt"];

const COLOURS: Record<string, string[]> = {
  bush: ["#3f7a3c", "#4d8a45", "#5b8f3f", "#356b3a", "#d9527a", "#e9b23f", "#e8e2d0"],
  tuft: ["#5f9a4a", "#6fa653", "#83ad58", "#4f8a45"],
  palm: ["#4f8f45"],
  person: ["#d94f3d", "#2f6fb0", "#e8e4d8", "#f0b63c", "#4a8f6a", "#7a4fa0", "#333c46"],
  car: ["#eceae4", "#9aa3a8", "#2b3137", "#a93427", "#2c5686", "#d8d2c2", "#6d7478"],
  bike: ["#22282d", "#a93427", "#2c5686", "#6d7478", "#d8d2c2", "#22282d", "#e0a030"],
};
/** How far out one click frames a place, in metres. Default 92. */
const REACH: Record<string, number> = { health: 38, ivh: 58, "ivh-gate": 54, director: 50, temple: 34, nescafe: 38, houses: 66, faculty: 70, gate: 60, theatre: 66 };

interface Site {
  group: THREE.Object3D;
  pivot: THREE.Vector3;
  basePos: THREE.Vector3;
  baseScale: THREE.Vector3;
  baseRotY: number;
  mats: { m: THREE.MeshStandardMaterial; base: THREE.Color; tint: number }[];
  glow: number;
  want: number;
}

/** Builds the campus inside `host`. Only draws while something is moving. */
export async function createCampus(
  host: HTMLElement,
  map: CampusData,
  model: ArrayBuffer,
  onPick: (id: string) => void,
  opts?: CampusMapOptions
) {
  let showLabels = opts?.showLabels ?? true;
  let showAreas = opts?.showAreas ?? true;
  let daySun = opts?.sunIntensity ?? 3.6;
  const activePlaces: (Place & { custom?: boolean; x?: number; y?: number })[] = opts?.places ?? PLACES;
  const hotColor = new THREE.Color(opts?.markerColor || "#ff6a3d");
  HOT.copy(hotColor);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
  const renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: "high-performance" });
  const small = Math.min(innerWidth, innerHeight) < 700;
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2));
  // Lighting works in HDR; bloom, tone mapping and grading happen on the finished frame
  const clock = { time: { value: 0 }, night: { value: 0 } };
  const rich = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  const post = rich ? finish(renderer, clock, small ? 2 : 4) : null;
  renderer.toneMapping = post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");

  await nextFrame();
  const [gltf, ground] = await Promise.all([
    new GLTFLoader().parseAsync(model, "/campus/"),
    new THREE.TextureLoader().loadAsync("/campus/ground.webp"),
  ]).catch((e) => { post?.dispose(); renderer.dispose(); throw e; });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 5, 4000);
  camera.position.copy(HOME.eye);

  /* Light */
  const sky = new THREE.HemisphereLight("#dcefff", "#4a5a42", 0.45);
  const sun = new THREE.DirectionalLight("#ffe3bd", daySun);
  sun.position.set(420, 420, 330).add(new THREE.Vector3(60, 0, 40));
  sun.target.position.set(60, 0, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -640, right: 640, top: 520, bottom: -520, near: 10, far: 1700 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 1.2;
  sun.shadow.radius = small ? 1.6 : 2.6;
  scene.add(sky, sun, sun.target);
  const noise = noiseTexture(), beam = sun.position.clone().sub(sun.target.position);
  const air = skyLight(renderer, beam);
  scene.environment = air.day;
  scene.environmentIntensity = 0.72;

  /* Ground: a slab with the drawn map on top */
  const [bx, by, bw, bh] = map.box;
  ground.colorSpace = THREE.SRGBColorSpace;
  ground.flipY = false;
  ground.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const top = new THREE.Shape(map.slab.map(([x, y]) => new THREE.Vector2(x, y))), u = map.under;
  top.holes.push(new THREE.Path([[u.x0, u.y - u.h], [u.x0, u.y + u.h], [u.x3, u.y + u.h], [u.x3, u.y - u.h]].map(([x, y]) => new THREE.Vector2(x, y))));
  const slab = new THREE.ExtrudeGeometry(top, { depth: 14, bevelEnabled: false });
  slab.rotateX(Math.PI / 2);
  const pos = slab.getAttribute("position"), uv = slab.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - bx) / bw, (pos.getZ(i) - by) / bh);
  const land = physical(new THREE.MeshStandardMaterial({ map: ground, roughness: 1 }), "ground", noise);
  const cliff = new THREE.MeshStandardMaterial({ color: "#23302b", roughness: 1 });
  const base = new THREE.Mesh(slab, [land, cliff]);
  base.receiveShadow = true;
  scene.add(base);
  // The same drawn ground carries on over the tunnel, so the road above has no seams
  const lid = new THREE.PlaneGeometry(u.x2 - u.x1, u.h * 2).rotateX(-Math.PI / 2).translate((u.x1 + u.x2) / 2, 0, u.y);
  const lidPos = lid.getAttribute("position"), lidUv = lid.getAttribute("uv");
  for (let i = 0; i < lidPos.count; i++) lidUv.setXY(i, (lidPos.getX(i) - bx) / bw, (lidPos.getZ(i) - by) / bh);
  const over = new THREE.Mesh(lid, land);
  over.receiveShadow = true;
  scene.add(over);

  /* Buildings from Blender */
  const sites = new Map<string, Site>();
  const targets: THREE.Mesh[] = [];
  const panes: { mesh: THREE.Mesh; day: THREE.Material }[] = [];
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true });
  const pools: { pool: THREE.Mesh; state: { on: boolean; stale: boolean } }[] = [], springs: THREE.Vector3[] = [];
  const addWater = (shape: THREE.BufferGeometry, level: number) => { const w = water(shape, level, beam, clock, noise, small ? 384 : 768); pools.push(w); scene.add(w.pool); };
  const trunk: Record<string, THREE.BufferGeometry[]> = {};
  const one = new THREE.Object3D();
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Yield between expensive setup stages while scrolling into the map.
  await nextFrame();
  let slice = performance.now();
  for (const node of [...gltf.scene.children]) {
    if (performance.now() - slice > 6) { await nextFrame(); slice = performance.now(); }
    const meshes: THREE.Mesh[] = [];
    node.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
    if (node.name.startsWith("tree")) { trunk[node.name] = meshes.map((m) => m.geometry); continue; }
    if (node.name.startsWith("p-")) {
      const kind = node.name.slice(2), list = map.props[kind] ?? [], tones = (COLOURS[kind] ?? ["#ffffff"]).map((c) => new THREE.Color(c));
      for (const part of meshes) {
        const painted = (part.material as THREE.Material).name === "paint";
        const m = physical((part.material as THREE.MeshStandardMaterial).clone(), kind === "bush" || kind === "tuft" || kind === "palm" ? "leaf" : (part.material as THREE.Material).name, noise);
        m.flatShading = true;
        const many = new THREE.InstancedMesh(part.geometry, m, list.length);
        list.forEach(([x, z, turn, size, tone], i) => {
          one.position.set(x, 0, z);
          one.rotation.y = -turn;
          one.scale.setScalar(size);
          one.updateMatrix();
          many.setMatrixAt(i, one.matrix);
          if (painted) many.setColorAt(i, tones[tone % tones.length]);
        });
        many.castShadow = kind !== "tuft";
        many.receiveShadow = true;
        scene.add(many);
      }
      continue;
    }
    const place = PLACES.find((p) => p.id === node.name);
    const pivotAt = place && map.places[place.id] ? map.places[place.id].at : [0, 0];
    const site: Site = {
      group: node,
      pivot: new THREE.Vector3(pivotAt[0], 0, pivotAt[1]),
      basePos: node.position.clone(),
      baseScale: node.scale.clone(),
      baseRotY: node.rotation.y,
      mats: [],
      glow: 0,
      want: 0,
    };
    for (const mesh of meshes) {
      const name = (mesh.material as THREE.Material).name;
      if (name === "water") {
        mesh.updateWorldMatrix(true, false);
        const shape = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        shape.applyMatrix4(mesh.matrixWorld);
        shape.computeBoundingBox();
        const box = shape.boundingBox!;
        addWater(shape, box.min.y);
        // A bowl above a bowl is a fountain
        if (box.max.y - box.min.y > 0.5) springs.push(new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2));
        mesh.visible = false;
        if (place) { mesh.userData.id = place.id; targets.push(mesh); }
        continue;
      }
      const m = physical((mesh.material as THREE.MeshStandardMaterial).clone(), name, noise);
      const round = name === "dome" || name === "blue";
      if (round) mesh.geometry.computeVertexNormals();
      m.flatShading = !round;
      m.needsUpdate = true;
      mesh.material = m;
      mesh.castShadow = mesh.receiveShadow = name !== "glass";
      if (name === "glass") {
        const g = mesh.geometry, idx = g.index!, col = new Float32Array(g.getAttribute("position").count * 3);
        for (let i = 0; i < idx.count; i += 6) {
          const on = rnd() < 0.6, k = 0.7 + rnd() * 0.6;
          const c = on ? [WARM.r * k, WARM.g * k, WARM.b * k] : [0.012, 0.025, 0.035];
          for (let j = i; j < Math.min(i + 6, idx.count); j++) col.set(c, idx.getX(j) * 3);
        }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
        m.vertexColors = false;
        panes.push({ mesh, day: m });
      }
      if (place) {
        mesh.userData.id = place.id;
        targets.push(mesh);
        if (TINTED.includes(name)) site.mats.push({ m, base: m.color.clone(), tint: name === "lawn" ? 0.05 : 0.4 });
      }
    }
    if (place) sites.set(place.id, site);
    scene.add(node);
  }

  /* Trees and lamps */
  await nextFrame();
  const leaves = physical(new THREE.MeshStandardMaterial(), "leaf", noise);
  const bark = new THREE.MeshStandardMaterial({ color: "#5b4636", roughness: 1 });
  const spot = new THREE.Object3D(), green = new THREE.Color();
  Object.keys(trunk).sort().map((n) => trunk[n]).forEach((parts, k) => {
    const mine = map.trees.filter((t) => t[3] === k);
    parts.forEach((g, part) => {
      g.computeVertexNormals();
      const mesh = new THREE.InstancedMesh(g, part ? leaves : bark, mine.length);
      mine.forEach(([x, z, s], i) => {
        spot.position.set(x, 0, z);
        spot.rotation.y = i * 2.4;
        spot.scale.set(s * 1.05, s * (0.9 + ((i * 7) % 10) / 24), s * 1.05);
        spot.updateMatrix();
        mesh.setMatrixAt(i, spot.matrix);
        if (part) mesh.setColorAt(i, green.setHSL(0.27 + ((i * 13) % 17) / 170, 0.46, 0.145 + ((i * 5) % 11) / 95));
      });
      mesh.castShadow = part > 0;
      mesh.receiveShadow = part > 0;
      scene.add(mesh);
    });
  });

  const dot = document.createElement("canvas");
  dot.width = dot.height = 64;
  const ink = dot.getContext("2d")!, fade = ink.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "rgba(255,240,205,1)"); fade.addColorStop(0.1, "rgba(255,205,125,.8)"); fade.addColorStop(0.24, "rgba(255,180,90,.24)"); fade.addColorStop(0.55, "rgba(255,165,70,.06)"); fade.addColorStop(1, "rgba(255,160,60,0)");
  ink.fillStyle = fade; ink.fillRect(0, 0, 64, 64);
  const glowMap = new THREE.CanvasTexture(dot);
  const lamps = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(map.lamps.map(([x, z]) => new THREE.Vector3(x, 6.3, z))),
    new THREE.PointsMaterial({ map: glowMap, size: 14, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }),
  );
  // Each lamp also lights the ground beneath it
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 }), map.lamps.length);
  map.lamps.forEach(([x, z], i) => { spot.position.set(x, 0.32, z); spot.rotation.set(0, 0, 0); spot.scale.setScalar(1); spot.updateMatrix(); pool.setMatrixAt(i, spot.matrix); });
  pool.visible = lamps.visible = false;
  scene.add(lamps, pool);

  /* Ponds, grown from their outlines, and what drifts in the air */
  for (const g of map.ponds) addWater(new THREE.ShapeGeometry(new THREE.Shape(rounded(g).map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(Math.PI / 2).toNonIndexed(), 0);
  for (const w of pools.slice(-map.ponds.length)) w.pool.position.y = 0.3;
  scene.add(pondLife(map.ponds, 0.3, noise));
  const drifting = particles(map.trees, springs, clock, small ? 0.5 : 1);
  if (!calm) scene.add(drifting);

  // The campus itself never moves. Only the camera, lighting, materials and route change.
  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.matrixAutoUpdate = false;
      object.matrixWorldAutoUpdate = false;
    }
  });

  const customMarkers: THREE.Mesh[] = [];
  for (const cp of activePlaces) {
    if (!cp.custom || cp.x === undefined || cp.y === undefined) continue;
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.2, 1.2, 20),
      new THREE.MeshBasicMaterial({ color: hotColor, transparent: true, opacity: 0.92 })
    );
    pin.position.set(cp.x, 1.6, cp.y);
    pin.userData.id = cp.id;
    scene.add(pin);
    customMarkers.push(pin);
    targets.push(pin);
  }

  const customObjGroup = new THREE.Group();
  scene.add(customObjGroup);
  const customObjTargets = new Set<THREE.Object3D>();
  const buildCustomObject = (obj: CustomMapObject) => {
    const g = new THREE.Group();
    g.userData.id = obj.id;
    const mat = new THREE.MeshStandardMaterial({ color: obj.color || "#d8cbb8", roughness: 0.72, metalness: 0.08 });
    const addMesh = (geo: THREE.BufferGeometry, m: THREE.Material, py: number, id: string) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.y = py;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.id = id;
      g.add(mesh);
      targets.push(mesh);
      customObjTargets.add(mesh);
      return mesh;
    };
    if (obj.kind === "building") {
      addMesh(new THREE.BoxGeometry(obj.w, obj.h, obj.d), mat, obj.h / 2, obj.id);
      const roof = new THREE.MeshStandardMaterial({ color: "#2d3b42", roughness: 0.85 });
      addMesh(new THREE.BoxGeometry(obj.w + 1, 1.2, obj.d + 1), roof, obj.h + 0.6, obj.id);
    } else if (obj.kind === "dome") {
      const baseH = obj.h * 0.55;
      addMesh(new THREE.CylinderGeometry(obj.w * 0.48, obj.w * 0.52, baseH, 24), mat, baseH / 2, obj.id);
      const cap = new THREE.MeshStandardMaterial({ color: "#b74636", roughness: 0.55 });
      addMesh(new THREE.SphereGeometry(obj.w * 0.48, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), cap, baseH, obj.id);
    } else if (obj.kind === "kiosk") {
      addMesh(new THREE.BoxGeometry(obj.w * 0.75, obj.h * 0.7, obj.d * 0.75), mat, obj.h * 0.35, obj.id);
      const awning = new THREE.MeshStandardMaterial({ color: "#ff4f24", roughness: 0.6 });
      addMesh(new THREE.ConeGeometry(Math.max(obj.w, obj.d) * 0.65, obj.h * 0.42, 4), awning, obj.h * 0.9, obj.id);
    } else if (obj.kind === "tree") {
      const trunkM = new THREE.MeshStandardMaterial({ color: "#5b4636", roughness: 0.95 });
      const leafM = new THREE.MeshStandardMaterial({ color: obj.color || "#3f7a3c", roughness: 0.88, flatShading: true });
      addMesh(new THREE.CylinderGeometry(0.9, 1.4, obj.h * 0.55, 8), trunkM, obj.h * 0.275, obj.id);
      addMesh(new THREE.DodecahedronGeometry(obj.w * 0.36, 1), leafM, obj.h * 0.72, obj.id);
    } else if (obj.kind === "lamp") {
      const poleM = new THREE.MeshStandardMaterial({ color: "#2b363b", metalness: 0.5, roughness: 0.4 });
      const bulbM = new THREE.MeshBasicMaterial({ color: obj.color || "#ffd58a" });
      addMesh(new THREE.CylinderGeometry(0.45, 0.7, obj.h, 8), poleM, obj.h / 2, obj.id);
      addMesh(new THREE.SphereGeometry(1.5, 12, 12), bulbM, obj.h + 0.6, obj.id);
    } else if (obj.kind === "bench") {
      addMesh(new THREE.BoxGeometry(obj.w, 1.2, obj.d * 0.5), mat, 2.2, obj.id);
      const legM = new THREE.MeshStandardMaterial({ color: "#263238", roughness: 0.7 });
      const l1 = addMesh(new THREE.BoxGeometry(1, 2.2, obj.d * 0.45), legM, 1.1, obj.id);
      l1.position.x = -obj.w * 0.36;
      const l2 = addMesh(new THREE.BoxGeometry(1, 2.2, obj.d * 0.45), legM, 1.1, obj.id);
      l2.position.x = obj.w * 0.36;
    } else {
      const pinM = new THREE.MeshBasicMaterial({ color: obj.color || "#ff4f24" });
      addMesh(new THREE.CylinderGeometry(0.8, 0.8, obj.h, 10), pinM, obj.h / 2, obj.id);
      addMesh(new THREE.SphereGeometry(Math.max(3, obj.w * 0.22), 18, 18), pinM, obj.h + 2.5, obj.id);
    }
    g.position.set(obj.x, obj.y, obj.z);
    g.rotation.y = (obj.rotY * Math.PI) / 180;
    g.scale.setScalar(obj.scale || 1);
    customObjGroup.add(g);
  };

  const applySceneEdits = (edits: {
    hiddenIds?: string[];
    placeTransforms?: Record<string, PlaceTransform>;
    customObjects?: CustomMapObject[];
  }) => {
    const hidden = new Set(edits.hiddenIds ?? []);
    const transforms = edits.placeTransforms ?? {};
    for (const [id, site] of sites) {
      site.group.visible = !hidden.has(id);
      const t = transforms[id];
      const dx = t?.dx ?? 0;
      const dy = t?.dy ?? 0;
      const dz = t?.dz ?? 0;
      const sc = t?.scale ?? 1;
      const rot = ((t?.rotY ?? 0) * Math.PI) / 180;
      // Rotate and scale around the building's own campus center pivot, not world origin!
      site.group.matrixAutoUpdate = true;
      site.group.matrixWorldAutoUpdate = true;
      site.group.traverse((child) => {
        child.matrixAutoUpdate = true;
        child.matrixWorldAutoUpdate = true;
      });
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const px = site.pivot.x;
      const pz = site.pivot.z;
      const ox = site.basePos.x - px;
      const oz = site.basePos.z - pz;
      const rx = ox * sc * cos + oz * sc * sin;
      const rz = -ox * sc * sin + oz * sc * cos;
      site.group.position.set(px + rx + dx, site.basePos.y + dy, pz + rz + dz);
      site.group.scale.set(site.baseScale.x * sc, site.baseScale.y * sc, site.baseScale.z * sc);
      site.group.rotation.y = site.baseRotY + rot;
      site.group.updateMatrixWorld(true);
    }
    // Sync built-in label positions & visibility
    for (const tag of tags) {
      tag.el.style.display = hidden.has(tag.p.id) ? "none" : "";
      const base = map.places[tag.p.id];
      if (base) {
        const t = transforms[tag.p.id];
        tag.at.set(base.at[0] + (t?.dx ?? 0), (base.top * (t?.scale ?? 1)) + 5 + (t?.dy ?? 0), base.at[1] + (t?.dz ?? 0));
      }
    }
    // Rebuild custom 3D objects
    for (const mesh of customObjTargets) {
      const i = targets.indexOf(mesh as THREE.Mesh);
      if (i >= 0) targets.splice(i, 1);
      if (mesh instanceof THREE.Mesh) {
        mesh.geometry.dispose();
        for (const m of [mesh.material].flat() as THREE.Material[]) m.dispose();
      }
    }
    customObjTargets.clear();
    customObjGroup.clear();
    for (const obj of edits.customObjects ?? []) {
      if (hidden.has(obj.id)) continue;
      buildCustomObject(obj);
    }
    renderer.shadowMap.needsUpdate = true;
    labelsDirty = true;
    wake();
  };

  /* Route */
  const amber = new THREE.MeshBasicMaterial({ color: new THREE.Color(opts?.markerColor || "#ffa322").multiplyScalar(opts?.markerColor ? 1.35 : 1.5) });
  const trail = new THREE.Mesh(new THREE.BufferGeometry(), amber);
  trail.visible = false;
  // A faint copy shows through trees and roofs, so the route never looks broken
  const ghost = new THREE.Mesh(trail.geometry, new THREE.MeshBasicMaterial({ color: opts?.markerColor || "#ffa322", transparent: true, opacity: 0.5, depthTest: false, depthWrite: false }));
  ghost.visible = false;
  ghost.renderOrder = 2;
  const walker = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  walker.scale.setScalar(34);
  walker.visible = false;
  scene.add(trail, ghost, walker);
  let curve: THREE.CurvePath<THREE.Vector3> | null = null, drawn = 1, step = 0;

  // Compile before the canvas is visible, so the first pan doesn't wait for shaders.
  await nextFrame();
  renderer.initTexture(ground);
  renderer.initTexture(glowMap);
  await nextFrame();
  if (post) renderer.setRenderTarget(post.frame);
  const compiled = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  await compiled;
  await nextFrame();

  /* Labels */
  const layer = document.createElement("div");
  layer.className = "cm-labels";
  layer.setAttribute("aria-hidden", "true");
  const tags = activePlaces
    .filter((p) => map.places[p.id] || (p.custom && p.x !== undefined && p.y !== undefined))
    .map((p) => {
      const el = document.createElement("button"), num = document.createElement("i"), name = document.createElement("span"), count = document.createElement("b");
      el.type = "button"; el.tabIndex = -1; name.textContent = p.label;
      for (const part of [num, name, count]) el.appendChild(part);
      layer.appendChild(el);
      const coords = map.places[p.id] ?? { at: [p.x ?? 0, p.y ?? 0] as XY, top: 8 };
      return { p, el, num, count, w: 0, at: new THREE.Vector3(coords.at[0], coords.top + 5, coords.at[1]), spot: new THREE.Vector3(), on: false, n: 0, box: [0, 0, 0, 0] as [number, number, number, number] };
    });
  const areas = AREAS.map((a) => {
    const el = document.createElement("strong");
    el.textContent = a.label;
    layer.appendChild(el);
    return { el, at: new THREE.Vector3(a.at[0], 2, a.at[1]), spot: new THREE.Vector3() };
  });
  host.appendChild(canvas);
  host.appendChild(layer);

  /* Camera */
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, minDistance: 38, maxDistance: 1250, maxPolarAngle: 1.36, enableZoom: false, enablePan: false, rotateSpeed: 0.7, autoRotateSpeed: 0.35, screenSpacePanning: false });
  controls.target.copy(HOME.at);
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: null, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: null, TWO: null };
  canvas.style.touchAction = "none";
  let touched = calm, night = 0, wantNight = 0, live = true, dirty = true, raf = 0, last = 0, hover = "", trip: string[] = [], focus = "";
  /** Leftover movement and zoom that ease out after a flick or a scroll */
  const drift = new THREE.Vector2(), aim = new THREE.Vector2();
  let pend = 0;
  let fly: { t: number; e0: THREE.Vector3; e1: THREE.Vector3; a0: THREE.Vector3; a1: THREE.Vector3 } | null = null;

  const flyTo = (eye: THREE.Vector3, at: THREE.Vector3) => {
    pend = 0; drift.set(0, 0);
    fly = { t: calm ? 1 : 0, e0: camera.position.clone(), e1: eye, a0: controls.target.clone(), a1: at };
    wake();
  };
  /** Keeps the current angle and frames `r` metres around `at`. */
  const frame = (at: THREE.Vector3, r: number) => {
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.y < 0.62) { dir.y = 0.62; dir.normalize(); }
    flyTo(at.clone().addScaledVector(dir, (r / Math.sin((camera.fov * Math.PI) / 360)) / Math.min(1, camera.aspect)), at);
  };
  const home = () => {
    // Narrow screens need to stand further back to fit the campus
    const back = Math.min(1.75, Math.max(1, 1.35 / camera.aspect));
    flyTo(HOME.at.clone().add(HOME.eye.clone().sub(HOME.at).multiplyScalar(back)), HOME.at.clone());
  };

  let labelsDirty = true;
  const labelView = new THREE.Matrix4();
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    const px = renderer.getDrawingBufferSize(new THREE.Vector2());
    post?.size(px.x, px.y);
    drifting.material.uniforms.scale.value = px.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    labelsDirty = true;
    tags.forEach((t) => (t.w = 0));
    wake();
  };

  const placeLabels = () => {
    if (!labelsDirty && labelView.equals(camera.matrixWorld)) return;
    labelsDirty = false;
    labelView.copy(camera.matrixWorld);
    // Measure all labels together before writing transforms.
    for (const t of tags) if (!t.w) t.w = t.el.offsetWidth || 90;
    const w = host.clientWidth, h = host.clientHeight, near = camera.position.distanceTo(controls.target) < 430;
    const taken: [number, number, number, number][] = [];
    const rank = (t: (typeof tags)[number]) => (t.p.id === hover ? 0 : trip.includes(t.p.id) ? 1 : t.n && !t.p.minor ? 2 : t.p.minor ? 4 : 3);
    for (const t of [...tags].sort((a, b) => rank(a) - rank(b))) {
      t.spot.copy(t.at).project(camera);
      const x = ((t.spot.x + 1) / 2) * w, y = ((1 - t.spot.y) / 2) * h, r = rank(t);
      const rect: [number, number, number, number] = [x - t.w / 2 - 3, y - 36, x + t.w / 2 + 3, y + 2];
      const hit = taken.some((b) => rect[0] < b[2] && rect[2] > b[0] && rect[1] < b[3] && rect[3] > b[1]);
      const show = (showLabels || r < 2) && t.spot.z < 1 && x > t.w / 2 && x < w - t.w / 2 && y > 40 && y < h - (w < 520 ? 122 : 70) && (r < 2 || !hit) && (r < 4 || near);
      if (show) { taken.push(rect); t.box = rect; }
      if (show !== t.on) { t.on = show; t.el.classList.toggle("on", show); }
      if (show) t.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    }
    for (const a of areas) {
      a.spot.copy(a.at).project(camera);
      const x = ((a.spot.x + 1) / 2) * w, y = ((1 - a.spot.y) / 2) * h;
      const hit = taken.some((b) => x - 62 < b[2] && x + 62 > b[0] && y - 14 < b[3] && y + 14 > b[1]);
      const show = showAreas && a.spot.z < 1 && !hit && x > 62 && x < w - 62 && y > 40 && y < h - (w < 520 ? 130 : 78);
      a.el.classList.toggle("on", show);
      if (!show) continue;
      a.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    }
  };

  /** How far below ground a walk is at `p`. Only walks along the underpass go down, not ones on the road above. */
  const depth = ([x, z]: XY, near: (XY | undefined)[]) => {
    if (Math.abs(z - u.y) > 0.5 || !near.some((q) => q && Math.abs(q[1] - u.y) < 0.5)) return 0;
    return -5 * Math.max(0, Math.min(1, (x - u.x0) / (u.x1 - u.x0), (u.x3 - x) / (u.x3 - u.x2)));
  };

  /** Steps down on slow devices: sharpness first, then mirrors, then bloom and idle motion. */
  let level = 0, slow = 0, shown = 0, moving = false;
  const sharp = renderer.getPixelRatio();
  const ease = (gap: number) => {
    slow = Math.max(0, slow + (gap > 24 && gap < 200 ? 1 : -1.5));
    if (slow < 40 || level > 2) return;
    slow = 0;
    level++;
    if (level === 1) { renderer.setPixelRatio(Math.min(sharp, 1.25)); resize(); }
    for (const w of pools) w.state.on = level < 2;
  };

  const draw = (now: number) => {
    raf = 0;
    // Water and particles alone only need half the frames
    if (!dirty && !moving && now - shown < 30) { raf = requestAnimationFrame(draw); return; }
    if (moving) ease(now - shown);
    shown = now;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    let busy = false;
    if (fly) {
      fly.t = Math.min(1, fly.t + dt / 1.3);
      const k = 1 - Math.pow(1 - fly.t, 4);
      camera.position.lerpVectors(fly.e0, fly.e1, k);
      controls.target.lerpVectors(fly.a0, fly.a1, k);
      if (fly.t >= 1) fly = null;
      busy = true;
    }
    if (!fingers.size && drift.lengthSq() > 4) {
      if (!slide(drift.x * dt, drift.y * dt)) drift.set(0, 0);
      drift.multiplyScalar(Math.exp(-dt * 5));
      busy = true;
    }
    if (Math.abs(pend) > 0.001) {
      const part = calm ? pend : pend * Math.min(1, dt * 16);
      pend -= part;
      zoomAt(Math.exp(part), aim.x, aim.y);
      busy = true;
    }
    controls.autoRotate = !touched && !fly;
    if (controls.update(dt) || controls.autoRotate) busy = true;
    for (const [id, s] of sites) {
      s.want = trip.includes(id) ? 1 : id === hover ? 0.42 : 0;
      if (Math.abs(s.want - s.glow) < 0.004) { if (s.glow === s.want) continue; s.glow = s.want; } else { s.glow += (s.want - s.glow) * Math.min(1, dt * 9); busy = true; }
      for (const { m, base: c, tint } of s.mats) { m.color.copy(c).lerp(HOT, s.glow * tint); m.emissive.copy(HOT).multiplyScalar(s.glow * (0.07 + night * 0.18)); }
      for (const w of pools) w.state.stale = true;
    }
    if (Math.abs(wantNight - night) > 0.002) {
      const was = night;
      night = calm ? wantNight : night + (wantNight - night) * Math.min(1, dt * 4);
      if (Math.abs(wantNight - night) <= 0.002) night = wantNight;
      if (was < 0.5 !== night < 0.5 || calm) for (const p of panes) p.mesh.material = night > 0.5 ? lit : p.day;
      sun.intensity = daySun - night * Math.min(daySun * 0.64, 2.3); sun.color.set("#ffe3bd").lerp(new THREE.Color("#9db8ff"), night);
      sky.intensity = 0.45 - night * 0.1; sky.color.set("#dcefff").lerp(new THREE.Color("#6f8fd0"), night);
      clock.night.value = night;
      scene.environment = night > 0.5 ? air.night : air.day;
      scene.environmentIntensity = night > 0.5 ? 0.5 + night * 0.7 : 0.72 - night * 0.6;
      lit.color.setScalar(Math.max(0, night - 0.5) * 4.4);
      lamps.visible = pool.visible = night > 0.01;
      lamps.material.opacity = night;
      lamps.material.color.setScalar(1 + night);
      pool.material.opacity = night * 0.42;
      busy = true;
    }
    if (trail.visible && curve) {
      drawn = Math.min(1, drawn + dt / 1.6);
      trail.geometry.setDrawRange(0, Math.floor((trail.geometry.index!.count / 36) * (calm ? 1 : drawn)) * 36);
      if (!calm) {
        step = (step + (dt * 60) / Math.max(120, curve.getLength())) % 1;
        curve.getPointAt(step, walker.position);
        walker.position.y += 4.4;
        busy = true;
      }
    }
    const ambient = !calm && level < 3;
    if (ambient) clock.time.value = (clock.time.value + dt) % 3600;
    if (busy || dirty || ambient) {
      dirty = false;
      if (post) post.render(scene, camera, level < 3); else renderer.render(scene, camera);
      placeLabels();
    }
    moving = busy;
    if (busy && live) wake(); else if (ambient && live && !raf) raf = requestAnimationFrame(draw);
  };
  const wake = () => { dirty = true; if (!raf && live) raf = requestAnimationFrame(draw); };

  /* Pointer */
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  const under = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const label = tags.find((t) => t.on && x > t.box[0] && x < t.box[2] && y > t.box[1] && y < t.box[3]);
    if (label) return label.p.id;
    ray.setFromCamera(mouse, camera);
    return (ray.intersectObjects(targets, false)[0]?.object.userData.id as string) ?? "";
  };
  /** The ground point behind a spot on screen, at the height the camera looks at. */
  const groundAt = (x: number, y: number) => {
    const r = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    const dir = new THREE.Vector3(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    dir.y = Math.min(dir.y, -0.12);
    return camera.position.clone().addScaledVector(dir, (controls.target.y - camera.position.y) / dir.y);
  };
  /** Slides the map, stopping at the campus edge. Says whether it moved. */
  const slide = (dx: number, dz: number) => {
    const x = THREE.MathUtils.clamp(controls.target.x + dx, -500, 720) - controls.target.x, z = THREE.MathUtils.clamp(controls.target.z + dz, -480, 480) - controls.target.z;
    for (const v of [controls.target, camera.position]) { v.x += x; v.z += z; }
    wake();
    return Math.abs(x) + Math.abs(z) > 0.01;
  };
  /** Zooms by `k` with the ground under (x, y) staying put. */
  const zoomAt = (k: number, x: number, y: number) => {
    const g = groundAt(x, y), d = camera.position.distanceTo(controls.target), f = THREE.MathUtils.clamp(d * k, controls.minDistance, controls.maxDistance) / d;
    for (const v of [controls.target, camera.position]) v.sub(g).multiplyScalar(f).add(g);
    slide(0, 0);
  };
  const spin = (angle: number, about: THREE.Vector3) => { for (const v of [controls.target, camera.position]) v.sub(about).applyAxisAngle(camera.up, angle).add(about); };

  /** Turns and tilts the view around its middle, as a click and drag does. */
  const turnBy = (dx: number, dy: number) => {
    const off = camera.position.clone().sub(controls.target), ball = new THREE.Spherical().setFromVector3(off), k = (2 * Math.PI * controls.rotateSpeed) / host.clientHeight;
    ball.theta -= dx * k;
    ball.phi = THREE.MathUtils.clamp(ball.phi - dy * k, 0.02, controls.maxPolarAngle);
    camera.position.copy(controls.target).add(off.setFromSpherical(ball));
    camera.lookAt(controls.target);
    wake();
  };

  // Touch: one finger moves the map, a pinch zooms, two fingers sliding together turn and tilt it.
  // Laptop: click and drag, with either button, turns and tilts it. Shift + drag or the middle button moves it.
  const fingers = new Map<number, { x: number; y: number; x0: number; y0: number }>();
  let down: { x: number; y: number } | null = null, looked = 0, moved = 0, turning = false, twist = 0, duo: "" | "zoom" | "turn" = "";
  const pair = () => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x) };
  };
  const onDown = (e: PointerEvent) => {
    touched = true; fly = null; pend = 0; drift.set(0, 0);
    turning = e.pointerType !== "touch" && e.button !== 1 && !(e.button === 0 && (e.shiftKey || e.ctrlKey || e.metaKey));
    if (!turning) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    for (const q of fingers.values()) { q.x0 = q.x; q.y0 = q.y; }
    down = turning || fingers.size === 1 ? { x: e.clientX, y: e.clientY } : null;
    twist = 0; duo = "";
    canvas.style.cursor = "grabbing";
    wake();
  };
  const onMove = (e: PointerEvent) => {
    const f = fingers.get(e.pointerId);
    if (f) {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= (e.pointerType === "touch" ? 9 : 5)) return;
      if (down) { down = null; f.x = e.clientX; f.y = e.clientY; moved = e.timeStamp; return; }
      if (fingers.size === 1) {
        const from = groundAt(f.x, f.y), to = groundAt(e.clientX, e.clientY), dt = Math.max(8, e.timeStamp - moved) / 1000;
        slide(from.x - to.x, from.z - to.z);
        drift.lerp(new THREE.Vector2((from.x - to.x) / dt, (from.z - to.z) / dt), 0.35).clampLength(0, camera.position.distanceTo(controls.target) * 0.6);
        moved = e.timeStamp;
        f.x = e.clientX; f.y = e.clientY;
      } else if (fingers.size === 2) {
        const was = pair();
        f.x = e.clientX; f.y = e.clientY;
        const now = pair(), spun = Math.atan2(Math.sin(now.a - was.a), Math.cos(now.a - was.a));
        twist += spun;
        if (!duo) {
          // Both fingers going the same way turn the view. Anything else is a pinch or a twist.
          const [a, b] = [...fingers.values()].map((q) => [q.x - q.x0, q.y - q.y0]), la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
          if (Math.max(la, lb) < 22 && Math.min(la, lb) < 6) return;
          duo = Math.min(la, lb) >= 4 && a[0] * b[0] + a[1] * b[1] > 0.5 * la * lb ? "turn" : "zoom";
          return;
        }
        if (duo === "turn") return turnBy(now.x - was.x, now.y - was.y);
        zoomAt(was.d / now.d, now.x, now.y);
        // A small wobble while pinching should not twist the map
        if (Math.abs(twist) > 0.16) { spin(spun, groundAt(now.x, now.y)); wake(); }
      } else { f.x = e.clientX; f.y = e.clientY; }
      return;
    }
    if (e.pointerType === "touch" || e.buttons || e.timeStamp - looked < 40) return;
    looked = e.timeStamp;
    const id = under(e);
    if (id === hover) return;
    labelsDirty = true;
    hover = id;
    canvas.style.cursor = id ? "pointer" : "grab";
    wake();
  };
  const onUp = (e: PointerEvent) => {
    const many = fingers.size > 1;
    fingers.delete(e.pointerId);
    canvas.style.cursor = "grab";
    if (many || calm || e.type === "pointercancel" || e.timeStamp - moved > 70) drift.set(0, 0);
    moved = e.timeStamp;
    const tap = down;
    down = null;
    if (tap && !many && e.type === "pointerup" && e.button === 0 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) { const id = under(e); if (id) onPick(id); }
    wake();
  };
  const onLeave = () => { if (hover) { hover = ""; labelsDirty = true; wake(); } };

  // Trackpad: two fingers move the map and a pinch zooms. A mouse wheel zooms.
  let wheeled = 0, ours = false;
  const onAnyWheel = (e: WheelEvent) => {
    // A page scroll that began outside the map carries on past it
    if (e.timeStamp - wheeled > 180) ours = e.target === canvas;
    wheeled = e.timeStamp;
  };
  const onWheel = (e: WheelEvent) => {
    const pinch = e.ctrlKey || e.metaKey;
    if (!ours && !pinch) return;
    touched = true; fly = null; drift.set(0, 0);
    const old = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0;
    const mouseWheel = e.deltaMode !== 0 || (!e.deltaX && old !== 0 && old % 120 === 0 && Math.abs(old + 3 * e.deltaY) > 1);
    if (pinch || mouseWheel) {
      e.preventDefault();
      pend += mouseWheel ? Math.sign(e.deltaY) * 0.2 : THREE.MathUtils.clamp(e.deltaY, -40, 40) * 0.011;
      aim.set(e.clientX, e.clientY);
      return wake();
    }
    const r = canvas.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, from = groundAt(x, y), to = groundAt(x + e.deltaX, y + e.deltaY);
    // At the edge of the campus the page scrolls instead
    if (slide(to.x - from.x, to.z - from.z)) e.preventDefault();
  };
  // Safari reports a trackpad pinch this way
  let squeeze = 1;
  const onSqueeze = (e: Event) => {
    e.preventDefault();
    if (fingers.size) return;
    const g = e as Event & { scale: number; clientX: number; clientY: number };
    if (e.type === "gesturechange") { touched = true; fly = null; zoomAt(squeeze / g.scale, g.clientX, g.clientY); }
    squeeze = g.scale || 1;
  };
  const onLost = (e: Event) => e.preventDefault();
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("gesturestart", onSqueeze);
  canvas.addEventListener("gesturechange", onSqueeze);
  window.addEventListener("wheel", onAnyWheel, { capture: true, passive: true });
  controls.addEventListener("change", () => { dirty = true; wake(); });
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  fly = null;
  home();
  if (fly) (fly as { t: number }).t = 1;
  if (opts?.hiddenIds?.length || opts?.placeTransforms || opts?.customObjects?.length) {
    applySceneEdits({ hiddenIds: opts.hiddenIds, placeTransforms: opts.placeTransforms, customObjects: opts.customObjects });
  }
  renderer.shadowMap.needsUpdate = true;
  // Also warm the first render when the visitor pauses just above the map.
  if (raf) cancelAnimationFrame(raf);
  draw(performance.now());

  return {
    show(on: boolean) { live = on; if (on) wake(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    setCounts(counts: Record<string, number>) {
      labelsDirty = true;
      for (const t of tags) { t.n = counts[t.p.id] ?? 0; t.count.textContent = t.n ? String(t.n) : ""; t.w = 0; }
      wake();
    },
    setTrip(next: string[], at: string, route: XY[]) {
      labelsDirty = true;
      const same = next.join() === trip.join() && at === focus;
      trip = next; focus = at;
      for (const t of tags) { const i = next.indexOf(t.p.id); t.num.textContent = i < 0 ? "" : String(i + 1); t.el.classList.toggle("stop", i >= 0); t.w = 0; }
      if (same) return wake();
      trail.geometry.dispose();
      trail.visible = ghost.visible = walker.visible = route.length > 1;
      if (route.length > 1) {
        curve = new THREE.CurvePath<THREE.Vector3>();
        const pts = route.map(([x, z], i) => new THREE.Vector3(x, 1.6 + depth([x, z], [route[i - 1], route[i + 1]]), z)).filter((p, i, a) => !i || p.distanceTo(a[i - 1]) > 0.1);
        for (let i = 1; i < pts.length; i++) curve.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
        // Keep bends smooth and leave the edges of narrow drives visible up close.
        const shortWalk = curve.getLength() < 130;
        const segments = Math.min(900, Math.ceil(curve.getLength() / (shortWalk ? 1 : 3)));
        trail.geometry = new THREE.TubeGeometry(curve, segments, shortWalk ? 0.85 : 1.9, 6);
        ghost.geometry = trail.geometry;
        drawn = step = 0;
        walker.visible = !calm;
        touched = true;
        const ball = new THREE.Box3().setFromPoints(pts).getBoundingSphere(new THREE.Sphere());
        frame(ball.center.setY(0), Math.max(52, ball.radius * 0.86));
      } else {
        trail.geometry = new THREE.BufferGeometry();
        curve = null;
        ghost.geometry = trail.geometry;
        const p = map.places[at];
        if (p) { touched = true; frame(new THREE.Vector3(p.at[0], 6, p.at[1]), REACH[at] ?? 92); } else if (touched) home();
      }
      wake();
    },
    setNight(on: boolean) { wantNight = on ? 1 : 0; wake(); },
    setVisuals(next: { showLabels?: boolean; showAreas?: boolean; sunIntensity?: number; markerColor?: string }) {
      if (typeof next.showLabels === "boolean") showLabels = next.showLabels;
      if (typeof next.showAreas === "boolean") showAreas = next.showAreas;
      if (typeof next.sunIntensity === "number" && Number.isFinite(next.sunIntensity)) {
        daySun = next.sunIntensity;
        sun.intensity = daySun - night * Math.min(daySun * 0.64, 2.3);
      }
      if (next.markerColor) {
        HOT.set(next.markerColor);
        amber.color.set(next.markerColor).multiplyScalar(1.35);
        (ghost.material as THREE.MeshBasicMaterial).color.set(next.markerColor);
        for (const pin of customMarkers) (pin.material as THREE.MeshBasicMaterial).color.set(next.markerColor);
      }
      labelsDirty = true;
      wake();
    },
    setSceneEdits(edits: { hiddenIds?: string[]; placeTransforms?: Record<string, PlaceTransform>; customObjects?: CustomMapObject[] }) {
      applySceneEdits(edits);
    },
    setTop(on: boolean) {
      touched = true;
      const d = camera.position.distanceTo(controls.target);
      const dir = on ? new THREE.Vector3(0.02, 1, -0.03) : HOME.eye.clone().sub(HOME.at);
      flyTo(controls.target.clone().addScaledVector(dir.normalize(), Math.max(d, 420)), controls.target.clone());
    },
    zoom(k: number) {
      touched = true;
      const off = camera.position.clone().sub(controls.target);
      flyTo(controls.target.clone().add(off.setLength(Math.min(1250, Math.max(38, off.length() * k)))), controls.target.clone());
    },
    home() { touched = true; home(); },
    dispose() {
      live = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      window.removeEventListener("wheel", onAnyWheel, { capture: true });
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); for (const m of [o.material].flat() as THREE.Material[]) m.dispose(); }
      });
      ground.dispose(); glowMap.dispose(); lit.dispose();
      noise.dispose(); air.dispose(); post?.dispose();
      drifting.geometry.dispose(); drifting.material.dispose();
      for (const w of pools) (w.pool as THREE.Mesh & { dispose(): void }).dispose();
      sun.shadow.dispose();
      for (const pane of panes) pane.day.dispose();
      renderer.dispose();
      canvas.remove(); layer.remove();
    },
  };
}
