// charts.js — hand-rolled SVG charts. No dependency; renders only from real logs.
// Every chart falls back to an explicit empty state before any data exists.

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  for (const kid of kids.flat()) if (kid != null) n.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  return n;
};
const CSS = getComputedStyle(document.documentElement);
const C = (name) => CSS.getPropertyValue(name).trim() || '#888';

const W = 320, H = 140, PAD_L = 34, PAD_R = 8, PAD_T = 10, PAD_B = 20;

function frame() {
  const s = svgEl('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img' });
  return s;
}
function scale(vals, min, max, y0, y1) { // map value -> pixel
  if (max === min) return () => (y0 + y1) / 2;
  return (v) => y1 + (y0 - y1) * ((v - min) / (max - min));
}

function lineChart({ points, color, yFmt = (v) => `${Math.round(v)}`, area = false }) {
  const s = frame();
  const xs = points.map((_, i) => PAD_L + (W - PAD_L - PAD_R) * (points.length === 1 ? 0.5 : i / (points.length - 1)));
  const ys = points.map((p) => p.y);
  const min = Math.min(...ys), max = Math.max(...ys);
  const pad = (max - min) * 0.15 || 1;
  const sy = scale(ys, min - pad, max + pad, PAD_T, H - PAD_B);
  // gridlines
  for (let g = 0; g <= 2; g++) {
    const yy = PAD_T + (H - PAD_B - PAD_T) * (g / 2);
    const val = (max + pad) - ((max - min) + 2 * pad) * (g / 2);
    s.appendChild(svgEl('line', { x1: PAD_L, x2: W - PAD_R, y1: yy, y2: yy, stroke: C('--line'), 'stroke-width': 0.5 }));
    s.appendChild(svgEl('text', { x: 2, y: yy + 3 }, yFmt(val)));
  }
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  if (area) {
    const areaD = `${d} L${xs[xs.length - 1]},${H - PAD_B} L${xs[0]},${H - PAD_B} Z`;
    s.appendChild(svgEl('path', { d: areaD, fill: color, opacity: 0.12 }));
  }
  s.appendChild(svgEl('path', { d, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  points.forEach((p, i) => s.appendChild(svgEl('circle', { cx: xs[i], cy: sy(p.y), r: 2.4, fill: color })));
  // x labels (first & last)
  if (points[0]?.label) s.appendChild(svgEl('text', { x: PAD_L, y: H - 6 }, points[0].label));
  if (points.length > 1 && points[points.length - 1]?.label) s.appendChild(svgEl('text', { x: W - PAD_R, y: H - 6, 'text-anchor': 'end' }, points[points.length - 1].label));
  return s;
}

function barChart({ bars, color, yFmt = (v) => `${Math.round(v)}` }) {
  const s = frame();
  const max = Math.max(...bars.map((b) => b.y), 1);
  const bw = (W - PAD_L - PAD_R) / bars.length;
  const sy = scale([0, max], 0, max, PAD_T, H - PAD_B);
  for (let g = 0; g <= 2; g++) {
    const yy = PAD_T + (H - PAD_B - PAD_T) * (g / 2);
    s.appendChild(svgEl('line', { x1: PAD_L, x2: W - PAD_R, y1: yy, y2: yy, stroke: C('--line'), 'stroke-width': 0.5 }));
    s.appendChild(svgEl('text', { x: 2, y: yy + 3 }, yFmt(max - max * (g / 2))));
  }
  bars.forEach((b, i) => {
    const x = PAD_L + i * bw + bw * 0.15;
    const y = sy(b.y);
    s.appendChild(svgEl('rect', { x, y, width: bw * 0.7, height: (H - PAD_B) - y, fill: color, rx: 1.5, opacity: b.dim ? 0.4 : 1 }));
    if (b.label) s.appendChild(svgEl('text', { x: x + bw * 0.35, y: H - 6, 'text-anchor': 'middle' }, b.label));
  });
  return s;
}

function emptyState(msg) {
  const d = document.createElement('div');
  d.className = 'empty';
  d.innerHTML = `<span class="ico">📈</span>${msg}`;
  return d;
}
function chartCard(title, subtitle, node, legend) {
  const c = document.createElement('div');
  c.className = 'card';
  c.innerHTML = `<div class="card-h"><h3>${title}</h3>${subtitle ? `<span class="mono small muted" style="margin-left:auto">${subtitle}</span>` : ''}</div>`;
  const wrap = document.createElement('div'); wrap.className = 'chart-wrap'; wrap.appendChild(node); c.appendChild(wrap);
  if (legend) { const l = document.createElement('div'); l.className = 'legend'; l.innerHTML = legend; c.appendChild(l); }
  return c;
}

export async function renderCharts(root, ctx) {
  const { db, getFullHistory, EXERCISES, estimate1RM, weeklyTrend, trainingStreak, FUEL_TARGETS } = ctx;
  const history = (await getFullHistory()).filter((h) => h.session.status === 'completed');
  const bw = (await db.all('bodyweight')).sort((a, b) => a.date.localeCompare(b.date));
  const nut = (await db.all('nutrition')).sort((a, b) => a.date.localeCompare(b.date));

  if (!history.length && !bw.length && !nut.length) {
    root.appendChild(emptyState('No data yet. Log a session or a weigh-in and your charts populate here.'));
    return;
  }

  // top stats
  const streak = trainingStreak(history.map((h) => h.session));
  const totalVol = history.reduce((a, h) => a + h.sets.filter((s) => s.completed).reduce((x, s) => x + (s.reps || 0) * (s.weight || 0), 0), 0);
  const statRow = document.createElement('div'); statRow.className = 'statgrid card';
  statRow.append(ctx.stat(String(history.length), 'sessions'), ctx.stat(String(streak), 'week streak'),
    ctx.stat(new Intl.NumberFormat().format(Math.round(totalVol)), 'total vol (lb)'));
  root.appendChild(statRow);

  // --- Strength per lift (working weight + est 1RM) ---
  const lifts = new Map();
  for (const h of history) {
    for (const s of h.sets) {
      if (!s.completed || !s.weight) continue;
      if (!lifts.has(s.exerciseId)) lifts.set(s.exerciseId, new Map());
      const perDate = lifts.get(s.exerciseId);
      const prev = perDate.get(h.session.date) || { w: 0, e: 0 };
      const est = estimate1RM(s.weight, s.reps || 1);
      perDate.set(h.session.date, { w: Math.max(prev.w, s.weight), e: Math.max(prev.e, est) });
    }
  }
  const liftSel = document.createElement('select');
  const liftIds = [...lifts.keys()].filter((id) => lifts.get(id).size >= 1);
  if (liftIds.length) {
    liftIds.forEach((id) => { const o = document.createElement('option'); o.value = id; o.textContent = EXERCISES[id]?.name || id; liftSel.appendChild(o); });
    const strengthCard = chartCard('Strength trend', '', document.createElement('div'),
      `<span><i style="background:${C('--amber')}"></i>working wt</span><span><i style="background:${C('--teal')}"></i>est 1RM</span>`);
    const chartHost = strengthCard.querySelector('.chart-wrap');
    const drawLift = (id) => {
      chartHost.innerHTML = '';
      const perDate = [...lifts.get(id).entries()].sort((a, b) => a[0].localeCompare(b[0]));
      if (perDate.length < 1) { chartHost.appendChild(emptyState('Log this lift to see its trend.')); return; }
      const wPts = perDate.map(([d, v]) => ({ y: v.w, label: d.slice(5) }));
      const ePts = perDate.map(([d, v]) => ({ y: v.e }));
      // overlay: draw est1RM faint behind working weight
      const combined = frameOverlay(wPts, ePts);
      chartHost.appendChild(combined);
    };
    liftSel.addEventListener('change', () => drawLift(liftSel.value));
    strengthCard.querySelector('.card-h').appendChild(liftSel);
    liftSel.style.cssText = 'width:auto;margin-left:auto;font-size:12px;padding:4px 8px';
    root.appendChild(strengthCard);
    drawLift(liftIds[0]);
  }

  // --- Weekly volume ---
  const byWeek = new Map();
  for (const h of history) {
    const wk = weekLabel(h.session.date);
    const v = h.sets.filter((s) => s.completed).reduce((x, s) => x + (s.reps || 0) * (s.weight || 0), 0);
    byWeek.set(wk, (byWeek.get(wk) || 0) + v);
  }
  const weekBars = [...byWeek.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([wk, v]) => ({ y: v, label: wk.slice(5) }));
  root.appendChild(weekBars.length
    ? chartCard('Weekly volume', 'lb', barChart({ bars: weekBars, color: C('--amber') }))
    : chartCard('Weekly volume', '', emptyState('No completed sets yet.')));

  // --- Bodyweight trend ---
  if (bw.length >= 1) {
    const pts = bw.map((r) => ({ y: r.weight, label: r.date.slice(5) }));
    const trend = weeklyTrend(bw, { low: FUEL_TARGETS.weeklyTrendLow, high: FUEL_TARGETS.weeklyTrendHigh });
    root.appendChild(chartCard('Bodyweight', trend.slopePerWeek != null ? `${trend.slopePerWeek >= 0 ? '+' : ''}${trend.slopePerWeek.toFixed(2)} lb/wk` : '',
      bw.length >= 2 ? lineChart({ points: pts, color: C('--teal'), yFmt: (v) => v.toFixed(0), area: true }) : emptyState('One weigh-in logged — add another to draw the trend.')));
  } else {
    root.appendChild(chartCard('Bodyweight', '', emptyState('No weigh-ins yet. Log one on the Fuel screen.')));
  }

  // --- Protein adherence ---
  const protDays = nut.filter((n) => typeof n.protein_g === 'number');
  if (protDays.length) {
    const bars = protDays.slice(-14).map((n) => ({ y: n.protein_g, label: n.date.slice(5), dim: n.protein_g < FUEL_TARGETS.proteinG }));
    root.appendChild(chartCard('Protein adherence', `target ${FUEL_TARGETS.proteinG}g`, barChart({ bars, color: C('--blue') }),
      `<span><i style="background:${C('--blue')}"></i>≥ target</span><span><i style="background:${C('--blue')};opacity:.4"></i>under</span>`));
  } else {
    root.appendChild(chartCard('Protein adherence', '', emptyState('No protein logged yet.')));
  }
}

// draw two overlaid lines sharing one y-scale (working weight solid, est1RM faint)
function frameOverlay(wPts, ePts) {
  const all = [...wPts.map((p) => p.y), ...ePts.map((p) => p.y)];
  const min = Math.min(...all), max = Math.max(...all), pad = (max - min) * 0.15 || 1;
  const s = svgEl('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img' });
  const xs = wPts.map((_, i) => PAD_L + (W - PAD_L - PAD_R) * (wPts.length === 1 ? 0.5 : i / (wPts.length - 1)));
  const sy = scale(all, min - pad, max + pad, PAD_T, H - PAD_B);
  for (let g = 0; g <= 2; g++) {
    const yy = PAD_T + (H - PAD_B - PAD_T) * (g / 2);
    const val = (max + pad) - ((max - min) + 2 * pad) * (g / 2);
    s.appendChild(svgEl('line', { x1: PAD_L, x2: W - PAD_R, y1: yy, y2: yy, stroke: C('--line'), 'stroke-width': 0.5 }));
    s.appendChild(svgEl('text', { x: 2, y: yy + 3 }, `${Math.round(val)}`));
  }
  const path = (pts, color, wdt, op) => {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
    s.appendChild(svgEl('path', { d, fill: 'none', stroke: color, 'stroke-width': wdt, opacity: op, 'stroke-linejoin': 'round' }));
    pts.forEach((p, i) => s.appendChild(svgEl('circle', { cx: xs[i], cy: sy(p.y), r: 2.2, fill: color, opacity: op })));
  };
  path(ePts, C('--teal'), 1.6, 0.55);
  path(wPts, C('--amber'), 2, 1);
  if (wPts[0]?.label) s.appendChild(svgEl('text', { x: PAD_L, y: H - 6 }, wPts[0].label));
  if (wPts.length > 1) s.appendChild(svgEl('text', { x: W - PAD_R, y: H - 6, 'text-anchor': 'end' }, wPts[wPts.length - 1].label));
  return s;
}

function weekLabel(dateISO) {
  const t = Date.parse(dateISO);
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7; // Mon=0
  const monday = new Date(t - day * 86400000);
  return monday.toISOString().slice(0, 10);
}
