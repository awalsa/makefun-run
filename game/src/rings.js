// MakeFun Run — missions and the glowing rings that mark each course.
// A ring faces the next ring, so the course reads as a line to fly.
import * as THREE from 'three';
import { COURSES, MISSIONS, RING } from './config.js';

const NEXT_COLOR = 0xffb703; // gold: the one to fly through now
const LATER_COLOR = 0x35d0ff; // cyan: still to come
const DONE_COLOR = 0x7dff5e; // green: flown

function ringTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.35, 'rgba(255,200,80,0.4)');
  grad.addColorStop(1, 'rgba(255,200,80,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/** A mission's course: rings in order, the next one, and the score. */
export function createCourse(missionId) {
  const mission = MISSIONS.find((m) => m.id === missionId) || MISSIONS[0];
  const points = COURSES[mission.id];
  const rings = points.map((p, i) => {
    const next = points[Math.min(i + 1, points.length - 1)];
    const dir = new THREE.Vector3(next.x - p.x, next.y - p.y, next.z - p.z).normalize();
    return {
      index: i,
      pos: new THREE.Vector3(p.x, p.y, p.z),
      dir,
      passed: false,
    };
  });
  return {
    mission,
    rings,
    nextIndex: 0,
    passedCount: 0,
    score: 0,
    /** The ring to fly through now, or null once the course is done. */
    next() {
      return this.nextIndex < this.rings.length ? this.rings[this.nextIndex] : null;
    },
    /** True when every ring is flown. */
    done() {
      return this.nextIndex >= this.rings.length;
    },
    /**
     * Call each step with the plane's position: returns the ring just flown,
     * or null. Passing means coming within the ring's mouth.
     */
    checkPass(pos) {
      const ring = this.next();
      if (!ring) return null;
      if (pos.distanceTo(ring.pos) < RING.PASS_RADIUS) {
        ring.passed = true;
        this.nextIndex += 1;
        this.passedCount += 1;
        this.score += RING.POINTS;
        return ring;
      }
      return null;
    },
  };
}

/** Build the visible rings for a course into the scene. */
export function buildRings(scene, course) {
  const group = new THREE.Group();
  const geo = new THREE.TorusGeometry(RING.RADIUS, 1.1, 12, 42);
  const haloTex = ringTexture();
  const meshes = course.rings.map((ring) => {
    const mat = new THREE.MeshBasicMaterial({ color: LATER_COLOR });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(ring.pos);
    mesh.lookAt(
      ring.pos.x + ring.dir.x,
      ring.pos.y + ring.dir.y,
      ring.pos.z + ring.dir.z,
    );
    group.add(mesh);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTex, color: LATER_COLOR, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5,
    }));
    halo.scale.set(68, 68, 1);
    halo.position.copy(ring.pos);
    group.add(halo);
    return { mesh, halo };
  });
  // The next ring gets a beacon of light so the pilot can find it.
  const beacon = new THREE.PointLight(NEXT_COLOR, 60, 220, 1.6);
  group.add(beacon);
  scene.add(group);

  return {
    group,
    /** Recolour the rings after a pass, pulse the next one, move its light. */
    update(t) {
      const next = course.next();
      meshes.forEach(({ mesh, halo }, i) => {
        const ring = course.rings[i];
        let color = LATER_COLOR;
        let pulse = 1;
        if (ring.passed) color = DONE_COLOR;
        else if (ring === next) {
          color = NEXT_COLOR;
          pulse = 1 + Math.sin(t * 5) * 0.06;
        }
        mesh.material.color.setHex(color);
        halo.material.color.setHex(color);
        halo.material.opacity = ring === next ? 0.75 : ring.passed ? 0.12 : 0.35;
        mesh.scale.setScalar(pulse);
      });
      if (next) beacon.position.copy(next.pos);
      else beacon.intensity = 0;
    },
    dispose() {
      scene.remove(group);
    },
  };
}
