// Every suggested crop is measured against fixed targets, with plain geometry: the rules never judge themselves here.
import { describe, expect, test } from 'vitest';
import { ASPECTS, FRAMINGS, suggest } from '../src/framings';
import { CASES, SHAPES, subject } from './helpers';
import { place } from '../src/advice';
import { cutZones, inside } from '../src/zones';

// The subject may sit away from a vertical third by at most 5% of the frame's width.
const THIRDS_TOLERANCE = .05;
// The only accepted exceptions, each with its reason. An entry that is no longer needed fails the test.
const OFF_THIRDS: Record<string, string> = {
  'promenade, portrait, close': 'the face fills the frame: on a third, its side would be cut',
  'beach, portrait, close': 'the face fills the frame: on a third, its side would be cut',
};
// Medium "better not cut" elements that a suggestion may still cut, each with its reason.
const CUTS_MEDIUM: Record<string, string> = {
  'promenade, portrait, environment': 'the bench stands too close: with him on the third, no upright frame this wide avoids it',
};

test('suggesting all framings of a picture is quick enough to feel immediate', () => {
  const start = performance.now();
  for (const f of FRAMINGS) for (const s of SHAPES) suggest(CASES[0].m, f, s);
  expect(performance.now() - start).toBeLessThan(500);
});

test('all framings are found in the example pictures', () => {
  expect(CASES).toHaveLength(28);
  for (const c of CASES) expect(c.crop, c.name).not.toBeNull();
});

describe.each(CASES)('$name', ({ name, m, shape, f, crop }) => {
  const [sx, sy] = subject(m, f), x = (sx - crop.x) / crop.w, y = (sy - crop.y) / crop.h;

  test('stays inside the picture and keeps its shape', () => {
    expect(crop.x).toBeGreaterThanOrEqual(0);
    expect(crop.y).toBeGreaterThanOrEqual(0);
    expect(crop.x + crop.w).toBeLessThanOrEqual(m.width + 1e-6);
    expect(crop.y + crop.h).toBeLessThanOrEqual(m.height + 1e-6);
    expect(crop.w / crop.h).toBeCloseTo(ASPECTS[shape], 6);
  });

  test('puts its subject on a vertical third', () => {
    const off = Math.min(Math.abs(x - 1 / 3), Math.abs(x - 2 / 3));
    if (OFF_THIRDS[name]) expect(off, 'exception no longer needed').toBeGreaterThan(THIRDS_TOLERANCE);
    else expect(off, `subject at ${(x * 100).toFixed(0)}% of the width`).toBeLessThanOrEqual(THIRDS_TOLERANCE + 1e-6);
  });

  test('shows what its name promises', () => {
    if (f.cut) expect(place(m, crop.y + crop.h)).toBe(f.cut);
    if (f.person) {
      const share = (Math.max(m.points.footL[1], m.points.footR[1]) - m.points.headTop[1]) / crop.h;
      expect(share).toBeGreaterThanOrEqual(f.person[0]);
      expect(share).toBeLessThanOrEqual(f.person[1]);
    }
    if (f.detail) expect(inside(crop, ...m.points.eyes)).toBe(false);
    expect(crop.y > m.points.headTop[1], 'crops into the hair').toBe(f.id === 'close' || !!f.detail);
  });

  test('leaves the open side to the gaze', () => {
    if (f.detail) return;
    expect(m.gaze[0] > 0 ? 1 - x : x).toBeGreaterThanOrEqual(.46);
  });

  test('puts the eyes near the upper third once the frame is closer than full length', () => {
    if (['environment', 'full', 'american'].includes(f.id) || f.detail) return;
    expect(Math.abs(y - 1 / 3)).toBeLessThan(.13);
  });

  test('never cuts what must not be cut', () => {
    const cut = cutZones(m, crop);
    expect(cut.filter(z => z.level === 2).map(z => z.label)).toEqual([]);
    const medium = cut.filter(z => z.level === 1).map(z => z.label);
    if (CUTS_MEDIUM[name]) expect(medium, 'exception no longer needed').not.toEqual([]);
    else expect(medium).toEqual([]);
  });
});
