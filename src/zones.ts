// What matters in a picture, and what must not be cut. No DOM here.
import type { BodyKey, Edge, Kind, Level, Picture, Rect, Zone } from './types';

export const POINT_NAMES: Record<BodyKey, string> = {
  headTop: 'top of head', eyes: 'eyes', chin: 'chin',
  shoulderL: 'left shoulder', shoulderR: 'right shoulder',
  elbowL: 'left elbow', elbowR: 'right elbow',
  handL: 'left hand', handR: 'right hand', hips: 'hips',
  kneeL: 'left knee', kneeR: 'right knee', footL: 'left foot', footR: 'right foot',
};

export const headUnit = (m: Picture) => Math.max(1, m.points.chin[1] - m.points.headTop[1]);

// Per body point: default levels, and ellipse size [rx, ry, dy] for each kind of zone.
interface BodyZone { interest: Level; nocut: Level; size: number[]; interestSize?: number[]; cutLabel?: string }
export const BODY: Partial<Record<string, BodyZone>> = {
  eyes: { interest: 2, nocut: 2, size: [.38, .16], cutLabel: 'eyes' },
  chin: { interest: 0, nocut: 2, size: [.4, .16, .08], cutLabel: 'chin and neck' },
  shoulderL: { interest: 0, nocut: 1, size: [.19, .19] },
  shoulderR: { interest: 0, nocut: 1, size: [.19, .19] },
  elbowL: { interest: 0, nocut: 2, size: [.24, .24] },
  elbowR: { interest: 0, nocut: 2, size: [.24, .24] },
  handL: { interest: 1, nocut: 2, size: [.27, .36], interestSize: [.32, .4], cutLabel: 'left hand and wrist' },
  handR: { interest: 2, nocut: 2, size: [.36, .36], interestSize: [.36, .4], cutLabel: 'right hand and wrist' },
  hips: { interest: 0, nocut: 2, size: [.7, .2] },
  kneeL: { interest: 0, nocut: 2, size: [.3, .26] },
  kneeR: { interest: 0, nocut: 2, size: [.3, .26] },
  footL: { interest: 0, nocut: 2, size: [.52, .36], cutLabel: 'left ankle and foot' },
  footR: { interest: 0, nocut: 2, size: [.52, .36], cutLabel: 'right ankle and foot' },
};
const setLevel = (m: Picture, key: string, kind: Kind): Level => m.levels?.[key as BodyKey]?.[kind] ?? BODY[key]![kind];
// The rule that links both scales: what is of high interest is never cut.
export const cutLevel = (interest: Level, nocut: Level): Level => interest === 2 ? 2 : nocut;
export const levelOf = (m: Picture, key: string, kind: Kind): Level => kind === 'interest' ? setLevel(m, key, kind)
  : cutLevel(setLevel(m, key, 'interest'), setLevel(m, key, 'nocut'));

// Zones are ellipses {kind, level, key, label, cx, cy, rx, ry}; level 1 is medium, 2 is high.
export function zones(m: Picture): Zone[] {
  if (m.cached) return m.cached;
  const u = headUnit(m), p = m.points, out: Zone[] = [];
  out.push({ kind: 'interest', level: 2, key: 'face', label: 'face', cx: (p.eyes[0] + p.chin[0]) / 2,
    cy: (p.headTop[1] + p.chin[1]) / 2 + .06 * u, rx: .56 * u, ry: .58 * u });
  // The face is never cut either, except that a close-up may crop into the hair and forehead.
  out.push({ kind: 'nocut', level: 2, key: 'face', label: 'face', implied: true, cx: (p.eyes[0] + p.chin[0]) / 2,
    cy: p.headTop[1] + .65 * u, rx: .42 * u, ry: .36 * u });
  for (const kind of ['interest', 'nocut'] as const) {
    for (const [key, b] of Object.entries(BODY) as [BodyKey, BodyZone][]) {
      const level = levelOf(m, key, kind);
      if (!level || m.off?.[key]) continue;
      const implied = kind === 'nocut' && levelOf(m, key, 'interest') === 2;  // same shape as its interest zone
      const [rx, ry, dy = 0] = (kind === 'interest' || implied) && b.interestSize || b.size;
      out.push({ kind, level, key, label: kind === 'nocut' && b.cutLabel || POINT_NAMES[key],
        implied,
        cx: p[key][0], cy: p[key][1] + dy * u, rx: rx * u, ry: ry * u });
    }
    for (const e of m.extras) {
      const level = kind === 'nocut' ? cutLevel(e.interest, e.nocut) : e.interest;
      if (level) out.push({ kind, level, implied: kind === 'nocut' && e.interest === 2, key: e.id, label: e.label, box: e.box, cx: e.x, cy: e.y, rx: e.rx, ry: e.ry });
    }
  }
  return out;
}

// Does this side of crop r pass through the zone (an ellipse, or a box)?
export function crosses(r: Rect, z: Zone, edge: Edge): boolean {
  const side = (at: number, c: number, rad: number, from: number, to: number, c2: number, rad2: number) => {
    const d = (at - c) / rad;
    if (Math.abs(d) >= 1) return false;
    const half = z.box ? rad2 : rad2 * Math.sqrt(1 - d * d);
    return c2 + half > from && c2 - half < to;
  };
  return edge === 'top' || edge === 'bottom'
    ? side(edge === 'top' ? r.y : r.y + r.h, z.cy, z.ry, r.x, r.x + r.w, z.cx, z.rx)
    : side(edge === 'left' ? r.x : r.x + r.w, z.cx, z.rx, r.y, r.y + r.h, z.cy, z.ry);
}
export const EDGES: Edge[] = ['top', 'bottom', 'left', 'right'];
export const cuts = (r: Rect, z: Zone) => EDGES.some(edge => crosses(r, z, edge));

export const inside = (r: Rect, x: number, y: number) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

export const cutZones = (m: Picture, r: Rect) => zones(m).filter(z => z.kind === 'nocut' && cuts(r, z));
export const holds = (r: Rect, z: Zone) => z.cx - z.rx >= r.x && z.cx + z.rx <= r.x + r.w && z.cy - z.ry >= r.y && z.cy + z.ry <= r.y + r.h;
export const names = (list: Zone[]) => list.map(z => z.label).join(', ');
