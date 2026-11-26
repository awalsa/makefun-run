// MakeFun Run — the flight model: arcade physics with just enough discipline
// that throttle and turn choices matter. Forward is -Z at heading 0 (north).
import * as THREE from 'three';
import { PLANE, WORLD } from './config.js';

const G = 9.81;

function headingToForward(heading, pitch) {
  return new THREE.Vector3(
    Math.sin(heading) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(heading) * Math.cos(pitch),
  );
}

/** Fresh flight state for a mission, sitting on the runway ready to roll. */
export function createFlight() {
  const rw = WORLD.RUNWAY;
  return {
    pos: new THREE.Vector3(rw.x + rw.length / 2 - 30, rw.height + 1.6, rw.z),
    heading: (WORLD.RUNWAY.headingDeg * Math.PI) / 180,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: 100,
    onGround: true,
    airborne: false,
    crashed: false,
    landed: false,
    crashReason: '',
    stalling: false,
    time: 0,
    distanceFlown: 0,
  };
}

/**
 * One physics step. `input` is { pitch: -1..1, roll: -1..1,
 * throttleSet: 0..1 | null, throttleUp, throttleDown }.
 * `heightAt` is the terrain function. Returns events for the frame.
 */
export function stepFlight(state, input, dt, heightAt) {
  const events = [];
  if (state.crashed || state.landed) return events;
  state.time += dt;

  // Throttle: the autopilot sets it directly, the pilot nudges it.
  if (input.throttleSet !== null && input.throttleSet !== undefined) {
    state.throttle = input.throttleSet;
  } else {
    if (input.throttleUp) state.throttle = Math.min(1, state.throttle + 0.5 * dt);
    if (input.throttleDown) state.throttle = Math.max(0, state.throttle - 0.7 * dt);
  }

  // Fuel: full throttle burns fastest; an empty tank means gliding home.
  const engineOut = state.fuel <= 0;
  if (!engineOut) {
    state.fuel = Math.max(0, state.fuel - PLANE.FUEL_DRAIN * (0.25 + state.throttle) * dt);
    if (state.fuel <= 0) events.push({ type: 'fuel-empty' });
    else if (state.fuel < 25 && state.fuel + PLANE.FUEL_DRAIN * dt >= 25) events.push({ type: 'low-fuel' });
  }

  // Controls: pitch holds with a gentle drift back to level; roll auto-levels.
  const pitchIn = input.pitch || 0;
  const rollIn = input.roll || 0;
  state.pitch += pitchIn * PLANE.PITCH_RATE * dt;
  if (pitchIn === 0) state.pitch -= Math.sign(state.pitch) * Math.min(Math.abs(state.pitch), 0.25 * dt);
  state.roll += rollIn * PLANE.ROLL_RATE * dt;
  if (rollIn === 0) state.roll -= Math.sign(state.roll) * Math.min(Math.abs(state.roll), 1.2 * dt);
  state.pitch = Math.max(-PLANE.PITCH_MAX, Math.min(PLANE.PITCH_MAX, state.pitch));
  state.roll = Math.max(-PLANE.ROLL_MAX, Math.min(PLANE.ROLL_MAX, state.roll));

  // Speed chases the throttle; a dead engine glides down to a crawl.
  const target = engineOut ? 12 : PLANE.MIN_SPEED + state.throttle * (PLANE.MAX_SPEED - PLANE.MIN_SPEED);
  state.speed += (target - state.speed) * Math.min(1, dt * 0.45);
  // Climbing steeply bleeds speed; diving gains a little.
  state.speed -= Math.sin(state.pitch) * state.speed * 0.12 * dt;
  state.speed = Math.max(0, state.speed);

  // A banked wing turns the nose: coordinated turn, no rudder to manage.
  if (state.airborne) {
    const turnRate = (G * Math.tan(state.roll)) / Math.max(state.speed, 12);
    state.heading += turnRate * dt;
  }

  // Lift: below stall speed the wing gives up and the nose drops.
  const wasStalling = state.stalling;
  state.stalling = state.airborne && state.speed < PLANE.STALL_SPEED;
  if (state.stalling && !wasStalling) events.push({ type: 'stall' });
  if (state.stalling) state.pitch = Math.max(state.pitch - 0.5 * dt, -0.35);

  const forward = headingToForward(state.heading, state.pitch);
  const prevY = state.pos.y;
  const climb = Math.sin(state.pitch) * state.speed * 0.45
    - (state.stalling ? (PLANE.STALL_SPEED - state.speed) * 1.1 : 0)
    - (engineOut && state.airborne ? 1.2 : 0);
  state.pos.x += forward.x * state.speed * dt;
  state.pos.z += forward.z * state.speed * dt;
  state.distanceFlown += state.speed * dt;

  const rw = WORLD.RUNWAY;
  const onStrip = Math.abs(state.pos.x - rw.x) < rw.length / 2 - 8
    && Math.abs(state.pos.z - rw.z) < rw.width / 2 - 2;
  const groundH = heightAt(state.pos.x, state.pos.z);
  const gearH = state.onGround ? rw.height + 1.6 : groundH + 1.6;

  if (state.onGround) {
    // Rolling: stay on the strip until fast enough and pulling up.
    state.pos.y = rw.height + 1.6;
    if (state.speed > 32 && state.pitch > 0.08) {
      state.onGround = false;
      state.airborne = true;
      events.push({ type: 'takeoff' });
    }
  } else {
    state.pos.y += climb * dt;
    const verticalSpeed = (state.pos.y - prevY) / Math.max(dt, 1e-6);
    if (state.pos.y <= gearH) {
      if (onStrip && state.pos.y <= rw.height + PLANE.LAND_MAX_ALT
        && verticalSpeed >= -PLANE.LAND_MAX_SINK && state.speed <= 75) {
        state.pos.y = rw.height + 1.6;
        state.landed = true;
        events.push({ type: 'landed', speed: state.speed, sink: -verticalSpeed });
      } else if (onStrip && verticalSpeed < -PLANE.LAND_MAX_SINK) {
        state.crashed = true;
        state.crashReason = 'hard landing';
        events.push({ type: 'crashed', reason: 'hard landing' });
      } else {
        state.crashed = true;
        state.crashReason = groundH <= 0.5 ? 'ditched in the sea' : 'flew into the ground';
        events.push({ type: 'crashed', reason: state.crashReason });
      }
    }
  }

  // Leaving the island group means open ocean and no way back.
  if (Math.abs(state.pos.x) > 1500 || Math.abs(state.pos.z) > 1500) {
    state.crashed = true;
    state.crashReason = 'lost over open ocean';
    events.push({ type: 'crashed', reason: state.crashReason });
  }
  return events;
}

/** Heading in degrees, 0-360, from the state. */
export function headingDeg(state) {
  return ((state.heading * 180) / Math.PI % 360 + 360) % 360;
}

/** Feet and knots for the HUD: the instruments read imperial, like real ones. */
export function altitudeFt(state) {
  return Math.max(0, Math.round(state.pos.y * 3.28084));
}

export function speedKt(state) {
  return Math.round(state.speed * 1.94384);
}

/**
 * Autopilot input toward a target point: bank to the heading, pitch to the
 * height, throttle for the leg. `mode` is 'cruise' or 'final' (gentle).
 * `heightAt` is the terrain function: the pilot climbs hard when the ground
 * ahead is closer below than 55 m, so the course never flies into a hill.
 */
export function autopilotInput(state, target, mode, heightAt) {
  const dx = target.x - state.pos.x;
  const dz = target.z - state.pos.z;
  const dist = Math.hypot(dx, dz);
  let wantHeading = Math.atan2(dx, -dz);
  let err = wantHeading - state.heading;
  while (err > Math.PI) err -= Math.PI * 2;
  while (err < -Math.PI) err += Math.PI * 2;
  let wantPitch = Math.max(-0.35, Math.min(0.45, Math.atan2(target.y - state.pos.y, Math.max(dist, 1)) * 0.9));
  let throttle = mode === 'final' ? 0.42 : 0.45;
  // Slow down near the target: a 70 m/s pass at a 16 m hole never lines
  // up, and a slow approach is what lets the turn radius bite.
  if (dist < 120) throttle = mode === 'final' ? 0.35 : 0.35;
  if (dist < 60) throttle = mode === 'final' ? 0.3 : 0.3;
  // Terrain clearance wins over everything — except on final, where the
  // runway corridor is the safe place to be low. Without this the
  // autopilot climbs away from its own landing.
  const rw = WORLD.RUNWAY;
  const overRunway = mode === 'final'
    && Math.abs(state.pos.z - rw.z) < 60
    && state.pos.x > rw.x - rw.length / 2 - 100
    && state.pos.x < rw.x + rw.length / 2 + 100;
  if (heightAt && !overRunway) {
    const aheadX = state.pos.x + Math.sin(state.heading) * 120;
    const aheadZ = state.pos.z - Math.cos(state.heading) * 120;
    const clearance = state.pos.y - heightAt(aheadX, aheadZ);
    if (clearance < 45) {
      wantPitch = Math.max(wantPitch, 0.5);
      throttle = Math.max(throttle, 0.8);
    }
    if (clearance < 25) {
      wantPitch = 0.55;
      throttle = 0.9;
    }
  }
  const pitch = Math.max(-1, Math.min(1, (wantPitch - state.pitch) * 2.2));
  const roll = Math.max(-1, Math.min(1, err * 1.4 - state.roll * 0.6));
  if (state.onGround) {
    return { pitch: 1, roll: 0, throttleSet: 1, throttleUp: false, throttleDown: false };
  }
  return { pitch, roll, throttleSet: throttle, throttleUp: false, throttleDown: false };
}
