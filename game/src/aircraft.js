// MakeFun Run — the aircraft: a bush plane built from primitives, in the
// colours of a sunset courier: cream fuselage, orange wings, lit nav lights.
import * as THREE from 'three';

const CREAM = 0xf2e3c6;
const ORANGE = 0xe8722a;
const DARK = 0x2b2f33;
const GLASS = 0x1d3a4d;

/**
 * Livery text, drawn deterministically on an offscreen canvas — never an
 * AI image, so the letters are always exact. White bold type on navy,
 * with a gold rule underneath, like a courier's cheatline.
 */
function liveryTexture(text, width = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 192;
  const g = canvas.getContext('2d');
  g.fillStyle = '#10233d';
  g.fillRect(0, 0, width, 192);
  g.fillStyle = '#ffffff';
  g.font = '800 118px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, width / 2, 88);
  g.fillStyle = '#ffb703';
  g.fillRect(72, 158, width - 144, 10);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Build the plane. Forward is -Z in the plane's local frame. */
export function buildAircraft() {
  const plane = new THREE.Group();
  const lambert = (color) => new THREE.MeshLambertMaterial({ color });
  const basic = (color) => new THREE.MeshBasicMaterial({ color });

  // Fuselage: a tapered tube, nose at -Z.
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 5.4, 10), lambert(CREAM));
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.z = 0.4;
  plane.add(fuselage);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.2, 10), lambert(ORANGE));
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -2.9;
  plane.add(nose);
  // Orange cheatline along the fuselage.
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.28, 4.6), lambert(ORANGE));
  stripe.position.set(0, -0.1, 0.4);
  plane.add(stripe);

  // Canopy: a dark glasshouse over the cockpit.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 8), new THREE.MeshPhongMaterial({
    color: GLASS, shininess: 120, specular: 0xbbddff,
  }));
  canopy.scale.set(0.95, 0.75, 1.5);
  canopy.position.set(0, 0.75, -0.6);
  plane.add(canopy);

  // Main wing, low on the fuselage; tailplane and fin at the back.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.22, 2.2), lambert(ORANGE));
  wing.position.set(0, -0.25, -0.2);
  plane.add(wing);
  // Livery: "MAKEFUN RUN" split across the wing-top, one word per half —
  // the fuselage hides the middle from the chase camera, so a single
  // centred decal would read "MAKE…RUN". Canvas textures, top edge toward
  // the nose, so both words read upright from behind.
  const wingLeft = new THREE.Mesh(
    new THREE.PlaneGeometry(4.1, 1.5),
    new THREE.MeshBasicMaterial({ map: liveryTexture('MAKEFUN') }),
  );
  wingLeft.rotation.x = -Math.PI / 2;
  wingLeft.position.set(-3.25, -0.12, -0.2);
  plane.add(wingLeft);
  const wingRight = new THREE.Mesh(
    new THREE.PlaneGeometry(4.1, 1.5),
    new THREE.MeshBasicMaterial({ map: liveryTexture('RUN', 768) }),
  );
  wingRight.rotation.x = -Math.PI / 2;
  wingRight.position.set(3.25, -0.12, -0.2);
  plane.add(wingRight);
  // Full name on both fuselage sides, just proud of the cheatline stripe.
  const liveryMat = new THREE.MeshBasicMaterial({ map: liveryTexture('MAKEFUN RUN') });
  const sideGeo = new THREE.PlaneGeometry(3.4, 0.55);
  const sideR = new THREE.Mesh(sideGeo, liveryMat);
  sideR.rotation.y = Math.PI / 2;
  sideR.position.set(1.04, 0.38, 0.4);
  plane.add(sideR);
  const sideL = new THREE.Mesh(sideGeo, liveryMat);
  sideL.rotation.y = -Math.PI / 2;
  sideL.position.set(-1.04, 0.38, 0.4);
  plane.add(sideL);
  const tailplane = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 1.1), lambert(ORANGE));
  tailplane.position.set(0, 0.15, 2.9);
  plane.add(tailplane);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.7, 1.4), lambert(ORANGE));
  fin.position.set(0, 0.85, 2.9);
  plane.add(fin);

  // Propeller: hub plus two blades, spinning on the nose.
  const prop = new THREE.Group();
  prop.position.z = -3.55;
  const hub = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.6, 8), lambert(DARK));
  hub.rotation.x = -Math.PI / 2;
  prop.add(hub);
  const bladeGeo = new THREE.BoxGeometry(0.34, 2.6, 0.1);
  const bladeMat = lambert(DARK);
  const blade1 = new THREE.Mesh(bladeGeo, bladeMat);
  const blade2 = new THREE.Mesh(bladeGeo, bladeMat);
  blade2.rotation.z = Math.PI / 2;
  prop.add(blade1);
  prop.add(blade2);
  // A faint disc reads as a spinning prop from the chase camera.
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.35, 24),
    new THREE.MeshBasicMaterial({
      color: 0xcccccc, transparent: true, opacity: 0.1, side: THREE.DoubleSide,
    }),
  );
  prop.add(disc);
  plane.add(prop);

  // Fixed landing gear: two wheels and a tail wheel.
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = lambert(DARK);
  for (const x of [-1.1, 1.1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), lambert(DARK));
    strut.position.set(x, -0.9, -0.4);
    plane.add(strut);
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.position.set(x, -1.45, -0.4);
    plane.add(wheel);
  }

  // Nav lights: red port, green starboard, white strobe on the tail.
  const navLeft = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), basic(0xff2222));
  navLeft.position.set(-5.5, -0.2, -0.2);
  plane.add(navLeft);
  const navRight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), basic(0x22ff66));
  navRight.position.set(5.5, -0.2, -0.2);
  plane.add(navRight);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), basic(0xffffff));
  strobe.position.set(0, 0.3, 3.35);
  plane.add(strobe);

  return {
    group: plane,
    /** Spin the prop and blink the strobe; `throttle` 0..1, `t` seconds. */
    update(dt, throttle, t) {
      prop.rotation.z -= dt * (4 + throttle * 46);
      disc.material.opacity = 0.05 + throttle * 0.12;
      strobe.visible = (t % 1.2) < 0.12;
    },
  };
}

/**
 * Point the plane along its flight state. The model's nose is its local -Z,
 * so the basis is built from the forward vector, not Euler angles.
 */
const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

export function orientAircraft(group, heading, pitch, roll) {
  _f.set(Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), -Math.cos(heading) * Math.cos(pitch));
  _r.set(Math.cos(heading), 0, Math.sin(heading));
  _u.crossVectors(_r, _f).normalize();
  // Bank: the right wing drops by `roll` around the forward axis.
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  const rx = _r.x * cos - _u.x * sin;
  const ry = _r.y * cos - _u.y * sin;
  const rz = _r.z * cos - _u.z * sin;
  const ux = _r.x * sin + _u.x * cos;
  const uy = _r.y * sin + _u.y * cos;
  const uz = _r.z * sin + _u.z * cos;
  _r.set(rx, ry, rz);
  _u.set(ux, uy, uz);
  _m.makeBasis(_r, _u, _f.clone().negate());
  group.quaternion.setFromRotationMatrix(_m);
}
