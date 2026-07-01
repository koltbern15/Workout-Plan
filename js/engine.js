// engine.js — progression engine, weekly-trend logic, and math utilities.
// Pure functions only, so they can be unit-tested in isolation (see tests/tests.html).

/**
 * @typedef {Object} LastPerformance
 * @property {number[]} reps        // per-set reps achieved last time (length = sets performed)
 * @property {boolean[]} [completed] // per-set completed flags (defaults all true)
 * @property {number[]} [rpe]       // per-set RPE if recorded
 * @property {{score:number, sharp:boolean}} [pain] // pain logged on this movement last time
 * @property {number} [weight]      // top working weight last time
 */

/**
 * @typedef {Object} Suggestion
 * @property {'progress'|'hold'|'regress'|'start_light'|'first_time'} action
 * @property {number} deltaLb       // load change to suggest (0 for hold/regress)
 * @property {number} [targetReps]  // rep target to aim for next
 * @property {string} message       // human-facing line surfaced at top of the exercise
 * @property {boolean} allowLoadIncrease
 */

const isFlagged = (pain) => !!pain && (pain.sharp || pain.score >= 3);

/**
 * Core progression decision for one exercise.
 * @param {Object} ex   exercise def ({sets,setsHigh,repLow,repHigh,increment,unit,flag})
 * @param {LastPerformance|null} last  last session's performance, or null if first time
 * @param {Object} [opts]
 * @param {number} [opts.weeksIn=1]  weeks into the phase (start-light applies weeks 1–2)
 * @returns {Suggestion}
 */
export function suggestProgression(ex, last, opts = {}) {
  const weeksIn = opts.weeksIn ?? 1;
  const startLight = weeksIn <= 2;
  const targetSets = ex.sets; // lower bound of any set range is the required count
  const inc = ex.increment || 0;

  // First time seeing this movement.
  if (!last || !last.reps || last.reps.length === 0) {
    const base = startLight
      ? 'First time — start light, leave 3–4 reps in the tank (RIR 3–4). Find a working weight.'
      : 'First time — pick a controlled weight you can own for every rep.';
    return { action: 'first_time', deltaLb: 0, targetReps: ex.repLow, message: base, allowLoadIncrease: false };
  }

  const pain = last.pain;
  const flagged = isFlagged(pain);

  // Pain flagged → never progress load; steer to regression/swap.
  if (flagged) {
    return {
      action: 'regress',
      deltaLb: 0,
      targetReps: ex.repLow,
      message: pain.sharp
        ? 'Sharp pain logged last time — do not load it. Try the mapped swap/regression, pain-free only.'
        : `Pain ${pain.score}/10 logged last time — hold or regress. Offer the mapped swap; pain isn't progress.`,
      allowLoadIncrease: false,
    };
  }

  const completed = last.completed || last.reps.map(() => true);
  const performedSets = last.reps.length;
  const allSetsPresent = performedSets >= targetSets;
  const allCompleted = completed.slice(0, targetSets).every(Boolean);

  // Time-based (plank): "reached high" means top-end duration held on all sets.
  const hitHigh = last.reps.slice(0, targetSets).every((r) => r >= ex.repHigh);
  const inRange = last.reps.slice(0, targetSets).every((r) => r >= ex.repLow);

  // RPE gate: if recorded, top-set RPE must be ≤7 to progress, ≥9 forces a hold.
  const topRpe = last.rpe && last.rpe.length ? Math.max(...last.rpe.slice(0, targetSets)) : null;
  const rpeAllowsProgress = topRpe == null || topRpe <= 7;
  const rpeForcesHold = topRpe != null && topRpe >= 9;

  const weightStr = last.weight != null ? ` @ ${fmtWeight(last.weight)}` : '';
  const lastStr = `Last: ${performedSets}×${last.reps.join('/')}${weightStr}`;

  // Start-light window: hold load even if criteria met, keep building the pattern.
  if (startLight && inRange) {
    return {
      action: 'start_light',
      deltaLb: 0,
      targetReps: ex.repHigh,
      message: `${lastStr}. Early phase — keep load conservative (RIR 3–4), add reps before weight.`,
      allowLoadIncrease: false,
    };
  }

  // Progress: all required sets hit high reps, completed, no pain, RPE ≤7.
  if (allSetsPresent && allCompleted && hitHigh && rpeAllowsProgress && inc > 0) {
    return {
      action: 'progress',
      deltaLb: inc,
      targetReps: ex.repLow, // reset target to bottom of range at the new load
      message: `${lastStr} — add ${fmtWeight(inc)}, reset to ${ex.repLow} reps.`,
      allowLoadIncrease: true,
    };
  }

  // Hold: in range but below high, or RPE ≥9, or increment is 0 (band/bodyweight — progress reps/time).
  if (rpeForcesHold) {
    return { action: 'hold', deltaLb: 0, targetReps: ex.repHigh,
      message: `${lastStr} — RPE was high; hold the load, aim to clean up to ${ex.repHigh} reps.`, allowLoadIncrease: false };
  }
  return {
    action: 'hold',
    deltaLb: 0,
    targetReps: ex.repHigh,
    message: inc === 0
      ? `${lastStr} — progress reps${ex.unit === 'seconds' ? '/time' : ''} toward ${ex.repHigh} before anything else.`
      : `${lastStr} — stay here, drive every set to ${ex.repHigh} reps, then add load.`,
    allowLoadIncrease: false,
  };
}

/**
 * Deload trigger: ~every 6 weeks, OR 2 consecutive sessions of rep regression / elevated pain.
 * @param {Object} p
 * @param {number} p.weeksIn
 * @param {Array<{repDrop:boolean, painElevated:boolean}>} p.recent  most-recent-last, per session
 * @returns {{deload:boolean, reason:string}}
 */
export function deloadCheck({ weeksIn, recent = [] }) {
  if (weeksIn > 0 && weeksIn % 6 === 0) {
    return { deload: true, reason: `Week ${weeksIn} — schedule a deload week (reduced volume/intensity).` };
  }
  const lastTwo = recent.slice(-2);
  if (lastTwo.length === 2 && lastTwo.every((s) => s.repDrop || s.painElevated)) {
    return { deload: true, reason: 'Two consecutive sessions of regression/elevated pain — take a deload week.' };
  }
  return { deload: false, reason: '' };
}

// ---------------------------------------------------------------------------
// Weekly bodyweight trend
// ---------------------------------------------------------------------------

/**
 * Least-squares slope of weight over time, expressed in lb/week, plus feedback.
 * @param {Array<{date:string, weight:number}>} logs  (date = ISO yyyy-mm-dd)
 * @param {{low?:number, high?:number}} [target]
 * @returns {{slopePerWeek:number|null, weeks:number, status:'no_data'|'under'|'on_track'|'over'|'flat', feedback:string, flatWeeks:number}}
 */
export function weeklyTrend(logs, target = {}) {
  const low = target.low ?? 0.25, high = target.high ?? 0.5;
  const clean = [...(logs || [])]
    .filter((l) => l && l.date && typeof l.weight === 'number')
    .sort((a, b) => a.date.localeCompare(b.date));

  if (clean.length < 2) {
    return { slopePerWeek: null, weeks: 0, status: 'no_data', feedback: 'Log at least two weigh-ins to see a trend.', flatWeeks: 0 };
  }

  const t0 = Date.parse(clean[0].date);
  const xs = clean.map((l) => (Date.parse(l.date) - t0) / (7 * 86400000)); // weeks
  const ys = clean.map((l) => l.weight);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den === 0 ? 0 : num / den; // lb per week
  const weeks = xs[n - 1] - xs[0];

  // Flat detection over the trailing ~2 weeks of data.
  const flatWeeks = trailingFlatWeeks(clean);

  let status, feedback;
  if (flatWeeks >= 2 && Math.abs(slope) < low) {
    status = 'flat';
    feedback = `Weight's been flat ~${flatWeeks} weeks — add a little food (nudge calories up).`;
  } else if (slope < low) {
    status = 'under';
    feedback = `Trending +${slope.toFixed(2)} lb/wk — under the ${low}–${high} target. Add a little food.`;
  } else if (slope > high) {
    status = 'over';
    feedback = `Trending +${slope.toFixed(2)} lb/wk — a touch fast; ease calories slightly to keep it lean.`;
  } else {
    status = 'on_track';
    feedback = `On track: +${slope.toFixed(2)} lb/wk, inside the ${low}–${high} lb/wk target.`;
  }
  return { slopePerWeek: slope, weeks, status, feedback, flatWeeks };
}

/** Count trailing whole weeks where weight barely moved (helper for flat detection). */
function trailingFlatWeeks(sortedLogs) {
  if (sortedLogs.length < 2) return 0;
  const last = sortedLogs[sortedLogs.length - 1];
  const lastT = Date.parse(last.date);
  let earliestFlat = lastT;
  for (let i = sortedLogs.length - 2; i >= 0; i--) {
    if (Math.abs(sortedLogs[i].weight - last.weight) <= 0.5) earliestFlat = Date.parse(sortedLogs[i].date);
    else break;
  }
  return Math.round((lastT - earliestFlat) / (7 * 86400000));
}

/**
 * Bloodwork reminder: low-energy logged repeatedly AND weight not moving.
 * @param {Array<{date:string, energy?:number}>} nutritionLogs
 * @param {ReturnType<typeof weeklyTrend>} trend
 * @param {number} [panelThreshold=3]  count of low-energy days to trip it
 * @returns {{flag:boolean, message:string}}
 */
export function bloodworkFlag(nutritionLogs, trend, panelThreshold = 3) {
  const lowEnergyDays = (nutritionLogs || []).filter((l) => typeof l.energy === 'number' && l.energy <= 2).length;
  const weightStuck = trend && (trend.status === 'flat' || trend.status === 'under');
  if (lowEnergyDays >= panelThreshold && weightStuck) {
    return {
      flag: true,
      message: "Low energy keeps showing up and weight isn't moving — you're already in the system, ask for a panel (iron, thyroid, testosterone, vitamin D).",
    };
  }
  return { flag: false, message: '' };
}

// ---------------------------------------------------------------------------
// Estimators & utilities
// ---------------------------------------------------------------------------

/** Epley 1RM estimate. */
export const epley = (w, r) => (r <= 1 ? w : w * (1 + r / 30));
/** Brzycki 1RM estimate. */
export const brzycki = (w, r) => (r <= 1 ? w : w * 36 / (37 - r));
/** Averaged estimate used for charts. */
export const estimate1RM = (w, r) => (w > 0 && r > 0 ? (epley(w, r) + brzycki(w, r)) / 2 : 0);

/**
 * Plate calculator: plates per side for a target total.
 * @param {number} target total weight
 * @param {number} bar bar weight
 * @param {number[]} [available] plate denominations available (lb)
 * @returns {{perSide:number[], leftover:number, reachable:number}}
 */
export function platesPerSide(target, bar = 45, available = [45, 35, 25, 10, 5, 2.5]) {
  let perSideWeight = (target - bar) / 2;
  const perSide = [];
  if (perSideWeight <= 0) return { perSide, leftover: 0, reachable: bar };
  for (const p of [...available].sort((a, b) => b - a)) {
    while (perSideWeight + 1e-9 >= p) { perSide.push(p); perSideWeight -= p; }
  }
  const reachable = target - perSideWeight * 2;
  return { perSide, leftover: +perSideWeight.toFixed(2), reachable: +reachable.toFixed(2) };
}

/** Format a weight without trailing .0 (e.g. 42.5, 45). */
export function fmtWeight(w) {
  if (w == null) return '—';
  return Number.isInteger(w) ? `${w}` : `${(+w).toFixed(1)}`;
}

/** Training streak: count of consecutive weeks (from most recent) containing ≥1 completed session. */
export function trainingStreak(sessions, refDate) {
  const done = (sessions || []).filter((s) => s.status === 'completed' && s.date);
  if (!done.length) return 0;
  const weekKey = (d) => {
    const t = Date.parse(d);
    return Math.floor(t / (7 * 86400000));
  };
  const weeks = new Set(done.map((s) => weekKey(s.date)));
  let wk = weekKey(refDate || done.map((s) => s.date).sort().slice(-1)[0]);
  let streak = 0;
  while (weeks.has(wk)) { streak++; wk--; }
  return streak;
}
