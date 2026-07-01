// app.js — UI, router, and screen rendering. Renders only from real seed (program.js)
// and genuinely logged rows (data.js). No fabricated history anywhere.

import {
  EXERCISES, PROGRAM_DAYS, PHASE, WEEK_LAYOUT, WARMUP, WARMUP_NOTE, SHOULDER_RULES,
  FLAGS, SUBSTITUTIONS, FUEL_TARGETS, NON_CLINICAL, APP_NAME, prescription,
} from './program.js';
import {
  db, newId, getSettings, setSetting, weeksInPhase, getSessionsSorted, getSetLogsFor,
  getPainLogsFor, getSwapsFor, getFullHistory, lastPerformance, resetAllData,
} from './data.js';
import {
  suggestProgression, deloadCheck, weeklyTrend, bloodworkFlag,
  epley, brzycki, estimate1RM, platesPerSide, fmtWeight, trainingStreak,
} from './engine.js';
import { renderCharts } from './charts.js';
import { toCSV, toObsidian, download } from './exporters.js';

// ---------- tiny DOM helpers ----------
export const $ = (sel, root = document) => root.querySelector(sel);
export const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    n.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  }
  return n;
};
export function toast(msg) {
  let t = $('#toast');
  if (!t) { t = el('div', { id: 'toast' }); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}
const todayISO = () => new Date().toISOString().slice(0, 10);
const flagChip = (flag) => {
  const f = FLAGS[flag];
  return el('span', { class: `chip ${f.token}` }, f.label);
};

function modal(title, bodyNode, actions = []) {
  const back = el('div', { class: 'modal-back', onclick: (e) => { if (e.target === back) close(); } });
  const close = () => back.remove();
  const foot = el('div', { class: 'row', style: 'margin-top:14px' },
    ...actions.map((a) => el('button', { class: `btn ${a.class || ''}`, onclick: () => a.onClick(close) }, a.label)),
    el('button', { class: 'btn ghost', onclick: close }, 'Close'));
  back.appendChild(el('div', { class: 'modal' }, el('h3', { class: 'uppercase', style: 'margin-bottom:12px' }, title), bodyNode, foot));
  document.body.appendChild(back);
  return close;
}

// ---------- router ----------
const ROUTES = ['today', 'program', 'progress', 'fuel', 'tools'];
async function router() {
  const raw = (location.hash || '#/today').replace(/^#\//, '');
  const [route, ...rest] = raw.split('/');
  const root = $('#view');
  root.innerHTML = '';
  window.scrollTo(0, 0);
  try {
    if (route === 'session') await renderSession(root, rest[0]);
    else if (route === 'history') await renderHistory(root);
    else if (route === 'today') await renderToday(root);
    else if (route === 'program') await renderProgram(root, rest[0]);
    else if (route === 'progress') await renderProgress(root);
    else if (route === 'fuel') await renderFuel(root);
    else if (route === 'tools') await renderTools(root);
    else location.hash = '#/today';
  } catch (err) {
    console.error(err);
    root.appendChild(el('div', { class: 'card' }, el('p', {}, 'Something went wrong rendering this screen.'), el('pre', { class: 'small muted' }, String(err && err.message || err))));
  }
  syncNav(ROUTES.includes(route) ? route : (route === 'history' ? 'progress' : ''));
}
function syncNav(active) {
  document.querySelectorAll('.nav button').forEach((b) => {
    if (b.dataset.route === active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}

// ---------- TODAY ----------
async function renderToday(root) {
  const [settings, sessions, weeks] = await Promise.all([getSettings(), getSessionsSorted(), weeksInPhase()]);
  const active = sessions.find((s) => s.status === 'active');
  const done = sessions.filter((s) => s.status === 'completed');
  const suggestedDay = WEEK_LAYOUT[new Date().getDay()] || 'A';
  const streak = trainingStreak(done);
  const bw = (await db.all('bodyweight')).sort((a, b) => a.date.localeCompare(b.date));
  const trend = weeklyTrend(bw, { low: FUEL_TARGETS.weeklyTrendLow, high: FUEL_TARGETS.weeklyTrendHigh });

  root.appendChild(el('div', {},
    el('div', { class: 'card' },
      el('div', { class: 'card-h' }, el('h3', {}, PHASE.name.split('—')[1].trim()),
        el('span', { class: 'phase-tag mono small muted', style: 'margin-left:auto' }, `WK ${weeks} · ${PHASE.frequency}`)),
      el('p', { class: 'muted small', style: 'margin:0' }, `Goal — ${PHASE.goal}. Weekly layout Mon/Wed/Fri = A/B/C.`),
    ),
    installBannerIfAny(),
    el('div', { class: 'statgrid card' },
      stat(String(done.length), 'sessions'),
      stat(`${streak}`, 'week streak'),
      stat(bw.length ? fmtWeight(bw[bw.length - 1].weight) : '—', `bodyweight (${settings.units})`),
      stat(trend.slopePerWeek == null ? '—' : `+${trend.slopePerWeek.toFixed(2)}`, 'lb/wk trend'),
    ),
  ));

  if (active) {
    const day = PROGRAM_DAYS.find((d) => d.day === active.programDay);
    root.appendChild(el('div', { class: 'card', style: 'border-color:var(--amber)' },
      el('div', { class: 'card-h' }, el('h3', { style: 'color:var(--amber)' }, 'Session in progress'),
        el('span', { class: 'pill active', style: 'margin-left:auto' }, `DAY ${active.programDay}`)),
      el('p', { class: 'muted small' }, day ? day.focus : ''),
      el('button', { class: 'btn primary block', onclick: () => location.hash = `#/session/${active.id}` }, 'Resume session')));
  } else {
    root.appendChild(el('div', { class: 'section-label' }, "Today's session"));
    root.appendChild(dayStartCard(suggestedDay, true));
    root.appendChild(el('div', { class: 'row', style: 'margin-bottom:12px' },
      ...PROGRAM_DAYS.filter((d) => d.day !== suggestedDay).map((d) =>
        el('button', { class: 'btn sm ghost', style: 'flex:1', onclick: () => startSession(d.day) }, `Start ${d.day}`))));
  }

  // deload nudge
  const recent = [];
  for (const s of done.slice(0, 3)) recent.unshift(await sessionRegressionFlags(s));
  const deload = deloadCheck({ weeksIn: weeks, recent });
  if (deload.deload) {
    root.appendChild(el('div', { class: 'callout', style: 'border-color:var(--blue);background:var(--blue-dim)' },
      el('h4', { style: 'color:var(--blue)' }, 'Deload suggested'), el('p', { class: 'small', style: 'margin:0' }, deload.reason)));
  }

  root.appendChild(el('div', { class: 'section-label' }, 'Shoulder rules'));
  root.appendChild(shoulderCallouts());
  root.appendChild(el('p', { class: 'medical-note' }, NON_CLINICAL));
}

function dayStartCard(dayLabel, primary) {
  const day = PROGRAM_DAYS.find((d) => d.day === dayLabel);
  return el('div', { class: 'card' },
    el('div', { class: 'card-h' },
      el('h3', {}, `Day ${day.day}`), el('span', { class: 'muted small', style: 'margin-left:auto' }, day.focus)),
    el('div', { style: 'display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px' },
      ...day.exercises.map((id) => el('span', { class: 'tiny muted' }, EXERCISES[id].name + ' · '))),
    el('button', { class: `btn ${primary ? 'primary' : ''} block`, onclick: () => startSession(day.day) }, `Start Day ${day.day}`));
}

async function sessionRegressionFlags(sess) {
  const sets = await getSetLogsFor(sess.id);
  const pains = await getPainLogsFor(sess.id);
  const painElevated = pains.some((p) => p.sharp || (p.score || 0) >= 3);
  // crude rep-drop: any exercise where max reps < its target low
  let repDrop = false;
  for (const s of sets) { const ex = EXERCISES[s.exerciseId]; if (ex && s.completed && s.reps < ex.repLow) repDrop = true; }
  return { repDrop, painElevated };
}

function stat(v, k) { return el('div', { class: 'stat' }, el('span', { class: 'v' }, v), el('span', { class: 'k' }, k)); }

function shoulderCallouts() {
  return el('div', {},
    el('div', { class: 'callout green' }, el('h4', {}, 'Green light'),
      el('ul', {}, ...SHOULDER_RULES.green.map((t) => el('li', {}, t)))),
    el('div', { class: 'callout avoid' }, el('h4', {}, 'Avoid for now'),
      el('ul', {}, ...SHOULDER_RULES.avoid.map((t) => el('li', {}, t)))));
}

// ---------- PROGRAM ----------
async function renderProgram(root, dayParam) {
  const activeDay = ['A', 'B', 'C'].includes(dayParam) ? dayParam : 'A';
  root.appendChild(el('h2', { class: 'uppercase', style: 'margin-bottom:10px' }, 'Program'));
  root.appendChild(el('div', { class: 'row', style: 'margin-bottom:12px' },
    ...PROGRAM_DAYS.map((d) => el('button', {
      class: `btn ${d.day === activeDay ? 'primary' : 'ghost'}`,
      onclick: () => location.hash = `#/program/${d.day}`,
    }, `Day ${d.day}`))));

  const day = PROGRAM_DAYS.find((d) => d.day === activeDay);
  root.appendChild(el('p', { class: 'muted small', style: 'margin-top:0' }, day.focus));

  root.appendChild(warmupCard(false));

  for (const id of day.exercises) {
    const ex = EXERCISES[id];
    root.appendChild(el('div', { class: 'ex' },
      el('div', { class: 'ex-head' },
        el('span', { class: 'name' }, ex.name), flagChip(ex.flag), el('span', { class: 'presc' }, prescription(ex))),
      el('div', { class: 'ex-body' },
        el('p', { class: 'cue' }, ex.cue),
        subsLine(id))));
  }
  root.appendChild(el('button', { class: 'btn primary block', style: 'margin-top:8px', onclick: () => startSession(day.day) }, `Start Day ${day.day}`));
  root.appendChild(el('p', { class: 'medical-note' }, NON_CLINICAL));
}

function subsLine(exId) {
  const sub = SUBSTITUTIONS[exId];
  if (!sub) return null;
  const parts = [];
  if (sub.swap) parts.push(`Swap → ${sub.swap.join(' / ')}`);
  if (sub.regression) parts.push(`Regression → ${sub.regression.join(' / ')}`);
  if (sub.skip) parts.push(`Skip → ${sub.skip}`);
  return el('p', { class: 'tiny muted', style: 'margin:0' }, parts.join('  ·  '));
}

function warmupCard(interactive) {
  const items = WARMUP.map((t, i) => {
    const cb = el('input', { type: 'checkbox', id: `wu${i}` });
    const row = el('div', { class: 'check' }, cb, el('label', { for: `wu${i}` }, t));
    if (interactive) cb.addEventListener('change', () => row.classList.toggle('on', cb.checked));
    return row;
  });
  return el('div', { class: 'card' },
    el('div', { class: 'card-h' }, el('h3', {}, 'Warm-up & cuff prep'),
      el('span', { class: 'chip blue', style: 'margin-left:auto' }, 'EVERY SESSION')),
    ...items,
    el('p', { class: 'tiny', style: 'color:var(--blue);margin:8px 0 0' }, '⚑ ' + WARMUP_NOTE));
}

// ---------- SESSION ----------
async function startSession(dayLabel) {
  const existingActive = (await getSessionsSorted()).find((s) => s.status === 'active');
  if (existingActive) {
    if (existingActive.programDay === dayLabel) return (location.hash = `#/session/${existingActive.id}`);
    if (!confirm(`A Day ${existingActive.programDay} session is already in progress. Discard it and start Day ${dayLabel}?`)) {
      return (location.hash = `#/session/${existingActive.id}`);
    }
    await db.delete('sessions', existingActive.id);
  }
  // seed a phaseStartDate on first ever session so weeksIn works
  const settings = await getSettings();
  if (!settings.phaseStartDate) await setSetting('phaseStartDate', todayISO());

  const id = newId('sess');
  await db.put('sessions', {
    id, date: todayISO(), programDay: dayLabel, status: 'active',
    startedAt: Date.now(), completedAt: null, duration: null, notes: '',
  });
  location.hash = `#/session/${id}`;
}

async function renderSession(root, sessionId) {
  const sess = await db.get('sessions', sessionId);
  if (!sess) { root.appendChild(el('div', { class: 'empty' }, 'Session not found.')); return; }
  const day = PROGRAM_DAYS.find((d) => d.day === sess.programDay);
  const weeks = await weeksInPhase();
  const [existingSets, existingPains, existingSwaps] = await Promise.all([
    getSetLogsFor(sessionId), getPainLogsFor(sessionId), getSwapsFor(sessionId)]);

  root.appendChild(el('div', { class: 'card-h', style: 'margin-bottom:6px' },
    el('h2', { class: 'uppercase' }, `Day ${sess.programDay}`),
    el('span', { class: `pill ${sess.status === 'completed' ? 'done' : 'active'}`, style: 'margin-left:auto' }, sess.status.toUpperCase())));
  root.appendChild(el('p', { class: 'muted small', style: 'margin-top:0' }, `${day.focus} · ${sess.date}`));

  if (sess.status !== 'completed') root.appendChild(warmupCard(true));
  root.appendChild(restTimer());

  for (const exId of day.exercises) {
    root.appendChild(await exerciseCard(sess, EXERCISES[exId], weeks, existingSets, existingPains, existingSwaps));
  }

  if (sess.status !== 'completed') {
    root.appendChild(el('button', { class: 'btn teal block', style: 'margin-top:12px', onclick: () => finishSession(sess) }, 'Finish session'));
    root.appendChild(el('button', { class: 'btn ghost danger block', style: 'margin-top:8px', onclick: async () => {
      if (confirm('Discard this in-progress session? Logged sets will be removed.')) { await discardSession(sess.id); location.hash = '#/today'; }
    } }, 'Discard session'));
  } else {
    root.appendChild(el('div', { class: 'row', style: 'margin-top:12px' },
      el('button', { class: 'btn block', onclick: () => location.hash = '#/history' }, 'History'),
      el('button', { class: 'btn block', onclick: () => exportOneSession(sess.id) }, 'Export .md')));
  }
  root.appendChild(el('p', { class: 'medical-note' }, NON_CLINICAL));
}

async function exerciseCard(sess, ex, weeks, allSets, allPains, allSwaps) {
  const readOnly = sess.status === 'completed';
  const setCount = ex.sets; // required working sets (lower bound of any range)
  const mySets = allSets.filter((s) => s.exerciseId === ex.id).sort((a, b) => a.setIndex - b.setIndex);
  const myPain = allPains.filter((p) => p.exerciseId === ex.id).slice(-1)[0] || null;
  const mySwap = allSwaps.filter((s) => s.exerciseId === ex.id).slice(-1)[0] || null;

  // progression suggestion from last completed session
  const last = await lastPerformance(ex.id, sess.id);
  const suggestion = suggestProgression(ex, last, { weeksIn: weeks });

  const body = el('div', { class: 'ex-body' });
  body.appendChild(el('p', { class: 'cue' }, ex.cue));

  // suggestion banner
  body.appendChild(el('div', { class: `suggest ${suggestion.action}` }, suggestion.message));

  // swap notice if one was logged this session
  if (mySwap) {
    body.appendChild(el('div', { class: 'suggest regress' }, `Swapped → ${mySwap.alt} (${mySwap.kind})`));
  }

  // set table
  const unitLabel = ex.unit === 'seconds' ? 'SECS' : 'REPS';
  body.appendChild(el('div', { class: 'set-head' },
    el('span', {}, 'SET'), el('span', {}, unitLabel), el('span', {}, 'WEIGHT'), el('span', {}, 'RPE'), el('span', {}, '✓')));

  const suggestedWeight = suggestWeightFor(ex, last, suggestion);
  for (let i = 0; i < setCount; i++) {
    const existing = mySets[i];
    body.appendChild(setRow(sess, ex, i, existing, readOnly, suggestedWeight, suggestion.targetReps));
  }

  // pain + substitution controls
  if (!readOnly) {
    body.appendChild(el('button', { class: 'btn sm ghost', style: 'margin-top:8px', onclick: () => openPainModal(sess, ex) },
      myPain ? `Pain: ${myPain.score}/10${myPain.sharp ? ' · sharp' : ''} — edit` : 'Log pain / discomfort'));
    if (SUBSTITUTIONS[ex.id]) {
      body.appendChild(el('button', { class: 'btn sm ghost', style: 'margin-top:8px', onclick: () => openSwapModal(sess, ex) }, 'Swap / regress'));
    }
  } else if (myPain) {
    body.appendChild(el('p', { class: 'tiny', style: 'color:var(--red);margin-top:8px' }, `Pain logged: ${myPain.score}/10${myPain.sharp ? ' · sharp' : ''}${myPain.note ? ' — ' + myPain.note : ''}`));
  }

  const card = el('div', { class: 'ex' },
    el('div', { class: 'ex-head', onclick: (e) => { if (e.target.tagName !== 'INPUT') card.classList.toggle('open'); card.querySelector('.ex-body').style.display = card.classList.contains('open') ? 'block' : 'none'; } },
      el('span', { class: 'name' }, ex.name), flagChip(ex.flag), el('span', { class: 'presc' }, prescription(ex))),
    body);
  // open by default in an active session
  if (readOnly) { body.style.display = 'none'; } else { card.classList.add('open'); }
  if (myPain && (myPain.sharp || myPain.score >= 3)) card.style.borderColor = 'var(--red)';
  return card;
}

function suggestWeightFor(ex, last, suggestion) {
  if (!last || last.weight == null) return null;
  if (suggestion.action === 'progress') return last.weight + suggestion.deltaLb;
  return last.weight;
}

function setRow(sess, ex, i, existing, readOnly, suggestedWeight, targetReps) {
  const reps = el('input', { type: 'number', inputmode: 'numeric', min: '0', placeholder: targetReps != null ? String(targetReps) : '', value: existing?.reps ?? '' });
  const weight = el('input', { type: 'number', inputmode: 'decimal', min: '0', step: '0.5', placeholder: suggestedWeight != null ? fmtWeight(suggestedWeight) : (ex.increment === 0 ? '—' : ''), value: existing?.weight ?? '' });
  const rpe = el('input', { type: 'number', inputmode: 'decimal', min: '1', max: '10', step: '0.5', placeholder: 'rpe', value: existing?.rpe ?? '' });
  const doneCb = el('input', { type: 'checkbox', 'aria-label': `Set ${i + 1} complete`, checked: existing?.completed || false });
  const row = el('div', { class: 'setrow' + (existing?.completed ? ' completed' : '') },
    el('span', { class: 'idx' }, String(i + 1)), reps, weight, rpe, el('span', { class: 'done' }, doneCb));

  if (readOnly) { [reps, weight, rpe, doneCb].forEach((n) => n.disabled = true); return row; }

  const save = async (completedOverride) => {
    const rec = {
      id: existing?.id || `${sess.id}:${ex.id}:${i}`,
      sessionId: sess.id, exerciseId: ex.id, setIndex: i,
      reps: reps.value === '' ? null : Number(reps.value),
      weight: weight.value === '' ? null : Number(weight.value),
      rpe: rpe.value === '' ? null : Number(rpe.value),
      completed: completedOverride != null ? completedOverride : doneCb.checked,
    };
    existing = rec;
    await db.put('setLogs', rec);
  };
  [reps, weight, rpe].forEach((n) => n.addEventListener('change', () => save()));
  doneCb.addEventListener('change', () => { row.classList.toggle('completed', doneCb.checked); save(doneCb.checked); });
  return row;
}

function restTimer() {
  let remaining = 0, handle = null;
  const disp = el('span', { class: 't mono' }, '0:00');
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const tick = () => { remaining--; disp.textContent = fmt(Math.max(0, remaining)); if (remaining <= 0) { clearInterval(handle); handle = null; try { navigator.vibrate?.(200); } catch {} } };
  const set = (s) => { remaining = s; disp.textContent = fmt(s); clearInterval(handle); handle = setInterval(tick, 1000); };
  const card = el('div', { class: 'card sub' },
    el('div', { class: 'timer' },
      el('span', { class: 'section-label', style: 'margin:0' }, 'Rest'),
      disp,
      el('button', { class: 'btn sm', onclick: () => set(60) }, "1:00"),
      el('button', { class: 'btn sm', onclick: () => set(90) }, "1:30"),
      el('button', { class: 'btn sm', onclick: () => set(120) }, "2:00"),
      el('button', { class: 'btn sm ghost', onclick: () => { clearInterval(handle); handle = null; remaining = 0; disp.textContent = '0:00'; } }, 'Stop')));
  return card;
}

// pain modal (Phase 4)
function openPainModal(sess, ex) {
  const score = el('input', { type: 'range', min: '0', max: '10', step: '1', value: '0', style: 'width:100%' });
  const val = el('span', { class: 'mono', style: 'font-size:20px' }, '0');
  score.addEventListener('input', () => { val.textContent = score.value; });
  const sharp = el('input', { type: 'checkbox' });
  const note = el('input', { type: 'text', placeholder: 'optional note (where / when it pinched)' });
  const body = el('div', {},
    el('p', { class: 'small muted' }, `Log discomfort on ${ex.name}. Pain isn't progress — this steers the regression, it doesn't diagnose.`),
    el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Pain score (0–10)'),
      el('div', { class: 'row', style: 'align-items:center' }, score, val)),
    el('label', { class: 'check' }, sharp, el('label', {}, 'Sharp / catching pain (not a normal ache)')),
    el('label', { class: 'field', style: 'margin-top:10px' }, el('span', { class: 'lbl' }, 'Note'), note));
  modal(`Pain — ${ex.name}`, body, [{
    label: 'Save', class: 'primary', onClick: async (close) => {
      const s = Number(score.value);
      await db.put('painLogs', { id: `${sess.id}:${ex.id}`, sessionId: sess.id, exerciseId: ex.id, score: s, sharp: sharp.checked, note: note.value, date: sess.date });
      close();
      if (s >= 3 || sharp.checked) {
        toast('Pain flagged — engine will not push load here.');
        if (SUBSTITUTIONS[ex.id]) openSwapModal(sess, ex, true);
      } else { toast('Logged.'); }
      router();
    },
  }]);
}

// swap / regression modal (Phase 4)
function openSwapModal(sess, ex, fromPain = false) {
  const sub = SUBSTITUTIONS[ex.id];
  const options = [];
  (sub.swap || []).forEach((s) => options.push({ kind: 'swap', alt: s }));
  (sub.regression || []).forEach((s) => options.push({ kind: 'regression', alt: s }));
  if (sub.skip) options.push({ kind: 'skip', alt: sub.skip });
  const body = el('div', {},
    fromPain ? el('div', { class: 'suggest regress' }, `Pain flagged on ${ex.name}. Pick the mapped swap — log it so history shows what you actually did.`) : null,
    el('p', { class: 'small muted' }, 'Mapped substitutions for this movement:'),
    ...options.map((o) => el('button', { class: 'btn block', style: 'margin-bottom:8px;justify-content:flex-start', onclick: async () => {
      await db.put('swaps', { id: `${sess.id}:${ex.id}`, sessionId: sess.id, exerciseId: ex.id, kind: o.kind, alt: o.alt, date: sess.date });
      toast(`Swap logged → ${o.alt}`);
      document.querySelector('.modal-back')?.remove();
      router();
    } }, el('span', {}, el('span', { class: 'chip amber', style: 'margin-right:8px' }, o.kind.toUpperCase()), o.alt))));
  modal(`Swap — ${ex.name}`, body, []);
}

async function finishSession(sess) {
  const sets = await getSetLogsFor(sess.id);
  if (!sets.some((s) => s.completed)) { if (!confirm('No sets marked complete. Finish anyway?')) return; }
  const duration = sess.startedAt ? Math.round((Date.now() - sess.startedAt) / 60000) : null;
  await db.put('sessions', { ...sess, status: 'completed', completedAt: Date.now(), duration });
  toast('Session complete.');
  location.hash = '#/history';
}
async function discardSession(id) {
  for (const store of ['setLogs', 'painLogs', 'swaps']) {
    const rows = await db.byIndex(store, 'sessionId', id);
    for (const r of rows) await db.delete(store, r.id);
  }
  await db.delete('sessions', id);
}

// ---------- HISTORY ----------
async function renderHistory(root) {
  root.appendChild(el('div', { class: 'card-h' }, el('h2', { class: 'uppercase' }, 'History'),
    el('button', { class: 'btn sm ghost', style: 'margin-left:auto', onclick: () => location.hash = '#/progress' }, 'Charts →')));
  const history = await getFullHistory();
  const completed = history.filter((h) => h.session.status === 'completed');
  if (!completed.length) {
    root.appendChild(el('div', { class: 'empty' }, el('span', { class: 'ico' }, '▤'), 'No sessions logged yet. Start Day A from Today to build your history.'));
    return;
  }
  for (const h of completed) {
    const day = PROGRAM_DAYS.find((d) => d.day === h.session.programDay);
    const vol = h.sets.filter((s) => s.completed).reduce((a, s) => a + (s.reps || 0) * (s.weight || 0), 0);
    const exCount = new Set(h.sets.filter((s) => s.completed).map((s) => s.exerciseId)).size;
    const painCount = h.pains.filter((p) => p.sharp || p.score >= 3).length;
    root.appendChild(el('div', { class: 'card', onclick: () => location.hash = `#/session/${h.session.id}`, style: 'cursor:pointer' },
      el('div', { class: 'card-h' },
        el('h3', {}, `Day ${h.session.programDay}`),
        el('span', { class: 'mono small muted', style: 'margin-left:auto' }, h.session.date)),
      el('p', { class: 'muted small', style: 'margin:0' }, day.focus),
      el('div', { class: 'statgrid', style: 'margin-top:10px' },
        stat(String(exCount), 'exercises'),
        stat(fmtWeight(Math.round(vol)), 'volume (lb)'),
        stat(h.session.duration != null ? `${h.session.duration}m` : '—', 'duration'),
        stat(String(painCount), 'pain flags'))));
  }
}

// ---------- FUEL (Phase 5) ----------
async function renderFuel(root) {
  const [settings, bwRows, nutRows] = await Promise.all([getSettings(), db.all('bodyweight'), db.all('nutrition')]);
  const bw = bwRows.sort((a, b) => a.date.localeCompare(b.date));
  const nut = nutRows.sort((a, b) => a.date.localeCompare(b.date));
  const trend = weeklyTrend(bw, { low: FUEL_TARGETS.weeklyTrendLow, high: FUEL_TARGETS.weeklyTrendHigh });
  const blood = bloodworkFlag(nut, trend);

  root.appendChild(el('h2', { class: 'uppercase', style: 'margin-bottom:8px' }, 'Fuel'));
  root.appendChild(el('div', { class: 'card' },
    el('div', { class: 'statgrid' },
      stat(`${FUEL_TARGETS.proteinG}g`, 'protein/day'),
      stat(FUEL_TARGETS.caloriesOverMaintenance.replace(' over maintenance', ''), 'cals'),
      stat(`${FUEL_TARGETS.sleepLow}–${FUEL_TARGETS.sleepHigh}h`, 'sleep'),
      stat(`+${FUEL_TARGETS.weeklyTrendLow}–${FUEL_TARGETS.weeklyTrendHigh}`, 'lb/wk target')),
    el('p', { class: 'tiny muted', style: 'margin:8px 0 0' }, `Protein ${FUEL_TARGETS.proteinNote}. Off-day walk 8–10k steps.`)));

  // trend feedback
  const tClass = trend.status === 'on_track' ? 'progress' : (trend.status === 'no_data' ? 'hold' : 'regress');
  root.appendChild(el('div', { class: `suggest ${trend.status === 'on_track' ? 'progress' : 'hold'}` }, trend.feedback));
  if (blood.flag) root.appendChild(el('div', { class: 'callout', style: 'border-color:var(--blue);background:var(--blue-dim)' },
    el('h4', { style: 'color:var(--blue)' }, 'Quiet reminder — bloodwork'), el('p', { class: 'small', style: 'margin:0' }, blood.message)));

  // weigh-in form
  const wDate = el('input', { type: 'date', value: todayISO() });
  const wVal = el('input', { type: 'number', inputmode: 'decimal', step: '0.1', placeholder: `weight (${settings.units})` });
  root.appendChild(el('div', { class: 'card' },
    el('h3', { class: 'uppercase', style: 'margin-bottom:10px' }, 'Weigh-in'),
    el('div', { class: 'row' },
      el('label', { class: 'field', style: 'flex:1' }, el('span', { class: 'lbl' }, 'Date'), wDate),
      el('label', { class: 'field', style: 'flex:1' }, el('span', { class: 'lbl' }, `Weight`), wVal)),
    el('button', { class: 'btn primary block', onclick: async () => {
      if (wVal.value === '') return toast('Enter a weight.');
      await db.put('bodyweight', { date: wDate.value, weight: Number(wVal.value) });
      toast('Weigh-in saved.'); router();
    } }, 'Save weigh-in')));

  // daily nutrition/recovery
  const nDate = el('input', { type: 'date', value: todayISO() });
  const prot = el('input', { type: 'number', inputmode: 'numeric', placeholder: 'g' });
  const cals = el('input', { type: 'number', inputmode: 'numeric', placeholder: 'kcal' });
  const sleep = el('input', { type: 'number', inputmode: 'decimal', step: '0.5', placeholder: 'hr' });
  const energy = el('select', {}, ...[['', 'energy'], ['1', '1 · flat'], ['2', '2 · low'], ['3', '3 · ok'], ['4', '4 · good'], ['5', '5 · great']].map(([v, l]) => el('option', { value: v }, l)));
  root.appendChild(el('div', { class: 'card' },
    el('h3', { class: 'uppercase', style: 'margin-bottom:10px' }, 'Daily fuel & recovery'),
    el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Date'), nDate),
    el('div', { class: 'grid2' },
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Protein'), prot),
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Calories'), cals),
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Sleep'), sleep),
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Energy'), energy)),
    el('button', { class: 'btn primary block', onclick: async () => {
      await db.put('nutrition', {
        date: nDate.value,
        protein_g: prot.value === '' ? null : Number(prot.value),
        calories: cals.value === '' ? null : Number(cals.value),
        sleep_hr: sleep.value === '' ? null : Number(sleep.value),
        energy: energy.value === '' ? null : Number(energy.value),
      });
      toast('Logged.'); router();
    } }, 'Save daily log')));

  // recent log list
  if (bw.length || nut.length) {
    root.appendChild(el('div', { class: 'section-label' }, 'Recent'));
    const recentBw = bw.slice(-5).reverse();
    for (const r of recentBw) root.appendChild(el('div', { class: 'card sub', style: 'padding:8px 12px;display:flex' },
      el('span', { class: 'mono small' }, r.date), el('span', { class: 'mono', style: 'margin-left:auto' }, `${fmtWeight(r.weight)} ${settings.units}`)));
  }
  root.appendChild(el('p', { class: 'medical-note' }, NON_CLINICAL));
}

// ---------- PROGRESS / CHARTS (Phase 6) ----------
async function renderProgress(root) {
  root.appendChild(el('div', { class: 'card-h' }, el('h2', { class: 'uppercase' }, 'Progress'),
    el('button', { class: 'btn sm ghost', style: 'margin-left:auto', onclick: () => location.hash = '#/history' }, 'History →')));
  await renderCharts(root, { db, getFullHistory, EXERCISES, PROGRAM_DAYS, estimate1RM, weeklyTrend, trainingStreak, FUEL_TARGETS, el, stat });
  root.appendChild(el('p', { class: 'medical-note' }, NON_CLINICAL));
}

// ---------- TOOLS (Phase 7) ----------
async function renderTools(root) {
  const settings = await getSettings();
  root.appendChild(el('h2', { class: 'uppercase', style: 'margin-bottom:10px' }, 'Tools'));

  // Plate calculator
  const target = el('input', { type: 'number', inputmode: 'decimal', step: '0.5', placeholder: 'target lb' });
  const bar = el('input', { type: 'number', inputmode: 'decimal', value: String(settings.barWeight), step: '5' });
  const plateOut = el('div', { class: 'mono', style: 'margin-top:8px;font-size:14px' });
  const calc = () => {
    if (target.value === '') { plateOut.textContent = ''; return; }
    const r = platesPerSide(Number(target.value), Number(bar.value || 45));
    plateOut.innerHTML = r.perSide.length
      ? `Per side: <b style="color:var(--amber)">${r.perSide.map(fmtWeight).join(' · ')}</b>${r.leftover ? ` <span class="muted">(+${fmtWeight(r.leftover)} short → ${fmtWeight(r.reachable)})</span>` : ''}`
      : `<span class="muted">Just the bar (${fmtWeight(r.reachable)}).</span>`;
  };
  target.addEventListener('input', calc); bar.addEventListener('input', calc);
  root.appendChild(el('div', { class: 'card' },
    el('h3', { class: 'uppercase', style: 'margin-bottom:10px' }, 'Plate calculator'),
    el('div', { class: 'row' },
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Target'), target),
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Bar'), bar)),
    plateOut));

  // 1RM estimator
  const w = el('input', { type: 'number', inputmode: 'decimal', placeholder: 'weight' });
  const reps = el('input', { type: 'number', inputmode: 'numeric', placeholder: 'reps' });
  const oneRmOut = el('div', { class: 'mono', style: 'margin-top:8px;font-size:14px' });
  const rmCalc = () => {
    if (w.value === '' || reps.value === '') { oneRmOut.textContent = ''; return; }
    const W = Number(w.value), R = Number(reps.value);
    oneRmOut.innerHTML = `Epley <b style="color:var(--amber)">${fmtWeight(Math.round(epley(W, R)))}</b> · Brzycki <b style="color:var(--amber)">${fmtWeight(Math.round(brzycki(W, R)))}</b>`;
  };
  w.addEventListener('input', rmCalc); reps.addEventListener('input', rmCalc);
  root.appendChild(el('div', { class: 'card' },
    el('h3', { class: 'uppercase', style: 'margin-bottom:10px' }, '1RM estimator'),
    el('div', { class: 'row' },
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Weight'), w),
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Reps'), reps)),
    oneRmOut));

  // Exports
  root.appendChild(el('div', { class: 'card' },
    el('h3', { class: 'uppercase', style: 'margin-bottom:10px' }, 'Export'),
    el('p', { class: 'tiny muted', style: 'margin-top:0' }, 'Everything exports from your real logged data.'),
    el('div', { class: 'grid2' },
      el('button', { class: 'btn block', onclick: exportCSV }, 'CSV — all data'),
      el('button', { class: 'btn block', onclick: exportWeekMd }, 'Obsidian — week'))));

  // Settings
  root.appendChild(await settingsCard(settings));

  // Offline / install status
  root.appendChild(el('div', { class: 'card sub' },
    el('h3', { class: 'uppercase', style: 'margin-bottom:8px' }, 'App'),
    el('p', { class: 'tiny muted', style: 'margin:0' }, `Status: ${navigator.onLine ? 'online' : 'offline'} · Service worker: ${'serviceWorker' in navigator ? 'supported' : 'n/a'}. Data lives on this device (IndexedDB); use Export to back it up.`)));

  root.appendChild(el('p', { class: 'medical-note' }, NON_CLINICAL));
}

async function settingsCard(settings) {
  const units = el('select', {}, ...['lb', 'kg'].map((u) => el('option', { value: u, selected: settings.units === u }, u)));
  const mode = el('select', {}, ...[['auto', 'Auto (engine suggests)'], ['manual', 'Manual']].map(([v, l]) => el('option', { value: v, selected: settings.progressionMode === v }, l)));
  const barW = el('input', { type: 'number', value: String(settings.barWeight), step: '5' });
  const wkOverride = el('input', { type: 'number', min: '1', placeholder: 'auto from start date', value: settings.weeksInOverride ?? '' });
  const start = el('input', { type: 'date', value: settings.phaseStartDate || '' });
  return el('div', { class: 'card' },
    el('h3', { class: 'uppercase', style: 'margin-bottom:10px' }, 'Settings'),
    el('div', { class: 'grid2' },
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Units'), units),
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Progression'), mode),
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Bar weight'), barW),
      el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Week override'), wkOverride)),
    el('label', { class: 'field' }, el('span', { class: 'lbl' }, 'Phase start date'), start),
    el('button', { class: 'btn primary block', onclick: async () => {
      await setSetting('units', units.value);
      await setSetting('progressionMode', mode.value);
      await setSetting('barWeight', Number(barW.value) || 45);
      await setSetting('weeksInOverride', wkOverride.value === '' ? null : Number(wkOverride.value));
      await setSetting('phaseStartDate', start.value || null);
      toast('Settings saved.'); router();
    } }, 'Save settings'),
    el('hr', { class: 'div' }),
    el('button', { class: 'btn danger block', onclick: async () => {
      if (!confirm('Erase ALL logged data on this device? This cannot be undone. Export first if unsure.')) return;
      if (!confirm('Really erase everything?')) return;
      await resetAllData(); toast('All data erased.'); location.hash = '#/today';
    } }, 'Erase all data'));
}

// ---------- exports ----------
async function exportCSV() {
  const history = await getFullHistory();
  const bw = await db.all('bodyweight');
  const nut = await db.all('nutrition');
  const csv = toCSV({ history, bw, nut, EXERCISES });
  download(`rebuild-protocol-${todayISO()}.csv`, csv, 'text/csv');
  toast('CSV exported.');
}
async function exportOneSession(sessionId) {
  const sess = await db.get('sessions', sessionId);
  const sets = await getSetLogsFor(sessionId);
  const pains = await getPainLogsFor(sessionId);
  const swaps = await getSwapsFor(sessionId);
  const md = toObsidian({ mode: 'session', sess, sets, pains, swaps, EXERCISES, PROGRAM_DAYS });
  download(`session-${sess.date}-day${sess.programDay}.md`, md, 'text/markdown');
  toast('Markdown exported.');
}
async function exportWeekMd() {
  const history = (await getFullHistory()).filter((h) => h.session.status === 'completed');
  const bw = (await db.all('bodyweight')).sort((a, b) => a.date.localeCompare(b.date));
  const nut = await db.all('nutrition');
  const trend = weeklyTrend(bw, { low: FUEL_TARGETS.weeklyTrendLow, high: FUEL_TARGETS.weeklyTrendHigh });
  const md = toObsidian({ mode: 'week', history, bw, nut, trend, EXERCISES, PROGRAM_DAYS, PHASE });
  download(`rebuild-week-${todayISO()}.md`, md, 'text/markdown');
  toast('Weekly summary exported.');
}

// ---------- PWA install ----------
let deferredPrompt = null;
function installBannerIfAny() {
  if (!deferredPrompt) return document.createComment('');
  return el('div', { class: 'install-banner' },
    el('span', {}, 'Install to your home screen for offline gym use.'),
    el('button', { class: 'btn sm primary', onclick: async () => { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; router(); } }, 'Install'));
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; if (location.hash.includes('today') || location.hash === '' ) router(); });

// ---------- boot ----------
function buildNav() {
  const nav = $('#nav');
  const items = [['today', '⌂', 'Today'], ['program', '▤', 'Program'], ['progress', '📈', 'Progress'], ['fuel', '🍽', 'Fuel'], ['tools', '⚙', 'Tools']];
  for (const [route, ico, label] of items) {
    nav.appendChild(el('button', { 'data-route': route, onclick: () => location.hash = `#/${route}` },
      el('span', { class: 'ico' }, ico), el('span', {}, label)));
  }
}

window.addEventListener('hashchange', router);
window.addEventListener('online', () => toast('Back online.'));
buildNav();
router();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
