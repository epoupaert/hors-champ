import { describe, expect, test } from 'vitest';
import { advise, EDGE, flat, type Advice } from '../src/advice';
import { FRAMINGS, suggest, type Framing } from '../src/framings';
import { PICTURES } from '../src/pictures';
import { check } from '../src/rules';
import type { Picture, Rect } from '../src/types';
import { CASES, random, randomFrame, subject } from './helpers';

const man = PICTURES.promenade, american = FRAMINGS.find(f => f.id === 'american')!;

test('knees cut in a three-quarter portrait: raise the edge to mid-thigh', () => {
  const tips = advise(man, { x: 290, y: 205, w: 660, h: 440 }, american, suggest(man, american, 'landscape'));
  expect(tips[0]).toMatchObject({ edge: 'bottom', title: 'Raise this edge to mid-thigh' });
});
test('a frame without the face gets one tip only', () => {
  expect(advise(man, { x: 700, y: 400, w: 300, h: 200 }, american, null).map(a => a.title)).toEqual(['Bring the face into the frame']);
});
test('a rule the suggestion bends is still told, and marked as shared', () => {
  const c = CASES.find(c => c.name === 'promenade, portrait, environment')!;
  const tips = advise(c.m, c.crop, c.f, c.crop);
  expect(tips.length).toBeGreaterThan(0);
  expect(tips.every(a => a.shared)).toBe(true);
});

// Does what a tip says, the way the interface moves a frame: the shape is kept.
function follow(m: Picture, r: Rect, a: Advice, f: Framing): Rect {
  const aspect = r.w / r.h, keep = (x: number, y: number, w: number, h: number): Rect =>
    ({ x: Math.min(Math.max(x, 0), m.width - w), y: Math.min(Math.max(y, 0), m.height - h), w, h });
  if (a.kind === 'subject') { const [x, y] = subject(m, f); return keep(x - r.w / 2, y - r.h / 2, r.w, r.h); }
  if (a.go) {
    if (a.title.startsWith('Make')) r = { x: r.x + r.w * .05, y: r.y + r.h * .05, w: r.w * .9, h: r.h * .9 };
    const d = a.by!, sign = a.edge === 'top' || a.edge === 'left' ? -d : d;
    return flat(a.edge) ? keep(r.x, r.y + sign, r.w, r.h) : keep(r.x + sign, r.y, r.w, r.h);
  }
  const by = (a.to! - EDGE[a.edge].at(r)) * (a.edge === 'top' || a.edge === 'left' ? -1 : 1);
  let h = flat(a.edge) ? r.h + by : (r.w + by) / aspect;
  h = Math.min(h, m.height, m.width / aspect);
  const w = h * aspect;
  return flat(a.edge) ? keep(r.x + (r.w - w) / 2, a.edge === 'top' ? r.y + r.h - h : r.y, w, h) : keep(a.edge === 'left' ? r.x + r.w - w : r.x, r.y + (r.h - h) / 2, w, h);
}

describe('a learner who follows every tip', () => {
  const next = random(7), stuck: string[] = [];
  let runs = 0, moves = 0;
  for (const c of CASES) for (let i = 0; i < 40; i++) {
    let r = randomFrame(c.m, c.shape, next), n = 0, tips: Advice[];
    const said: string[] = [];
    while ((tips = advise(c.m, r, c.f, c.crop).filter(a => !a.shared)).length && n < 40) { said.push(tips[0].title); r = follow(c.m, r, tips[0], c.f); n++; }
    runs++; moves += n;
    if (n === 40) stuck.push(`${c.name}: ${said.slice(-4).join(' > ')}`);
    else for (const v of check(c.m, r)) if (v.status === 'ko') stuck.push(`${c.name}: ended with "${v.text}"`);
  }
  test('reaches a good frame at least 99% of the time', () => {
    console.log(`${runs} learners, ${stuck.length} stuck, ${(moves / runs).toFixed(1)} moves each\n${stuck.join('\n')}`);
    expect(stuck.length / runs, stuck.join('\n')).toBeLessThanOrEqual(.01);
  });
  test('needs fewer than 8 moves on average', () => expect(moves / runs).toBeLessThan(8));
});
