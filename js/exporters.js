// exporters.js — CSV and Obsidian-markdown export of REAL logged data only.

export function download(filename, content, type) {
  const blob = new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click();
  a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (v) => {
  if (v == null) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const row = (arr) => arr.map(csvCell).join(',');

/** One flat CSV covering sets, pain, swaps, bodyweight, nutrition — sectioned by a `table` column. */
export function toCSV({ history, bw, nut, EXERCISES }) {
  const lines = [];
  lines.push(row(['table', 'date', 'day', 'exercise', 'set', 'reps', 'weight', 'rpe', 'completed', 'pain', 'sharp', 'note']));
  for (const h of history) {
    const s = h.session;
    for (const set of h.sets.sort((a, b) => a.exerciseId.localeCompare(b.exerciseId) || a.setIndex - b.setIndex)) {
      lines.push(row(['set_log', s.date, s.programDay, EXERCISES[set.exerciseId]?.name || set.exerciseId, set.setIndex + 1, set.reps, set.weight, set.rpe, set.completed, '', '', '']));
    }
    for (const p of h.pains) {
      lines.push(row(['pain_log', s.date, s.programDay, EXERCISES[p.exerciseId]?.name || p.exerciseId, '', '', '', '', '', p.score, p.sharp, p.note]));
    }
    for (const sw of h.swaps) {
      lines.push(row(['swap', s.date, s.programDay, EXERCISES[sw.exerciseId]?.name || sw.exerciseId, '', '', '', '', '', '', '', `${sw.kind}: ${sw.alt}`]));
    }
  }
  for (const b of [...bw].sort((a, b2) => a.date.localeCompare(b2.date))) {
    lines.push(row(['bodyweight', b.date, '', '', '', '', b.weight, '', '', '', '', '']));
  }
  for (const n of [...nut].sort((a, b2) => a.date.localeCompare(b2.date))) {
    lines.push(row(['nutrition', n.date, '', '', '', '', '', '', '', '', '', `protein=${n.protein_g ?? ''} cals=${n.calories ?? ''} sleep=${n.sleep_hr ?? ''} energy=${n.energy ?? ''}`]));
  }
  return lines.join('\n');
}

const fw = (w) => (w == null ? '' : Number.isInteger(w) ? `${w}` : `${(+w).toFixed(1)}`);

/** Obsidian-flavoured markdown: YAML frontmatter + tables. Mode 'session' or 'week'. */
export function toObsidian(opts) {
  if (opts.mode === 'session') return sessionMd(opts);
  return weekMd(opts);
}

function sessionMd({ sess, sets, pains, swaps, EXERCISES, PROGRAM_DAYS }) {
  const day = PROGRAM_DAYS.find((d) => d.day === sess.programDay);
  const vol = sets.filter((s) => s.completed).reduce((a, s) => a + (s.reps || 0) * (s.weight || 0), 0);
  const painFlags = pains.filter((p) => p.sharp || p.score >= 3).length;
  const fm = [
    '---',
    `title: "Session — Day ${sess.programDay} · ${sess.date}"`,
    `date: ${sess.date}`,
    `type: workout`,
    `program_day: ${sess.programDay}`,
    `focus: "${day ? day.focus : ''}"`,
    `duration_min: ${sess.duration ?? ''}`,
    `volume_lb: ${Math.round(vol)}`,
    `pain_flags: ${painFlags}`,
    'tags: [rebuild-protocol, workout]',
    '---',
    '',
    `# Day ${sess.programDay} — ${day ? day.focus : ''}`,
    '',
    '| Exercise | Set | Reps | Weight | RPE | ✓ |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  const byEx = {};
  for (const s of sets) (byEx[s.exerciseId] ||= []).push(s);
  const order = day ? day.exercises : Object.keys(byEx);
  for (const exId of order) {
    const rows = (byEx[exId] || []).sort((a, b) => a.setIndex - b.setIndex);
    for (const s of rows) fm.push(`| ${EXERCISES[exId]?.name || exId} | ${s.setIndex + 1} | ${s.reps ?? ''} | ${fw(s.weight)} | ${s.rpe ?? ''} | ${s.completed ? 'x' : ' '} |`);
  }
  if (pains.length) {
    fm.push('', '## Pain log', '', '| Exercise | Score | Sharp | Note |', '| --- | --- | --- | --- |');
    for (const p of pains) fm.push(`| ${EXERCISES[p.exerciseId]?.name || p.exerciseId} | ${p.score}/10 | ${p.sharp ? 'yes' : 'no'} | ${p.note || ''} |`);
  }
  if (swaps.length) {
    fm.push('', '## Swaps / regressions', '');
    for (const s of swaps) fm.push(`- **${EXERCISES[s.exerciseId]?.name || s.exerciseId}** → ${s.alt} _(${s.kind})_`);
  }
  fm.push('', '> Training tool, not medical advice — defer to your PT/provider on the shoulder.', '');
  return fm.join('\n');
}

function weekMd({ history, bw, nut, trend, PHASE }) {
  const recent = history.slice(0, 3);
  const totalVol = history.reduce((a, h) => a + h.sets.filter((s) => s.completed).reduce((x, s) => x + (s.reps || 0) * (s.weight || 0), 0), 0);
  const lines = [
    '---',
    `title: "Rebuild Protocol — Weekly Summary"`,
    `type: weekly-summary`,
    `phase: "${PHASE ? PHASE.name : ''}"`,
    `sessions_logged: ${history.length}`,
    `total_volume_lb: ${Math.round(totalVol)}`,
    `bw_trend_lb_per_wk: ${trend && trend.slopePerWeek != null ? trend.slopePerWeek.toFixed(2) : ''}`,
    'tags: [rebuild-protocol, weekly]',
    '---',
    '',
    `# Weekly Summary`,
    '',
    `**Trend:** ${trend ? trend.feedback : '—'}`,
    '',
    '## Recent sessions',
    '',
    '| Date | Day | Volume (lb) | Duration | Pain flags |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const h of recent) {
    const vol = h.sets.filter((s) => s.completed).reduce((x, s) => x + (s.reps || 0) * (s.weight || 0), 0);
    const pf = h.pains.filter((p) => p.sharp || p.score >= 3).length;
    lines.push(`| ${h.session.date} | ${h.session.programDay} | ${Math.round(vol)} | ${h.session.duration ?? ''} | ${pf} |`);
  }
  if (bw.length) {
    lines.push('', '## Bodyweight', '', '| Date | Weight |', '| --- | --- |');
    for (const b of bw.slice(-7)) lines.push(`| ${b.date} | ${fw(b.weight)} |`);
  }
  lines.push('', '> Training tool, not medical advice — defer to your PT/provider on the shoulder.', '');
  return lines.join('\n');
}
