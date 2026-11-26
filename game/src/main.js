// MakeFun Run — the game itself: loop, screens, input, chase camera, and the
// staging API the ?shot= screenshots use. Keyboard + mouse, static files.
import * as THREE from 'three';
import { CAMERA, MISSIONS, PLANE, WORLD } from './config.js';
import { buildAircraft, orientAircraft } from './aircraft.js';
import { createAudio } from './audio.js';
import { autopilotInput, createFlight, headingDeg, stepFlight } from './flight.js';
import { showToast, updateHud } from './hud.js';
import { buildRings, createCourse } from './rings.js';
import { stageShot } from './shots.js';
import { buildTerrain, heightAt } from './terrain.js';

const STEP = 1 / 60;

const els = {};
for (const id of [
  'scene', 'hud', 'alt', 'spd', 'hdg', 'compass', 'attitude', 'score', 'rings',
  'time', 'fuel-fill', 'fuel-num', 'thr-fill', 'thr-num', 'objective', 'toast',
  'warn', 'ring-marker', 'ring-dist', 'title-screen', 'pause-screen',
  'end-screen', 'end-title', 'end-stats', 'best-score', 'mission-cards',
]) els[id.replace(/-/g, '_')] = document.getElementById(id);
els.fuelFill = document.getElementById('fuel-fill');
els.fuelNum = document.getElementById('fuel-num');
els.thrFill = document.getElementById('thr-fill');
els.thrNum = document.getElementById('thr-num');
els.ringMarker = document.getElementById('ring-marker');
els.ringDist = document.getElementById('ring-dist');

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 1);
void seed;

let renderer;
let scene;
let camera;
let aircraft;
let updateTerrain;
let ringsView = null;
let audio;
let screen = 'title';
let flight = null;
let course = null;
let mission = MISSIONS[0];
let best = 0;
try {
  best = Number(window.localStorage.getItem('makefun-run-best') || 0) || 0;
} catch { /* private mode: no best score */ }

const keys = new Set();
let orbitYaw = 0;
let orbitPitch = 0;
let dragging = false;
let lastPointer = null;
let frozen = false;

function showOnly(name) {
  screen = name;
  els.title_screen.style.display = name === 'title' ? 'flex' : 'none';
  els.pause_screen.style.display = name === 'pause' ? 'flex' : 'none';
  els.end_screen.style.display = name === 'end' ? 'flex' : 'none';
  els.hud.style.display = name === 'play' || name === 'pause' ? 'block' : 'none';
}

function missionCards() {
  els.mission_cards.innerHTML = '';
  for (const m of MISSIONS) {
    const card = document.createElement('button');
    card.className = 'mission-card';
    card.type = 'button';
    card.innerHTML = `<b>${m.name}</b><span>${m.tagline}</span>`;
    card.addEventListener('click', () => {
      audio.unlock();
      audio.click();
      startMission(m.id);
    });
    els.mission_cards.appendChild(card);
  }
  els.best_score.textContent = best > 0 ? `BEST SCORE ${best}` : 'NO FLIGHTS LOGGED YET';
}

function startMission(missionId) {
  resetWorld(missionId);
  showOnly('play');
}

function resetWorld(missionId) {
  flight = createFlight();
  course = createCourse(missionId);
  mission = course.mission;
  if (ringsView) ringsView.dispose();
  ringsView = buildRings(scene, course);
}

function applyEvents(events) {
  for (const ev of events) {
    if (ev.type === 'ring') {
      flight.fuel = Math.min(100, flight.fuel + 8);
      audio.ring();
      showToast(els, `RING ${ev.index + 1}! +100  ·  FUEL +8%`);
    } else if (ev.type === 'takeoff') {
      showToast(els, 'AIRBORNE — GEAR UP, FLY THE RINGS');
    } else if (ev.type === 'landed') {
      endFlight(true, `LANDED ON RUNWAY 27 — ${Math.round(ev.speed * 1.94)} KT`);
    } else if (ev.type === 'crashed') {
      endFlight(false, `CRASHED — ${ev.reason.toUpperCase()}`);
    } else if (ev.type === 'fuel-empty') {
      showToast(els, 'ENGINE OUT — GLIDE TO THE RUNWAY', 2200);
    } else if (ev.type === 'low-fuel') {
      showToast(els, 'LOW FUEL — FLY THE RINGS TO TOP UP', 2200);
    } else if (ev.type === 'stall') {
      showToast(els, 'STALL! NOSE DOWN, POWER UP', 1600);
    }
  }
}

function endFlight(success, title) {
  const timeBonus = success
    ? (mission.timeLimitSec > 0
      ? Math.max(0, Math.round((mission.timeLimitSec - flight.time) * 5))
      : Math.max(0, Math.round((240 - flight.time) * 2)))
    : 0;
  const fuelBonus = success ? Math.round(flight.fuel * 2) : 0;
  const landingBonus = success ? 500 : 0;
  const total = course.score + landingBonus + timeBonus + fuelBonus;
  if (total > best) {
    best = total;
    try { window.localStorage.setItem('makefun-run-best', String(best)); } catch { /* no storage */ }
  }
  els.end_title.textContent = title;
  els.end_title.classList.toggle('good', success);
  els.end_stats.innerHTML = [
    `SCORE <b>${total}</b>`,
    `RINGS <b>${course.passedCount} / ${course.rings.length}</b>`,
    `TIME <b>${flight.time.toFixed(1)}s</b>`,
    success ? `LANDING <b>+${landingBonus}</b> · TIME <b>+${timeBonus}</b> · FUEL <b>+${fuelBonus}</b>` : '',
    `BEST <b>${best}</b>`,
  ].filter(Boolean).map((line) => `<div>${line}</div>`).join('');
  if (success) audio.land();
  else audio.crash();
  showOnly('end');
}

function readInput() {
  return {
    pitch: (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0)
      + (keys.has('ArrowDown') || keys.has('KeyS') ? -1 : 0),
    roll: (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0)
      + (keys.has('ArrowLeft') || keys.has('KeyA') ? -1 : 0),
    throttleSet: null,
    throttleUp: keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal'),
    throttleDown: keys.has('ControlLeft') || keys.has('Minus'),
  };
}

function autopilotStep(dt, mode) {
  const rw = WORLD.RUNWAY;
  // Once the course is done, the autopilot flies the final approach:
  // that is what exempts the terrain override over the runway, so the
  // plane can actually descend onto the strip.
  const effMode = mode === 'final' || course.done() ? 'final' : mode;
  const target = autopilotTarget(effMode);
  const input = autopilotInput(flight, target, effMode, heightAt);
  const events = stepFlight(flight, input, dt, heightAt);
  const ring = course.checkPass(flight.pos);
  if (ring) {
    flight.fuel = Math.min(100, flight.fuel + 8);
    events.push({ type: 'ring', index: ring.index });
  }
  return events;
}

// Where the autopilot aims. Proven in the headless sim (flight-work/
// sim.mjs): the full ring-run course, 8/8 rings, then a landing.
// Rings: LINE FOLLOWING, not point pursuit. A point target makes the
// plane orbit it — its turn radius (~170 m at cruise) dwarfs the 18 m
// ring. The course is a line from the previous ring through the next
// one; the plane aims at a point on that line ahead of its own
// projection onto it, so it converges onto the line and flies straight
// through the mouth. The lookahead shrinks as the ring nears, so the
// plane corrects hard onto the line instead of sailing past 30 m off.
// A miss means flying back to a point on the line 250 m before the ring
// and re-flying it — aiming at the ring itself from close range just
// makes the plane orbit it at its turn radius.
function autopilotTarget(mode) {
  const rw = WORLD.RUNWAY;
  if (mode === 'final' || !course.next()) {
    // Final, two phases. (1) Line up: if the plane is not roughly on
    // the centreline heading west, fly to a setup point east of the
    // runway at a safe 40 m. (2) Descend: once lined up, chase a point
    // 100 m ahead on the centreline, 2 m below the strip, so the plane
    // keeps descending through the 9.6 m touchdown height instead of
    // levelling off above it.
    const hdgDeg = ((flight.heading * 180 / Math.PI) % 360 + 360) % 360;
    const dHdg = Math.min(Math.abs(hdgDeg - 270), 360 - Math.abs(hdgDeg - 270));
    const linedUp = dHdg < 60 && Math.abs(flight.pos.z - rw.z) < 60;
    if (!linedUp) {
      // Line-follow onto the extended centreline: aim 200 m west of the
      // plane's own x on the line (40 m up), so the plane converges onto
      // the centreline heading west instead of orbiting a fixed setup
      // point — a point target makes it circle at its ~150 m turn radius
      // and never line up (seen after the ring-8 leg moved over the city).
      const tx = Math.max(rw.x - rw.length / 2, Math.min(1100, flight.pos.x - 200));
      return { x: tx, y: 40, z: rw.z };
    }
    const tx = Math.max(rw.x - rw.length / 2 + 20,
      Math.min(rw.x + rw.length / 2 - 20, flight.pos.x - 100));
    return { x: tx, y: rw.height - 2, z: rw.z };
  }
  const next = course.next();
  const prev = next.index > 0
    ? course.rings[next.index - 1].pos
    : { x: 400, y: 10, z: 500 }; // takeoff roll, east end of the runway
  const dx = next.pos.x - prev.x;
  const dy = next.pos.y - prev.y;
  const dz = next.pos.z - prev.z;
  const len = Math.hypot(dx, dy, dz);
  const ux = dx / len, uy = dy / len, uz = dz / len;
  const rx = flight.pos.x - prev.x;
  const ry = flight.pos.y - prev.y;
  const rz = flight.pos.z - prev.z;
  const along = rx * ux + ry * uy + rz * uz;
  if (along > len) {
    const back = len - 250;
    return {
      x: prev.x + ux * back,
      y: prev.y + uy * back,
      z: prev.z + uz * back,
    };
  }
  const distToRing = flight.pos.distanceTo(next.pos);
  const look = Math.max(50, Math.min(180, distToRing * 0.6));
  return {
    x: prev.x + ux * (along + look),
    y: prev.y + uy * (along + look),
    z: prev.z + uz * (along + look),
  };
}

const api = {
  reset(missionId) {
    resetWorld(missionId);
  },
  autopilotStep(dt, mode) {
    return autopilotStep(dt, mode || 'cruise');
  },
  placeAt(pos, heading, pitch, speed, throttle) {
    flight.pos.copy(pos);
    flight.heading = heading;
    flight.pitch = pitch;
    flight.roll = 0;
    flight.speed = speed;
    flight.throttle = throttle;
    flight.onGround = false;
    flight.airborne = true;
  },
  get flight() { return flight; },
  get course() { return course; },
};
// Debug handle: lets a test harness drive the same staging the
// screenshots use, and inspect the live state from the console.
window.__api = api;

function updateCamera(dt, snap) {
  const fwdH = new THREE.Vector3(Math.sin(flight.heading), 0, -Math.cos(flight.heading));
  const desired = new THREE.Vector3().copy(flight.pos)
    .addScaledVector(fwdH, -CAMERA.DISTANCE)
    .add(new THREE.Vector3(0, CAMERA.HEIGHT, 0));
  // Mouse orbit: a small yaw/pitch offset that decays back to centre.
  if (orbitYaw !== 0 || orbitPitch !== 0) {
    const off = new THREE.Vector3(-Math.sin(orbitYaw), 0, Math.cos(orbitYaw));
    desired.addScaledVector(off, orbitYaw * 4);
    desired.y += orbitPitch * 3;
  }
  if (snap) camera.position.copy(desired);
  else camera.position.lerp(desired, 1 - Math.exp(-6 * dt));
  const look = new THREE.Vector3().copy(flight.pos)
    .addScaledVector(fwdH, CAMERA.LOOK_AHEAD)
    .add(new THREE.Vector3(0, 1, 0));
  camera.up.set(0, 1, 0);
  camera.lookAt(look);
  camera.rotateZ(-flight.roll * CAMERA.ROLL_SHARE);
  const wantFov = CAMERA.FOV_BASE + (flight.speed / PLANE.MAX_SPEED) * CAMERA.FOV_SPEED;
  if (Math.abs(camera.fov - wantFov) > 0.1) {
    camera.fov = wantFov;
    camera.updateProjectionMatrix();
  }
}

function stepGame(dt) {
  if (screen === 'title') {
    // Attract mode: the autopilot flies the course behind the menu.
    autopilotStep(dt, 'cruise');
    if (flight.crashed || flight.landed || course.done()) resetWorld(mission.id);
    return;
  }
  if (screen !== 'play') return;
  const events = stepFlight(flight, readInput(), dt, heightAt);
  const ring = course.checkPass(flight.pos);
  if (ring) {
    events.push({ type: 'ring', index: ring.index });
  }
  if (mission.timeLimitSec > 0 && flight.time > mission.timeLimitSec && !flight.landed && !flight.crashed) {
    flight.crashed = true;
    flight.crashReason = 'out of time';
    events.push({ type: 'crashed', reason: 'out of time' });
  }
  applyEvents(events);
  audio.update(flight.throttle, flight.speed, true);
}

let last = performance.now();
let acc = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!frozen) {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 5) {
      stepGame(STEP);
      acc -= STEP;
      n += 1;
    }
    if (n === 5) acc = 0;
  }
  if (flight) {
    aircraft.group.position.copy(flight.pos);
    orientAircraft(aircraft.group, flight.heading, flight.pitch, flight.roll);
    aircraft.update(dt, flight.throttle, now / 1000);
    updateCamera(dt, false);
    updateTerrain(dt, now / 1000);
    if (ringsView) ringsView.update(now / 1000);
    if (screen === 'play' || screen === 'pause') {
      updateHud(els, flight, course, { camera, width: window.innerWidth, height: window.innerHeight }, mission);
    }
  }
  renderer.render(scene, camera);
}

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, canvas: els.scene });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(CAMERA.FOV_BASE, window.innerWidth / window.innerHeight, 0.1, 7000);
  camera.position.set(420, 40, 560);
  updateTerrain = buildTerrain(scene);
  aircraft = buildAircraft();
  scene.add(aircraft.group);
  audio = createAudio();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  window.addEventListener('keydown', (ev) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) ev.preventDefault();
    if (ev.repeat) return;
    keys.add(ev.code);
    audio.unlock();
    if (ev.code === 'KeyR' && (screen === 'play' || screen === 'end' || screen === 'pause')) startMission(mission.id);
    if (ev.code === 'KeyP' || ev.code === 'Escape') {
      if (screen === 'play') showOnly('pause');
      else if (screen === 'pause') showOnly('play');
    }
    if (ev.code === 'KeyM') audio.setMuted(!audio.muted);
    if ((ev.code === 'Enter' || ev.code === 'Space') && screen === 'title') startMission(mission.id);
  });
  window.addEventListener('keyup', (ev) => keys.delete(ev.code));
  els.scene.addEventListener('pointerdown', (ev) => {
    dragging = true;
    lastPointer = { x: ev.clientX, y: ev.clientY };
  });
  window.addEventListener('pointermove', (ev) => {
    if (!dragging || !lastPointer) return;
    orbitYaw -= (ev.clientX - lastPointer.x) * 0.003;
    orbitPitch += (ev.clientY - lastPointer.y) * 0.002;
    orbitYaw = Math.max(-0.6, Math.min(0.6, orbitYaw));
    orbitPitch = Math.max(-0.4, Math.min(0.4, orbitPitch));
    lastPointer = { x: ev.clientX, y: ev.clientY };
  });
  window.addEventListener('pointerup', () => {
    dragging = false;
    lastPointer = null;
  });
  document.getElementById('resume-btn').addEventListener('click', () => { audio.click(); showOnly('play'); });
  document.getElementById('restart-btn').addEventListener('click', () => { audio.click(); startMission(mission.id); });
  document.getElementById('menu-btn').addEventListener('click', () => {
    audio.click();
    resetWorld(mission.id);
    showOnly('title');
  });
  document.getElementById('end-restart-btn').addEventListener('click', () => { audio.click(); startMission(mission.id); });
  document.getElementById('end-menu-btn').addEventListener('click', () => {
    audio.click();
    resetWorld(mission.id);
    showOnly('title');
  });

  missionCards();
  resetWorld('ring-run');
  showOnly('title');

  if (shotName) {
    // Staged screenshot: freeze the world on the staged frame.
    const staged = stageShot(shotName, api);
    showOnly(staged.screen);
    frozen = true;
    updateCamera(0, true);
    aircraft.group.position.copy(flight.pos);
    orientAircraft(aircraft.group, flight.heading, flight.pitch, flight.roll);
    aircraft.update(0, flight.throttle, 1);
    updateTerrain(0, 1);
    if (ringsView) ringsView.update(1);
    if (staged.screen === 'play') {
      updateHud(els, flight, course, { camera, width: window.innerWidth, height: window.innerHeight }, mission);
    }
    renderer.render(scene, camera);
    window.__debug = {
      shot: shotName,
      screen: staged.screen,
      rings: `${course.passedCount}/${course.rings.length}`,
      score: course.score,
      altFt: Math.round(flight.pos.y * 3.28084),
      speedKt: Math.round(flight.speed * 1.94384),
      heading: Math.round(headingDeg(flight)),
      fuel: Math.round(flight.fuel),
    };
    window.__shotReady = true;
    return;
  }
  requestAnimationFrame(loop);
}

try {
  init();
} catch (err) {
  window.__error = String(err && err.message || err);
  throw err;
}
