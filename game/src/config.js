// MakeFun Run — shared constants for the flight game.
// Everything is plain data: no imports, no side effects.
export const WORLD = {
  // Playable island, metres. Terrain spans [-SIZE/2, SIZE/2] on X and Z.
  SIZE: 2400,
  SEA_LEVEL: 0,
  // Runway 27/09: flat strip on the south shore, heading east-west.
  RUNWAY: { x: 200, z: 500, length: 460, width: 26, height: 8, headingDeg: 270 },
  // Volcano peak, the island's landmark.
  VOLCANO: { x: -250, z: -350, height: 430 },
  // Bay City: coastal district on the south-east shore, beside the airfield.
  // x/z bounds of the built-up rect; the ring course threads past it.
  CITY: { x0: 440, x1: 760, z0: 600, z1: 790 },
  // Golden-hour palette.
  SKY_HORIZON: 0xf7c489,
  SKY_ZENITH: 0x7fb2e5,
  FOG_COLOR: 0xf2c184,
  SUN_COLOR: 0xffd9a0,
  SEA_COLOR: 0x2a7f9e,
};

export const PLANE = {
  // Arcade flight model, tuned for feel, not a simulator.
  MIN_SPEED: 18, // m/s — below this the wing stops flying
  STALL_SPEED: 26,
  MAX_SPEED: 95,
  CRUISE_THROTTLE: 0.62,
  // How fast the controls answer (rad/s).
  PITCH_RATE: 0.85,
  ROLL_RATE: 1.9,
  PITCH_MAX: 0.62,
  ROLL_MAX: 1.15,
  // Fuel: percent per second at full throttle, scaled by throttle.
  FUEL_DRAIN: 0.55,
  FUEL_RING_BONUS: 8,
  // Landing window on the runway strip.
  LAND_MAX_SPEED: 62,
  LAND_MAX_SINK: 7,
  LAND_MAX_ALT: 12,
};

export const RING = {
  RADIUS: 24,
  PASS_RADIUS: 24, // the ring's own mouth: through the hole counts
  POINTS: 100,
  // Seconds the "RING!" toast stays on screen.
  TOAST_MS: 1400,
};

export const CAMERA = {
  DISTANCE: 15,
  HEIGHT: 5,
  LOOK_AHEAD: 22,
  // How much of the plane's bank the camera shares (0 = level horizon).
  ROLL_SHARE: 0.35,
  FOV_BASE: 62,
  FOV_SPEED: 14,
};

export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'Ring Run',
    tagline: 'Thread 8 rings over the volcano, then land on Runway 27.',
    timeLimitSec: 0,
    fuelStart: 100,
  },
  {
    id: 'island-hop',
    name: 'Island Hop',
    tagline: 'Skim the low gates over three outer islets, then bring her home.',
    timeLimitSec: 0,
    fuelStart: 100,
  },
  {
    id: 'dusk-delivery',
    name: 'Dusk Delivery',
    tagline: 'Six rings before the sun drops — 150 seconds on the clock.',
    timeLimitSec: 150,
    fuelStart: 100,
  },
];

// Ring courses: hand-placed over the landmarks, one list per mission.
// A ring faces the next ring, so the course reads as a line to fly.
export const COURSES = {
  'ring-run': [
    { x: -100, y: 90, z: 620 },
    { x: 450, y: 150, z: -180 },
    { x: 180, y: 220, z: -640 },
    { x: -450, y: 280, z: -650 },
    { x: -660, y: 220, z: -160 },
    { x: -720, y: 135, z: 340 },
    { x: -260, y: 110, z: 660 },
    { x: 620, y: 110, z: 720 },
  ],
  'island-hop': [
    { x: 780, y: 80, z: -680 },
    { x: 900, y: 75, z: 420 },
    { x: -860, y: 80, z: 720 },
    { x: 620, y: 110, z: 720 },
  ],
  'dusk-delivery': [
    { x: 420, y: 130, z: -80 },
    { x: -200, y: 260, z: -700 },
    { x: -560, y: 260, z: -420 },
    { x: -720, y: 150, z: 220 },
    { x: -120, y: 110, z: 700 },
    { x: 620, y: 110, z: 720 },
  ],
};

export const SHOTS = ['1-play.jpg', '2-title.jpg', '3-ring.jpg', '4-land.jpg'];
