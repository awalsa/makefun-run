// MakeFun Run — the HUD: lit instruments, a compass strip, an artificial
// horizon and the next-ring marker. All DOM, so it stays crisp in screenshots.
import * as THREE from 'three';
import { altitudeFt, headingDeg, speedKt } from './flight.js';
import { heightAt } from './terrain.js';
import { WORLD } from './config.js';

function pad3(n) {
  return String(n).padStart(3, '0');
}

function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Draw the compass strip: ticks every 10 degrees, labels every 30. */
function drawCompass(canvas, heading) {
  const g = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(8, 18, 26, 0.72)';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.beginPath();
  g.moveTo(0, h - 0.5);
  g.lineTo(w, h - 0.5);
  g.stroke();
  const pxPerDeg = w / 120;
  const centre = w / 2;
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(heading) + d) % 360 + 360) % 360;
    const x = centre + d * pxPerDeg;
    const major = deg % 30 === 0;
    g.strokeStyle = major ? '#ffd27a' : 'rgba(255,255,255,0.55)';
    g.lineWidth = major ? 2 : 1;
    g.beginPath();
    g.moveTo(x, major ? 6 : 12);
    g.lineTo(x, h - 8);
    g.stroke();
    if (major) {
      g.fillStyle = '#ffd27a';
      g.font = 'bold 13px system-ui, sans-serif';
      g.textAlign = 'center';
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : pad3(deg);
      g.fillText(label, x, h - 12);
    }
  }
  // Centre caret: the heading you are actually flying.
  g.fillStyle = '#ffb703';
  g.beginPath();
  g.moveTo(centre - 7, 0);
  g.lineTo(centre + 7, 0);
  g.lineTo(centre, 8);
  g.closePath();
  g.fill();
}

/** Draw the artificial horizon: sky, ground, pitch ladder, fixed wings. */
function drawAttitude(canvas, pitch, roll) {
  const g = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = w / 2 - 4;
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.clip();
  g.translate(cx, cy);
  g.rotate(-roll);
  const pitchPx = pitch * 90;
  g.translate(0, pitchPx);
  g.fillStyle = '#3f8fd2';
  g.fillRect(-r - 10, -r - 120, (r + 10) * 2, r + 120);
  g.fillStyle = '#7a5a34';
  g.fillRect(-r - 10, 0, (r + 10) * 2, r + 120);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-r - 10, 0);
  g.lineTo(r + 10, 0);
  g.stroke();
  // Pitch ladder, every 10 degrees.
  g.font = '11px system-ui, sans-serif';
  g.textAlign = 'left';
  for (const deg of [-20, -10, 10, 20]) {
    const y = -deg * 3;
    g.beginPath();
    g.moveTo(-34, y);
    g.lineTo(34, y);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.fillText(String(Math.abs(deg)), 38, y + 4);
  }
  g.restore();
  // Fixed aircraft symbol: the wings never move, the world does.
  g.strokeStyle = '#ffb703';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(cx - 34, cy);
  g.lineTo(cx - 12, cy);
  g.moveTo(cx + 12, cy);
  g.lineTo(cx + 34, cy);
  g.moveTo(cx, cy - 4);
  g.lineTo(cx, cy + 4);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
}

const _v = new THREE.Vector3();

/**
 * Refresh every HUD element from the live state. `els` is the id map from
 * index.html, `view` carries { camera, width, height } for the ring marker.
 */
export function updateHud(els, state, course, view, mission) {
  els.alt.textContent = altitudeFt(state);
  els.spd.textContent = speedKt(state);
  els.hdg.textContent = pad3(Math.round(headingDeg(state)));
  els.score.textContent = course.score;
  els.rings.textContent = `${course.passedCount}/${course.rings.length}`;
  if (mission.timeLimitSec > 0) {
    els.time.textContent = fmtTime(mission.timeLimitSec - state.time);
    els.time.classList.toggle('urgent', mission.timeLimitSec - state.time < 30);
  } else {
    els.time.textContent = fmtTime(state.time);
  }
  drawCompass(els.compass, headingDeg(state));
  drawAttitude(els.attitude, state.pitch, state.roll);

  const fuel = Math.max(0, state.fuel);
  els.fuelFill.style.width = `${fuel}%`;
  els.fuelFill.classList.toggle('low', fuel < 25);
  els.fuelNum.textContent = `${Math.round(fuel)}%`;
  els.thrFill.style.width = `${Math.round(state.throttle * 100)}%`;
  els.thrNum.textContent = `${Math.round(state.throttle * 100)}%`;

  const next = course.next();
  if (next && !state.landed && !state.crashed) {
    _v.copy(next.pos).project(view.camera);
    const behind = _v.z > 1;
    let x = (_v.x * 0.5 + 0.5) * view.width;
    let y = (-_v.y * 0.5 + 0.5) * view.height;
    if (behind) {
      x = view.width - x;
      y = view.height - 60;
    }
    // Keep the marker clear of the HUD bar (top) and the attitude
    // indicator (bottom-left, 150px): the diamond is 52px wide, so its
    // centre must sit 26px beyond the gauge's edges.
    x = Math.max(200, Math.min(view.width - 70, x));
    y = Math.max(70, Math.min(view.height - 200, y));
    els.ringMarker.style.display = 'block';
    els.ringMarker.style.transform = `translate(${x - 26}px, ${y - 26}px)`;
    const dist = Math.round(state.pos.distanceTo(next.pos));
    els.ringDist.textContent = next.index + 1 <= course.rings.length
      ? `RING ${next.index + 1} · ${dist}m`
      : '';
    els.ringMarker.classList.toggle('behind', behind);
  } else {
    els.ringMarker.style.display = 'none';
  }

  // Warnings, loud and brief: terrain, stall, fuel. No PULL UP over the
  // runway corridor — low there is the whole point of landing.
  let warn = '';
  const aheadX = state.pos.x + Math.sin(state.heading) * 120;
  const aheadZ = state.pos.z - Math.cos(state.heading) * 120;
  const clearance = state.pos.y - heightAt(aheadX, aheadZ);
  const rw = WORLD.RUNWAY;
  const overRunway = Math.abs(state.pos.z - rw.z) < 60
    && state.pos.x > rw.x - rw.length / 2 - 100
    && state.pos.x < rw.x + rw.length / 2 + 100;
  if (!state.landed && !state.crashed && state.airborne && !overRunway && clearance < 40 && state.pitch < 0.35) {
    warn = 'PULL UP';
  } else if (state.stalling) warn = 'STALL — NOSE DOWN, POWER UP';
  else if (state.fuel > 0 && state.fuel < 25) warn = 'LOW FUEL';
  else if (state.fuel <= 0) warn = 'ENGINE OUT — GLIDE TO THE RUNWAY';
  els.warn.textContent = warn;
  els.warn.style.display = warn ? 'block' : 'none';

  els.objective.textContent = course.done()
    ? 'ALL RINGS FLOWN — LAND ON RUNWAY 27'
    : `${mission.name.toUpperCase()} — FLY RING ${course.nextIndex + 1} OF ${course.rings.length}`;
}

let toastTimer = 0;
/** Centre-screen toast, e.g. "RING 3! +100". */
export function showToast(els, text, ms = 1400) {
  els.toast.textContent = text;
  els.toast.style.opacity = '1';
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.toast.style.opacity = '0';
  }, ms);
}
