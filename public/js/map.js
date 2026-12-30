// The level as plain data. North is negative z. y is the BOTTOM of each piece.
// box:  [centre x, bottom y, centre z, width x, height, depth z]
// ramp: same, plus the direction it climbs: "n", "s", "e" or "w"
const LOW = 1.1;   // cover you can crouch behind, shoot over and jump
const HIGH = 2.2;  // cover that hides you standing

const MAP = {
  spawn: { x: 0, y: 0, z: 25, yaw: 0 },
  boxes: [
    // ground and outer walls
    [0, -1, 0, 62, 1, 62],
    [0, 0, -30.5, 62, 4, 1], [0, 0, 30.5, 62, 4, 1],
    [-30.5, 0, 0, 1, 4, 60], [30.5, 0, 0, 1, 4, 60],

    // central building, 16 by 14, roof you can stand on at 3 m
    [-4.75, 0, 6.8, 6.5, 2.7, 0.4], [4.75, 0, 6.8, 6.5, 2.7, 0.4], [0, 2.3, 6.8, 3, 0.4, 0.4],      // south, door
    [-4.75, 0, -6.8, 6.5, 2.7, 0.4], [4.75, 0, -6.8, 6.5, 2.7, 0.4], [0, 2.3, -6.8, 3, 0.4, 0.4],   // north, door
    [-7.8, 0, 4, 0.4, 1, 5.2], [-7.8, 2.1, 4, 0.4, 0.6, 5.2], [-7.8, 0, -2.6, 0.4, 2.7, 8],          // west, window
    [7.8, 0, -4, 0.4, 1, 5.2], [7.8, 2.1, -4, 0.4, 0.6, 5.2], [7.8, 0, 2.6, 0.4, 2.7, 8],            // east, window
    [0, 2.7, 0, 16, 0.3, 14],                                                                        // roof
    [-3, 0, 1, 0.6, 2.7, 0.6], [3, 0, -1, 0.6, 2.7, 0.6],                                            // pillars
    [-4, 0, -2.5, 2.5, LOW, 0.6], [4, 0, 3, 2.5, LOW, 0.6],
    [-4.5, 3, 6.7, 5, LOW, 0.3], [4.5, 3, 6.7, 5, LOW, 0.3],                                         // roof parapets
    [-5, 3, -6.7, 4, LOW, 0.3], [5, 3, -6.7, 4, LOW, 0.3],
    [0, 3, 0, 3, LOW, 1.2],

    // landings beside the building
    [9.5, 0, -2.5, 3, 3, 3], [-9.5, 0, -0.5, 3, 3, 3],

    // north tower and the bridge to it
    [0, 2.7, -11.5, 2.5, 0.3, 9],
    [0, 2.7, -20, 8, 0.3, 8],
    [-3.6, 0, -16.4, 0.8, 2.7, 0.8], [3.6, 0, -16.4, 0.8, 2.7, 0.8],
    [-3.6, 0, -23.6, 0.8, 2.7, 0.8], [3.6, 0, -23.6, 0.8, 2.7, 0.8],
    [-2.6, 3, -16.2, 2.6, LOW, 0.3], [2.6, 3, -16.2, 2.6, LOW, 0.3], [0, 3, -23.8, 8, LOW, 0.3],

    // east lane: containers with crates to climb
    [17, 0, 16, 2.5, 2.4, 6], [23, 0, 9, 2.5, 2.4, 6], [16.5, 0, 3, 6, 2.4, 2.5],
    [24, 0, -3, 2.5, 2.4, 6], [17.5, 0, -10, 2.5, 2.4, 6], [24, 0, -17, 6, 2.4, 2.5],
    [19, 0, 17.5, 1.25, 1.2, 1.25], [21, 0, 7, 1.25, 1.2, 1.25], [21.9, 0, -4.5, 1.25, 1.2, 1.25],
    [19.5, 0, -11.5, 1.25, 1.2, 1.25], [27.8, 0, 14, 1.25, 1.2, 1.25],

    // west lane: long sightline with staggered cover
    [-20, 0, 17, 4, LOW, 0.6], [-25, 0, 11, 4, HIGH, 0.6], [-18, 0, 6, 4, LOW, 0.6],
    [-24, 0, 0, 4, LOW, 0.6], [-17.5, 0, -6, 4, HIGH, 0.6], [-24, 0, -11, 4, LOW, 0.6],
    [-18, 0, -17, 4, LOW, 0.6],

    // cover in front of the spawn, and behind the tower
    [-6, 0, 18, 4, LOW, 0.6], [6, 0, 18, 4, LOW, 0.6], [0, 0, 13, 3, HIGH, 0.6],
    [-11, 0, 13, 0.6, LOW, 4], [11, 0, 13, 0.6, HIGH, 4],
    [-9, 0, -20, 0.6, LOW, 4], [9, 0, -20, 0.6, LOW, 4], [-7, 0, -12, 3, LOW, 0.6], [7, 0, -12, 3, LOW, 0.6],
  ],
  ramps: [
    [9.5, 0, 3, 3, 3, 8, "n"],
  ],
  // [centre x, z of the first step, width, steps, rise, run]; each stair climbs south
  stairs: [
    [-9.5, -7, 3, 10, 0.3, 0.5],
  ],
  // x, y, z, and for moving targets how far they patrol each way along x
  targets: [
    { x: 0, y: 0, z: 10.5 }, { x: 0, y: 0, z: -2.5, patrol: 2 },
    { x: 5, y: 3, z: -4 }, { x: 0, y: 3, z: -21, patrol: 2.5 },
    { x: -22, y: 0, z: 4 }, { x: -21, y: 0, z: -9, patrol: 4 }, { x: -22, y: 0, z: -24 },
    { x: 20.5, y: 0, z: 12.5 }, { x: 24, y: 2.4, z: -3 }, { x: 20.5, y: 0, z: -7, patrol: 1.2 }, { x: 20, y: 0, z: -24, patrol: 5 },
    { x: 0, y: 0, z: -27, patrol: 6 },
  ],
};
for (const [x, z, w, n, rise, run] of MAP.stairs)
  for (let i = 0; i < n; i++) MAP.boxes.push([x, 0, z + run * (i + 0.5), w, rise * (i + 1), run]);
