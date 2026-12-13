import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dayScore, dayClass, runLengths, swingLength, averageWeek, betterSlot, weeks, daysInRange,
  computeTrends, sampleCheckins, dateKey, addDays, slotAt, MIN_DAYS_FOR_SWING,
} from '../app/src/trends.js';
import { parseImport } from '../app/src/store.js';

const SAT = new Date(2026, 11, 5); // Saturday 5 December 2026

test('the check-in window flips at 3 pm', () => {
  assert.equal(slotAt(new Date(2026, 11, 5, 14, 59)), 'morning');
  assert.equal(slotAt(new Date(2026, 11, 5, 15, 0)), 'evening');
});

test('day score is the mean of logged check-ins and ignores missed ones', () => {
  assert.equal(dayScore({ morning: 'up', evening: 'down' }), 1);
  assert.equal(dayScore({ morning: 'up', evening: null }), 2);
  assert.equal(dayScore({ morning: null, evening: null }), null);
});

test('day class thresholds match the handoff', () => {
  assert.equal(dayClass(1.34), 'up');
  assert.equal(dayClass(1.33), 'fine');
  assert.equal(dayClass(0.67), 'fine');
  assert.equal(dayClass(0.66), 'down');
  assert.equal(dayClass(null), null);
});

test('runs group consecutive classes and a missing day breaks a run', () => {
  // up up | gap | up  down down down  fine
  const r = runLengths(['up', 'up', null, 'up', 'down', 'down', 'down', 'fine']);
  assert.equal(r.up, 2);      // runs of 2 and 1 → 1.5 → rounds to 2
  assert.equal(r.down, 3);
  assert.equal(r.fine, 1);
});

test('runs report null for a class that never happens', () => {
  assert.equal(runLengths(['up', 'up']).down, null);
});

test('swing length finds a 10-day cycle', () => {
  const scores = Array.from({ length: 120 }, (_, i) => 1 + Math.sin((2 * Math.PI * i) / 10));
  assert.equal(swingLength(scores), 10);
});

test('swing length stays quiet with too little data or no rhythm', () => {
  assert.equal(swingLength(Array(MIN_DAYS_FOR_SWING - 1).fill(1)), null);
  assert.equal(swingLength(Array(60).fill(1)), null); // flat line: no variance
});

test('average week puts a Monday dip below the line', () => {
  const checkins = [];
  for (let i = 0; i < 28; i++) {
    const d = addDays(SAT, -i);
    const mood = d.getDay() === 1 ? 'down' : 'fine';
    checkins.push({ date: dateKey(d), slot: 'morning', mood });
  }
  const w = averageWeek(daysInRange(checkins, SAT, 91));
  assert.ok(w.deltas[0] < 0);
  assert.equal(w.lowest, 0);
});

test('better part of day needs a gap over 0.08', () => {
  const days = [{ morning: 'fine', evening: 'up' }, { morning: 'fine', evening: 'up' }];
  assert.equal(betterSlot(days), 'evening');
  assert.equal(betterSlot([{ morning: 'up', evening: 'up' }]), null);
});

test('range starts at the first check-in, not months of blanks', () => {
  const checkins = [{ date: dateKey(addDays(SAT, -4)), slot: 'morning', mood: 'up' }];
  assert.equal(daysInRange(checkins, SAT, 91).length, 5);
  assert.equal(daysInRange([], SAT, 91).length, 0);
});

test('weeks are Monday-start and end with the current week', () => {
  const checkins = sampleCheckins(SAT, 60);
  const w = weeks(daysInRange(checkins, SAT, 30), SAT);
  assert.ok(w.every((x) => x.start.getDay() === 1));
  assert.equal(dateKey(w.at(-1).start), '2026-11-30');
});

test('trends are not ready until a week has been logged', () => {
  const six = Array.from({ length: 6 }, (_, i) => ({ date: dateKey(addDays(SAT, -i)), slot: 'morning', mood: 'fine' }));
  assert.equal(computeTrends(six, SAT, 91).ready, false);
  assert.equal(computeTrends(sampleCheckins(SAT), SAT, 365).ready, true);
});

test('sample data has a detectable swing', () => {
  assert.equal(computeTrends(sampleCheckins(SAT), SAT, 365).swing, 10);
});

test('import accepts an export and rejects junk', () => {
  const good = JSON.stringify({ app: 'mood-tap', version: 1, checkins: [{ date: '2026-12-01', slot: 'morning', mood: 'up', at: null }, { date: 'bad', slot: 'x', mood: 'y' }] });
  assert.equal(parseImport(good).length, 1);
  assert.throws(() => parseImport('not json'), /isn't a Traffic Light Mood export/);
  assert.throws(() => parseImport(JSON.stringify({ checkins: [{ date: 'x' }] })), /could be read/);
});
