// Pure functions for Traffic Light Mood's Trends screen. No DOM, no storage: everything
// here is a function of the check-in list, "today" and the selected range,
// so it can be unit-tested (see tests/trends.test.js).

export const SLOTS = ['morning', 'evening'];
export const VALUE = { up: 2, fine: 1, down: 0 };
export const RANGES = [
  { id: '1m', label: 'Last month', days: 30 },
  { id: '3m', label: 'Last 3 months', days: 91 },
  { id: '6m', label: 'Last 6 months', days: 182 },
  { id: '1y', label: 'Last year', days: 365 },
  { id: 'all', label: 'All time', days: Infinity },
];
// Minimums before a section says anything (decisions not in the handoff; see README).
export const MIN_DAYS_FOR_TRENDS = 7;
export const MIN_DAYS_FOR_SWING = 28;

export const dateKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const weekdayIndex = (d) => (d.getDay() + 6) % 7; // Mon = 0
export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/** Current check-in slot from the clock: morning before 3 pm, evening after. */
export const slotAt = (date) => (date.getHours() < 15 ? 'morning' : 'evening');

/** Group check-ins into a map of dateKey -> { morning, evening }. */
export function indexCheckins(checkins) {
  const map = new Map();
  for (const c of checkins) {
    if (!map.has(c.date)) map.set(c.date, { morning: null, evening: null });
    map.get(c.date)[c.slot] = c.mood;
  }
  return map;
}

export function dayScore(day) {
  if (!day) return null;
  return mean(SLOTS.map((s) => day[s]).filter(Boolean).map((m) => VALUE[m]));
}

export function dayClass(score) {
  if (score === null || score === undefined) return null;
  return score >= 1.34 ? 'up' : score <= 0.66 ? 'down' : 'fine';
}

/**
 * Days in the selected range, oldest first, ending today. The start is
 * clamped to the first check-in, so a new user doesn't see months of blanks.
 */
export function daysInRange(checkins, today, rangeDays) {
  const t = startOfDay(today);
  const map = indexCheckins(checkins);
  if (!map.size) return [];
  const first = parseKey([...map.keys()].sort()[0]);
  const span = Math.round((t - first) / 864e5) + 1;
  const n = Math.max(1, Math.min(span, rangeDays));
  return Array.from({ length: n }, (_, i) => {
    const date = addDays(t, i - n + 1);
    const day = map.get(dateKey(date)) || { morning: null, evening: null };
    return { date, key: dateKey(date), ...day };
  });
}

/** 1. Swing length: best autocorrelation lag (5–21 days) of mean-centred daily scores. */
export function swingLength(scores) {
  const valid = scores.filter((v) => v !== null);
  if (valid.length < MIN_DAYS_FOR_SWING) return null;
  const m = mean(valid);
  const z = scores.map((v) => (v === null ? 0 : v - m));
  const v0 = z.reduce((a, b) => a + b * b, 0);
  if (!v0) return null;
  let best = { lag: 0, r: 0 };
  for (let lag = 5; lag <= 21; lag++) {
    let s = 0;
    for (let i = lag; i < z.length; i++) s += z[i] * z[i - lag];
    if (s / v0 > best.r) best = { lag, r: s / v0 };
  }
  return best.r > 0.15 ? best.lag : null;
}

/** 2. Average run length per class. A missing day breaks a run. */
export function runLengths(classes) {
  const runs = { up: [], fine: [], down: [] };
  let cur = null, len = 0;
  for (const c of [...classes, null]) {
    if (c && c === cur) { len++; continue; }
    if (cur) runs[cur].push(len);
    cur = c; len = c ? 1 : 0;
  }
  const out = {};
  for (const k of Object.keys(runs)) {
    out[k] = runs[k].length ? Math.max(1, Math.round(mean(runs[k]))) : null;
  }
  return out;
}

/** 3. Weekday deltas from the overall mean, Mon–Sun. */
export function averageWeek(days) {
  const scores = days.map(dayScore);
  const overall = mean(scores.filter((v) => v !== null));
  const byWd = [[], [], [], [], [], [], []];
  days.forEach((d, i) => { if (scores[i] !== null) byWd[weekdayIndex(d.date)].push(scores[i]); });
  const deltas = byWd.map((a) => (a.length ? mean(a) - overall : 0));
  const hi = deltas.indexOf(Math.max(...deltas));
  const lo = deltas.indexOf(Math.min(...deltas));
  return { deltas, highest: hi === lo ? null : hi, lowest: hi === lo ? null : lo };
}

/** 4. Which part of the day is better, if the gap is > 0.08. */
export function betterSlot(days) {
  const avg = SLOTS.map((s) => mean(days.map((d) => d[s]).filter(Boolean).map((m) => VALUE[m])));
  if (avg.some((v) => v === null) || Math.abs(avg[0] - avg[1]) <= 0.08) return null;
  return avg[1] > avg[0] ? 'evening' : 'morning';
}

/** 5. Monday-start weeks covering the range, grouped by the month they start in. */
export function weeks(days, today) {
  if (!days.length) return [];
  const byKey = new Map(days.map((d) => [d.key, d]));
  const t = startOfDay(today);
  const lastMonday = addDays(t, -weekdayIndex(t));
  const firstMonday = addDays(days[0].date, -weekdayIndex(days[0].date));
  const out = [];
  for (let w = firstMonday; w <= lastMonday; w = addDays(w, 7)) {
    const scores = Array.from({ length: 7 }, (_, k) => dayScore(byKey.get(dateKey(addDays(w, k))))).filter((v) => v !== null);
    out.push({ start: w, key: dateKey(w), cls: dayClass(mean(scores)) });
  }
  return out;
}

/** Everything the Trends screen shows, for one range. */
export function computeTrends(checkins, today, rangeDays) {
  const days = daysInRange(checkins, today, rangeDays);
  const scores = days.map(dayScore);
  const loggedDays = scores.filter((v) => v !== null).length;
  return {
    days,
    loggedDays,
    ready: loggedDays >= MIN_DAYS_FOR_TRENDS,
    swing: swingLength(scores),
    runs: runLengths(scores.map(dayClass)),
    week: averageWeek(days),
    better: betterSlot(days),
    weeks: weeks(days, today),
  };
}

/** Sample check-ins for the ?demo view: ~10-day swing, Monday dip, slow seasonal wave. */
export function sampleCheckins(today, n = 430, seed = 5) {
  let s = seed;
  const rand = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [];
  for (let i = n; i >= 1; i--) {
    const date = addDays(startOfDay(today), -i), wd = weekdayIndex(date);
    const base = 1.05 + 0.8 * Math.sin((2 * Math.PI * i) / 10) + 0.4 * Math.sin((2 * Math.PI * i) / 70) + (wd === 0 ? -0.45 : wd === 4 || wd === 5 ? 0.2 : 0);
    const pick = (b) => ['down', 'fine', 'up'][Math.max(0, Math.min(2, Math.round(b + (rand() - 0.5) * 1.1)))];
    const m = pick(base), e = pick(base + 0.15);
    const skipE = rand() < 0.06, skipM = rand() < 0.03, skipAll = rand() < 0.02;
    if (!skipM && !skipAll) out.push({ date: dateKey(date), slot: 'morning', mood: m });
    if (!skipE && !skipAll) out.push({ date: dateKey(date), slot: 'evening', mood: e });
  }
  return out;
}
