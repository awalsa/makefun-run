// MakeFun Run — the Volcano Isles: one height function drives the terrain mesh,
// the flight model's ground collisions and the screenshot staging alike.
import * as THREE from 'three';
import { WORLD } from './config.js';
import { fbm2, mulberry32 } from './random.js';

const SEED = 11;
const HALF = WORLD.SIZE / 2;

// Bay City street grid: 44 m pitch, cell centres at the origin + k*44.
// Streets run on the cell boundaries; the ground texture draws the same
// grid, so buildings sit on blocks and streets stay open.
const CITY_GRID_PITCH = 44;
const CITY_GRID_OX = WORLD.CITY.x0 + CITY_GRID_PITCH / 2;
const CITY_GRID_OZ = WORLD.CITY.z0 + CITY_GRID_PITCH / 2;

function gauss(x, z, cx, cz, sigma, amp) {
  const dx = (x - cx) / sigma;
  const dz = (z - cz) / sigma;
  return amp * Math.exp(-(dx * dx + dz * dz));
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(a, b, v) {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Ground height in metres at (x, z). Sea is 0; the runway strip is flat at 8. */
export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  // Rolling hills, then the island mass, then the volcano cone and its crater.
  let h = (fbm2(x / 380, z / 380, SEED) - 0.5) * 46;
  h += gauss(x, z, -250, -350, 640, 250);
  h += gauss(x, z, -250, -350, 200, 190);
  h -= gauss(x, z, -250, -350, 55, 55);
  // Outer islets, each its own bump in the sea.
  h += gauss(x, z, 700, -600, 170, 55);
  h += gauss(x, z, 850, 350, 140, 42);
  h += gauss(x, z, -800, 650, 190, 65);
  h += gauss(x, z, 300, -900, 120, 38);
  h += gauss(x, z, -950, -750, 110, 30);
  // Far from the island group the land sinks back under the sea.
  const mask = 1 - smoothstep(950, 1250, r);
  h = h * mask - 18 * (1 - mask);
  // Flatten the runway strip and its apron.
  const rw = WORLD.RUNWAY;
  const dx = Math.max(Math.abs(x - rw.x) - rw.length / 2 - 30, 0);
  const dz = Math.max(Math.abs(z - rw.z) - rw.width / 2 - 55, 0);
  const d = Math.hypot(dx, dz);
  const flat = 1 - smoothstep(0, 60, d);
  h = h * (1 - flat) + rw.height * flat;
  // Flatten Bay City's footprint so streets and blocks sit on level
  // ground (flat height 10, blended over 50 m like the runway strip).
  const ccx = (WORLD.CITY.x0 + WORLD.CITY.x1) / 2;
  const ccz = (WORLD.CITY.z0 + WORLD.CITY.z1) / 2;
  const cdx = Math.max(Math.abs(x - ccx) - (WORLD.CITY.x1 - WORLD.CITY.x0) / 2 - 25, 0);
  const cdz = Math.max(Math.abs(z - ccz) - (WORLD.CITY.z1 - WORLD.CITY.z0) / 2 - 25, 0);
  const cdist = Math.hypot(cdx, cdz);
  const cflat = 1 - smoothstep(0, 50, cdist);
  h = h * (1 - cflat) + 10 * cflat;
  return h;
}

function colorForHeight(h, slope, jitter, volc, city) {
  const c = new THREE.Color();
  if (h < 0.5) c.setHex(0x9a8a68); // seabed sand
  else if (h < 5) c.setHex(0xe6d49c); // beach, widened and brightened
  else if (h < 70) c.setHex(jitter > 0.55 ? 0x6aa84f : 0x5d9046); // two grass tones
  else if (h < 200) c.setHex(jitter < 0.3 ? 0x2a5c2e : 0x35703a); // forest patches
  else if (h < 320) c.setHex(0x7a7568); // rock
  else c.setHex(0xe9e9e9); // snow on the volcano
  if (slope > 0.8 && h > 3) c.setHex(0x6f6a5e); // only near-vertical faces are bare rock
  // Volcano cone: dark basalt, an orange scorch band, a near-black crater.
  if (volc > 0) {
    if (h > 120) c.lerp(new THREE.Color(0x4a4440), volc * 0.8);
    if (h > 120 && h < 320 && volc > 0.35) c.lerp(new THREE.Color(0x8a5a30), volc * 0.45);
    if (h > 380 && volc > 0.9) c.setHex(0x241f1c);
  }
  // Bay City ground reads as urban asphalt, not grass.
  if (city > 0 && h > 2 && h < 60) c.lerp(new THREE.Color(0x6f6f6a), city * 0.85);
  const f = 0.92 + jitter * 0.16;
  c.multiplyScalar(f);
  return c;
}

function runwayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  // Canvas x maps west (0) to east (1024); canvas top is the north edge.
  // Runway 27's threshold is the EAST end (land heading west), so '27'
  // sits at the east end and '09' at the west end.
  g.fillStyle = '#2b2f33';
  g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#f5f5f0';
  // Edge lines.
  g.fillRect(0, 6, 1024, 5);
  g.fillRect(0, 117, 1024, 5);
  // Centreline dashes.
  for (let x = 60; x < 1024; x += 90) g.fillRect(x, 60, 52, 8);
  // Piano-key threshold markings: six keys across the width at each end.
  for (let i = 0; i < 6; i += 1) {
    const y = 10 + i * 19;
    g.fillRect(14, y, 52, 11);
    g.fillRect(958, y, 52, 11);
  }
  // Aiming-point bars (the two fat blocks either side of the centreline),
  // 300 m past each threshold.
  g.fillRect(300, 24, 64, 30);
  g.fillRect(300, 74, 64, 30);
  g.fillRect(660, 24, 64, 30);
  g.fillRect(660, 74, 64, 30);
  // Touchdown-zone pairs, 150 m and 450 m past each threshold.
  for (const x of [500, 800]) {
    g.fillRect(x, 26, 40, 20);
    g.fillRect(x, 82, 40, 20);
  }
  for (const x of [184, 484]) {
    g.fillRect(x, 26, 40, 20);
    g.fillRect(x, 82, 40, 20);
  }
  // Runway numbers, big enough to read from the air.
  g.font = 'bold 64px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('09', 130, 64);
  g.fillText('27', 894, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function skyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#6ea8dd');
  grad.addColorStop(0.45, '#a8c8e8');
  grad.addColorStop(0.72, '#f7c489');
  grad.addColorStop(1, '#f2a35e');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function cityWindowTexture(facade, rows, litRatio, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  g.fillStyle = facade;
  g.fillRect(0, 0, 128, 256);
  // Lit windows: a seeded-random grid, so every building reads
  // differently — no repeating diagonal pattern, some mostly dark.
  const r = mulberry32(seed);
  const cols = 10;
  const cw = 128 / cols;
  const rh = 256 / rows;
  const ambers = ['#ffd27a', '#ffb703', '#ff9e2c', '#ffe9b0'];
  for (let rr = 0; rr < rows; rr += 1) {
    for (let c = 0; c < cols; c += 1) {
      const lit = r() < litRatio;
      g.fillStyle = lit ? ambers[Math.floor(r() * ambers.length)] : '#141a21';
      g.fillRect(c * cw + 4, rr * rh + 5, cw - 8, rh - 10);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Bay City street grid, drawn once as the ground plane's texture.
// Canvas x maps city x0->x1 left->right, canvas y maps z0->z1 top->bottom
// (same convention as the runway texture: canvas top is the north edge).
// Streets run on the building-grid lines; blocks get varied concrete
// tones, sidewalks flank the streets, centre dashes + crosswalks mark
// the crossings. Scale: 1024 px / 320 m = 3.2 px per metre.
function cityGroundTexture() {
  const city = WORLD.CITY;
  const W = 1024;
  const H = 608;
  const S = W / (city.x1 - city.x0); // px per metre
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const P = CITY_GRID_PITCH;
  const ox = CITY_GRID_OX - city.x0; // grid origin, metres from x0
  const oz = CITY_GRID_OZ - city.z0; // grid origin, metres from z0
  // Base asphalt.
  g.fillStyle = '#2e2f33';
  g.fillRect(0, 0, W, H);
  // Block parcels: dark concrete tones between the streets, so the
  // lighter streets read as a grid from the air.
  const tones = ['#26272b', '#2b2c31', '#232427', '#2e2f34'];
  let ti = 0;
  for (let gx = ox; gx + P <= city.x1 - city.x0 + 0.1; gx += P) {
    for (let gz = oz; gz + P <= city.z1 - city.z0 + 0.1; gz += P) {
      g.fillStyle = tones[ti % tones.length];
      ti += 1;
      g.fillRect((gx + 7) * S, (gz + 7) * S, (P - 14) * S, (P - 14) * S);
    }
  }
  // Sidewalks: lighter concrete bands flanking every street.
  g.fillStyle = '#5a5b60';
  const streetW = 12; // metres, kerb to kerb
  for (let k = 0; k * P + ox <= city.x1 - city.x0 + 0.1; k += 1) {
    const bx = (ox + k * P) * S; // street centreline, px
    g.fillRect(bx - (streetW / 2 + 3) * S, 0, 3 * S, H);
    g.fillRect(bx + (streetW / 2) * S, 0, 3 * S, H);
  }
  for (let k = 0; k * P + oz <= city.z1 - city.z0 + 0.1; k += 1) {
    const bz = (oz + k * P) * S;
    g.fillRect(0, bz - (streetW / 2 + 3) * S, W, 3 * S);
    g.fillRect(0, bz + (streetW / 2) * S, W, 3 * S);
  }
  // Street surface: lighter asphalt over the sidewalk inner edge, so
  // the street grid pops against the dark blocks.
  g.fillStyle = '#48494e';
  for (let k = 0; k * P + ox <= city.x1 - city.x0 + 0.1; k += 1) {
    const bx = (ox + k * P) * S;
    g.fillRect(bx - (streetW / 2) * S, 0, streetW * S, H);
  }
  for (let k = 0; k * P + oz <= city.z1 - city.z0 + 0.1; k += 1) {
    const bz = (oz + k * P) * S;
    g.fillRect(0, bz - (streetW / 2) * S, W, streetW * S);
  }
  // Centre dashes, yellow, along every street.
  g.fillStyle = '#c9a227';
  for (let k = 0; k * P + ox <= city.x1 - city.x0 + 0.1; k += 1) {
    const bx = (ox + k * P) * S;
    for (let y = 0; y < H; y += 26) g.fillRect(bx - 2, y, 4, 14);
  }
  for (let k = 0; k * P + oz <= city.z1 - city.z0 + 0.1; k += 1) {
    const bz = (oz + k * P) * S;
    for (let x = 0; x < W; x += 26) g.fillRect(x, bz - 2, 14, 4);
  }
  // Crosswalks: white zebra stripes at every intersection.
  g.fillStyle = '#d8d8d2';
  for (let kx = 0; kx * P + ox <= city.x1 - city.x0 + 0.1; kx += 1) {
    for (let kz = 0; kz * P + oz <= city.z1 - city.z0 + 0.1; kz += 1) {
      const bx = (ox + kx * P) * S;
      const bz = (oz + kz * P) * S;
      // Zebra crossing the north-south street, and one crossing the
      // east-west street, at every intersection.
      for (let s = -3; s <= 3; s += 1) {
        g.fillRect(bx + s * 7 - 2, bz - 14, 4, 28);
        g.fillRect(bx - 14, bz + s * 7 - 2, 28, 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Bay City: a dense downtown on a 44 m street grid — one mid-rise per
 * block, streets as the gaps, two landmark towers as the core. Each
 * height band uses three window-texture variants (different lit ratios
 * and seeds) so no two buildings share a pattern. Buildings in the
 * ring-leg corridor (z 680-760, where the course flies at 80-110 m)
 * are capped at 55 m; the tall towers stand in the south and east
 * bands, clear of every flight line.
 */
function buildCity(scene, rng) {
  const city = WORLD.CITY;
  const bands = [
    { max: 55, rows: 10, facades: ['#3a3f4a', '#343945', '#40454f'] },
    { max: 90, rows: 16, facades: ['#333a48', '#2e3442', '#39404e'] },
    { max: 140, rows: 24, facades: ['#2c3340', '#272e3a', '#323a48'] },
  ];
  const litRatios = [0.75, 0.5, 0.3]; // per-variant: bright, mixed, mostly dark
  const landmarks = [
    { x: 706, z: 782, h: 135, w: 30, d: 30 },
    { x: 734, z: 634, h: 120, w: 26, d: 26 },
  ];
  // spots[band][variant] — buildings grouped by band and texture variant.
  const spots = bands.map(() => [[], [], []]);
  for (let gx = CITY_GRID_OX; gx <= city.x1 - CITY_GRID_PITCH / 2; gx += CITY_GRID_PITCH) {
    for (let gz = CITY_GRID_OZ; gz <= city.z1 - CITY_GRID_PITCH / 2; gz += CITY_GRID_PITCH) {
      if (rng() < 0.08) continue; // a rare plaza in the grid
      // Keep the landmark towers' plots clear.
      if (landmarks.some((lm) => Math.hypot(gx - lm.x, gz - lm.z) < 36)) continue;
      const x = gx + (rng() - 0.5) * 6;
      const z = gz + (rng() - 0.5) * 6;
      const ground = heightAt(x, z);
      if (ground < 2) continue; // shoreline: no towers in the sea
      const inCorridor = z >= 680 && z <= 760;
      // Dense mid-rise fill; taller downtown core near the landmarks.
      const downtown = x > 660 && z > 600;
      let h;
      if (inCorridor) h = 22 + rng() * 33;
      else if (downtown && rng() < 0.35) h = 90 + rng() * 40;
      else if (rng() < 0.6) h = 30 + rng() * 40;
      else h = 65 + rng() * 30;
      const w = 26 + rng() * 8;
      const d = 26 + rng() * 8;
      const band = h <= 55 ? 0 : h <= 90 ? 1 : 2;
      const variant = Math.floor(rng() * 3);
      spots[band][variant].push({ x, z, ground, h, w, d });
    }
  }
  for (const lm of landmarks) {
    spots[2][0].push({ x: lm.x, z: lm.z, ground: heightAt(lm.x, lm.z), h: lm.h, w: lm.w, d: lm.d });
  }
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const tv = new THREE.Vector3();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  bands.forEach((band, bi) => {
    band.facades.forEach((facade, vi) => {
      const list = spots[bi][vi];
      if (list.length === 0) return;
      const tex = cityWindowTexture(facade, band.rows, litRatios[vi], 1000 + bi * 17 + vi * 7);
      const mat = new THREE.MeshLambertMaterial({
        map: tex, emissive: 0xffc46b, emissiveMap: tex, emissiveIntensity: 0.55,
      });
      const mesh = new THREE.InstancedMesh(boxGeo, mat, list.length);
      list.forEach((b, i) => {
        sc.set(b.w, b.h, b.d);
        tv.set(b.x, b.ground + b.h / 2, b.z);
        m4.compose(tv, q, sc);
        mesh.setMatrixAt(i, m4);
      });
      scene.add(mesh);
    });
  });
  // Red rooftop beacons on the two landmark towers.
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const beaconGeo = new THREE.SphereGeometry(1.6, 8, 6);
  for (const lm of landmarks) {
    const b = new THREE.Mesh(beaconGeo, beaconMat);
    b.position.set(lm.x, heightAt(lm.x, lm.z) + lm.h + 1, lm.z);
    scene.add(b);
  }
  // Street lamps at the grid intersections: thin poles with a warm head.
  const lampPts = [];
  for (let kx = 0; kx * CITY_GRID_PITCH + CITY_GRID_OX <= city.x1 - CITY_GRID_PITCH / 2 + CITY_GRID_PITCH; kx += 1) {
    for (let kz = 0; kz * CITY_GRID_PITCH + CITY_GRID_OZ <= city.z1 - CITY_GRID_PITCH / 2 + CITY_GRID_PITCH; kz += 1) {
      const x = CITY_GRID_OX + (kx - 0.5) * CITY_GRID_PITCH + 7.5; // east sidewalk
      const z = CITY_GRID_OZ + (kz - 0.5) * CITY_GRID_PITCH;
      if (x < city.x0 || x > city.x1 || z < city.z0 || z > city.z1) continue;
      lampPts.push({ x, z, ground: heightAt(x, z) });
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.18, 6, 5);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x3c3f45 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPts.length);
  const headGeo = new THREE.SphereGeometry(0.7, 6, 5);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffc46b });
  const heads = new THREE.InstancedMesh(headGeo, headMat, lampPts.length);
  lampPts.forEach((p, i) => {
    m4.makeTranslation(p.x, p.ground + 3, p.z);
    poles.setMatrixAt(i, m4);
    m4.makeTranslation(p.x, p.ground + 6.2, p.z);
    heads.setMatrixAt(i, m4);
  });
  scene.add(poles);
  scene.add(heads);

  // Parked cars along the streets: tiny coloured boxes that make the
  // street grid read as a lived-in city from the air.
  const carGeo = new THREE.BoxGeometry(2, 1.5, 4);
  const carMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const carColors = [0xd8d8d8, 0xc0392b, 0x2471a3, 0xd4ac0d, 0x7d8a96, 0x1a1a1a, 0x7fb069];
  const carSpots = [];
  for (let kx = 0; kx * CITY_GRID_PITCH + CITY_GRID_OX <= city.x1 - CITY_GRID_PITCH / 2 + CITY_GRID_PITCH; kx += 1) {
    const bx = CITY_GRID_OX + (kx - 0.5) * CITY_GRID_PITCH; // N-S street centreline
    for (let z = city.z0 + 14; z <= city.z1 - 14; z += 22) {
      if (rng() < 0.45) continue;
      carSpots.push({ x: bx + (rng() < 0.5 ? -4.2 : 4.2), z: z + (rng() - 0.5) * 6, rotY: 0 });
    }
  }
  for (let kz = 0; kz * CITY_GRID_PITCH + CITY_GRID_OZ <= city.z1 - CITY_GRID_PITCH / 2 + CITY_GRID_PITCH; kz += 1) {
    const bz = CITY_GRID_OZ + (kz - 0.5) * CITY_GRID_PITCH; // E-W street centreline
    for (let x = city.x0 + 14; x <= city.x1 - 14; x += 22) {
      if (rng() < 0.45) continue;
      carSpots.push({ x: x + (rng() - 0.5) * 6, z: bz + (rng() < 0.5 ? -4.2 : 4.2), rotY: Math.PI / 2 });
    }
  }
  const cars = new THREE.InstancedMesh(carGeo, carMat, carSpots.length);
  const carColor = new THREE.Color();
  const carEuler = new THREE.Euler();
  carSpots.forEach((c, i) => {
    carEuler.set(0, c.rotY, 0);
    q.setFromEuler(carEuler);
    tv.set(c.x, 11.1, c.z); // city ground plane sits at 10.35
    sc.set(1, 1, 1);
    m4.compose(tv, q, sc);
    cars.setMatrixAt(i, m4);
    carColor.setHex(carColors[Math.floor(rng() * carColors.length)]);
    cars.setColorAt(i, carColor);
  });
  scene.add(cars);
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,220,150,0.55)');
  grad.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Build the whole static world into `scene`.
 * Returns the animated bits' update function.
 */
export function buildTerrain(scene) {
  const rng = mulberry32(20261126);

  // Sky dome: a gradient sphere the camera never leaves.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(3200, 24, 12),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false }),
  );
  scene.add(sky);
  scene.fog = new THREE.Fog(WORLD.FOG_COLOR, 500, 2800);

  const hemi = new THREE.HemisphereLight(0xffe0b3, 0x51683f, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(WORLD.SUN_COLOR, 1.7);
  sun.position.set(-900, 420, 300);
  scene.add(sun);
  // The sun disc itself, low in the west.
  const glow = glowTexture();
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow, color: 0xfff2c0, transparent: true, fog: false, depthWrite: false,
  }));
  sunDisc.position.set(-2600, 500, 900);
  sunDisc.scale.set(700, 700, 1);
  scene.add(sunDisc);

  // Terrain: one displaced plane, vertex-coloured by height and slope.
  const SEG = 128;
  const geo = new THREE.PlaneGeometry(WORLD.SIZE, WORLD.SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const slope = Math.max(
      Math.abs(heightAt(x + 8, z) - h),
      Math.abs(heightAt(x, z + 8) - h),
    ) / 8;
    // Volcano proximity (1 at the crater, 0 beyond the cone) and city mask.
    const dV = Math.hypot(x - WORLD.VOLCANO.x, z - WORLD.VOLCANO.z);
    const volc = 1 - smoothstep(40, 220, dV);
    const cityX = smoothstep(WORLD.CITY.x0 - 20, WORLD.CITY.x0 + 20, x)
      * (1 - smoothstep(WORLD.CITY.x1 - 20, WORLD.CITY.x1 + 20, x));
    const cityZ = smoothstep(WORLD.CITY.z0 - 20, WORLD.CITY.z0 + 20, z)
      * (1 - smoothstep(WORLD.CITY.z1 - 20, WORLD.CITY.z1 + 20, z));
    const c = colorForHeight(h, slope, fbm2(x / 90, z / 90, 23), volc, cityX * cityZ);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(terrain);

  // Bay City ground: the street grid (asphalt, sidewalks, centre dashes,
  // crosswalks) laid over the flattened city footprint, so the district
  // reads as streets and blocks from the air instead of grass.
  const cityGround = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.CITY.x1 - WORLD.CITY.x0, WORLD.CITY.z1 - WORLD.CITY.z0),
    new THREE.MeshLambertMaterial({ map: cityGroundTexture() }),
  );
  cityGround.rotation.x = -Math.PI / 2;
  cityGround.position.set(
    (WORLD.CITY.x0 + WORLD.CITY.x1) / 2, 10.35,
    (WORLD.CITY.z0 + WORLD.CITY.z1) / 2,
  );
  scene.add(cityGround);

  // Sea: one wide plane, slightly transparent so the shallows read.
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(5200, 5200),
    new THREE.MeshPhongMaterial({
      color: WORLD.SEA_COLOR, transparent: true, opacity: 0.94,
      shininess: 90, specular: 0x99ccff,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = 0.4;
  scene.add(sea);

  // Runway strip with painted numbers.
  const rw = WORLD.RUNWAY;
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(rw.length, rw.width),
    new THREE.MeshLambertMaterial({ map: runwayTexture() }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(rw.x, rw.height + 0.35, rw.z);
  scene.add(strip);

  // Runway edge lights, small warm dots the pilot can see at dusk.
  const lightGeo = new THREE.SphereGeometry(0.7, 6, 5);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffc46b });
  const edgeLights = new THREE.InstancedMesh(lightGeo, lightMat, 24);
  const m4 = new THREE.Matrix4();
  let li = 0;
  for (let k = 0; k < 12; k += 1) {
    const x = rw.x - rw.length / 2 + 20 + k * 40;
    for (const z of [rw.z - rw.width / 2 - 2, rw.z + rw.width / 2 + 2]) {
      m4.makeTranslation(x, rw.height + 1, z);
      edgeLights.setMatrixAt(li, m4);
      li += 1;
    }
  }
  scene.add(edgeLights);

  // Approach light bar east of the Runway 27 threshold, with a crossbar,
  // plus a green threshold bar across the threshold itself. Each light
  // sits on its own ground height (the ground rises east of the strip).
  const apprMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const apprGeo = new THREE.SphereGeometry(0.9, 6, 5);
  const apprLights = new THREE.InstancedMesh(apprGeo, apprMat, 10);
  let ai = 0;
  for (let k = 0; k < 5; k += 1) {
    const x = 448 + k * 30;
    m4.makeTranslation(x, heightAt(x, rw.z) + 2, rw.z);
    apprLights.setMatrixAt(ai, m4);
    ai += 1;
  }
  for (const z of [rw.z - 24, rw.z - 12, rw.z, rw.z + 12, rw.z + 24]) {
    m4.makeTranslation(508, heightAt(508, z) + 2, z);
    apprLights.setMatrixAt(ai, m4);
    ai += 1;
  }
  scene.add(apprLights);
  const thrMat = new THREE.MeshBasicMaterial({ color: 0x22ff66 });
  const thrLights = new THREE.InstancedMesh(apprGeo, thrMat, 6);
  for (let k = 0; k < 6; k += 1) {
    m4.makeTranslation(428, rw.height + 1, rw.z - 12 + k * 5);
    thrLights.setMatrixAt(k, m4);
  }
  scene.add(thrLights);

  // PAPI: four lights beside the threshold (2 white, 2 red = on glidepath).
  const papiWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const papiRed = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const papiGeo = new THREE.BoxGeometry(2.2, 1.4, 1.4);
  [522, 531].forEach((z) => {
    const p = new THREE.Mesh(papiGeo, papiWhite);
    p.position.set(380, rw.height + 1, z);
    scene.add(p);
  });
  [540, 549].forEach((z) => {
    const p = new THREE.Mesh(papiGeo, papiRed);
    p.position.set(380, rw.height + 1, z);
    scene.add(p);
  });

  // Taxiway from the runway's south edge to the apron, with a yellow
  // centreline, and a concrete apron under the hangars.
  const taxiMat = new THREE.MeshLambertMaterial({ color: 0x33373b });
  const taxi = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 56), taxiMat);
  taxi.position.set(360, rw.height + 0.1, 540);
  scene.add(taxi);
  const taxiLine = new THREE.Mesh(
    new THREE.BoxGeometry(1, 0.6, 56),
    new THREE.MeshBasicMaterial({ color: 0xffc21a }),
  );
  taxiLine.position.set(360, rw.height + 0.15, 540);
  scene.add(taxiLine);
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(100, 0.5, 30),
    new THREE.MeshLambertMaterial({ color: 0x54575a }),
  );
  apron.position.set(358, rw.height + 0.1, 572);
  scene.add(apron);

  // Small terminal block on the apron, with lit windows.
  const termTex = cityWindowTexture('#4a4438', 3);
  const terminal = new THREE.Mesh(
    new THREE.BoxGeometry(26, 10, 15),
    new THREE.MeshLambertMaterial({
      map: termTex, emissive: 0xffc46b, emissiveMap: termTex, emissiveIntensity: 0.5,
    }),
  );
  terminal.position.set(300, rw.height + 5, 572);
  scene.add(terminal);

  // Two hangars and a beacon tower on the apron.
  const hangarMat = new THREE.MeshLambertMaterial({ color: 0x5a6b52 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x3d4a3a });
  for (const hx of [330, 386]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(22, 9, 15), hangarMat);
    box.position.set(hx, rw.height + 4.5, 566);
    scene.add(box);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(23, 1.2, 16), roofMat);
    roof.position.set(hx, rw.height + 9.4, 566);
    scene.add(roof);
  }
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(1.2, 1.8, 15, 8),
    new THREE.MeshLambertMaterial({ color: 0x8a8f96 }),
  );
  tower.position.set(-20, rw.height + 7.5, 470);
  scene.add(tower);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(1.4, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
  );
  beacon.position.set(-20, rw.height + 16, 470);
  scene.add(beacon);

  // Windsock beside the threshold.
  const sockPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.25, 9, 6),
    new THREE.MeshLambertMaterial({ color: 0xd8d8d8 }),
  );
  sockPole.position.set(430, rw.height + 4.5, 468);
  scene.add(sockPole);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(1.6, 5, 8),
    new THREE.MeshLambertMaterial({ color: 0xff7b24 }),
  );
  sock.rotation.z = Math.PI / 2;
  sock.position.set(427, rw.height + 8.6, 468);
  scene.add(sock);

  // Trees: instanced trunks and canopies, scattered on low flat land.
  const treeSpots = [];
  let guard = 0;
  while (treeSpots.length < 170 && guard < 4000) {
    guard += 1;
    const x = (rng() * 2 - 1) * (HALF - 60);
    const z = (rng() * 2 - 1) * (HALF - 60);
    const h = heightAt(x, z);
    if (h < 4 || h > 130) continue;
    if (Math.abs(x - rw.x) < rw.length / 2 + 30 && Math.abs(z - rw.z) < rw.width / 2 + 70) continue;
    if (x > WORLD.CITY.x0 - 10 && x < WORLD.CITY.x1 + 10 && z > WORLD.CITY.z0 - 10 && z < WORLD.CITY.z1 + 10) continue;
    const slope = Math.abs(heightAt(x + 8, z) - h) / 8;
    if (slope > 0.35) continue;
    treeSpots.push({ x, z, h, s: 0.8 + rng() * 0.9 });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.5, 0.8, 4, 5);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const canopyGeo = new THREE.ConeGeometry(3.2, 8, 6);
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x2f6b2f });
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeSpots.length);
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const tv = new THREE.Vector3();
  treeSpots.forEach((t, i) => {
    sc.set(t.s, t.s, t.s);
    tv.set(t.x, t.h + 2 * t.s, t.z);
    m4.compose(tv, q, sc);
    trunks.setMatrixAt(i, m4);
    tv.set(t.x, t.h + (4 + 4) * t.s, t.z);
    m4.compose(tv, q, sc);
    canopies.setMatrixAt(i, m4);
  });
  scene.add(trunks);
  scene.add(canopies);

  // Bay City: instanced towers with lit windows on the south-east shore.
  // The plane flies over and between them on the ring-8 leg; they are
  // scenery (no building collision — the flight model only knows terrain),
  // so the autopilot can never crash into one.
  buildCity(scene, rng);

  // Clouds: flat-shaded puffs drifting east.
  const clouds = [];
  const cloudMat = new THREE.MeshLambertMaterial({
    color: 0xffffff, transparent: true, opacity: 0.92,
  });
  const puffGeo = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < 13; i += 1) {
    const group = new THREE.Group();
    const puffs = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p += 1) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.position.set((rng() - 0.5) * 90, (rng() - 0.5) * 10, (rng() - 0.5) * 40);
      const s = 14 + rng() * 22;
      puff.scale.set(s, s * 0.42, s * 0.7);
      group.add(puff);
    }
    group.position.set((rng() * 2 - 1) * 1100, 300 + rng() * 160, (rng() * 2 - 1) * 1100);
    group.userData.speed = 2 + rng() * 2.5;
    scene.add(group);
    clouds.push(group);
  }

  // Volcano smoke: grey puffs rising from the crater in a loop.
  const smoke = [];
  const smokeMat = new THREE.MeshLambertMaterial({
    color: 0x9a9a9a, transparent: true, opacity: 0.55,
  });
  for (let i = 0; i < 14; i += 1) {
    const puff = new THREE.Mesh(puffGeo, smokeMat);
    const s = 12 + rng() * 14;
    puff.scale.set(s, s * 0.8, s);
    puff.position.set(WORLD.VOLCANO.x, 430 + i * 14, WORLD.VOLCANO.z);
    puff.userData.phase = i / 14;
    scene.add(puff);
    smoke.push(puff);
  }
  // Lava glow in the crater bowl, plus a warm light on the cone.
  const lava = new THREE.Mesh(
    new THREE.CircleGeometry(30, 20),
    new THREE.MeshBasicMaterial({ color: 0xff5a1a }),
  );
  lava.rotation.x = -Math.PI / 2;
  lava.position.set(WORLD.VOLCANO.x, 388, WORLD.VOLCANO.z);
  scene.add(lava);
  const lavaLight = new THREE.PointLight(0xff7a2a, 90, 420, 1.8);
  lavaLight.position.set(WORLD.VOLCANO.x, 410, WORLD.VOLCANO.z);
  scene.add(lavaLight);

  return function updateTerrain(dt, t) {
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.speed * dt;
      if (cloud.position.x > 1250) cloud.position.x = -1250;
    }
    for (const puff of smoke) {
      const cyc = (t * 0.03 + puff.userData.phase) % 1;
      puff.position.y = 430 + cyc * 150;
      puff.position.x = WORLD.VOLCANO.x + Math.sin(cyc * 9) * 12 + cyc * 30;
      const s = 12 + cyc * 30;
      puff.scale.set(s, s * 0.8, s);
      puff.material.opacity = 0.55 * (1 - cyc);
    }
    beacon.visible = (t % 1.6) < 0.9;
    sock.rotation.y = Math.sin(t * 0.7) * 0.15;
  };
}
