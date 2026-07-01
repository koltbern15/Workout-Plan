// Engine + trend unit tests. Runs with `node --test` — no dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  suggestProgression, deloadCheck, weeklyTrend, bloodworkFlag,
  epley, brzycki, estimate1RM, platesPerSide, trainingStreak,
} from '../js/engine.js';

const EX = { id: 'x', sets: 3, repLow: 10, repHigh: 12, increment: 5, unit: 'reps', flag: 'SAFE' };

test('first time → conservative, no load increase', () => {
  const s = suggestProgression(EX, null, { weeksIn: 1 });
  assert.equal(s.action, 'first_time');
  assert.equal(s.allowLoadIncrease, false);
});

test('start-light window holds load even when top reps hit (weeks 1–2)', () => {
  const last = { reps: [12, 12, 12], completed: [true, true, true], weight: 100 };
  const s = suggestProgression(EX, last, { weeksIn: 1 });
  assert.equal(s.action, 'start_light');
  assert.equal(s.deltaLb, 0);
});

test('progress when all sets hit high, completed, no pain, RPE<=7', () => {
  const last = { reps: [12, 12, 12], completed: [true, true, true], rpe: [7, 7, 6], weight: 100 };
  const s = suggestProgression(EX, last, { weeksIn: 3 });
  assert.equal(s.action, 'progress');
  assert.equal(s.deltaLb, 5);
  assert.equal(s.targetReps, 10); // reset to bottom of range
});

test('hold when reps inside range but below high', () => {
  const last = { reps: [11, 10, 10], completed: [true, true, true], weight: 100 };
  const s = suggestProgression(EX, last, { weeksIn: 3 });
  assert.equal(s.action, 'hold');
  assert.equal(s.deltaLb, 0);
});

test('RPE >= 9 forces a hold even at top reps', () => {
  const last = { reps: [12, 12, 12], completed: [true, true, true], rpe: [9, 9, 9], weight: 100 };
  const s = suggestProgression(EX, last, { weeksIn: 4 });
  assert.equal(s.action, 'hold');
});

test('pain score >= 3 → regress, never progress', () => {
  const last = { reps: [12, 12, 12], completed: [true, true, true], weight: 100, pain: { score: 4, sharp: false } };
  const s = suggestProgression(EX, last, { weeksIn: 5 });
  assert.equal(s.action, 'regress');
  assert.equal(s.allowLoadIncrease, false);
  assert.equal(s.deltaLb, 0);
});

test('sharp pain → regress regardless of score', () => {
  const last = { reps: [12, 12, 12], completed: [true, true, true], weight: 100, pain: { score: 1, sharp: true } };
  const s = suggestProgression(EX, last, { weeksIn: 5 });
  assert.equal(s.action, 'regress');
});

test('incomplete top set blocks progression', () => {
  const last = { reps: [12, 12, 12], completed: [true, true, false], weight: 100 };
  const s = suggestProgression(EX, last, { weeksIn: 3 });
  assert.notEqual(s.action, 'progress');
});

test('zero-increment movement (band) progresses reps, not load', () => {
  const band = { ...EX, increment: 0, repLow: 15, repHigh: 15 };
  const last = { reps: [15, 15, 15], completed: [true, true, true], weight: null };
  const s = suggestProgression(band, last, { weeksIn: 3 });
  assert.equal(s.action, 'hold');
  assert.equal(s.deltaLb, 0);
});

test('deload every 6 weeks', () => {
  assert.equal(deloadCheck({ weeksIn: 6, recent: [] }).deload, true);
  assert.equal(deloadCheck({ weeksIn: 5, recent: [] }).deload, false);
});

test('deload on 2 consecutive regression/pain sessions', () => {
  const recent = [{ repDrop: true, painElevated: false }, { repDrop: false, painElevated: true }];
  assert.equal(deloadCheck({ weeksIn: 3, recent }).deload, true);
});

test('weekly trend: on-track slope', () => {
  const logs = [
    { date: '2026-01-01', weight: 180.0 },
    { date: '2026-01-08', weight: 180.4 },
    { date: '2026-01-15', weight: 180.8 },
  ];
  const t = weeklyTrend(logs, { low: 0.25, high: 0.5 });
  assert.equal(t.status, 'on_track');
  assert.ok(Math.abs(t.slopePerWeek - 0.4) < 0.05);
});

test('weekly trend: flat for 2+ weeks prompts add food', () => {
  const logs = [
    { date: '2026-01-01', weight: 180.0 },
    { date: '2026-01-08', weight: 180.1 },
    { date: '2026-01-15', weight: 180.0 },
  ];
  const t = weeklyTrend(logs);
  assert.equal(t.status, 'flat');
  assert.match(t.feedback, /food/i);
});

test('weekly trend: under target', () => {
  const logs = [
    { date: '2026-01-01', weight: 180.0 },
    { date: '2026-01-15', weight: 180.1 },
  ];
  const t = weeklyTrend(logs);
  assert.ok(['under', 'flat'].includes(t.status));
});

test('weekly trend: needs two points', () => {
  assert.equal(weeklyTrend([{ date: '2026-01-01', weight: 180 }]).status, 'no_data');
});

test('bloodwork flag: repeated low energy + stuck weight', () => {
  const nut = [{ date: 'a', energy: 2 }, { date: 'b', energy: 1 }, { date: 'c', energy: 2 }];
  const trend = { status: 'flat' };
  assert.equal(bloodworkFlag(nut, trend).flag, true);
});

test('bloodwork flag: not tripped when weight is climbing', () => {
  const nut = [{ date: 'a', energy: 1 }, { date: 'b', energy: 1 }, { date: 'c', energy: 1 }];
  const trend = { status: 'on_track' };
  assert.equal(bloodworkFlag(nut, trend).flag, false);
});

test('1RM estimators sane', () => {
  assert.ok(epley(100, 1) === 100);
  assert.ok(brzycki(100, 1) === 100);
  assert.ok(estimate1RM(100, 5) > 100 && estimate1RM(100, 5) < 125);
});

test('plate calculator: 135 on a 45 bar = 45 per side', () => {
  const r = platesPerSide(135, 45);
  assert.deepEqual(r.perSide, [45]);
  assert.equal(r.leftover, 0);
});

test('plate calculator: unreachable target reports leftover', () => {
  const r = platesPerSide(136, 45);
  assert.ok(r.leftover > 0);
});

test('plate calculator: just the bar', () => {
  const r = platesPerSide(45, 45);
  assert.deepEqual(r.perSide, []);
  assert.equal(r.reachable, 45);
});

test('training streak counts consecutive weeks', () => {
  const sessions = [
    { status: 'completed', date: '2026-01-05' },
    { status: 'completed', date: '2026-01-12' },
    { status: 'completed', date: '2026-01-19' },
  ];
  assert.ok(trainingStreak(sessions, '2026-01-19') >= 1);
});
