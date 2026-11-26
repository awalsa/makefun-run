// MakeFun Run — screenshot staging: each ?shot= scene plays the real rules
// forward from a fresh world for a fixed time, steered by the autopilot, so
// the frame is what a short game really looks like and the seed fixes it.
// `api` is the live game: reset(missionId), autopilotStep(dt), placeAt(...),
// flight, course.
import * as THREE from 'three';
import { WORLD } from './config.js';

const STEP = 1 / 60;
const TITLE_SECONDS = 24;
const LAND_SECONDS = 5.0;

/** Steer the plane at its next ring (or the runway once the course is done). */
function autopilotFor(api, seconds, mode) {
  for (let i = 0; i < seconds / STEP; i += 1) {
    api.autopilotStep(STEP, mode);
    if (api.flight.crashed || api.flight.landed) break;
  }
}

/**
 * Stage the named scene and return the screen to draw over it.
 * Names: title, play, ring, land. Anything else stages the title.
 */
export function stageShot(name, api) {
  if (name === 'play') {
    api.reset('ring-run');
    // City leg: rings 1-7 are already flown, so the autopilot aims at
    // ring 8 over Bay City — the skyline reads in the chase view.
    for (let i = 0; i < 7; i += 1) api.course.rings[i].passed = true;
    api.course.nextIndex = 7;
    api.course.passedCount = 7;
    api.course.score = 700;
    const ring = api.course.rings[7];
    const prev = api.course.rings[6];
    const dir = new THREE.Vector3().subVectors(ring.pos, prev.pos).normalize();
    // Start 280 m out and fly 2.8 s: the plane ends ~90 m from the ring,
    // deep over the city grid, with the skyline and the streets ahead.
    const start = new THREE.Vector3().copy(ring.pos).addScaledVector(dir, -280);
    const heading = Math.atan2(ring.pos.x - start.x, -(ring.pos.z - start.z));
    const pitch = Math.atan2(ring.pos.y - start.y, Math.hypot(ring.pos.x - start.x, ring.pos.z - start.z));
    api.placeAt(start, heading, pitch, 68, 0.8);
    autopilotFor(api, 2.8, 'cruise');
    return { screen: 'play' };
  }
  if (name === 'ring') {
    api.reset('ring-run');
    // Mid-course: rings 1 and 2 are already flown, so the autopilot aims
    // at ring 3, the one this frame is about.
    api.course.rings[0].passed = true;
    api.course.rings[1].passed = true;
    api.course.nextIndex = 2;
    api.course.passedCount = 2;
    api.course.score = 200;
    // Park the plane on the approach to ring 3 and fly part-way in, so
    // the ring is still gold and big ahead — flying the full 2 s puts
    // the plane through it and the passed green ring engulfs the camera.
    const ring = api.course.rings[2];
    const prev = api.course.rings[1];
    const dir = new THREE.Vector3().subVectors(ring.pos, prev.pos).normalize();
    const start = new THREE.Vector3().copy(ring.pos).addScaledVector(dir, -135);
    const heading = Math.atan2(ring.pos.x - start.x, -(ring.pos.z - start.z));
    const pitch = Math.atan2(ring.pos.y - start.y, Math.hypot(ring.pos.x - start.x, ring.pos.z - start.z));
    api.placeAt(start, heading, pitch, 68, 0.8);
    autopilotFor(api, 1.2, 'cruise');
    return { screen: 'play' };
  }
  if (name === 'land') {
    api.reset('ring-run');
    // Short final from east of the threshold, over the approach lights and
    // PAPI, low, lined up, descending.
    api.placeAt(new THREE.Vector3(560, 38, 500), Math.PI * 1.5, -0.10, 48, 0.4);
    autopilotFor(api, LAND_SECONDS, 'final');
    return { screen: 'play' };
  }
  // Title: the autopilot flies the course behind the menu.
  api.reset('ring-run');
  autopilotFor(api, TITLE_SECONDS, 'cruise');
  return { screen: 'title' };
}

export { WORLD };
