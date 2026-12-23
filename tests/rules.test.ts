// Each rule alone, on frames built to break or respect just that rule.
import { describe, expect, test } from 'vitest';
import { PICTURES } from '../src/pictures';
import { check, mayCentre } from '../src/rules';
import { cutZones, headUnit } from '../src/zones';
import { variant } from './helpers';
import type { Picture, Rect } from '../src/types';

const man = PICTURES.promenade, u = headUnit(man), [ex, ey] = man.points.eyes;
const status = (m: Picture, r: Rect, kind: string) => check(m, r).find(c => c.kind === kind)?.status;
// A frame with the eyes at the given place, as shares of its width and height.
const framed = (x: number, y: number, h = 3.5 * u, aspect = 1.5): Rect => ({ x: ex - x * h * aspect, y: ey - y * h, w: h * aspect, h });
const labels = (r: Rect) => cutZones(man, r).map(z => z.label);

describe('cuts', () => {
  const frame = (bottom: number): Rect => ({ x: 330, y: 190, w: 480, h: bottom - 190 });
  test('an edge through the knees is a mistake', () => {
    expect(labels(frame(640))).toEqual(expect.arrayContaining(['left knee', 'right knee']));
    expect(status(man, frame(640), 'cut')).toBe('ko');
  });
  test('an edge at mid-thigh is fine', () => expect(status(man, frame(590), 'clean')).toBe('ok'));
  test('an edge through the chin is a mistake', () => expect(labels(frame(301))).toContain('chin and neck'));
  test('half an object is only better avoided', () => expect(status(man, { x: 330, y: 190, w: 600, h: 400 }, 'avoid')).toBe('warn'));
  test('whatever has high interest is never cut, even if marked as fine to cut', () => {
    const m = variant(man, { extras: man.extras.map(e => e.id === 'boat' ? { ...e, interest: 2, nocut: 0 } : e) });
    expect(status(m, { x: 330, y: 190, w: 675, h: 350 }, 'cut')).toBe('ko');
  });
});

describe('thirds', () => {
  for (const [shape, aspect] of [['landscape', 1.5], ['portrait', .8]] as const) {
    test(`${shape}: up to 5% away is on the third`, () => expect(status(man, framed(1 / 3 + .049, 1 / 3, undefined, aspect), 'thirds')).toBe('ok'));
    test(`${shape}: further away is not`, () => expect(status(man, framed(1 / 3 + .06, 1 / 3, undefined, aspect), 'thirds')).toBe('warn'));
    test(`${shape}: the middle needs a reason`, () => expect(status(man, framed(.5, 1 / 3, undefined, aspect), 'thirds')).toBe('warn'));
  }
  test('looking into the camera is a reason for the middle', () => {
    const r = framed(.5, 1 / 3), m = variant(man, { gaze: [0, 0] });
    expect(mayCentre(m, r)).toMatch(/camera/);
    expect(check(m, r).some(c => c.kind === 'thirds' && c.status !== 'ok')).toBe(false);
  });
  test('a face that fills the frame is a reason for the middle, a wider frame is not', () => {
    expect(mayCentre(man, framed(.5, 1 / 3, 1.14 * u, .8))).toMatch(/fills/);
    expect(mayCentre(man, framed(.5, 1 / 3, 2 * u, .8))).toBeNull();
  });
});

describe('gaze and height', () => {
  test('looking into the edge is a mistake', () => expect(status(man, framed(2 / 3, 1 / 3), 'gaze')).toBe('ko'));
  test('space ahead of the gaze is fine', () => expect(status(man, framed(1 / 3, 1 / 3), 'gaze')).toBe('ok'));
  test('the gaze counts the other way round when looking left', () => expect(status(variant(man, { gaze: [-.8, 0] }), framed(2 / 3, 1 / 3), 'gaze')).toBe('ok'));
  test('eyes in the lower half are too low', () => expect(status(man, framed(1 / 3, .6), 'height')).toBe('ko'));
  test('an edge grazing the hair is a mistake', () => expect(status(man, { x: 330, y: man.points.headTop[1] - 1, w: 480, h: 330 }, 'hair')).toBe('ko'));
});
