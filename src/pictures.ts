import type { BodyKey, Picture, Point } from './types';

// The example pictures, with the body points placed by hand.
// "left" and "right" always mean the left and right side of the picture.

const BEACH: Picture = {
  title: 'Woman on the beach', width: 2400, height: 1596,
  credit: 'Photo by <a href="https://unsplash.com/@chermitovee">Chermiti Mohamed</a> on <a href="https://unsplash.com/photos/woman-stands-near-shore-s4LRaqCoy34">Unsplash</a>',
  gaze: [-.8, .2],   // where the eyes look, as [right, down] from -1 to 1; [0, 0] is into the camera
  points: {
    headTop: [1455, 305], eyes: [1403, 387], chin: [1425, 476],
    shoulderL: [1376, 572], shoulderR: [1618, 540],
    elbowL: [1344, 784], elbowR: [1641, 774],
    handL: [1293, 972], handR: [1618, 987],
    hips: [1485, 985],
    kneeL: [1425, 1211], kneeR: [1618, 1201],
    footL: [1412, 1461], footR: [1707, 1422],
  },
  // The left hand stands out against the waves; the right one is half hidden by the sleeve.
  levels: { handL: { interest: 2 }, handR: { interest: 1 } },
  // Things around the person. Levels: 0 none, 1 medium, 2 high.
  extras: [
    { id: 'ship', label: 'ship', x: 943, y: 800, rx: 30, ry: 18, interest: 1, nocut: 1 },
    { id: 'island', label: 'island', x: 1974, y: 788, rx: 52, ry: 16, interest: 0, nocut: 1 },
    { id: 'rocks', label: 'rocks', x: 1953, y: 1024, rx: 84, ry: 34, interest: 0, nocut: 1 },
  ],
};

const PROMENADE: Picture = {
  title: 'Man on the promenade', width: 1248, height: 832,
  credit: 'Picture generated with Gemini',
  gaze: [.75, 0],
  points: {
    headTop: [513, 222], eyes: [527, 262], chin: [523, 301],
    shoulderL: [446, 328], shoulderR: [567, 337],
    elbowL: [434, 425], elbowR: [586, 424],
    handL: [449, 523], handR: [562, 396],
    hips: [515, 538],
    kneeL: [478, 640], kneeR: [552, 640],
    footL: [476, 748], footR: [568, 742],
  },
  extras: [
    // Post and head overlap, so no edge can slip between them unnoticed.
    { id: 'post', label: 'lamp post', box: true, x: 189, y: 448, rx: 18, ry: 113, interest: 0, nocut: 1 },
    { id: 'lamp', label: 'lamp head', x: 190, y: 308, rx: 23, ry: 39, interest: 0, nocut: 1 },
    { id: 'boat', label: 'boat', x: 1005, y: 466, rx: 17, ry: 24, interest: 1, nocut: 1 },
    { id: 'bench', label: 'bench', box: true, x: 923, y: 588, rx: 76, ry: 49, interest: 0, nocut: 1 },
  ],
};

export const PICTURES: Record<string, Picture> = { promenade: PROMENADE, beach: BEACH };   // the first one is shown when the page opens

// A neutral standing pose, used as the starting guess on the user's own photo.
export const POSE: Record<BodyKey, Point> = {
  headTop: [912, 326], eyes: [936, 402], chin: [932, 476],
  shoulderL: [824, 560], shoulderR: [1002, 560], elbowL: [780, 705], elbowR: [1064, 748],
  handL: [772, 866], handR: [972, 696], hips: [908, 880],
  kneeL: [858, 1120], kneeR: [952, 1120], footL: [866, 1366], footR: [980, 1366],
};
