// The framing rules: a picture and a frame in, verdicts out. No DOM here.
import type { Picture, Rect, Verdict } from './types';
import { cutZones, headUnit, holds, inside, names, zones } from './zones';

// Distance from a position (0 to 1 across the frame) to the nearest thirds line.
export const toThird = (t: number) => Math.min(Math.abs(t - 1 / 3), Math.abs(t - 2 / 3));
// How far from a third the subject may sit, as a share of the frame's width.
export const TOLERANCE = .05 + 1e-9;   // exactly 5% still counts, whatever the rounding
export const across = (r: Rect, x: number) => (x - r.x) / r.w;
export const down = (r: Rect, y: number) => (y - r.y) / r.h;
export const sideways = (m: Picture) => Math.abs(m.gaze[0]) >= .3;
// Eyes go near the upper third: lower when looking up, higher when looking down.
export const eyeLine = (m: Picture) => 1 / 3 - .1 * m.gaze[1];
// High interests visible in the frame. The face is represented by the eyes.
export const highs = (m: Picture, r: Rect) => zones(m).filter(z => z.kind === 'interest' && z.level === 2 && z.key !== 'face' && inside(r, z.cx, z.cy));

// The only reasons for leaving the subject in the middle; null when there is none.
export function mayCentre(m: Picture, r: Rect): string | null {
  const [ex, ey] = m.points.eyes, u = headUnit(m);
  if (!inside(r, ex, ey)) return null;
  if (Math.hypot(...m.gaze) < .15) return 'The person looks into the camera, so the middle works too.';
  // On its third, would the face run out of the frame on the near side?
  const face = zones(m).find(z => z.key === 'face' && z.kind === 'nocut')!;
  const left = ex - face.cx + face.rx, right = face.cx + face.rx - ex;
  const needed = !sideways(m) ? Math.min(left, right) : m.gaze[0] > 0 ? left : right;
  return (1 / 3 + TOLERANCE) * r.w < needed && r.w < 3 * u ? 'The face fills the frame, so the middle is the right place.' : null;
}

// Each verdict has a status: ok, warn (medium rule bent) or ko (rule broken).
export function check(m: Picture, r: Rect): Verdict[] {
  const u = headUnit(m), p = m.points, out: Verdict[] = [];
  const add = (kind: string, ok: boolean, text: string, more?: Partial<Verdict>) => out.push({ kind, status: ok ? 'ok' : 'ko', text, ...more });
  const warn = (kind: string, text: string) => out.push({ kind, status: 'warn', text });

  const cut = cutZones(m, r), never = cut.filter(z => z.level === 2), avoid = cut.filter(z => z.level === 1);
  if (never.length) add('cut', false, `The edge cuts through: ${names(never)}.`);
  if (avoid.length) warn('avoid', `Better not to cut: ${names(avoid)}.`);
  if (!cut.length) add('clean', true, 'The edge cuts nothing it should avoid.');

  const seesEyes = inside(r, ...p.eyes);
  if (seesEyes) {
    const room = (p.headTop[1] - r.y) / u;
    add('hair', Math.abs(room) >= .07, Math.abs(room) < .07
      ? 'The edge only grazes the hair. Leave clear space, or crop in decisively.'
      : room > 0 ? 'There is clear space above the head.' : 'The crop into the hair looks deliberate.');
    if (r.h < 4.2 * u) {   // half length or closer; in a taller frame the head naturally sits higher
      const at = down(r, p.eyes[1]), want = eyeLine(m), ok = Math.abs(at - want) < .13;
      const why = m.gaze[1] <= -.3 ? ' The person looks up, so leave space above.'
        : m.gaze[1] >= .3 ? ' The person looks down, so leave space below.' : '';
      add('height', ok, ok ? `The eyes sit at a good height.${why && ' There is space where they look.'}`
        : `The eyes sit too ${at < want ? 'high' : 'low'}.${why || ' Aim for the upper third.'}`, { high: at < want });
    }
    if (sideways(m)) {
      const x = across(r, p.eyes[0]), side = m.gaze[0] > 0 ? 'right' : 'left', ahead = side === 'right' ? 1 - x : x;
      add('gaze', ahead >= .46, ahead >= .46 ? `The gaze has room to travel to the ${side}.`
        : `The person looks into the edge. Leave more space on the ${side}.`);
    }
  } else {
    const seen = zones(m).filter(z => z.kind === 'interest' && inside(r, z.cx, z.cy));
    const main = seen.filter(z => z.level === 2);
    if (main.length) add('subject', true, `The picture is about: ${names(main)}.`);
    else if (seen.length) warn('subject', `Only secondary interest in the frame: ${names(seen)}.`);
    else add('subject', false, 'There is nothing of interest in the frame.');
  }
  // Thirds: the main subject sits on a vertical third, unless there is a reason to centre it.
  const high = highs(m, r), main = high.find(z => z.key === 'eyes') || high[0];
  const x = main ? across(r, main.cx) : 0, centred = Math.abs(x - .5) < .1 && mayCentre(m, r);
  if (main && centred) add('centre', true, centred);
  else if (main && toThird(x) > TOLERANCE)
    warn('thirds', `Move the ${main.label} from ${Math.abs(across(r, main.cx) - .5) < .1 ? 'the middle' : 'the edge'} towards a third.`);
  const placed = high.filter(z => toThird(across(r, z.cx)) <= TOLERANCE || toThird(down(r, z.cy)) <= TOLERANCE);
  if (placed.length) add('thirds', true, `On the thirds: ${names(placed)}.`);

  const support = zones(m).filter(z => z.kind === 'interest' && z.level === 1 && holds(r, z));
  if (support.length && (seesEyes || out.every(c => c.status !== 'warn'))) add('support', true, `Also kept whole: ${names(support)}.`);
  return out;
}
