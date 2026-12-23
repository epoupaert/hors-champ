// The kinds of framing, from wide to detail, and the search for a good crop. No DOM here.
import type { Crop, Picture, Point, Shape } from './types';
import { BODY, cutZones, headUnit, holds, inside, levelOf, zones } from './zones';
import { across, check, down, eyeLine, highs, mayCentre, sideways, TOLERANCE, toThird } from './rules';

// From wide to detail. span() gives the ideal top and bottom of the crop.
// Parts of the body a horizontal edge can fall on, from top to bottom.
export type Place = 'just above the head' | 'the hair' | 'the face' | 'the neck' | 'mid-chest' | 'the waist' | 'mid-thigh' | 'mid-calf' | 'below the feet';
export const mean = (a: number, b: number, t = .5) => a + (b - a) * t;
export interface Framing {
  id: string; name: string; goal: string; why: string; detail?: boolean;
  shows: string;              // the plain meaning of the name
  task: string;               // what to do, and what it is for
  cut?: Place;                // the part of the body where the bottom edge falls; the tests hold every suggestion to it
  person?: [number, number];  // for whole figures: the height of the person as a share of the frame
  span: (p: Picture['points'], u: number, foot: number, knee: number, hand: Point) => [top: number, bottom: number];
}
export const FRAMINGS: Framing[] = [
  { id: 'environment', name: 'Environment', goal: 'an environment portrait', shows: 'The person in a place',
    task: 'Show the whole person and plenty of the place, so the setting tells the story.', cut: 'below the feet', person: [.6, .8],
    why: 'The place matters as much as the person. Keep them whole and off-centre, and let the setting tell the story.',
    span: (p, u, foot) => [p.headTop[1] - 1.45 * u, foot + 1.1 * u] },
  { id: 'full', name: 'Full length', goal: 'a full-length portrait', shows: 'Head to toe',
    task: 'Show the whole person with a little ground, for the clothes and the stance.', cut: 'below the feet', person: [.8, .95],
    why: 'From head to toe, with ground under the shoes. Cutting the feet would look like a mistake.',
    span: (p, u, foot) => [p.headTop[1] - .45 * u, foot + .65 * u] },
  { id: 'american', name: 'Three-quarter', goal: 'a three-quarter portrait', shows: 'Head to mid-thigh',
    task: 'Come closer than full length, but keep the posture readable.', cut: 'mid-thigh',
    why: 'Cut at mid-thigh, well between hips and knees. The posture stays readable and the person gets closer.',
    span: (p, u, foot, knee) => [p.headTop[1] - .4 * u, mean(p.hips[1], knee)] },
  { id: 'medium', name: 'Half length', goal: 'a half-length portrait', shows: 'Head to waist',
    task: 'Cut at the waist, so a gesture weighs as much as the face.', cut: 'the waist',
    why: 'Cut between elbows and hips. The gesture now shares the attention with the face.',
    span: (p, u) => [p.headTop[1] - .35 * u, mean(Math.max(p.elbowL[1], p.elbowR[1]), p.hips[1])] },
  { id: 'bust', name: 'Head and shoulders', goal: 'a head-and-shoulders portrait', shows: 'Head to mid-chest',
    task: 'Cut across the chest: the classic portrait, all about the person.', cut: 'mid-chest',
    why: 'Cut across the chest, below the shoulders and above the elbows. The classic portrait.',
    span: (p, u) => [p.headTop[1] - .25 * u, mean(p.shoulderL[1], p.elbowL[1], .42)] },
  { id: 'close', name: 'Close-up', goal: 'a close-up', shows: 'The face, hair cropped',
    task: 'Fill the frame with the face, so the eyes carry everything.', cut: 'the neck',
    why: 'Crop into the hair on purpose, never into the chin. The eyes carry everything.',
    span: (p, u) => [p.headTop[1] + .12 * u, mean(p.chin[1], p.shoulderL[1], .55)] },
  { id: 'detail', name: 'Detail', goal: 'a detail', shows: 'One hand, no face',
    task: 'Leave the face out and let a hand tell the story.',
    why: 'Leave the face out and let the hand tell the story. Cut the forearm between wrist and elbow.', detail: true,
    span: (p, u, foot, knee, hand) => [hand[1] - .62 * u, hand[1] + .62 * u] },
];
export const ASPECTS: Record<Shape, number> = { landscape: 3 / 2, portrait: 4 / 5 };

// A detail shows the more interesting of the visible hands.
export function detailHand(m: Picture): 'handL' | 'handR' {
  const worth = (key: 'handL' | 'handR') => m.off?.[key] ? -1 : levelOf(m, key, 'interest');
  return worth('handL') > worth('handR') ? 'handL' : 'handR';
}

// Steps around the ideal crop, nearest first: its top, its bottom, and the subject across the frame.
const steps = (from: number, to: number, by: number) =>
  Array.from({ length: (to - from) / by + 1 }, (_, i) => from + i * by).sort((a, b) => Math.abs(a) - Math.abs(b));
const A = steps(-10, 4, .5), B = steps(-7, 4, .5), C = steps(-10, 10, 1);

// Start from the ideal crop, then look around it for the nearest one that breaks no rule.
// Returns null when the picture has no room for this framing.
export function suggest(model: Picture, f: Framing, orientation: Shape): Crop | null {
  const m = { ...model, cached: zones(model) };
  const p = m.points, u = headUnit(m), aspect = ASPECTS[orientation];
  const foot = Math.max(p.footL[1], p.footR[1]), knee = (p.kneeL[1] + p.kneeR[1]) / 2;
  const hand = p[detailHand(m)];
  if (f.detail && m.off?.handR && m.off?.handL) return null;
  const [top0, bottom] = f.span(p, u, foot, knee, hand);
  const top = f.detail || f.id === 'close' ? top0 : top0 - Math.max(0, -m.gaze[1]) * .6 * u;  // looking up needs sky
  const focus = f.detail ? hand : p.eyes;

  // Where the focus should fall across the frame: on the third that leaves space ahead of the gaze,
  // or in the middle where mayCentre() gives a reason.
  const targets = [...(!f.detail && sideways(m) ? [m.gaze[0] > 0 ? 1 / 3 : 2 / 3] : [1 / 3, 2 / 3]), .5];
  let best: Crop | null = null;
  for (const target of targets)
  for (const a of A) for (const b of B) for (const c of C) {
    const t = top + a * .07 * u, h0 = bottom + b * .07 * u - t;
    if (h0 <= 0) continue;
    const h = Math.min(h0, m.height, m.width / aspect), w = h * aspect;
    const r = {
      x: Math.min(Math.max(focus[0] - (target + c * .01) * w, 0), m.width - w),
      y: Math.min(Math.max(t + (h0 - h) / 2, 0), m.height - h), w, h, squeezed: h < h0 * .97, broken: 0, cost: 0,
    };
    // Skip what cannot win, before the costly checks.
    const x = across(r, focus[0]), floor = .4 * (Math.abs(a) + Math.abs(b)) + 45 * Math.abs(x - target) - 2 * m.extras.length;
    if (best && floor >= best.cost) continue;
    const cut = cutZones(m, r), never = cut.filter(z => z.level === 2).length;
    if (best && floor + 100 * never + 14 * (cut.length - never) >= best.cost) continue;
    const verdict = check(m, r);
    r.broken = verdict.filter(k => k.status === 'ko').length + (!f.detail && !inside(r, ...p.eyes) ? 3 : 0);
    const support = zones(m).filter(z => z.kind === 'interest' && z.key !== 'face' && !BODY[z.key] && holds(r, z)).length;
    // Focus towards its third in both directions, then the other high interests towards any thirds line.
    const y = down(r, focus[1]);
    let thirds = 45 * Math.abs(x - target) + 35 * (f.detail ? toThird(y) : Math.abs(y - eyeLine(m)));
    for (const z of highs(m, r)) if (z.cx !== focus[0])
      thirds += 12 * Math.min(toThird(across(r, z.cx)), toThird(down(r, z.cy)));
    const centred = target === .5;
    if (centred && (f.detail || !mayCentre(m, r))) continue;
    if (!centred && toThird(x) > TOLERANCE) thirds += 25;   // worse than cutting a medium element
    if (f.id === 'close' && r.y <= p.headTop[1]) thirds += 30;   // a close-up crops into the hair
    const cost = 100 * never + 40 * r.broken + 14 * (cut.length - never) - 2 * support + thirds
      + .4 * (Math.abs(a) + Math.abs(b));
    if (!best || cost < best.cost) best = { ...r, cost };
  }
  return best && !(best.squeezed && best.broken) ? best : null;
}
