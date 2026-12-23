import { PICTURES } from '../src/pictures';
import { ASPECTS, detailHand, FRAMINGS, suggest, type Framing } from '../src/framings';
import type { Picture, Point, Rect, Shape } from '../src/types';

export const SHAPES: Shape[] = ['landscape', 'portrait'];
// What the frame is about: the eyes, or the hand in a detail.
export const subject = (m: Picture, f: Framing): Point => f.detail ? m.points[detailHand(m)] : m.points.eyes;

// Every framing of every example picture. All of them have room for all framings.
export const CASES = Object.keys(PICTURES).flatMap(picture => SHAPES.flatMap(shape => FRAMINGS.map(f => {
  const m = PICTURES[picture];
  return { name: `${picture}, ${shape}, ${f.id}`, m, shape, f, crop: suggest(m, f, shape)! };
})));

// The same picture with changes, leaving the original alone.
export const variant = (m: Picture, change: Partial<Picture>): Picture => ({ ...structuredClone(m), ...change });

// Repeatable random numbers.
export function random(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}
export function randomFrame(m: Picture, shape: Shape, next: () => number): Rect {
  const aspect = ASPECTS[shape], h = Math.min((.12 + .8 * next()) * m.height, m.width / aspect), w = h * aspect;
  return { x: next() * (m.width - w), y: next() * (m.height - h), w, h };
}
