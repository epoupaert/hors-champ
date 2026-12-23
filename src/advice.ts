// Turns what check() finds into moves the learner can make. No DOM here.
import type { BodyKey, Edge, Picture, Point, Rect, Status, Zone } from './types';
import { BODY, crosses, cuts, EDGES, headUnit, inside, POINT_NAMES, zones } from './zones';
import { across, check, down, eyeLine, sideways } from './rules';
import { detailHand, mean, type Framing, type Place } from './framings';

// Turns what check() finds into moves the learner can make, most important first.
// T is the suggested crop for the framing they aim at, or null when there is no room for it.
export const EDGE: Record<Edge, { at: (r: Rect) => number; end: string }> = {
  top: { at: r => r.y, end: 'n' }, bottom: { at: r => r.y + r.h, end: 's' },
  left: { at: r => r.x, end: 'w' }, right: { at: r => r.x + r.w, end: 'e' },
};
export const flat = (edge: Edge) => edge === 'top' || edge === 'bottom';   // a horizontal edge
function withEdge(r: Rect, edge: Edge, v: number): Rect {
  const x1 = r.x + r.w, y1 = r.y + r.h;
  return edge === 'top' ? { ...r, y: v, h: y1 - v } : edge === 'bottom' ? { ...r, h: v - r.y }
    : edge === 'left' ? { ...r, x: v, w: x1 - v } : { ...r, w: v - r.x };
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const listing = (a: string[]) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);

// "both knees and the bench"
function phrase(list: Zone[]) {
  const keys = new Set(list.map(z => z.key)), said: string[] = [];
  if (keys.has('face') || keys.has('eyes')) said.push('the face');
  else if (keys.has('chin')) said.push('the chin');
  for (const [part, plural] of [['shoulder', 'shoulders'], ['elbow', 'elbows'], ['hand', 'hands'], ['knee', 'knees'], ['foot', 'feet']]) {
    const l = keys.has(part + 'L'), r = keys.has(part + 'R');
    if (l && r) said.push(`both ${plural}`);
    else if (l || r) said.push(`the ${l ? 'left' : 'right'} ${part}`);
  }
  if (keys.has('hips')) said.push('the hips');
  if (said.length > 2) said.splice(0, said.length, 'the body');
  for (const z of list) if (z.key !== 'face' && !BODY[z.key]) said.push(`the ${z.label}`);
  return listing(said);
}

// Where a horizontal line falls on the body.
export function place(m: Picture, y: number): Place {
  const p = m.points, low = (a: BodyKey, b: BodyKey) => Math.max(p[a][1], p[b][1]);
  return y < p.headTop[1] ? 'just above the head' : y < p.eyes[1] ? 'the hair' : y < p.chin[1] ? 'the face'
    : y < mean(p.shoulderL[1], p.shoulderR[1]) ? 'the neck' : y < low('elbowL', 'elbowR') ? 'mid-chest' : y < p.hips[1] ? 'the waist'
    : y < low('kneeL', 'kneeR') ? 'mid-thigh' : y < low('footL', 'footR') ? 'mid-calf' : 'below the feet';
}
const verb = (edge: Edge, from: number, to: number) => flat(edge) ? `${to < from ? 'raise' : 'lower'} this edge` : `move this edge ${to < from ? 'left' : 'right'}`;

// The nearest place where this edge cuts nothing, leaning towards the suggestion.
function clearSpot(m: Picture, r: Rect, edge: Edge, T: Rect | null, subject: Point) {
  const u = headUnit(m), from = EDGE[edge].at(r), goal = T ? EDGE[edge].at(T) : from, end = flat(edge) ? m.height : m.width;
  const cost = (v: number) => {
    const q = withEdge(r, edge, v), 
      cut = zones(m).filter(z => z.kind === 'nocut' && (crosses(q, z, edge) || crosses(r, z, edge) && cuts(q, z)));   // freed for good, corners included
    const size = T ? (flat(edge) ? q.h / T.h : q.w / T.w) : 1;   // do not fix a cut by losing the framing
    return (size > 1.3 || size < .77 ? 60 : 0) + 100 * cut.filter(z => z.level === 2).length + 3 * cut.filter(z => z.level === 1).length
      + (T && flat(edge) && place(m, v) !== place(m, goal) ? 4 : 0)   // stay on the part of the body this framing is cut at
      + .3 * Math.abs(v - from) / u + 2 * Math.abs(v - goal) / u;
  };
  let best = from;
  for (let v = 0; v <= end; v += .04 * u) {
    const q = withEdge(r, edge, v);
    if (q.w > .6 * u && q.h > .6 * u && inside(q, ...subject) && cost(v) < cost(best)) best = v;
  }
  return best;
}

function why(cut: Zone[]) {
  const extras = cut.filter(z => z.key !== 'face' && !BODY[z.key]), body = cut.filter(z => !extras.includes(z));
  if (!body.length) return `Half of ${phrase(extras)} distracts. Keep it whole or leave it out.`;
  const has = (...k: string[]) => body.some(z => k.includes(z.key));
  return `It cuts ${phrase(cut)}. ` + (has('face', 'eyes', 'chin') ? 'Only the hair may be cropped, never the rest of the face.'
    : has('handL', 'handR', 'footL', 'footR') ? 'Hands and feet belong in the picture whole, or not at all.'
    : 'Between two joints, a cut looks chosen; on a joint, it looks like an accident.');
}

export interface Advice {
  kind: string; status: Status; edge: Edge; title: string; text: string;
  marks: Pick<Zone, 'cx' | 'cy' | 'rx' | 'ry' | 'box'>[];
  to?: number;     // where the edge should go
  go?: boolean;    // move the whole frame towards that edge instead,
  by?: number;     // this far
  size?: 'wide' | 'tight';
  shared?: boolean; // the suggestion makes the same compromise: this picture leaves no better way
}

export function advise(m: Picture, r: Rect, f: Framing, T: Rect | null): Advice[] {
  const u = headUnit(m), p = m.points, hand = detailHand(m), subject = f.detail ? p[hand] : p.eyes;
  if (!inside(r, ...subject)) {
    const dx = subject[0] - r.x - r.w / 2, dy = subject[1] - r.y - r.h / 2;
    const side: Edge = Math.abs(dx) / r.w > Math.abs(dy) / r.h ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'bottom' : 'top';
    return [{ kind: 'subject', status: 'ko', edge: side, go: true, marks: [{ cx: subject[0], cy: subject[1], rx: .5 * u, ry: .5 * u }],
      title: f.detail ? `Move the frame onto the ${POINT_NAMES[hand]}` : 'Bring the face into the frame',
      text: f.detail ? 'In this picture, a detail is about the hand.' : 'Without the eyes, the portrait loses its centre.' }];
  }
  const out: Advice[] = [], done = new Set<Edge>();

  // Is the frame far too wide or too tight for the framing they aim at?
  const ratio = T ? r.h / T.h : 1, size = ratio > 1.3 ? 'wide' : ratio < .77 ? 'tight' : null;
  if (size && T) {
    const inward: Record<Edge, number> = { top: T.y - r.y, bottom: r.y + r.h - T.y - T.h, left: T.x - r.x, right: r.x + r.w - T.x - T.w };
    const weight: Record<Edge, number> = { top: 1, bottom: 1.5, left: .5, right: .5 }, sign = size === 'wide' ? 1 : -1;
    const edge = EDGES.slice().sort((a, b) => sign * (inward[b] * weight[b] - inward[a] * weight[a]))[0];
    const from = EDGE[edge].at(r), to = EDGE[edge].at(T);
    out.push({ kind: 'size', size, status: 'ko', edge, to, marks: [],
      title: `${size === 'wide' ? 'Come closer' : 'Step back'}: ${verb(edge, from, to)}${flat(edge) && !f.detail ? ` to ${place(m, to)}` : ''}`,
      text: size === 'wide' ? `There is too much around the ${f.detail ? 'hand' : 'person'} for ${f.goal}.` : `${cap(f.goal)} needs more room than this.` });
    done.add(edge);
  }

  // Right size but beside the target: both opposite edges are off the same way, so the whole frame should move.
  const opposite: Record<Edge, Edge> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  const beside = (edge: Edge) => {
    if (!T || size || ratio > 1.2 || ratio < .83) return 0;
    const off = [edge, opposite[edge]].map(e => EDGE[e].at(T) - EDGE[e].at(r));
    const [least, most] = off.map(Math.abs).sort((a, b) => a - b);
    if (least < .5 * most) return 0;   // mostly one edge: advise on that edge
    return off.every(d => d > .08 * u) ? 1 : off.every(d => d < -.08 * u) ? -1 : 0;
  };
  // How far to move the frame to reach the suggestion: the mean of both edges.
  const gap = (edge: Edge) => T ? Math.abs([edge, opposite[edge]].reduce((n, e) => n + EDGE[e].at(T) - EDGE[e].at(r), 0) / 2) : 0;
  const towards = (edge: Edge, sign: number): Edge => flat(edge) ? (sign > 0 ? 'bottom' : 'top') : sign > 0 ? 'right' : 'left';
  const DIR: Record<Edge, string> = { top: 'up', bottom: 'down', left: 'left', right: 'right' };

  const seen = new Set<string>(), unsolved: { cut: Zone[]; status: Status }[] = [];
  for (const edge of ['bottom', 'top', 'left', 'right'] as Edge[]) {
    if (done.has(edge)) continue;
    let cut = zones(m).filter(z => z.kind === 'nocut' && crosses(r, z, edge) && !seen.has(z.key));
    if (!cut.length) continue;
    const grade = (): Status => cut.some(z => z.level === 2) ? 'ko' : 'warn';
    let status = grade();
    const sign = beside(edge);
    if (sign) {
      const side = towards(edge, sign);
      if (!out.some(a => a.go)) out.push({ kind: 'cut', status, edge: side, go: true, by: gap(edge), marks: cut, text: why(cut), title: `Move the frame ${DIR[side]}` });
      cut.forEach(z => seen.add(z.key));
      done.add(edge);
      continue;
    }
    const from = EDGE[edge].at(r), to = clearSpot(m, r, edge, T, subject);
    const freed = cut.filter(z => !cuts(withEdge(r, edge, to), z));
    if (!freed.length) { unsolved.push({ cut, status }); continue; }   // perhaps another edge can do it
    cut = freed;
    status = grade();
    cut.forEach(z => seen.add(z.key));
    done.add(edge);
    const only = cut.every(z => z.key !== 'face' && !BODY[z.key]);
    const outward = (to < from) === (edge === 'top' || edge === 'left');
    const move = cap(verb(edge, from, to));
    out.push({ kind: 'cut', status, edge, to, marks: cut, text: why(cut),
      title: only ? `${move} to ${outward ? `keep ${phrase(cut)} whole` : `leave ${phrase(cut)} out`}`
        : flat(edge) ? `${move} to ${place(m, to)}` : `${move}, clear of ${phrase(cut)}` });
  }

  // No single edge can solve it alone: head for the suggestion.
  for (const { cut, status } of unsolved) {
    const left = cut.filter(z => !seen.has(z.key));
    if (!left.length || out.length) continue;
    const base = { kind: 'cut', status, marks: left, text: why(left) };
    if (!T) { out.push({ ...base, edge: 'bottom', to: r.y + r.h, title: 'Make the frame larger or smaller' }); continue; }
    const off = EDGES.map(e => ({ e, d: EDGE[e].at(T) - EDGE[e].at(r) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
    const sign = beside(off.e), from = EDGE[off.e].at(r), to = EDGE[off.e].at(T);
    out.push(sign ? { ...base, edge: towards(off.e, sign), go: true, by: gap(off.e), title: `Move the frame ${DIR[towards(off.e, sign)]}` }
      : { ...base, edge: off.e, to, title: cap(verb(off.e, from, to)) + (flat(off.e) ? ` to ${place(m, to)}` : ' a little') });
  }

  const bent = T ? check(m, T).filter(c => c.status !== 'ok').map(c => c.kind) : [];
  // Aim where the suggestion puts the subject, so that this tip and the ones about cuts agree.
  const aimX = (x: number) => (subject[0] - r.x) - (T ? across(T, subject[0]) : x) * r.w;
  const aimY = (subject[1] - r.y) - (T ? down(T, subject[1]) : eyeLine(m)) * r.h;
  const shift = (kind: string, status: Status, edge: Edge, by: number, text: string) => {   // move the whole frame without resizing it
    if (size || out.some(a => a.go)) return;
    const stuck = { top: r.y, bottom: m.height - r.y - r.h, left: r.x, right: m.width - r.x - r.w }[edge] < .1 * u;
    const dir = DIR[edge];
    out.push({ kind, status, edge, go: true, by: Math.abs(by), text, title: stuck ? `Make the frame smaller, then move it ${dir}` : `Move the frame ${dir}`,
      marks: [{ cx: subject[0], cy: subject[1], rx: .38 * u, ry: (f.detail ? .38 : .16) * u }] });
  };
  for (const c of check(m, r)) {
    if (c.status === 'ok') continue;
    if (c.kind === 'hair' && !done.has('top') && beside('top')) shift('hair', 'ko', towards('top', beside('top')), gap('top'), c.text);
    else if (c.kind === 'hair' && !done.has('top') && size !== 'wide') {
      const lower = T ? T.y > p.headTop[1] : false, to = p.headTop[1] + (lower ? .15 : -.2) * u;
      out.push({ kind: 'hair', status: 'ko', edge: 'top', to, marks: [], text: c.text,
        title: lower ? 'Lower this edge into the hair' : 'Raise this edge above the hair' });
    }
    if (c.kind === 'height') shift('height', c.status, c.high ? 'top' : 'bottom', aimY, c.text);
    if (c.kind === 'gaze') shift('gaze', c.status, m.gaze[0] > 0 ? 'right' : 'left', aimX(m.gaze[0] > 0 ? 1 / 3 : 2 / 3), c.text);
    if (c.kind === 'thirds') {
      const x = across(r, subject[0]), near = T ? across(T, subject[0]) : x;
      const want = sideways(m) && !f.detail ? (m.gaze[0] > 0 ? 1 / 3 : 2 / 3) : near < .5 ? 1 / 3 : 2 / 3;
      shift('thirds', c.status, x > want ? 'right' : 'left', aimX(want),
        `The ${f.detail ? 'hand is' : 'eyes are'} ${Math.abs(x - .5) < .1 ? 'in the middle' : x < want ? 'too far left' : 'too far right'}. Bring ${f.detail ? 'it' : 'them'} to the ${want < .5 ? 'left' : 'right'} third.`);
    }
  }
  for (const a of out) a.shared = a.status === 'warn' && (a.kind === 'cut'
    ? a.marks.every(z => T && cuts(T, z as Zone)) : bent.includes(a.kind));
  return out.sort((a, b) => +!!a.shared - +!!b.shared || +(b.kind === 'size') - +(a.kind === 'size') || +(b.status === 'ko') - +(a.status === 'ko')).slice(0, 3);
}
