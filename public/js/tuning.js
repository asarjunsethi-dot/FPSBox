// Every number that decides how the game feels. Metres, seconds, radians.
const TUNING = {
  player: {
    halfWidth: 0.35, standHeight: 1.8, crouchHeight: 1.15,
    walkSpeed: 4.6, sprintSpeed: 7.4, crouchSpeed: 2.3, aimSpeed: 2.8,
    startRate: 16, stopRate: 18, airAccel: 14, // how quickly speed eases in and out on the ground
    cornerReach: 0.4, cornerSpeed: 2.6,         // slip round a corner that only just catches the body
    gravity: 20, jumpSpeed: 7.2,      // jump apex is about 1.3 m
    coyoteTime: 0.1, jumpBuffer: 0.12, // forgiveness for late and early jumps
    stepHeight: 0.45, airStepHeight: 0.2,
  },
  camera: {
    distance: 3.2, aimDistance: 1.9, shoulder: 0.6, aimShoulder: 0.5,
    standPivot: 1.62, crouchPivot: 1.1,
    fov: 70, sprintFov: 76, aimFov: 46,
    minPitch: -1.2, maxPitch: 1.2, radius: 0.2,
    sensitivity: 0.00114, aimSensitivityScale: 0.6, // a full turn is 14 cm of travel on a 1000 dpi mouse such as the Logitech M185
    smoothTime: 0.04, aimSmoothScale: 0.8, // seconds of glide with the smoothing slider at full
    follow: 18, aimFollow: 40, stepFollow: 10, // how closely the camera trails the body; higher is tighter
    zoomRate: 10, aimZoomRate: 14, pushRate: 28, returnRate: 5,
    whiskers: [[0.08, 0.1], [-0.08, 0.1], [0.2, 0.32], [-0.2, 0.32], [0.36, 0.58], [-0.36, 0.58], [0.55, 0.82], [-0.55, 0.82]], // side feelers: angle, and how much to ignore them
  },
  rifle: {
    magazine: 30, shotsPerSecond: 10, reloadTime: 1.6, range: 200,
    clickBuffer: 0.12,                // a click just before the gun is ready still fires
    bodyDamage: 25, headDamage: 60, hitPadding: 0.03, // a little forgiveness round each target
    hipSpread: 0.012, aimSpread: 0.0006, moveSpread: 0.01, airSpread: 0.04, crouchSpread: 0.7, // crouch multiplies
    bloomPerShot: 0.0022, bloomMax: 0.018, bloomRecovery: 0.09, bloomDelay: 0.13, aimBloom: 0.35, // recovery waits for the delay
    // Recoil is a fixed pattern, so it can be learned: up eases off after climbShots, side repeats sidePattern.
    recoilUp: 0.0078, recoilSide: 0.0028, climbShots: 6, lateClimb: 0.35, aimRecoil: 0.8, crouchRecoil: 0.8,
    sidePattern: [0, 0.3, 0.5, -0.2, -0.8, -1, -0.5, 0.4, 1, 1, 0.6, -0.3, -1, -0.9, -0.2, 0.6],
    recoilSnap: 45, recoilReturn: 0.85, returnDelay: 0.13, returnSpeed: 10, // share of the kick that settles back
    standMuzzle: 1.45, crouchMuzzle: 0.9, tracerSpeed: 260, tracerLength: 5,
  },
  target: { health: 100, respawnTime: 3, radius: 0.35 },
  // Resolution drops a level when frames run slow, and comes back when there is room.
  quality: { levels: [1, 0.85, 0.7, 0.55], maxPixelRatio: 1.5, slowFrame: 1 / 52, fastFrame: 1 / 58 },
};
