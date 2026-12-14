/* Spendlog. Everything runs and stays on this device: no accounts, no network calls.
   Data lives in IndexedDB (see db.js). */

import {
  CATEGORIES, CAT_BY_ID, CURRENCIES, catIcon, ui, esc, uid, setCurrency, currencySymbol,
  fmtMoney, moneyHtml, fmtInputAmount, minorFromStr, strFromMinor, startOfDay, monthStart,
  daysInMonth, ymOf, dayLabel, fmtTime, fmtDayShort, fmtMonthYear, fmtMonthName, whenLabel,
  toLocalInput, fromLocalInput, ymd, hm,
} from './data.js';
import * as DB from './db.js';
import { readMessage, suggestFor, normKey, SMS_KEYWORDS } from './sms.js';

/* ---------- State ------------------------------------------------------ */

const DEFAULTS = { currency: 'INR', budget: 0, tapSave: true, quickAdd: true, theme: 'system' };
const S = {
  tab: 'home',
  expenses: [], // newest first
  settings: { ...DEFAULTS },
  learn: {},
  vm: ymOf(Date.now()), // month shown on History and Insights
  q: '',
  filter: 'all',
  persistent: true,
  persisted: null,
  lastBackup: 0,
  installDismissed: false,
  backupSnooze: 0,
  guideOpen: false,
  scroll: {},
  hiddenAt: 0,
};

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const tabsEl = $('#tabs');
const sheet = $('#sheet');
const confirmDlg = $('#confirm');
const toastRoot = $('#toast-root');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sumOf = (list) => list.reduce((t, e) => t + e.amount, 0);
const lc = (s) => String(s || '').toLowerCase();

const isStandalone = () =>
  navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/* ---------- Data helpers --------------------------------------------- */

function validExpense(x) {
  if (!x || typeof x !== 'object') return null;
  const amount = Number(x.amount);
  const ts = Number(x.ts);
  if (!Number.isInteger(amount) || amount < 1 || amount > 1e11) return null;
  if (!Number.isFinite(ts) || ts < 0 || ts > 4.1e12) return null;
  if (!CAT_BY_ID[x.cat]) return null;
  const id = typeof x.id === 'string' && x.id && x.id.length <= 64 ? x.id : uid();
  const note = typeof x.note === 'string' ? x.note.slice(0, 120) : '';
  return { id, amount, cat: x.cat, note, ts, src: x.src === 'sms' ? 'sms' : 'manual' };
}

const byNewest = (a, b) => b.ts - a.ts;

function upsertLocal(rec) {
  const i = S.expenses.findIndex((e) => e.id === rec.id);
  if (i >= 0) S.expenses[i] = rec;
  else S.expenses.push(rec);
  S.expenses.sort(byNewest);
}
const removeLocal = (id) => {
  S.expenses = S.expenses.filter((e) => e.id !== id);
};

function entriesOf(y, m) {
  const a = monthStart(y, m);
  const b = monthStart(y, m + 1);
  const out = [];
  for (const e of S.expenses) {
    if (e.ts >= b) continue;
    if (e.ts < a) break;
    out.push(e);
  }
  return out;
}

function statsOf(y, m, upToDay = 0) {
  const byCat = {};
  const byDay = new Array(daysInMonth(y, m) + 1).fill(0);
  let total = 0;
  let count = 0;
  for (const e of entriesOf(y, m)) {
    const day = new Date(e.ts).getDate();
    if (upToDay && day > upToDay) continue;
    total += e.amount;
    count++;
    byCat[e.cat] = (byCat[e.cat] || 0) + e.amount;
    byDay[day] += e.amount;
  }
  return { total, count, byCat, byDay };
}

const prevMonth = (y, m) => (m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 });
const nextMonth = (y, m) => (m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 });
const isCurrentMonth = (y, m) => {
  const n = ymOf(Date.now());
  return n.y === y && n.m === m;
};
function canGoNext(y, m) {
  const latest = Math.max(Date.now(), S.expenses[0]?.ts || 0);
  return monthStart(y, m + 1) <= latest;
}

const whenText = (ts) => {
  const d = dayLabel(ts);
  return `${d === 'Today' || d === 'Yesterday' ? d.toLowerCase() : d} at ${fmtTime(ts)}`;
};

const titleOf = (e) => e.note || CAT_BY_ID[e.cat].label;

/* ---------- Settings, theme, persistence ------------------------------- */

const PAPER = { light: '#F1F5EC', dark: '#10172A' };

function applyTheme() {
  const t = S.settings.theme;
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t;
  else delete root.dataset.theme;
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m, i) => {
    if (i) m.remove();
    else {
      m.removeAttribute('media');
      m.setAttribute('content', dark ? PAPER.dark : PAPER.light);
    }
  });
}

function applySettings() {
  setCurrency(S.settings.currency);
  applyTheme();
}

async function saveSettings() {
  try {
    await DB.setMeta('settings', S.settings);
  } catch {
    toast('Couldn’t save that setting.');
  }
}

async function saveLearn(note, cat) {
  const key = normKey(note);
  if (!key || key.length < 2) return;
  delete S.learn[key];
  S.learn[key] = cat;
  const keys = Object.keys(S.learn);
  if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete S.learn[k];
  try {
    await DB.setMeta('learn', S.learn);
  } catch {
    /* best effort */
  }
}

/* ---------- Toast and confirm ---------------------------------------- */

let toastTimer = 0;
function toast(msg, action) {
  clearTimeout(toastTimer);
  toastRoot.innerHTML = `<div class="toast" role="status"><span>${esc(msg)}</span>${
    action ? `<button type="button" class="toast-act">${esc(action.label)}</button>` : ''
  }</div>`;
  const el = toastRoot.firstElementChild;
  if (action) {
    $('.toast-act', el).addEventListener('click', () => {
      clearTimeout(toastTimer);
      toastRoot.innerHTML = '';
      action.run();
    });
  }
  toastTimer = setTimeout(() => {
    toastRoot.innerHTML = '';
  }, action ? 6000 : 3200);
}

function confirmBox({ title, body, ok = 'OK', danger = false }) {
  return new Promise((resolve) => {
    confirmDlg.innerHTML = `<div class="cf-in">
      <h2 id="cf-title">${esc(title)}</h2>
      <p>${esc(body)}</p>
      <div class="cf-btns">
        <button type="button" class="btn" data-v="cancel">Cancel</button>
        <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-v="ok">${esc(ok)}</button>
      </div></div>`;
    const done = () => {
      confirmDlg.removeEventListener('close', done);
      resolve(confirmDlg.returnValue === 'ok');
    };
    confirmDlg.returnValue = 'cancel';
    confirmDlg.addEventListener('close', done);
    confirmDlg.querySelectorAll('[data-v]').forEach((b) =>
      b.addEventListener('click', () => confirmDlg.close(b.dataset.v)),
    );
    confirmDlg.showModal();
  });
}

/* ---------- Pieces of markup ------------------------------------------ */

const money = (minor, opts) => moneyHtml(minor, opts);

function monthNav(y, m) {
  const next = canGoNext(y, m);
  return `<header class="mnav">
    <h1><button type="button" class="mtitle" data-act="this-month" aria-label="${esc(fmtMonthYear(y, m))}. Tap to jump to this month.">${esc(fmtMonthYear(y, m))}</button></h1>
    <button type="button" class="ibtn" data-act="prev-month" aria-label="Previous month">${ui('left', 22)}</button>
    <button type="button" class="ibtn" data-act="next-month" aria-label="Next month" ${next ? '' : 'disabled'}>${ui('right', 22)}</button>
  </header>`;
}

/** "12% more than the first 14 days of November." */
function compareText(total, prevTotal, span) {
  if (!(prevTotal > 0) || !(total > 0)) return '';
  const ratio = total / prevTotal;
  if (ratio >= 4) return `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)} times what you spent in ${span}.`;
  const pct = Math.round((ratio - 1) * 100);
  if (pct === 0) return `About the same as ${span}.`;
  return `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than ${span}.`;
}

function rowHtml(e, { showDay = false, tint = false } = {}) {
  const c = CAT_BY_ID[e.cat];
  const when = showDay ? whenText(e.ts) : fmtTime(e.ts);
  const sub = e.note ? `${c.label}, ${when}` : when;
  return `<button type="button" class="row" data-act="edit" data-id="${esc(e.id)}">
    <span class="mi${tint ? ' tint' : ''}">${catIcon(e.cat, 24)}</span>
    <span class="mid"><span class="t">${esc(titleOf(e))}</span><span class="s">${esc(sub)}</span></span>
    <span class="amt">${money(e.amount, { slot: true })}</span>
  </button>`;
}

const emptyBlock = (title, body, withButton) => `<div class="empty">
  <p class="et">${esc(title)}</p><p class="eb">${esc(body)}</p>
  ${withButton ? '<button type="button" class="btn primary" data-act="open-add">Add an expense</button>' : ''}</div>`;

/* ---------- Home ------------------------------------------------------- */

function installBanner() {
  if (S.installDismissed || isStandalone() || !isIOS()) return '';
  return `<aside class="banner">
    <p class="bt">Add Spendlog to your Home Screen</p>
    <p class="bb">Tap the Share button in Safari, then Add to Home Screen. Entries you make here in Safari stay in Safari and won’t appear in the installed app.</p>
    <button type="button" class="linkbtn" data-act="dismiss-install">Dismiss</button>
  </aside>`;
}

function storageBanner() {
  if (S.persistent) return '';
  return `<aside class="banner warn" role="alert">
    <p class="bt">This browser can’t store data right now</p>
    <p class="bb">Entries will be lost when you close Spendlog. Turn off private browsing, then reopen the app. Export a copy from Settings to be safe.</p>
  </aside>`;
}

function backupBanner() {
  if (S.expenses.length < 20 || S.backupSnooze > Date.now()) return '';
  if (S.lastBackup && Date.now() - S.lastBackup < 30 * 864e5) return '';
  return `<aside class="banner">
    <p class="bt">Back up your log</p>
    <p class="bb">${S.lastBackup ? 'Your last backup is over a month old.' : 'You haven’t made a backup yet.'} Everything lives only on this iPhone, so save a copy somewhere safe, like the Files app.</p>
    <button type="button" class="linkbtn" data-act="backup">Back up now</button>
    <button type="button" class="linkbtn" data-act="snooze-backup">Remind me later</button>
  </aside>`;
}

function renderHome() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const dom = now.getDate();
  const cur = statsOf(y, m);
  const pm = prevMonth(y, m);
  const prev = statsOf(pm.y, pm.m, dom);
  const today = cur.byDay[dom];
  const whole = (minor) => Math.round(minor / 100) * 100;
  const avg = whole(cur.total / dom);
  const budget = S.settings.budget;
  const recent = S.expenses.slice(0, 8);

  const delta =
    dom > 1
      ? compareText(cur.total, prev.total, `the first ${dom} days of ${fmtMonthName(pm.y, pm.m)}`)
      : '';

  let pace = '';
  if (dom >= 3 && cur.total > 0) {
    pace = `<div class="srow"><span>On pace for the month</span><span class="v">${money(whole((cur.total / dom) * daysInMonth(y, m)))}</span></div>`;
  }

  let budgetBlock = '';
  if (budget > 0) {
    const used = Math.min(1, cur.total / budget);
    const over = cur.total > budget;
    budgetBlock = `<div class="budget">
      <div class="srow"><span>Budget</span><span class="v">${money(budget)}</span></div>
      <div class="meter ${over ? 'over' : ''}" role="img" aria-label="${Math.round((cur.total / budget) * 100)} percent of budget used"><i style="width:${(used * 100).toFixed(1)}%"></i></div>
      <p class="bnote ${over ? 'over' : ''}">${
        over ? `${esc(fmtMoney(cur.total - budget))} over budget.` : `${esc(fmtMoney(budget - cur.total))} left this month.`
      }</p>
    </div>`;
  }

  const body = S.expenses.length
    ? `<section class="hero">
        <p class="lbl">Spent in ${esc(fmtMonthName(y, m))}</p>
        <p class="total"><span class="total-in">${money(cur.total)}</span></p>
        ${delta ? `<p class="delta">${esc(delta)}</p>` : ''}
      </section>
      <section class="sum">
        <div class="srow"><span>Today</span><span class="v">${money(today)}</span></div>
        <div class="srow"><span>Daily average</span><span class="v">${money(avg)}</span></div>
        ${pace}
      </section>
      ${budgetBlock}
      <div class="sechead"><h2>Recent</h2><button type="button" class="linkbtn" data-act="go-history">See all</button></div>
      <div class="list">${recent.map((e) => rowHtml(e, { showDay: true })).join('')}</div>`
    : `<section class="hero">
        <p class="lbl">Spent in ${esc(fmtMonthName(y, m))}</p>
        <p class="total"><span class="total-in">${money(0)}</span></p>
      </section>
      ${emptyBlock('Nothing logged yet', 'Tap the yellow plus, type the amount, then tap a category. Everything stays on this iPhone.', true)}`;

  return `<div class="page home">${storageBanner()}${backupBanner()}${installBanner()}${body}</div>`;
}

/* ---------- History ---------------------------------------------------- */

function chipsHtml() {
  const chip = (id, label) =>
    `<button type="button" class="chip" data-act="filter" data-cat="${id}" aria-pressed="${S.filter === id}">${esc(label)}</button>`;
  return chip('all', 'All') + CATEGORIES.map((c) => chip(c.id, c.label)).join('');
}

function historyList() {
  const { y, m } = S.vm;
  const monthList = entriesOf(y, m);
  let list = monthList;
  if (S.filter !== 'all') list = list.filter((e) => e.cat === S.filter);
  const q = lc(S.q).trim();
  if (q) {
    list = list.filter(
      (e) =>
        lc(e.note).includes(q) ||
        lc(CAT_BY_ID[e.cat].label).includes(q) ||
        String(e.amount / 100).includes(q),
    );
  }
  if (!monthList.length) {
    return emptyBlock(`Nothing logged in ${fmtMonthName(y, m)}`, 'Expenses you add for this month will show up here.', isCurrentMonth(y, m));
  }
  if (!list.length) return emptyBlock('No matches', 'Clear the search or choose All to see every entry this month.', false);

  const head = `<p class="count">${list.length} ${list.length === 1 ? 'entry' : 'entries'} totalling ${money(sumOf(list))}</p>`;
  let out = '';
  let group = [];
  let day = null;
  const flush = () => {
    if (!group.length) return;
    out += `<section class="day"><div class="dayhead"><h2>${esc(dayLabel(group[0].ts))}</h2><span class="dt">${money(sumOf(group))}</span></div>${group
      .map((e) => rowHtml(e))
      .join('')}</section>`;
    group = [];
  };
  for (const e of list) {
    const d = startOfDay(e.ts);
    if (d !== day) {
      flush();
      day = d;
    }
    group.push(e);
  }
  flush();
  return head + out;
}

function renderHistory() {
  const { y, m } = S.vm;
  return `<div class="page">
    ${monthNav(y, m)}
    <div class="search">
      <span class="si">${ui('search', 20)}</span>
      <input id="q" type="search" inputmode="search" enterkeyhint="search" placeholder="Search notes" aria-label="Search notes" autocomplete="off" autocorrect="off" spellcheck="false" value="${esc(S.q)}">
    </div>
    <div class="chips" role="group" aria-label="Filter by category" id="chips">${chipsHtml()}</div>
    <div id="hist-list">${historyList()}</div>
  </div>`;
}

/* ---------- Insights --------------------------------------------------- */

function dailyChart(stats, y, m) {
  const n = daysInMonth(y, m);
  const W = 320;
  const H = 128;
  const top = 10;
  const bottom = 20;
  const plotH = H - top - bottom;
  const max = Math.max(...stats.byDay.slice(1), 1);
  const bw = W / n;
  const gap = Math.min(2, bw * 0.22);
  const elapsed = isCurrentMonth(y, m) ? new Date().getDate() : n;
  const avg = stats.total / elapsed;
  const avgY = top + plotH - (avg / max) * plotH;
  let bars = '';
  let hits = '';
  for (let d = 1; d <= n; d++) {
    const v = stats.byDay[d];
    const h = (v / max) * plotH;
    const x = (d - 1) * bw + gap / 2;
    if (v) bars += `<rect class="bar" data-day="${d}" x="${x.toFixed(2)}" y="${(top + plotH - h).toFixed(2)}" width="${(bw - gap).toFixed(2)}" height="${Math.max(h, 1.5).toFixed(2)}"/>`;
    hits += `<rect class="hit" data-act="bar" data-day="${d}" x="${((d - 1) * bw).toFixed(2)}" y="0" width="${bw.toFixed(2)}" height="${H}"/>`;
  }
  const ticks = [1, 8, 15, 22, n]
    .filter((d, i, a) => a.indexOf(d) === i)
    .map((d) => `<text x="${((d - 0.5) * bw).toFixed(2)}" y="${H - 5}" text-anchor="${d === n ? 'end' : d === 1 ? 'start' : 'middle'}">${d}</text>`)
    .join('');
  const peak = stats.byDay.indexOf(Math.max(...stats.byDay.slice(1)), 1);
  const label = stats.total
    ? `Daily spending for ${fmtMonthYear(y, m)}. Highest on day ${peak}, ${fmtMoney(stats.byDay[peak])}. Average ${fmtMoney(Math.round(avg))} a day.`
    : 'No spending this month.';
  return `<svg class="daily" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
    <line class="base" x1="0" x2="${W}" y1="${top + plotH}" y2="${top + plotH}"/>
    ${bars}
    ${stats.total ? `<line class="avg" x1="0" x2="${W}" y1="${avgY.toFixed(2)}" y2="${avgY.toFixed(2)}"/>` : ''}
    ${ticks}${hits}</svg>
    <p class="cap" id="day-cap">${stats.total ? `Dashed line is the daily average, ${esc(fmtMoney(Math.round(avg)))}. Tap a bar for that day.` : ''}</p>`;
}

function renderInsights() {
  const { y, m } = S.vm;
  const st = statsOf(y, m);
  const list = entriesOf(y, m);
  const nav = monthNav(y, m);
  if (!st.count) {
    return `<div class="page">${nav}${emptyBlock(`Nothing logged in ${fmtMonthName(y, m)}`, 'Add a few expenses and this page will show where the money went.', isCurrentMonth(y, m))}</div>`;
  }

  const pm = prevMonth(y, m);
  const cur = isCurrentMonth(y, m);
  const dom = new Date().getDate();
  const prev = statsOf(pm.y, pm.m, cur ? dom : 0);
  const cmp =
    cur && dom === 1
      ? ''
      : compareText(st.total, prev.total, cur ? `the first ${dom} days of ${fmtMonthName(pm.y, pm.m)}` : fmtMonthName(pm.y, pm.m));

  const cats = Object.entries(st.byCat).sort((a, b) => b[1] - a[1]);
  const stack = cats
    .map(([id, v]) => `<i style="flex:${v};background:${CAT_BY_ID[id].color}" title="${esc(CAT_BY_ID[id].label)}"></i>`)
    .join('');
  const catRows = cats
    .map(([id, v]) => {
      const c = CAT_BY_ID[id];
      const pct = (v / st.total) * 100;
      return `<button type="button" class="row catrow" data-act="see-cat" data-cat="${id}" style="--c:${c.color}">
        <span class="mi">${catIcon(id, 24)}</span>
        <span class="mid"><span class="t">${esc(c.label)}</span>
          <span class="bar-track"><i style="width:${Math.max(pct, 1.5).toFixed(1)}%"></i></span></span>
        <span class="amt">${money(v, { slot: true })}<span class="pct">${pct < 1 ? '<1' : Math.round(pct)}%</span></span>
      </button>`;
    })
    .join('');

  const big = list.reduce((a, b) => (b.amount > a.amount ? b : a), list[0]);

  const places = new Map();
  for (const e of list) {
    const k = normKey(e.note);
    if (!k) continue;
    const p = places.get(k) || { name: e.note, total: 0, n: 0 };
    p.total += e.amount;
    p.n++;
    places.set(k, p);
  }
  const top = [...places.values()].sort((a, b) => b.total - a.total).slice(0, 5);
  const placesBlock =
    top.length >= 3
      ? `<div class="sechead"><h2>Where most of it went</h2></div><div class="list">${top
          .map(
            (p) => `<div class="row static"><span class="mid"><span class="t">${esc(p.name)}</span><span class="s">${p.n} ${p.n === 1 ? 'entry' : 'entries'}</span></span><span class="amt">${money(p.total, { slot: true })}</span></div>`,
          )
          .join('')}</div>`
      : '';

  return `<div class="page">
    ${nav}
    <section class="hero small">
      <p class="lbl">Spent in ${esc(fmtMonthName(y, m))}</p>
      <p class="total"><span class="total-in">${money(st.total)}</span></p>
      <p class="delta">${st.count} ${st.count === 1 ? 'entry' : 'entries'}${cmp ? `. ${esc(cmp)}` : '.'}</p>
    </section>
    <div class="sechead"><h2>By category</h2></div>
    <div class="stack" role="img" aria-label="Share of spending by category">${stack}</div>
    <div class="list">${catRows}</div>
    <div class="sechead"><h2>Day by day</h2></div>
    <div class="chart">${dailyChart(st, y, m)}</div>
    <div class="sechead"><h2>Biggest expense</h2></div>
    <div class="list">${rowHtml(big, { showDay: true })}</div>
    ${placesBlock}
  </div>`;
}

/* ---------- Settings --------------------------------------------------- */

function appLink() {
  const path = location.pathname.replace(/index\.html$/, '');
  return `webapp://${location.host}${path}`;
}

function storageNote() {
  if (!S.persistent) return 'This browser isn’t letting Spendlog store data, so entries only last until you close the app.';
  if (S.persisted === true) return 'Stored on this iPhone only. iOS has marked this storage as protected.';
  return 'Stored on this iPhone only. If you delete the app or clear website data, the log goes with it, so export a backup now and then.';
}

function backupNote() {
  if (!S.lastBackup) return S.expenses.length ? 'You haven’t made a backup yet.' : '';
  const days = Math.floor((Date.now() - S.lastBackup) / 864e5);
  return `Last backup: ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}.`;
}

function renderSettings() {
  const s = S.settings;
  const link = appLink();
  return `<div class="page">
    <header class="ptitle"><h1>Settings</h1></header>

    <div class="sechead"><h2>Preferences</h2></div>
    <div class="list">
      <div class="srow"><label for="set-currency">Currency</label>
        <select id="set-currency" data-set="currency">${CURRENCIES.map((c) => `<option value="${c.code}" ${c.code === s.currency ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></div>
      <p class="fine">Changing the currency only changes the symbol. Amounts aren’t converted.</p>
      <div class="srow"><label for="set-budget">Monthly budget</label>
        <span class="inwrap"><span class="cur">${esc(currencySymbol())}</span><input id="set-budget" data-set="budget" type="text" inputmode="decimal" placeholder="None" autocomplete="off" value="${s.budget ? esc(strFromMinor(s.budget)) : ''}"></span></div>
      <div class="srow"><label for="set-theme">Appearance</label>
        <select id="set-theme" data-set="theme">${[['system', 'Match iPhone'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<option value="${v}" ${v === s.theme ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <label class="srow tickrow"><span>Tap a category to save<small>Skips the Save button when you add an expense.</small></span>
        <input class="tick" type="checkbox" data-set="tapSave" ${s.tapSave ? 'checked' : ''}></label>
      <label class="srow tickrow"><span>Open on the Add screen<small>Spendlog starts ready for a new expense.</small></span>
        <input class="tick" type="checkbox" data-set="quickAdd" ${s.quickAdd ? 'checked' : ''}></label>
    </div>

    <div class="sechead"><h2>Log from text messages</h2></div>
    <details class="guide" id="guide" ${S.guideOpen ? 'open' : ''}>
      <summary>Set up the Shortcuts automations</summary>
      <p class="fine">iOS doesn’t let apps read your messages. Instead, a Shortcuts automation reacts to a matching text, copies it, and opens Spendlog. You tap Paste SMS and Spendlog reads the amount and shop from it.</p>
      <ol class="steps">
        <li>Add Spendlog to your Home Screen first.</li>
        <li>Open Shortcuts, go to Automation, tap New Automation, then choose Message.</li>
        <li>Under Message Contains, type one of the words below. You need one automation per word.</li>
        <li>Choose Run Immediately (or turn off Ask Before Running).</li>
        <li>Add the action Copy to Clipboard and set its input to Shortcut Input.</li>
        <li>Add the action Open URLs and paste this link:
          <span class="linkrow"><code>${esc(link)}</code><button type="button" class="btn small" data-act="copy" data-copy="${esc(link)}">${ui('copy', 18)}<span>Copy</span></button></span></li>
        <li>When a text arrives, Spendlog opens. Tap Paste SMS, then tap the small Paste button iOS shows. iOS asks for that tap every time.</li>
      </ol>
      <p class="fine">Words to listen for. Tap one to copy it.</p>
      <div class="words">${SMS_KEYWORDS.map((w) => `<button type="button" data-act="copy" data-copy="${esc(w)}">${esc(w)}</button>`).join('')}</div>
      <p class="fine">If Spendlog doesn’t open by itself, open it from its icon. The text is already on the clipboard, so Paste SMS still works. The link above isn’t an official Apple feature, and some people report it no longer opens Home Screen apps on iOS 26. If it fails, delete the Open URLs action and open Spendlog yourself after each text.</p>
    </details>

    <div class="sechead"><h2>Your data</h2></div>
    <p class="fine pad">${esc(storageNote())}</p>
    <div class="list">
      <button type="button" class="srow btnrow" data-act="export-csv"><span>Export as spreadsheet (CSV)</span>${ui('download', 20)}</button>
      <button type="button" class="srow btnrow" data-act="backup"><span>Back up everything (JSON)</span>${ui('download', 20)}</button>
      <button type="button" class="srow btnrow" data-act="restore"><span>Restore from a backup</span>${ui('upload', 20)}</button>
      <input id="restore-file" type="file" accept=".json,.txt,application/json,text/plain" hidden>
      <button type="button" class="srow btnrow danger" data-act="erase"><span>Erase everything</span>${ui('trash', 20)}</button>
    </div>
    <p class="fine pad" id="backup-note">${esc(backupNote())}</p>

    <div class="sechead"><h2>About</h2></div>
    <p class="fine pad">Spendlog 1.0. No accounts, no tracking, no network requests once it’s installed. Numerals set in Zilla Slab (SIL Open Font License).</p>
  </div>`;
}

/* ---------- Render and tabs ------------------------------------------- */

const VIEWS = { home: renderHome, history: renderHistory, insights: renderInsights, settings: renderSettings };
const TABS = [
  ['home', 'Home', 'home'],
  ['history', 'History', 'list'],
  ['add', 'Add expense', 'plus'],
  ['insights', 'Insights', 'chart'],
  ['settings', 'Settings', 'sliders'],
];

function buildTabs() {
  tabsEl.innerHTML = TABS.map(([id, label, icon]) =>
    id === 'add'
      ? `<button type="button" class="tab add" data-tab="add" aria-label="${label}">${ui(icon, 28)}</button>`
      : `<button type="button" class="tab" data-tab="${id}">${ui(icon, 24)}<span>${label}</span></button>`,
  ).join('');
}

function paintTabs() {
  tabsEl.querySelectorAll('[data-tab]').forEach((b) => {
    if (b.dataset.tab === 'add') return;
    if (b.dataset.tab === S.tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}

function render({ keepScroll = true } = {}) {
  const top = keepScroll ? view.scrollTop : S.scroll[S.tab] || 0;
  view.innerHTML = VIEWS[S.tab]();
  view.scrollTop = top;
  paintTabs();
}

function setTab(tab) {
  if (tab === S.tab) {
    view.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
    return;
  }
  S.scroll[S.tab] = view.scrollTop;
  S.tab = tab;
  render({ keepScroll: false });
}

/* ---------- Add / edit sheet ------------------------------------------- */

let D = null; // the draft being edited
let saving = false;

const sheetShell = () => `<div class="sheet-in">
  <header class="sh-top">
    <button type="button" class="ibtn" data-s="close" aria-label="Close">${ui('close', 24)}</button>
    <h2 id="sh-title"></h2>
    <span class="sh-actions">
      <button type="button" class="ibtn danger" data-s="delete" aria-label="Delete this expense" hidden>${ui('trash', 22)}</button>
      <button type="button" class="savebtn" data-s="save" hidden>Save</button>
    </span>
  </header>
  <div class="sh-amount">
    <div class="amt-line" id="amt-line" role="status" aria-live="polite" aria-atomic="true"><span class="amt-cur" id="amt-cur"></span><span class="amt-val" id="amt-val"></span></div>
    <p class="hint" id="sh-hint" role="status"></p>
  </div>
  <div class="sh-meta">
    <input class="note" id="note" type="text" maxlength="80" placeholder="Note (optional)" aria-label="Note" enterkeyhint="done" autocomplete="off" autocorrect="off">
    <div class="sh-row">
      <label class="pill" id="date-pill">${ui('calendar', 18)}<span id="date-txt"></span><input id="date-in" type="datetime-local" aria-label="Date and time"></label>
      <button type="button" class="pill" data-s="paste">${ui('clipboard', 18)}<span>Paste SMS</span></button>
    </div>
    <div class="paste-box" id="paste-box" hidden>
      <label for="paste-ta">Paste the text message here</label>
      <textarea id="paste-ta" rows="3" autocomplete="off" autocorrect="off" spellcheck="false"></textarea>
    </div>
  </div>
  <div class="cats" id="cats" role="group" aria-label="Category">${CATEGORIES.map(
    (c) => `<button type="button" class="cat" data-cat="${c.id}" aria-pressed="false"><span class="swipe"></span>${catIcon(c.id, 24)}<span class="cl">${esc(c.label)}</span></button>`,
  ).join('')}</div>
  <div class="keys" id="keys" role="group" aria-label="Number pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']
    .map((k) =>
      k === 'back'
        ? `<button type="button" class="key" data-k="back" aria-label="Delete last digit">${ui('backspace', 26)}</button>`
        : `<button type="button" class="key" data-k="${k}">${k}</button>`,
    )
    .join('')}</div>
  <div class="stamp" id="stamp" aria-hidden="true">Saved</div>
</div>`;

const canSaveNow = () => D && minorFromStr(D.amount) > 0 && !!D.cat;
const tapSaves = () => D && D.mode === 'add' && S.settings.tapSave;

function hintText() {
  if (D.msg) return D.msg;
  if (D.mode === 'edit') return 'Change anything, then tap Save.';
  if (!S.settings.tapSave) return 'Type the amount, pick a category, then tap Save.';
  return minorFromStr(D.amount) > 0 ? 'Tap a category to save.' : 'Type the amount, then tap a category to save.';
}

function paintSheet() {
  if (!D) return;
  $('#sh-title', sheet).textContent = D.mode === 'edit' ? 'Edit expense' : 'Add expense';
  $('#amt-cur', sheet).textContent = currencySymbol();
  const v = $('#amt-val', sheet);
  const text = fmtInputAmount(D.amount || '0');
  v.textContent = text;
  v.classList.toggle('empty', !D.amount);
  v.classList.toggle('sm', text.length > 10);
  const hint = $('#sh-hint', sheet);
  hint.textContent = hintText();
  hint.classList.toggle('warn', !!D.warn);
  $('#date-txt', sheet).textContent = whenLabel(D.ts);
  const di = $('#date-in', sheet);
  if (di.value !== toLocalInput(D.ts)) di.value = toLocalInput(D.ts);
  const save = $('[data-s="save"]', sheet);
  save.hidden = tapSaves();
  save.disabled = !canSaveNow();
  $('[data-s="delete"]', sheet).hidden = D.mode !== 'edit';
  sheet.querySelectorAll('.cat').forEach((b) => {
    const id = b.dataset.cat;
    b.setAttribute('aria-pressed', String(D.cat === id));
    b.classList.toggle('sug', D.cat !== id && D.suggest === id);
  });
}

function press(k) {
  if (!D || saving) return;
  D.msg = '';
  D.warn = false;
  let a = D.amount;
  if (k === 'back') a = a.slice(0, -1);
  else if (k === '.') {
    if (!a.includes('.')) a = (a || '0') + '.';
  } else {
    const [i, d] = a.split('.');
    if (d !== undefined) {
      if (d.length < 2) a += k;
    } else if (i.length < 9) a = i === '0' ? k : a + k;
  }
  D.amount = a;
  paintSheet();
}

function openSheet(opts = {}) {
  if (sheet.open) return;
  const e = opts.id ? S.expenses.find((x) => x.id === opts.id) : null;
  D = e
    ? { mode: 'edit', id: e.id, amount: strFromMinor(e.amount), note: e.note, cat: e.cat, ts: e.ts, src: e.src, suggest: null, msg: '', warn: false, fromSms: e.src === 'sms' }
    : { mode: 'add', id: null, amount: '', note: '', cat: null, ts: Date.now(), src: 'manual', suggest: null, msg: '', warn: false, fromSms: false };
  if (!e) {
    if (opts.amount) D.amount = opts.amount;
    if (opts.note) D.note = opts.note.slice(0, 80);
    if (opts.cat && CAT_BY_ID[opts.cat]) D.suggest = opts.cat;
  }
  saving = false;
  sheet.innerHTML = sheetShell();
  $('#note', sheet).value = D.note;
  $('#stamp', sheet).classList.remove('show');
  paintSheet();
  sheet.showModal();
  if (opts.sms) applyMessage(opts.sms);
}

function closeSheet() {
  if (sheet.open) sheet.close();
}

function applyMessage(text) {
  const r = readMessage(text, S.learn);
  D.warn = false;
  if (r.kind === 'otp') {
    D.msg = 'That looks like a one-time password message, not a payment. Nothing was filled in.';
    D.warn = true;
  } else if (r.kind === 'credit') {
    D.msg = 'That looks like money coming in. Spendlog tracks spending, so nothing was filled in.';
    D.warn = true;
  } else if (r.amountMinor) {
    D.amount = strFromMinor(r.amountMinor);
    D.note = r.merchant || '';
    D.suggest = r.cat;
    D.fromSms = true;
    $('#note', sheet).value = D.note;
    const label = r.cat ? CAT_BY_ID[r.cat].label : '';
    const where = r.merchant ? ` at ${r.merchant}` : '';
    D.msg = `Found ${fmtMoney(r.amountMinor)}${where}. ${
      label ? `Tap ${label} to save, or pick another.` : 'Check it, then pick a category.'
    }${S.settings.tapSave || D.mode === 'edit' ? '' : ' Then tap Save.'}`;
    if (r.kind === 'unknown') D.msg += ' This message didn’t say clearly whether it was a payment.';
  } else {
    D.msg = 'Couldn’t find an amount in that message. Type it in with the number pad.';
    D.warn = true;
  }
  $('#paste-box', sheet).hidden = true;
  paintSheet();
}

async function pasteSms() {
  let text = null;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    text = null;
  }
  if (text && text.trim()) {
    applyMessage(text);
    return;
  }
  D.msg = text === null ? 'Paste the message into the box below.' : 'Nothing to paste yet. Copy the text message first, or paste it into the box below.';
  D.warn = false;
  const box = $('#paste-box', sheet);
  box.hidden = false;
  paintSheet();
  $('#paste-ta', sheet).focus();
}

async function commit(catId) {
  if (saving || !D) return;
  const amount = minorFromStr(D.amount);
  if (amount <= 0) {
    D.msg = 'Enter an amount first.';
    D.warn = true;
    paintSheet();
    const line = $('#amt-line', sheet);
    line.classList.remove('shake');
    void line.offsetWidth;
    line.classList.add('shake');
    return;
  }
  saving = true;
  const old = D.mode === 'edit' ? S.expenses.find((x) => x.id === D.id) : null;
  const rec = {
    id: D.id || uid(),
    amount,
    cat: catId,
    note: D.note.trim().slice(0, 80),
    ts: D.ts,
    src: old ? old.src : D.fromSms ? 'sms' : 'manual',
  };
  try {
    await DB.putExpense(rec);
  } catch {
    saving = false;
    D.msg = 'Couldn’t save. The phone may be out of storage.';
    D.warn = true;
    paintSheet();
    return;
  }
  upsertLocal(rec);
  saveLearn(rec.note, rec.cat);
  if (S.persisted === null) DB.requestPersist().then((ok) => (S.persisted = ok));

  const wasEdit = D.mode === 'edit';
  const stamp = $('#stamp', sheet);
  stamp.classList.add('show');
  await sleep(reduced() ? 250 : 560);
  closeSheet();
  if (S.tab === 'home' || S.tab === 'history' || S.tab === 'insights') render();
  if (wasEdit) {
    toast('Updated');
  } else {
    toast(`Saved ${fmtMoney(rec.amount)} to ${CAT_BY_ID[rec.cat].label}`, {
      label: 'Undo',
      run: async () => {
        await DB.deleteExpense(rec.id).catch(() => {});
        removeLocal(rec.id);
        render();
      },
    });
  }
}

async function deleteCurrent() {
  if (!D || D.mode !== 'edit') return;
  const rec = S.expenses.find((x) => x.id === D.id);
  if (!rec) return closeSheet();
  try {
    await DB.deleteExpense(rec.id);
  } catch {
    D.msg = 'Couldn’t delete that. Try again.';
    D.warn = true;
    paintSheet();
    return;
  }
  removeLocal(rec.id);
  closeSheet();
  render();
  toast('Deleted', {
    label: 'Undo',
    run: async () => {
      try {
        await DB.putExpense(rec);
        upsertLocal(rec);
        render();
      } catch {
        toast('Couldn’t restore that entry.');
      }
    },
  });
}

sheet.addEventListener('click', (ev) => {
  const t = ev.target.closest('button');
  if (!t || !D) return;
  if (t.dataset.k) return press(t.dataset.k);
  if (t.classList.contains('cat')) {
    const id = t.dataset.cat;
    D.msg = '';
    D.warn = false;
    if (tapSaves()) return commit(id);
    D.cat = id;
    return paintSheet();
  }
  switch (t.dataset.s) {
    case 'close':
      return closeSheet();
    case 'save':
      return canSaveNow() ? commit(D.cat) : undefined;
    case 'delete':
      return deleteCurrent();
    case 'paste':
      return pasteSms();
  }
});

sheet.addEventListener('input', (ev) => {
  if (!D) return;
  const t = ev.target;
  if (t.id === 'note') {
    D.note = t.value;
    if (D.mode === 'add') {
      D.suggest = D.note.trim() ? suggestFor(D.note, S.learn).cat : null;
      paintSheet();
    }
  } else if (t.id === 'paste-ta') {
    if (t.value.trim().length > 8) applyMessage(t.value);
  } else if (t.id === 'date-in') {
    const ts = fromLocalInput(t.value);
    if (ts) {
      D.ts = ts;
      $('#date-txt', sheet).textContent = whenLabel(D.ts);
    }
  }
});

sheet.addEventListener('keydown', (ev) => {
  if (!D || saving) return;
  if (ev.target.matches('input, textarea, select')) {
    if (ev.target.id === 'note' && ev.key === 'Enter') ev.target.blur();
    return;
  }
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (/^[0-9.]$/.test(ev.key)) press(ev.key);
  else if (ev.key === ',') press('.');
  else if (ev.key === 'Backspace') press('back');
  else if (ev.key === 'Enter' && !ev.target.closest('button') && !tapSaves() && canSaveNow()) commit(D.cat);
  else return;
  ev.preventDefault();
});

sheet.addEventListener('close', () => {
  D = null;
  saving = false;
  sheet.innerHTML = '';
});

/* ---------- Export, backup, restore ------------------------------------ */

const csvCell = (v) => {
  let t = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // keeps spreadsheets from running text as a formula
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

function toCsv() {
  const rows = ['Date,Time,Amount,Currency,Category,Note'];
  for (const e of [...S.expenses].sort((a, b) => a.ts - b.ts)) {
    const d = new Date(e.ts);
    rows.push([ymd(d), hm(d), (e.amount / 100).toFixed(2), S.settings.currency, csvCell(CAT_BY_ID[e.cat].label), csvCell(e.note)].join(','));
  }
  return `﻿${rows.join('\r\n')}\r\n`;
}

async function deliverFile(name, mime, text) {
  // Prefer the iOS share sheet ("Save to Files"). Some iOS versions only share plain text files, so try that too.
  try {
    if (navigator.canShare) {
      for (const type of [mime, 'text/plain']) {
        const file = new File([text], name, { type });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: name });
          return true;
        }
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return false; // they closed the share sheet
  }
  const url = URL.createObjectURL(new File([text], name, { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}

async function exportCsv() {
  if (!S.expenses.length) return toast('Nothing to export yet.');
  const ok = await deliverFile(`spendlog-${ymd(new Date())}.csv`, 'text/csv', toCsv());
  if (ok) toast('Spreadsheet ready.');
}

async function backup() {
  const payload = {
    app: 'spendlog',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: S.settings,
    learn: S.learn,
    expenses: S.expenses,
  };
  const ok = await deliverFile(`spendlog-backup-${ymd(new Date())}.json`, 'application/json', JSON.stringify(payload));
  if (ok) {
    S.lastBackup = Date.now();
    DB.setMeta('lastBackup', S.lastBackup).catch(() => {});
    render();
    toast('Backup ready. Save it to Files or send it to yourself.');
  }
}

async function restoreFrom(file) {
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) return toast('That file is too big to be a Spendlog backup.');
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return toast('That file isn’t a Spendlog backup.');
  }
  if (!data || data.app !== 'spendlog' || !Array.isArray(data.expenses)) return toast('That file isn’t a Spendlog backup.');
  const have = new Set(S.expenses.map((e) => e.id));
  const fresh = [];
  let bad = 0;
  for (const raw of data.expenses) {
    const e = validExpense(raw);
    if (!e) bad++;
    else if (!have.has(e.id)) {
      have.add(e.id);
      fresh.push(e);
    }
  }
  try {
    if (fresh.length) await DB.putExpenses(fresh);
  } catch {
    return toast('Couldn’t restore. The phone may be out of storage.');
  }
  for (const e of fresh) S.expenses.push(e);
  S.expenses.sort(byNewest);
  if (data.learn && typeof data.learn === 'object' && !Array.isArray(data.learn)) {
    for (const [k, v] of Object.entries(data.learn).slice(0, 500)) {
      if (typeof k === 'string' && k.length <= 28 && CAT_BY_ID[v] && !Object.prototype.hasOwnProperty.call(S.learn, k)) S.learn[k] = v;
    }
    DB.setMeta('learn', S.learn).catch(() => {});
  }
  const st = data.settings;
  if (st && typeof st === 'object') {
    if (CURRENCIES.some((c) => c.code === st.currency)) S.settings.currency = st.currency;
    if (Number.isInteger(st.budget) && st.budget >= 0 && st.budget < 1e11) S.settings.budget = st.budget;
    if (['system', 'light', 'dark'].includes(st.theme)) S.settings.theme = st.theme;
    if (typeof st.tapSave === 'boolean') S.settings.tapSave = st.tapSave;
    if (typeof st.quickAdd === 'boolean') S.settings.quickAdd = st.quickAdd;
    applySettings();
    saveSettings();
  }
  render();
  const skipped = data.expenses.length - fresh.length - bad;
  toast(
    `Restored ${fresh.length} ${fresh.length === 1 ? 'entry' : 'entries'}${skipped > 0 ? `, ${skipped} already here` : ''}${bad ? `, ${bad} skipped` : ''}.`,
  );
}

async function eraseAll() {
  const ok = await confirmBox({
    title: 'Erase everything?',
    body: 'This deletes every expense and setting stored on this iPhone. It can’t be undone. Make a backup first if you might want the data back.',
    ok: 'Erase everything',
    danger: true,
  });
  if (!ok) return;
  try {
    await DB.eraseEverything();
  } catch {
    return toast('Couldn’t erase everything. Try again.');
  }
  S.expenses = [];
  S.learn = {};
  S.settings = { ...DEFAULTS };
  S.lastBackup = 0;
  S.q = '';
  S.filter = 'all';
  S.persisted = null;
  applySettings();
  render();
  toast('Everything was erased.');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/* ---------- Events in the main view ------------------------------------ */

view.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  switch (act) {
    case 'edit':
      return openSheet({ id: el.dataset.id });
    case 'open-add':
      return openSheet();
    case 'go-history':
      S.vm = ymOf(Date.now());
      return setTab('history');
    case 'dismiss-install':
      S.installDismissed = true;
      DB.setMeta('installDismissed', true).catch(() => {});
      return render();
    case 'snooze-backup':
      S.backupSnooze = Date.now() + 7 * 864e5;
      DB.setMeta('backupSnooze', S.backupSnooze).catch(() => {});
      return render();
    case 'prev-month':
      S.vm = prevMonth(S.vm.y, S.vm.m);
      return render({ keepScroll: false });
    case 'next-month':
      if (canGoNext(S.vm.y, S.vm.m)) S.vm = nextMonth(S.vm.y, S.vm.m);
      return render({ keepScroll: false });
    case 'this-month':
      S.vm = ymOf(Date.now());
      return render({ keepScroll: false });
    case 'filter': {
      S.filter = el.dataset.cat;
      $('#chips').innerHTML = chipsHtml();
      $('#hist-list').innerHTML = historyList();
      return;
    }
    case 'see-cat':
      S.filter = el.dataset.cat;
      S.q = '';
      return setTab('history');
    case 'bar': {
      const d = Number(el.dataset.day);
      const { y, m } = S.vm;
      const v = statsOf(y, m).byDay[d];
      view.querySelectorAll('.bar.sel').forEach((b) => b.classList.remove('sel'));
      view.querySelector(`.bar[data-day="${d}"]`)?.classList.add('sel');
      const when = fmtDayShort(new Date(y, m, d).getTime());
      $('#day-cap').textContent = v ? `${when}: ${fmtMoney(v)}` : `${when}: nothing spent`;
      return;
    }
    case 'copy': {
      const ok = await copyText(el.dataset.copy);
      return toast(ok ? 'Copied.' : 'Couldn’t copy. Press and hold the text to copy it.');
    }
    case 'export-csv':
      return exportCsv();
    case 'backup':
      return backup();
    case 'restore':
      return $('#restore-file').click();
    case 'erase':
      return eraseAll();
  }
});

view.addEventListener('input', (ev) => {
  if (ev.target.id === 'q') {
    S.q = ev.target.value;
    clearTimeout(view._qt);
    view._qt = setTimeout(() => {
      $('#hist-list').innerHTML = historyList();
    }, 90);
  }
});

view.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.id === 'restore-file') {
    const f = t.files[0];
    t.value = '';
    return restoreFrom(f);
  }
  const key = t.dataset.set;
  if (!key) return;
  if (key === 'currency') S.settings.currency = t.value;
  else if (key === 'theme') S.settings.theme = t.value;
  else if (key === 'tapSave' || key === 'quickAdd') S.settings[key] = t.checked;
  else if (key === 'budget') {
    const clean = t.value.replace(/[^0-9.,]/g, '').replace(',', '.');
    const minor = minorFromStr(clean);
    S.settings.budget = minor > 0 && minor < 1e11 ? minor : 0;
  }
  applySettings();
  await saveSettings();
  render();
});

view.addEventListener(
  'toggle',
  (ev) => {
    if (ev.target.id === 'guide') S.guideOpen = ev.target.open;
  },
  true,
);

tabsEl.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-tab]');
  if (!b) return;
  if (b.dataset.tab === 'add') openSheet();
  else setTab(b.dataset.tab);
});

/* ---------- Lifecycle -------------------------------------------------- */

function onLaunchParams(launches) {
  const q = new URLSearchParams(location.search);
  const has = ['add', 'sms', 'amount', 'note', 'cat'].some((k) => q.has(k));
  if (has) {
    history.replaceState(null, '', location.pathname);
    openSheet({
      sms: q.get('sms') ? q.get('sms').slice(0, 2000) : '',
      amount: /^\d{1,9}(\.\d{1,2})?$/.test(q.get('amount') || '') ? q.get('amount') : '',
      note: q.get('note') || '',
      cat: q.get('cat') || '',
    });
    return;
  }
  if (S.settings.quickAdd && launches > 0) openSheet();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    S.hiddenAt = Date.now();
    return;
  }
  const away = S.hiddenAt ? Date.now() - S.hiddenAt : 0;
  S.hiddenAt = 0;
  if (!sheet.open && !confirmDlg.open) {
    render();
    if (S.settings.quickAdd && away > 20000) openSheet();
  }
});

matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
}

async function init() {
  buildTabs();
  const { persistent } = await DB.openDb();
  S.persistent = persistent;
  let launches = 0;
  try {
    const [settings, learn, lastBackup, dismissed, n, rows, snooze] = await Promise.all([
      DB.getMeta('settings', {}),
      DB.getMeta('learn', {}),
      DB.getMeta('lastBackup', 0),
      DB.getMeta('installDismissed', false),
      DB.getMeta('launches', 0),
      DB.allExpenses(),
      DB.getMeta('backupSnooze', 0),
    ]);
    S.backupSnooze = Number(snooze) || 0;
    S.settings = { ...DEFAULTS, ...(settings && typeof settings === 'object' ? settings : {}) };
    if (!CURRENCIES.some((c) => c.code === S.settings.currency)) S.settings.currency = DEFAULTS.currency;
    S.learn = learn && typeof learn === 'object' && !Array.isArray(learn) ? learn : {};
    S.lastBackup = Number(lastBackup) || 0;
    S.installDismissed = !!dismissed;
    launches = Number(n) || 0;
    S.expenses = rows.map(validExpense).filter(Boolean).sort(byNewest);
    DB.setMeta('launches', launches + 1).catch(() => {});
  } catch {
    S.persistent = false;
  }
  applySettings();
  DB.storageIsPersisted().then((p) => {
    if (p) S.persisted = true;
  });
  render({ keepScroll: false });
  registerWorker();
  onLaunchParams(launches);
}

init();
