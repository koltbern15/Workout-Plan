// program.js — authoritative program definition (the only seed data permitted).
// Do NOT invent, rename, or silently alter exercises, prescriptions, flags, or cues.
// This mirrors the Supabase seed described in the brief, expressed as static constants.

/**
 * @typedef {'SAFE'|'CONTROLLED'|'CUFF'|'PAIN_FREE_ONLY'} Flag
 * @typedef {Object} Exercise
 * @property {string} id
 * @property {string} name
 * @property {Flag} flag
 * @property {number} sets              // default working sets
 * @property {number} [setsHigh]        // when a set-count range is prescribed (e.g. 2-3)
 * @property {number} repLow
 * @property {number} repHigh
 * @property {number} increment         // suggested load increment in lb
 * @property {'reps'|'seconds'} unit    // rep-based vs time-based (plank)
 * @property {boolean} perSide          // prescription is per-side
 * @property {string} region
 * @property {string} cue
 */

/** Semantic flag metadata — colour encodes shoulder-safety status, not decoration. */
export const FLAGS = {
  SAFE:           { label: 'SAFE',            token: 'teal', desc: 'No shoulder demand.' },
  CONTROLLED:     { label: 'CONTROLLED',      token: 'amber', desc: 'Light, controlled, pain-free range.' },
  CUFF:           { label: 'CUFF',            token: 'blue', desc: 'Direct rotator-cuff / scap work.' },
  PAIN_FREE_ONLY: { label: 'PAIN-FREE ONLY',  token: 'red',  desc: 'Test light, drop entirely if it pinches.' },
};

export const PHASE = {
  id: 'phase-01',
  name: 'Phase 01 — Reintroduce & rebuild',
  weekStart: 1,
  weekEnd: 6,
  frequency: '3×/week full-body',
  goal: 'Bodyweight trend +0.25–0.5 lb/week',
  notes: 'Schema-driven so future phases can be added without code changes.',
};

/** Weekly layout: Mon/Wed/Fri = A/B/C. Off-day walk 8–10k steps; ≥1 full rest day between hard sessions early. */
export const WEEK_LAYOUT = { 1: 'A', 3: 'B', 5: 'C' }; // JS getDay(): 0=Sun..6=Sat

/** Warm-up & cuff prep — every session (do the band work even on leg days). */
export const WARMUP = [
  'Easy cardio 3–5 min',
  'Band pull-apart ×15',
  'Band external rotation light ×15/side',
  'Scapular wall slides pain-free ×10',
  'Bodyweight squat + hip hinge ×10 each',
];
export const WARMUP_NOTE = 'Do the band work even on leg days.';

/** Shoulder rules — display verbatim as two callouts. */
export const SHOULDER_RULES = {
  green: [
    'pain-free range only, stop short of any pinch/catch',
    'slow controlled tempo, no momentum',
    'pulls and cuff work get the volume',
    'cuff/scap work first every session',
    "if a lift hurts, swap it — pain isn't progress",
  ],
  avoid: [
    'overhead pressing (barbell/DB/machine)',
    'upright rows & behind-the-neck anything',
    'dips',
    'heavy/wide flat barbell bench',
    'high, heavy lateral raises',
  ],
};

const U = 'reps', S = 'seconds';

/** @type {Record<string, Exercise>} */
export const EXERCISES = {
  // ---- Day A ----
  'leg-press':               { id:'leg-press', name:'Leg Press', flag:'SAFE', sets:3, repLow:10, repHigh:12, increment:10, unit:U, perSide:false, region:'lower', cue:"Feet mid-platform, control the descent, don't slam the lockout" },
  'chest-supported-db-row':  { id:'chest-supported-db-row', name:'Chest-Supported DB Row', flag:'SAFE', sets:3, repLow:10, repHigh:12, increment:5, unit:U, perSide:false, region:'pull', cue:'Chest on the pad takes the shoulder out of it; drive elbows back, squeeze' },
  'seated-leg-curl':         { id:'seated-leg-curl', name:'Seated Leg Curl', flag:'SAFE', sets:3, repLow:12, repHigh:15, increment:5, unit:U, perSide:false, region:'lower', cue:'Pause the squeeze, slow on the way back' },
  'landmine-press':          { id:'landmine-press', name:'Landmine Press', flag:'PAIN_FREE_ONLY', sets:2, setsHigh:3, repLow:10, repHigh:12, increment:5, unit:U, perSide:false, region:'push', cue:'Angled press, easier on the cuff than vertical; light, pain-free only' },
  'face-pull':               { id:'face-pull', name:'Face Pull', flag:'CUFF', sets:3, repLow:15, repHigh:20, increment:2.5, unit:U, perSide:false, region:'cuff', cue:'Pull to the forehead, thumbs back — best cuff & posture insurance' },
  'db-curl':                 { id:'db-curl', name:'DB Curl', flag:'SAFE', sets:2, repLow:12, repHigh:12, increment:5, unit:U, perSide:false, region:'arms', cue:'No swinging' },
  'plank':                   { id:'plank', name:'Plank', flag:'SAFE', sets:3, repLow:30, repHigh:45, increment:0, unit:S, perSide:false, region:'core', cue:'Ribs down, glutes tight' },

  // ---- Day B ----
  'db-rdl':                  { id:'db-rdl', name:'DB Romanian Deadlift', flag:'SAFE', sets:3, repLow:8, repHigh:12, increment:5, unit:U, perSide:false, region:'lower', cue:'Hinge at the hips, soft knees, flat back; feel the hamstrings' },
  'neutral-lat-pulldown':    { id:'neutral-lat-pulldown', name:'Neutral-Grip Lat Pulldown', flag:'CONTROLLED', sets:3, repLow:10, repHigh:12, increment:5, unit:U, perSide:false, region:'pull', cue:"Neutral handle is shoulder-friendlier; don't overstretch at the top" },
  'hack-squat-goblet':       { id:'hack-squat-goblet', name:'Hack Squat / Goblet', flag:'SAFE', sets:3, repLow:10, repHigh:12, increment:10, unit:U, perSide:false, region:'lower', cue:'Full depth you can control, knees track over the toes' },
  'seated-cable-row':        { id:'seated-cable-row', name:'Seated Cable Row', flag:'CONTROLLED', sets:3, repLow:10, repHigh:12, increment:5, unit:U, perSide:false, region:'pull', cue:'Tall chest, pull to the belt, no shrugging' },
  'band-external-rotation':  { id:'band-external-rotation', name:'Band External Rotation', flag:'CUFF', sets:3, repLow:15, repHigh:15, increment:0, unit:U, perSide:true, region:'cuff', cue:'Elbow pinned to your side, rotate from the shoulder' },
  'triceps-pushdown':        { id:'triceps-pushdown', name:'Triceps Pushdown', flag:'SAFE', sets:2, repLow:12, repHigh:15, increment:5, unit:U, perSide:false, region:'arms', cue:'Elbows locked at your sides' },
  'pallof-press':            { id:'pallof-press', name:'Pallof Press', flag:'SAFE', sets:3, repLow:10, repHigh:10, increment:5, unit:U, perSide:true, region:'core', cue:'Resist the rotation, brace' },

  // ---- Day C ----
  'leg-extension':           { id:'leg-extension', name:'Leg Extension', flag:'SAFE', sets:3, repLow:12, repHigh:15, increment:5, unit:U, perSide:false, region:'lower', cue:'Squeeze at the top, controlled negative' },
  'hip-thrust':              { id:'hip-thrust', name:'Hip Thrust', flag:'SAFE', sets:3, repLow:10, repHigh:12, increment:10, unit:U, perSide:false, region:'lower', cue:'Chin tucked, full lockout, glutes — not low back' },
  'machine-row':             { id:'machine-row', name:'Machine Row', flag:'SAFE', sets:3, repLow:10, repHigh:12, increment:5, unit:U, perSide:false, region:'pull', cue:'Supported pull, full stretch and squeeze' },
  'low-incline-db-press':    { id:'low-incline-db-press', name:'Low-Incline DB Press', flag:'PAIN_FREE_ONLY', sets:2, setsHigh:3, repLow:10, repHigh:12, increment:5, unit:U, perSide:false, region:'push', cue:'~15–30°, elbows ~45°, stop short of pain; skip if it pinches' },
  'reverse-pec-deck':        { id:'reverse-pec-deck', name:'Reverse Pec Deck', flag:'CONTROLLED', sets:3, repLow:15, repHigh:15, increment:5, unit:U, perSide:false, region:'cuff', cue:'Rear delts & posture; light, controlled, pain-free arc' },
  'hammer-curl':             { id:'hammer-curl', name:'Hammer Curl', flag:'SAFE', sets:2, repLow:12, repHigh:12, increment:5, unit:U, perSide:false, region:'arms', cue:'Neutral grip, no swing' },
  'cable-crunch':            { id:'cable-crunch', name:'Cable Crunch', flag:'SAFE', sets:3, repLow:12, repHigh:15, increment:5, unit:U, perSide:false, region:'core', cue:'Crunch from the abs, not the hips' },
};

/** The three full-body program days (ordered exercise ids). */
export const PROGRAM_DAYS = [
  { day:'A', focus:'Lower · Pull · Light press', exercises:['leg-press','chest-supported-db-row','seated-leg-curl','landmine-press','face-pull','db-curl','plank'] },
  { day:'B', focus:'Hinge · Vertical pull · Arms', exercises:['db-rdl','neutral-lat-pulldown','hack-squat-goblet','seated-cable-row','band-external-rotation','triceps-pushdown','pallof-press'] },
  { day:'C', focus:'Balanced full-body', exercises:['leg-extension','hip-thrust','machine-row','low-incline-db-press','reverse-pec-deck','hammer-curl','cable-crunch'] },
];

/**
 * Substitution / regression map (Phase 4 content).
 * kind: 'swap' | 'regression' | 'skip'
 * @type {Record<string, {swap?:string[], regression?:string[], skip?:string}>}
 */
export const SUBSTITUTIONS = {
  'landmine-press': {
    swap: ['Neutral-grip Machine Chest Press'],
    regression: ['Incline push-up to comfortable range'],
    skip: 'Add a Face Pull set',
  },
  'low-incline-db-press': {
    swap: ['Machine Chest Press', 'Low-angle Cable Press'],
    regression: ['Floor Press (limited ROM protects the shoulder)'],
    skip: 'Add a Seated Cable Row set',
  },
  'neutral-lat-pulldown': {
    swap: ['Chest-Supported Row', 'Straight-Arm Pulldown'],
  },
  'reverse-pec-deck': {
    swap: ['Face Pull', 'Band Pull-Apart'],
  },
};

/** Fuel targets (Fuel screen). */
export const FUEL_TARGETS = {
  caloriesOverMaintenance: '+250–400 over maintenance',
  proteinG: 150,             // ≈1 g/lb, split 3–4 meals
  proteinNote: '≈1 g/lb, split 3–4 meals',
  sleepLow: 7, sleepHigh: 9,
  weeklyTrendLow: 0.25, weeklyTrendHigh: 0.5, // lb/week
  bloodworkPanel: 'iron, thyroid, testosterone, vitamin D',
};

export const NON_CLINICAL = 'Training tool, not medical advice — defer to your PT/provider on the shoulder.';
export const APP_NAME = 'Rebuild Protocol';

/** Pretty prescription string, e.g. "3×10–12", "2–3×10–12", "3×15/side", "3×30–45s". */
export function prescription(ex) {
  const setStr = ex.setsHigh ? `${ex.sets}–${ex.setsHigh}` : `${ex.sets}`;
  const repStr = ex.repLow === ex.repHigh ? `${ex.repLow}` : `${ex.repLow}–${ex.repHigh}`;
  const suffix = ex.unit === 'seconds' ? 's' : (ex.perSide ? '/side' : '');
  return `${setStr}×${repStr}${suffix}`;
}
