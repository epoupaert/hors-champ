import type { BodyKey, Crop, Extra, Level, Picture, Point, Rect, Shape } from './types';
import { PICTURES, POSE } from './pictures';
import { BODY, cutLevel, headUnit, levelOf, POINT_NAMES, zones } from './zones';
import { check } from './rules';
import { ASPECTS, FRAMINGS, suggest, type Framing, type Place } from './framings';
import { advise, EDGE, flat, type Advice } from './advice';

// One loop: frame -> checked -> frame, with "shown" for the suggestion and "edit" to place the points.
// Every id used here is in index.html, so the element is taken for granted.
const $ = (id: string): any => document.getElementById(id);
const stage: SVGSVGElement = $('stage');
interface State {
  picture: string; model: Picture; id: string; orientation: Shape; rect: Rect;
  step: 'frame' | 'checked' | 'shown' | 'edit'; point: number; preview: boolean; zones: boolean; dragging: boolean; picked: string | null;
}
const state: State = { picture: 'promenade', model: PICTURES.promenade, id: 'american', orientation: 'landscape',
  rect: { x: 0, y: 0, w: 1, h: 1 },          // the learner's frame; the suggestion never overwrites it
  step: 'frame', point: 0, preview: false, zones: false, dragging: false, picked: null };
let suggestions: Record<string, Crop | null> = {};
const SHAPES = Object.keys(ASPECTS) as Shape[];

const shape = (cls: string, x: number, y: number, rx: number, ry: number, box?: boolean) => box
  ? `<rect class="${cls}" x="${x - rx}" y="${y - ry}" width="${2 * rx}" height="${2 * ry}"/>`
  : `<ellipse class="${cls}" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`;
const attrs = (o: object) => Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');
const box = (r: Rect) => `${r.x} ${r.y} ${r.w} ${r.h}`;
const outline = (r: Rect) => `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}Z`;
const goal = () => FRAMINGS.find(f => f.id === state.id)!;
const target = (id = state.id) => suggestions[id + state.orientation];
const current = () => state.step === 'shown' && target() || state.rect;

function recompute() {
  suggestions = {};
  for (const f of FRAMINGS) for (const o of SHAPES) suggestions[f.id + o] = suggest(state.model, f, o);
  if (!target()) {
    const found = FRAMINGS.flatMap(f => SHAPES.map(o => [f.id, o] as [string, Shape])).find(([id, o]) => suggestions[id + o]);
    if (found) [state.id, state.orientation] = found;
  }
  draw();
}

function drawStage(advice?: Advice | null) {
  const m = state.model, r = current(), editing = state.step === 'edit', own = !editing && state.step !== 'shown';
  const k = m.width / (stage.clientWidth || 900);  // picture units per screen pixel
  stage.setAttribute('viewBox', `0 0 ${m.width} ${m.height}`);
  let s = '<use href="#pic"/>';
  if (!editing) s += `<path fill="#161616" fill-opacity=".5" fill-rule="evenodd" pointer-events="none" d="M0 0H${m.width}V${m.height}H0Z${outline(r)}"/>`;

  if (editing || state.zones && state.step !== 'frame') for (const z of zones(m)) {
    if (z.implied) continue;   // same place as its interest zone
    const ring = z.kind === 'interest' && z.level === 1 ? 5 * k : 0;  // keep both colours visible
    s += shape('under', z.cx, z.cy, z.rx + ring, z.ry + ring, z.box)
      + shape(`zone ${z.kind} ${z.level === 1 ? 'medium' : ''}`, z.cx, z.cy, z.rx + ring, z.ry + ring, z.box);
  }
  if (editing) {
    const [ex, ey] = m.points.eyes, reach = 2.2 * headUnit(m), tip = [ex + m.gaze[0] * reach, ey + m.gaze[1] * reach];
    if (Math.hypot(...m.gaze)) s += `<path class="gaze" d="${arrow([ex, ey], tip, 14 * k)}"/><circle class="point" data-gaze="1" cx="${tip[0]}" cy="${tip[1]}" r="${8 * k}"/>`;
    for (const [key, [x, y]] of Object.entries(m.points) as [BodyKey, Point][])
      s += `<circle class="point ${m.off?.[key] ? 'off' : ''} ${state.picked === key ? 'picked' : ''}" data-point="${key}" cx="${x}" cy="${y}" r="${8 * k}"><title>${POINT_NAMES[key]}</title></circle>`;
    for (const e of m.extras) {
      const on = state.picked === e.id ? 'picked' : '', corner = e.box ? 1 : .707;
      if (on) s += shape('outline', e.x, e.y, e.rx, e.ry, e.box) + `<rect class="handle" data-size="${e.id}"
        ${attrs({ x: e.x + e.rx * corner - 8 * k, y: e.y + e.ry * corner - 8 * k, width: 16 * k, height: 16 * k })}/>`;
      s += `<circle class="point extra ${on}" data-extra="${e.id}" cx="${e.x}" cy="${e.y}" r="${8 * k}"/>`;
    }
  } else {
    const X = r.x + r.w, Y = r.y + r.h, c = Math.min(26 * k, r.w / 5, r.h / 5);
    s += `<path class="thirds" d="${[1, 2].map(i => `M${r.x + r.w * i / 3} ${r.y}v${r.h}M${r.x} ${r.y + r.h * i / 3}h${r.w}`).join('')}"/>`;
    s += `<rect class="frame ${own ? 'grab' : ''}" id="frame" ${own ? 'tabindex="0" role="application" aria-label="Your frame. Arrow keys move it, plus and minus resize it."' : ''}
      ${attrs({ x: r.x, y: r.y, width: r.w, height: r.h })}/>`;
    if (own) {
      s += `<path class="corners" d="M${r.x} ${r.y + c}V${r.y}H${r.x + c}M${X - c} ${r.y}H${X}V${r.y + c}M${X} ${Y - c}V${Y}H${X - c}M${r.x + c} ${Y}H${r.x}V${Y - c}"/>`;
      // Generous invisible targets, smaller on a small frame so that its middle can still be grabbed.
      const h = Math.min(44 * k, r.h / 2.5, r.w / 2.5), g = Math.min(28 * k, h * .7);
      const hit = (n: string, x: number, y: number, w: number, t: number) => `<rect class="hit ${n}" data-corner="${n}" ${attrs({ x, y, width: w, height: t })}/>`;
      s += hit('n', r.x, r.y - g / 2, r.w, g) + hit('s', r.x, Y - g / 2, r.w, g) + hit('w', r.x - g / 2, r.y, g, r.h) + hit('e', X - g / 2, r.y, g, r.h)
        + hit('nw', r.x - h / 2, r.y - h / 2, h, h) + hit('ne', X - h / 2, r.y - h / 2, h, h) + hit('sw', r.x - h / 2, Y - h / 2, h, h) + hit('se', X - h / 2, Y - h / 2, h, h);
    }
    if (advice) {
      s += advice.marks.map(z => shape('fault', z.cx, z.cy, z.rx, z.ry, z.box)).join('');
      if (!advice.go) s += `<path class="move" d="${flat(advice.edge) ? `M${r.x} ${EDGE[advice.edge].at(r)}h${r.w}` : `M${EDGE[advice.edge].at(r)} ${r.y}v${r.h}`}"/>`;
      if (advice.go || advice.to !== EDGE[advice.edge].at(r)) s += `<path class="move" d="${arrow(...adviceArrow(advice, r, k), 13 * k)}"/>`;
    }
  }
  const focused = document.activeElement?.id === 'frame';
  stage.innerHTML = s;
  if (focused) $('frame')?.focus();
}

function arrow(from: number[], tip: number[], size: number) {
  const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  const wing = (d: number) => `L${tip[0] - size * Math.cos(a + d)} ${tip[1] - size * Math.sin(a + d)}`;
  return `M${from}L${tip}${wing(.6)}M${tip}${wing(-.6)}`;
}
// From the edge to move, or outwards from the frame when all of it should move.
function adviceArrow(a: Advice, r: Rect, k: number): [number[], number[]] {
  const at = EDGE[a.edge].at(r), sign = a.go ? (a.edge === 'top' || a.edge === 'left' ? -1 : 1) : Math.sign(a.to! - at), len = 46 * k;
  const along = flat(a.edge) ? r.x + r.w * .62 : r.y + r.h * .55, end = at + sign * len, max = flat(a.edge) ? state.model.height : state.model.width;
  const from = end < 0 || end > max ? at - sign * len : at, to = from + sign * len;   // stay inside the picture
  return flat(a.edge) ? [[along, from], [along, to]] : [[from, along], [to, along]];
}

// Put the card near the edge it talks about, without covering the marks, the arrow or the face.
function placeAdvice(a?: Advice | null) {
  const card = $('advice');
  card.hidden = !a;
  if (!a) return;
  card.children[0].textContent = a.title;
  card.children[1].textContent = a.text;
  const m = state.model, r = state.rect, W = stage.clientWidth, H = stage.clientHeight, k = m.width / W;
  const w = card.offsetWidth, h = card.offsetHeight, pad = 10;
  const rect = (x0: number, y0: number, x1: number, y1: number) => ({ x0: x0 / k - pad, y0: y0 / k - pad, x1: x1 / k + pad, y1: y1 / k + pad });
  const [from, to] = adviceArrow(a, r, k), at = EDGE[a.edge].at(r);
  const face = zones(m).find(z => z.key === 'face')!;
  const avoid = [...a.marks, face].map(z => rect(z.cx - z.rx, z.cy - z.ry, z.cx + z.rx, z.cy + z.ry))
    .concat(rect(Math.min(from[0], to[0]), Math.min(from[1], to[1]), Math.max(from[0], to[0]), Math.max(from[1], to[1])),
      flat(a.edge) ? rect(r.x, at, r.x + r.w, at) : rect(at, r.y, at, r.y + r.h));
  const frame = rect(r.x, r.y, r.x + r.w, r.y + r.h), anchor = [from[0] / k, from[1] / k];
  const over = (b: typeof frame, x: number, y: number) => Math.max(0, Math.min(b.x1, x + w) - Math.max(b.x0, x)) * Math.max(0, Math.min(b.y1, y + h) - Math.max(b.y0, y));
  let best = { x: 12, y: 12, cost: Infinity };
  for (let x = 12; x <= Math.max(12, W - w - 12); x += 16) for (let y = 12; y <= Math.max(12, H - h - 12); y += 12) {
    const gap = Math.hypot(Math.max(x - anchor[0], 0, anchor[0] - x - w), Math.max(y - anchor[1], 0, anchor[1] - y - h));
    const cost = avoid.reduce((n, b) => n + over(b, x, y), 0) * 1 + over(frame, x, y) * .004 + gap;
    if (cost < best.cost) best = { x, y, cost };
  }
  card.style.transform = `translate(${best.x}px, ${best.y}px)`;
}

function draw() {
  const m = state.model, r = current(), f = goal(), { step } = state, T = target();
  const checked = step === 'checked', shown = step === 'shown', editing = step === 'edit', framing = step === 'frame';
  const points = checked ? advise(m, state.rect, f, T) : [];
  if (state.point >= points.length) state.point = 0;
  const advice = points[state.point];
  document.documentElement.style.setProperty('--ratio', String(m.width / m.height));

  $('choices').hidden = $('bar').hidden = editing;
  document.body.classList.toggle('editing', editing);
  $('editBar').hidden = !editing;
  $('adjust').hidden = editing;
  $('legend').hidden = !(editing || state.zones && !framing && !state.preview);
  drawStage(state.dragging ? null : advice);
  $('stage').style.visibility = state.preview ? 'hidden' : '';
  $('result').toggleAttribute('hidden', !state.preview);
  $('result').setAttribute('viewBox', box(r));
  // A nested svg clips to the crop; the outer one would show picture beyond it when shapes differ.
  $('result').innerHTML = `<svg ${attrs({ x: r.x, y: r.y, width: r.w, height: r.h })} viewBox="${box(r)}"><use href="#pic"/></svg>`;
  placeAdvice(state.preview || state.dragging ? null : advice);
  if (editing) return drawPicked();

  $('scale').innerHTML = FRAMINGS.map(g => `<button data-id="${g.id}" aria-pressed="${g.id === state.id}" ${target(g.id) ? '' : 'disabled title="No room for it in this picture"'}>${figure(g)}<span><b>${g.name}</b><small>${g.shows}</small></span></button>`).join('');
  for (const b of $('shape').children) {
    b.setAttribute('aria-pressed', b.dataset.o === state.orientation);
    b.disabled = !suggestions[state.id + b.dataset.o];
  }

  // What the suggestion itself has to give up in this picture is said, not hidden.
  const bent = T ? check(m, T).filter(c => c.status !== 'ok').map(c => c.text).join(' ') : '';
  const best = checked && points.length > 0 && points.every(a => a.shared);
  const good = checked && !points.length, size = points.find(a => a.size)?.size, n = points.length;
  const praise = check(m, state.rect).filter(c => c.status === 'ok' && c.kind !== 'clean' && (c.kind !== 'subject' || f.detail)
    && (c.kind !== 'hair' || !T || (T.y > m.points.headTop[1]) === (state.rect.y > m.points.headTop[1]))).slice(0, 1).map(c => c.text).join(' ');
  $('name').textContent = framing ? `Make ${f.goal}` : shown ? `One way to make ${f.goal}`
    : good ? 'Well framed' : best ? 'As good as this picture allows' : advice?.kind === 'subject' ? `Not yet ${f.goal}` : size ? `Too ${size} for ${f.goal}`
    : points.every(a => a.status === 'warn') ? 'Good, with room to improve' : n > 1 ? `Nearly there: ${n} things to fix` : 'Nearly there: one thing to fix';
  $('why').textContent = framing ? `${f.task} Drag the frame to move it, its sides and corners to resize it.`
    : shown && bent ? `${f.why} A compromise in this picture: ${bent}` : shown || good ? f.why : praise ? `Already good: ${praise[0].toLowerCase()}${praise.slice(1)}` : 'Move the frame and the advice follows.';

  const next = FRAMINGS[FRAMINGS.findIndex(g => g.id === neighbour(1))];
  $('zonesToggle').hidden = framing || state.preview;
  $('zonesToggle').textContent = state.zones ? 'Hide the zones' : 'Show all zones';
  $('preview').textContent = state.preview ? 'Back to the frame' : 'See the result';
  $('nextPoint').hidden = n < 2 || state.preview;
  $('nextPoint').textContent = `Next tip (${state.point + 1} of ${n})`;
  $('show').hidden = !checked || !T;
  $('show').className = good ? 'line' : 'primary';
  $('check').hidden = !framing;
  $('again').hidden = !shown;
  $('nextGoal').hidden = !good || !next;
  $('nextGoal').textContent = next ? `Next: ${next.name.toLowerCase()}` : '';
}

// A small person with the part this framing keeps in black. The cut follows the framing's own definition.
const CUT_Y: Partial<Record<Place, number>> = { 'the neck': 13.5, 'mid-chest': 19, 'the waist': 25, 'mid-thigh': 32, 'below the feet': 49 };
function figure(f: Framing) {
  const bottom = f.detail ? 29 : CUT_Y[f.cut!]!, top = f.detail ? 22 : f.id === 'close' ? 4 : 1;
  const place = f.id === 'environment', [x, w] = f.detail ? [4, 10] : place ? [1, 38] : f.id === 'close' ? [13, 14] : [9, 22];
  // Where the place counts, the person is small, off-centre and on a horizon.
  const wrap = (s: string) => place ? `<path d="M1 31h38" stroke="currentColor" stroke-width="1" opacity=".5"/><g transform="translate(3 16) scale(.6)">${s}</g>` : s;
  const body = wrap('<circle cx="20" cy="7" r="4.2"/><path d="M14 13.5q6-2.6 12 0l3.4 13.4-2.6.8-2.6-8.4v8.2l-.8 19h-3l-.4-17-.4 17h-3l-.8-19v-8.2l-2.6 8.4-2.6-.8z"/>');
  const clip = `cut-${f.id}`;
  return `<svg class="figure" viewBox="0 0 40 50" aria-hidden="true"><clipPath id="${clip}"><rect x="${x}" y="${top}" width="${w}" height="${bottom - top}"/></clipPath>
    <g opacity=".22">${body}</g><g clip-path="url(#${clip})">${body}</g><rect class="cut" x="${x}" y="${top}" width="${w}" height="${bottom - top}"/></svg>`;
}

// --- the loop ---
const neighbour = (dir: number) => {
  for (let i = FRAMINGS.findIndex(f => f.id === state.id) + dir; FRAMINGS[i]; i += dir) if (target(FRAMINGS[i].id)) return FRAMINGS[i].id;
};
const go = (change: Partial<State>, focus?: string) => {
  Object.assign(state, { preview: false, point: 0 }, change);
  draw();
  if (focus) $(focus).focus({ preventScroll: true });
};
// Choosing another framing keeps browsing the suggestions, or starts a new try.
const pick = (id: string) => go({ id, step: state.step === 'shown' ? 'shown' : 'frame' });

// A neutral starting frame that gives nothing away, or the same place in the other shape.
function startFrame(around?: Rect) {
  const m = state.model, aspect = ASPECTS[state.orientation];
  const h = Math.min(around ? around.h : m.height * .7, m.height, m.width * (around ? 1 : .8) / aspect), w = h * aspect;
  const cx = around ? around.x + around.w / 2 : m.width / 2, cy = around ? around.y + around.h / 2 : m.height / 2;
  state.rect = { x: clamp(cx - w / 2, 0, m.width - w), y: clamp(cy - h / 2, 0, m.height - h), w, h };
}

$('scale').onclick = (e: any) => {
  const id = e.target.closest('button')?.dataset.id;
  if (!id) return;
  pick(id);
  $('scale').querySelector('[aria-pressed=true]').focus();
};
$('shape').onclick = (e: any) => {
  const o = e.target.dataset.o;
  if (!o || o === state.orientation) return;
  state.orientation = o;
  startFrame(state.rect);
  go({ step: state.step === 'shown' ? 'shown' : 'frame' });
};
$('check').onclick = () => go({ step: 'checked' }, 'show');
$('show').onclick = () => go({ step: 'shown' }, 'again');
$('again').onclick = () => go({ step: 'frame', zones: false }, 'check');
$('nextGoal').onclick = () => go({ id: neighbour(1)!, step: 'frame' }, 'check');
$('nextPoint').onclick = () => { state.point++; draw(); };
$('preview').onclick = () => { state.preview = !state.preview; draw(); };
$('zonesToggle').onclick = () => { state.zones = !state.zones; draw(); };
$('adjust').onclick = () => { go({ step: 'edit', picked: null }, 'doneEdit'); };
$('doneEdit').onclick = () => { state.step = 'frame'; recompute(); go({}, 'check'); };

addEventListener('keydown', e => {
  const on = e.target as Element;
  if (e.key === 'Escape' && !$('pictures').hidden) { togglePictures(false); $('change').focus(); }
  const dir = ({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key];
  if (!dir || e.metaKey || e.ctrlKey || e.altKey || state.step === 'edit') return;
  if (on.id === 'frame' || on.matches?.('select, input')) return;  // arrows move the frame there
  const id = neighbour(dir);
  if (id) { e.preventDefault(); pick(id); }
});

// --- how much each element matters ---
const pickedExtra = () => state.model.extras.find(e => e.id === state.picked);

function drawPicked() {
  const key = state.picked as BodyKey, extra = pickedExtra(), body = BODY[key];
  $('picked').hidden = !extra && !body;
  if ($('picked').hidden) return;
  $('pickName').hidden = $('pickRemove').hidden = !extra;
  $('pickLabel').hidden = !!extra;
  $('pickHiddenWrap').hidden = !!extra || ['eyes', 'chin'].includes(key);
  if (extra) { if (document.activeElement !== $('pickName')) $('pickName').value = extra.label; }
  else $('pickLabel').textContent = POINT_NAMES[key];
  $('pickHidden').checked = !!state.model.off?.[key];
  $('pickInterest').value = extra ? extra.interest : levelOf(state.model, key, 'interest');
  $('pickNocut').value = extra ? cutLevel(extra.interest, extra.nocut) : levelOf(state.model, key, 'nocut');
  const locked = $('pickInterest').value === '2';
  $('pickNocut').disabled = locked;
  $('pickNocut').title = locked ? 'High interest is never cut' : '';
}
for (const [id, kind] of [['pickInterest', 'interest'], ['pickNocut', 'nocut']] as const) $(id).onchange = (e: any) => {
  const extra = pickedExtra(), value = +e.target.value as Level;
  if (extra) extra[kind] = value;
  else ((state.model.levels ??= {})[state.picked as BodyKey] ??= {})[kind] = value;
  recompute();
};
$('pickName').oninput = (e: any) => { pickedExtra()!.label = e.target.value.trim() || 'element'; draw(); };
$('pickHidden').onchange = (e: any) => { (state.model.off ??= {})[state.picked as BodyKey] = e.target.checked; recompute(); };
$('pickRemove').onclick = () => {
  state.model.extras = state.model.extras.filter(e => e.id !== state.picked);
  state.picked = null;
  recompute();
};
$('addElement').onclick = () => {
  const m = state.model, u = headUnit(m), id = 'element' + Date.now();
  m.extras.push({ id, label: 'element', box: true, x: clamp(m.points.eyes[0] + 2.5 * u, 0, m.width - .5 * u), y: m.points.eyes[1], rx: .5 * u, ry: .5 * u, interest: 1, nocut: 1 });
  state.picked = id;
  recompute();
  $('pickName').select();
};

// --- moving the frame, its corners and the body points ---
function toPicture(e: MouseEvent) {
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(stage.getScreenCTM()!.inverse());
  return [pt.x, pt.y];
}
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

function moveFrame(x: number, y: number) {
  const r = state.rect, m = state.model;
  state.rect = { ...r, x: clamp(x, 0, m.width - r.w), y: clamp(y, 0, m.height - r.h) };
  draw();
}

stage.addEventListener('pointerdown', e => {
  const on = e.target as SVGElement;
  const { corner, extra, size, gaze } = on.dataset, point = on.dataset.point as BodyKey | undefined;
  if (state.step === 'shown') return;
  if (!corner && !gaze && !point && !extra && !size && on.id !== 'frame') return;
  const m = state.model, r0 = state.rect, [x0, y0] = toPicture(e);
  const p0 = point ? m.points[point] : [0, 0];
  const el = m.extras.find(x => x.id === (extra || size)), el0 = { ...el } as Extra;
  e.preventDefault();
  if (on.id === 'frame') on.focus();
  if (point || el) { (document.activeElement as HTMLElement | null)?.blur(); state.picked = point || el!.id; draw(); }

  const move = (ev: PointerEvent) => {
    const [x, y] = toPicture(ev);
    state.dragging = !point && !el && !gaze;   // the advice steps aside, and is worked out again on release
    if (point) {
      m.points[point] = [clamp(p0[0] + x - x0, 0, m.width), clamp(p0[1] + y - y0, 0, m.height)];
      draw();
    } else if (gaze) {
      const reach = 2.2 * headUnit(m), g = [(x - m.points.eyes[0]) / reach, (y - m.points.eyes[1]) / reach];
      const len = Math.hypot(...g);
      m.gaze = len < .15 ? [0, 0] : [g[0] / Math.max(1, len), g[1] / Math.max(1, len)];  // back on the eyes = into the camera
      $('gaze').value = len < .15 ? 'camera' : 'arrow';
      draw();
    } else if (size && el) {
      el.rx = Math.max(m.width * .005, el0.rx + (x - x0) / (el.box ? 1 : .707));
      el.ry = Math.max(m.width * .005, el0.ry + (y - y0) / (el.box ? 1 : .707));
      draw();
    } else if (extra && el) {
      el.x = clamp(el0.x + x - x0, 0, m.width);
      el.y = clamp(el0.y + y - y0, 0, m.height);
      draw();
    } else if (corner) {
      // The shape is kept: the opposite corner stays put, or the middle of the opposite side.
      const west = corner.includes('w'), east = corner.includes('e'), north = corner.includes('n'), south = corner.includes('s');
      const aspect = r0.w / r0.h, cx = r0.x + r0.w / 2, cy = r0.y + r0.h / 2;
      const roomX = west ? r0.x + r0.w : east ? m.width - r0.x : 2 * Math.min(cx, m.width - cx);
      const roomY = north ? r0.y + r0.h : south ? m.height - r0.y : 2 * Math.min(cy, m.height - cy);
      const maxW = Math.min(roomX, roomY * aspect), dx = x - x0, dy = y - y0;
      const wider = west ? r0.w - dx : east ? r0.w + dx : 0, taller = north ? r0.h - dy : south ? r0.h + dy : 0;
      const w = clamp(Math.max(wider, taller * aspect), Math.min(m.width * .03, maxW), maxW), h = w / aspect;
      state.rect = { x: west ? r0.x + r0.w - w : east ? r0.x : cx - w / 2, y: north ? r0.y + r0.h - h : south ? r0.y : cy - h / 2, w, h };
      draw();
    } else moveFrame(r0.x + x - x0, r0.y + y - y0);
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    state.dragging = false;
    state.point = 0;
    if (point || el || gaze) recompute(); else draw();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
});

stage.addEventListener('keydown', e => {
  if ((e.target as Element).id !== 'frame' || state.step === 'shown') return;
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>;
  const d = ARROWS[e.key], grow = ({ '+': 1.04, '=': 1.04, '-': 1 / 1.04 } as Record<string, number>)[e.key];
  if (e.metaKey || e.ctrlKey || !d && !grow) return;
  e.preventDefault();
  const m = state.model, r = state.rect;
  if (grow) {
    const w = clamp(r.w * grow, m.width * .03, Math.min(m.width, m.height * r.w / r.h)), h = w * r.h / r.w;
    state.rect = { ...r, w, h };
    return moveFrame(r.x + (r.w - w) / 2, r.y + (r.h - h) / 2);
  }
  const step = m.width * (e.shiftKey ? .02 : .004);
  moveFrame(r.x + d[0] * step, r.y + d[1] * step);
});

// --- choosing a picture; edits to its points stay with it until the page is reloaded ---
const GAZES: Record<string, Point> = { right: [.8, 0], left: [-.8, 0], up: [0, -.8], down: [0, .8], camera: [0, 0] };
$('gaze').onchange = (e: any) => { state.model.gaze = [...GAZES[e.target.value]]; recompute(); };

function togglePictures(open: boolean) {
  $('pictures').hidden = !open;
  $('change').setAttribute('aria-expanded', open);
}
function openPicture(key: string, step: State['step'] = 'frame') {
  const m = PICTURES[key];
  Object.assign(state, { picture: key, model: m, step, picked: null, preview: false, zones: false, point: 0 });
  $('pic').innerHTML = `<use href="#img-${key}"/>`;
  $('title').textContent = m.title;
  $('credit').innerHTML = m.credit || '';
  $('gaze').value = Object.keys(GAZES).find(g => GAZES[g].every((v, i) => v === m.gaze[i])) || 'arrow';
  $('pictures').innerHTML = Object.entries(PICTURES).map(([k, p]) => `<button data-picture="${k}" aria-pressed="${k === key}"><svg viewBox="0 0 ${p.width} ${p.height}"
    preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#img-${k}"/></svg>${p.title}</button>`).join('');
  togglePictures(false);
  startFrame();
  recompute();
  startFrame();   // recompute may have changed the shape
  draw();
}
$('change').onclick = () => togglePictures($('pictures').hidden);
$('pictures').onclick = (e: any) => {
  const b = e.target.closest('button');
  if (b) { openPicture(b.dataset.picture); $('change').focus(); }
};
addEventListener('pointerdown', e => { if (!(e.target as Element).closest('.actions')) togglePictures(false); });

$('file').onchange = (e: any) => {
  const file = e.target.files[0];
  e.target.value = '';   // so that the same file can be chosen again
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    const width = img.naturalWidth, height = img.naturalHeight, k = height * .75 / 1080;
    const points = Object.fromEntries(Object.entries(POSE).map(([key, [x, y]]) =>
      [key, [clamp(width / 2 + (x - 910) * k, 0, width), height * .12 + (y - 326) * k]])) as Picture['points'];
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    for (const [a, v] of Object.entries({ id: 'img-own', href: img.src, width, height })) el.setAttribute(a, String(v));
    $('img-own')?.remove();
    $('pic').before(el);
    PICTURES.own = { title: 'My photo', width, height, gaze: [...GAZES.right], points, extras: [] };
    openPicture('own', 'edit');   // points must be placed before framing a new photo
  };
  img.onerror = () => alert('This file could not be read as a picture. Try a JPEG or PNG.');
  img.src = URL.createObjectURL(file);
};

openPicture('promenade');
new ResizeObserver(draw).observe($('wrap'));
