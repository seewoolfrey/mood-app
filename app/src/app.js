import { RANGES, SLOTS, computeTrends, dateKey, addDays, weekdayIndex, parseKey, slotAt, indexCheckins, dayScore, dayClass, sampleCheckins, MIN_DAYS_FOR_TRENDS } from './trends.js';
import { deviceStore, memoryStore, parseImport } from './store.js';

const MOODS = { up: { label: 'Up', c: 'var(--up)' }, fine: { label: 'Fine', c: 'var(--fine)' }, down: { label: 'Down', c: 'var(--down)' } };
const SLOT_NAME = { morning: 'Morning', evening: 'Evening' }, SLOT_TIME = { morning: 'Before 3 pm', evening: 'After 3 pm' };
const WD = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const WD_FULL = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const $ = (id) => document.getElementById(id);
const pref = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

const demo = new URLSearchParams(location.search).has('demo');
const store = demo ? memoryStore(sampleCheckins(new Date())) : deviceStore;
const state = { tab: pref.get('mt-tab', 'today'), range: pref.get('mt-range', '3m'), menu: false, checkins: [] };
const daysTxt = (n) => `${n} day${n === 1 ? '' : 's'}`;

async function load() { state.checkins = await store.all(); render(); }

/* ---------- Today ---------- */
function renderToday() {
  const now = new Date(), key = dateKey(now), cur = slotAt(now);
  const t = indexCheckins(state.checkins).get(key) || { morning: null, evening: null };
  $('dayName').textContent = now.toLocaleDateString('en-GB', { weekday: 'long' });
  $('dateLabel').textContent = `${now.getDate()} ${MONTHS[now.getMonth()]}`;
  $('chips').innerHTML = SLOTS.map((s) => {
    const m = t[s], passed = s === 'morning' && cur === 'evening';
    const dot = m ? MOODS[m].c : s === cur ? 'var(--ink)' : 'var(--hair)';
    return `<div class="chip"><i class="dot" style="background:${dot}"></i><div><b>${SLOT_NAME[s]}</b><span>${m ? MOODS[m].label : passed ? 'Missed' : SLOT_TIME[s]}</span></div></div>`;
  }).join('');
  const body = $('todayBody');
  if (!t[cur]) {
    body.innerHTML = `<div class="prompt">How's your ${cur}?</div>` +
      ['up', 'fine', 'down'].map((m) => `<button class="tile" data-mood="${m}" style="background:${MOODS[m].c}">${MOODS[m].label}</button>`).join('');
    return;
  }
  let title, sub, bg;
  if (cur === 'morning') { title = 'Morning logged.'; sub = 'Evening opens at 3 pm.'; bg = MOODS[t.morning].c; }
  else {
    const v = SLOTS.map((s) => t[s]).filter(Boolean);
    if (v.every((m) => m === v[0])) { title = `Today: ${MOODS[v[0]].label.toLowerCase()}.`; bg = MOODS[v[0]].c; }
    else { const st = 100 / v.length; title = 'A mixed day.'; bg = `linear-gradient(to bottom,${v.map((m, i) => `${MOODS[m].c} ${i * st}% ${(i + 1) * st}%`).join(',')})`; }
    sub = 'Come back tomorrow.';
  }
  body.innerHTML = `<div class="logged" style="background:${bg}"><h2>${title}</h2><p>${sub}</p></div><button class="pill" id="undo">Change answer</button>`;
}

/* ---------- Trends ---------- */
function renderTrends() {
  const R = RANGES.find((r) => r.id === state.range) || RANGES[1];
  $('rangeLabel').textContent = R.label;
  $('rangeBtn').setAttribute('aria-expanded', state.menu);
  const menu = $('rangeMenu'); menu.hidden = !state.menu;
  menu.innerHTML = RANGES.map((r) => `<button role="menuitemradio" aria-checked="${r.id === state.range}" data-range="${r.id}"><span>${r.label}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${r.id === state.range ? 'currentColor' : 'transparent'}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></button>`).join('');

  const T = computeTrends(state.checkins, new Date(), R.days);
  const out = $('trendsBody');
  if (!T.ready) {
    const total = computeTrends(state.checkins, new Date(), Infinity).loggedDays;
    const left = MIN_DAYS_FOR_TRENDS - Math.min(total, MIN_DAYS_FOR_TRENDS);
    out.innerHTML = `<div class="card"><div class="label">Getting started</div>
      <div class="empty-title">${total === 0 ? 'Trends appear after a week of check-ins.' : `${daysTxt(left)} to go.`}</div>
      <div class="meter" aria-hidden="true"><i style="width:${(Math.min(total, MIN_DAYS_FOR_TRENDS) / MIN_DAYS_FOR_TRENDS) * 100}%"></i></div>
      <p class="hint">${total ? `${daysTxt(total)} logged so far${total >= MIN_DAYS_FOR_TRENDS ? '. Try a longer range.' : '.'}` : 'Tap Up, Fine or Down on the Today tab, morning and evening.'}</p></div>`;
    return;
  }
  const line = (hl, pre, num, post) => `<div class="line" style="--hl:${hl}">${pre}<mark>${num}</mark>${post}</div>`;
  const run = (k, pre, hl) => T.runs[k] ? line(hl, pre, daysTxt(T.runs[k]), '.') : '';
  const swing = T.swing ? line('var(--neutral)', 'Your mood tends to swing up and back down about every ', daysTxt(T.swing), '.') : '<div class="line">No regular swing yet. Keep logging and check back.</div>';
  const W = T.week;
  let wt = W.highest === null ? 'No weekday stands out yet.' : `${WD_FULL[W.highest]} run highest, ${WD_FULL[W.lowest]} lowest.`;
  if (T.better) wt += T.better === 'evening' ? ' Evenings are usually better than mornings.' : ' Mornings are usually better than evenings.';
  const months = [];
  for (const w of T.weeks) {
    const name = R.days > 182 ? `${MONTHS[w.start.getMonth()].slice(0, 3)} ${w.start.getFullYear()}` : MONTHS[w.start.getMonth()];
    if (!months.length || months.at(-1).name !== name) months.push({ name, weeks: [] });
    months.at(-1).weeks.push(w);
  }
  out.innerHTML = `
    <div class="card"><div class="label">Ups and downs</div>${swing}
      ${run('up', "When you're up, it usually lasts about ", 'var(--up)')}
      ${run('down', "When you're down, it usually lasts about ", 'var(--down)')}
      ${run('fine', "In between, you're fine for about ", 'var(--fine)')}</div>
    <div class="card"><div class="label">Your average week</div><div class="wk">${W.deltas.map((d, i) => {
      const p = Math.min(100, (Math.abs(d) / 0.6) * 100).toFixed(1) + '%';
      return `<div class="col"><div class="bars"><div><i style="height:${d > 0 ? p : 0};background:var(--up);border-radius:6px 6px 0 0"></i></div><div><i style="height:${d < 0 ? p : 0};background:var(--down);border-radius:0 0 6px 6px"></i></div></div><small>${WD[i]}</small></div>`;
    }).join('')}</div><div class="wtext">${wt}</div></div>
    <div class="card"><div class="label">Weeks</div>${months.map((m) => `<div class="month"><b>${m.name}</b><div class="blocks">${m.weeks.map((w) =>
      `<button class="blk${w.cls ? '' : ' empty'}" data-week="${w.key}" aria-label="Week of ${w.start.getDate()} ${MONTHS[w.start.getMonth()]}, ${w.cls ? MOODS[w.cls].label : 'no check-ins'}" style="${w.cls ? `background:${MOODS[w.cls].c}` : ''}"></button>`).join('')}</div></div>`).join('')}
      <div class="legend"><span><i class="dot" style="background:var(--up)"></i>Up</span><span><i class="dot" style="background:var(--fine)"></i>Fine</span><span><i class="dot" style="background:var(--down)"></i>Down</span></div>
      <p class="hint">Tap a week to see its days.</p></div>`;
}

/* ---------- Week sheet ---------- */
let lastWeek = null;
function openWeek(k) {
  lastWeek = k;
  const start = parseKey(k), end = addDays(start, 6), today = new Date(), byKey = indexCheckins(state.checkins);
  const days = Array.from({ length: 7 }, (_, i) => { const dt = addDays(start, i); return { dt, rec: byKey.get(dateKey(dt)), future: dt > today }; });
  const counts = { up: 0, fine: 0, down: 0 };
  days.forEach((x) => { const c = dayClass(dayScore(x.rec)); if (c) counts[c]++; });
  const logged = counts.up + counts.fine + counts.down;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  const half = (x, s) => x.future ? '<div class="half future"></div>' : x.rec && x.rec[s] ? `<div class="half" style="background:${MOODS[x.rec[s]].c}" title="${SLOT_NAME[s]}: ${MOODS[x.rec[s]].label}"></div>` : '<div class="half none"></div>';
  $('sheet').innerHTML = `<div class="grab"></div>
    <div class="shead"><div><h3 id="sTitle">${start.getDate()} ${MONTHS[start.getMonth()].slice(0, 3)} – ${end.getDate()} ${MONTHS[end.getMonth()].slice(0, 3)}</h3><p>${logged ? `${counts.up} up · ${counts.fine} fine · ${counts.down} down` : 'Nothing logged'}</p></div>
    <button class="x" id="closeSheet" aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>
    <div class="days">${days.map((x) => `<div class="dcol"><small>${WD[weekdayIndex(x.dt)]}</small>${half(x, 'morning')}${half(x, 'evening')}<em>${x.dt.getDate()}</em></div>`).join('')}</div>
    <div class="key"><span>Top: morning · Bottom: evening</span><span>Outline: missed</span></div>
    ${logged ? `<div class="verdict">Mostly ${top} this week.</div>` : ''}`;
  $('scrim').hidden = false;
  $('closeSheet').focus();
}
function closeWeek() {
  $('scrim').hidden = true;
  document.querySelector(`[data-week="${lastWeek}"]`)?.focus();
}

/* ---------- Data export / import ---------- */
function download(name, type, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportData(kind) {
  const rows = [...state.checkins].sort((a, b) => (a.date + a.slot).localeCompare(b.date + b.slot)).map(({ date, slot, mood, at }) => ({ date, slot, mood, at: at || null }));
  const stamp = dateKey(new Date());
  if (kind === 'json') download(`traffic-light-mood-${stamp}.json`, 'application/json', JSON.stringify({ app: 'mood-tap', version: 1, checkins: rows }, null, 1));
  else download(`traffic-light-mood-${stamp}.csv`, 'text/csv', 'date,slot,mood,logged_at\n' + rows.map((r) => [r.date, r.slot, r.mood, r.at || ''].join(',')).join('\n'));
  $('dataNote').textContent = `Exported ${rows.length} check-ins.`;
}
async function importData(file) {
  try {
    const records = parseImport(await file.text());
    await store.replaceAll(records);
    await load();
    $('dataNote').textContent = `Imported ${records.length} check-ins. This replaced what was on this device.`;
  } catch (e) { $('dataNote').textContent = e.message; }
}

/* ---------- Shell ---------- */
function render() {
  $('demoBanner').hidden = !demo;
  $('todayScreen').hidden = state.tab !== 'today';
  $('trendsScreen').hidden = state.tab !== 'trends';
  document.querySelectorAll('[data-tab]').forEach((b) => (b.dataset.tab === state.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  renderToday(); renderTrends();
  pref.set('mt-tab', state.tab); pref.set('mt-range', state.range);
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button');
  if (state.menu && !e.target.closest('.picker')) { state.menu = false; renderTrends(); }
  if (!t) { if (e.target === $('scrim')) closeWeek(); return; }
  if (t.dataset.tab) { state.tab = t.dataset.tab; state.menu = false; render(); }
  else if (t.dataset.mood) { const n = new Date(); await store.put(dateKey(n), slotAt(n), t.dataset.mood); await load(); }
  else if (t.id === 'undo') { const n = new Date(); await store.remove(dateKey(n), slotAt(n)); await load(); }
  else if (t.id === 'rangeBtn') { state.menu = !state.menu; renderTrends(); if (state.menu) $('rangeMenu').querySelector('[aria-checked=true]').focus(); }
  else if (t.dataset.range) { state.range = t.dataset.range; state.menu = false; render(); $('rangeBtn').focus(); }
  else if (t.dataset.week) openWeek(t.dataset.week);
  else if (t.id === 'closeSheet') closeWeek();
  else if (t.id === 'exportJson') exportData('json');
  else if (t.id === 'exportCsv') exportData('csv');
});
$('importFile').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) importData(f); e.target.value = ''; });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('scrim').hidden) closeWeek();
  else if (state.menu) { state.menu = false; renderTrends(); $('rangeBtn').focus(); }
});
// The 3 pm window and midnight rollover come from the clock: re-render each minute and on return to the app.
setInterval(renderToday, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });

/* ---------- Install (Chrome on Android and desktop fire beforeinstallprompt when the app can be installed) ---------- */
// Without that event (in-app browsers, a prompt Chrome is holding back, or iOS), show how to install by hand instead.
let installEvent = null, showHowTo = false;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ua = navigator.userAgent;
const HOW_TO = /iPhone|iPad/.test(ua) ? 'To install: tap Share, then Add to Home Screen.'
  : /Android/.test(ua) ? 'To install: open this page in Chrome, tap ⋮, then Add to home screen.' : '';
function renderInstall() {
  const can = !!installEvent, dismissed = pref.get('mt-install-dismissed', '') === '1';
  $('installBar').hidden = standalone || dismissed || !(can || (showHowTo && HOW_TO));
  $('installText').textContent = can ? 'Add Traffic Light Mood to your home screen.' : HOW_TO;
  $('installBar').querySelector('.install-btn').hidden = !can;
  $('installPill').hidden = !can;
}
if (!standalone && !demo) setTimeout(() => { showHowTo = true; renderInstall(); }, 2500);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; renderInstall(); });
window.addEventListener('appinstalled', () => { installEvent = null; renderInstall(); });
document.addEventListener('click', async (e) => {
  if (e.target.closest('#installDismiss')) { pref.set('mt-install-dismissed', '1'); renderInstall(); return; }
  if (!e.target.closest('[data-install]') || !installEvent) return;
  const ev = installEvent;
  await ev.prompt();
  const { outcome } = await ev.userChoice;
  if (outcome === 'accepted') installEvent = null;
  renderInstall();
});

if ('serviceWorker' in navigator && !demo) navigator.serviceWorker.register('sw.js').catch(() => {});
load().catch(() => { $('todayBody').innerHTML = '<p class="hint">This browser blocked storage, so check-ins can\'t be saved here.</p>'; });
