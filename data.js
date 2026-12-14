/* Spendlog: shared constants and helpers.
   Nothing in this file touches the network or storage. */

/* ---------- Categories ------------------------------------------------- */

export const CATEGORIES = [
  { id: 'bills', label: 'Bills', color: '#3159B8',
    icon: '<path d="M6.5 3.5h11v17l-2.75-1.9L12 20.5l-2.75-1.9L6.5 20.5z"/><path d="M9.5 8.5h5M9.5 12h5"/>' },
  { id: 'entertainment', label: 'Entertainment', color: '#9A4FB8',
    icon: '<rect x="3" y="5.5" width="18" height="13" rx="3.2"/><path d="M10.3 9.5v5l4.2-2.5z"/>' },
  { id: 'fees', label: 'Fees', color: '#6D7885',
    icon: '<path d="M3.5 3.5h8.6l8.4 8.4a1.6 1.6 0 0 1 0 2.3l-6.3 6.3a1.6 1.6 0 0 1-2.3 0L3.5 12.1z"/><circle cx="8" cy="8" r="1.2"/>' },
  { id: 'food', label: 'Food and drinks', color: '#E07B1F',
    icon: '<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0z"/><path d="M9 21h6"/><path d="M9 8.2c0-1.5 1.4-1.7 1.4-3.2M13.6 8.2c0-1.5 1.4-1.7 1.4-3.2"/>' },
  { id: 'groceries', label: 'Groceries', color: '#2F9E5B',
    icon: '<path d="M3.5 9.5h17l-1.7 9.3a2 2 0 0 1-2 1.7H7.2a2 2 0 0 1-2-1.7z"/><path d="M8 9.5l3-5M16 9.5l-3-5"/>' },
  { id: 'health', label: 'Health', color: '#D6455D',
    icon: '<path d="M9.5 3.8h5v5.7h5.7v5h-5.7v5.7h-5v-5.7H3.8v-5h5.7z"/>' },
  { id: 'investment', label: 'Investment', color: '#13857D',
    icon: '<path d="M3.5 17l5.5-5.5 4 4 7.5-8"/><path d="M15.5 7.5h5v5"/>' },
  { id: 'loan', label: 'Loan', color: '#5B4BC4',
    icon: '<path d="M3.5 9.5L12 4l8.5 5.5z"/><path d="M6 11.5v6M10 11.5v6M14 11.5v6M18 11.5v6M3.5 20h17"/>' },
  { id: 'online', label: 'Online', color: '#2D9CDB',
    icon: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5S9.4 5.9 12 3.5z"/>' },
  { id: 'shopping', label: 'Shopping', color: '#CC3F9A',
    icon: '<path d="M5.2 8.5h13.6l.9 11.5H4.3z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>' },
  { id: 'sports', label: 'Sports', color: '#7FA02B',
    icon: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5v17"/><path d="M6 5.6c2.4 2 2.4 10.8 0 12.8M18 5.6c-2.4 2-2.4 10.8 0 12.8"/>' },
  { id: 'travel', label: 'Travel/Fuel', color: '#C79A00',
    icon: '<path d="M5 14l1.6-4.6A2 2 0 0 1 8.5 8h7a2 2 0 0 1 1.9 1.4L19 14"/><path d="M3.5 14h17v3.3a.7.7 0 0 1-.7.7h-1.6a.7.7 0 0 1-.7-.7v-.8H6.5v.8a.7.7 0 0 1-.7.7H4.2a.7.7 0 0 1-.7-.7z"/><circle cx="7.6" cy="14.6" r=".5"/><circle cx="16.4" cy="14.6" r=".5"/>' },
];

export const CAT_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

const UI_ICONS = {
  home: '<path d="M4 11l8-6.5 8 6.5"/><path d="M6 10v9.5h12V10"/><path d="M10 19.5v-5h4v5"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.5" cy="6.5" r=".7"/><circle cx="4.5" cy="12" r=".7"/><circle cx="4.5" cy="17.5" r=".7"/>',
  chart: '<path d="M5.5 19.5v-6M10.5 19.5V5M15.5 19.5v-9M20 19.5H3"/>',
  sliders: '<path d="M4 7h8M17 7h3M4 17h3M12 17h8"/><circle cx="14.5" cy="7" r="2.3"/><circle cx="9.5" cy="17" r="2.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  left: '<path d="M14.5 6l-6 6 6 6"/>',
  right: '<path d="M9.5 6l6 6-6 6"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7"/><path d="M10.2 10.5v6M13.8 10.5v6"/>',
  clipboard: '<rect x="6" y="4.5" width="12" height="16" rx="2.2"/><path d="M9.5 4.5V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v.5"/><path d="M9.5 10h5M9.5 13.5h5"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  backspace: '<path d="M9 5.5h10a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H9l-5.5-6.5z"/><path d="M12.5 10l4 4M16.5 10l-4 4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
  upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19.5h14"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.7v.1"/>',
};

const svgOpen = (size, sw) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">`;

export const catIcon = (id, size = 22) => svgOpen(size, 1.6) + (CAT_BY_ID[id]?.icon || '') + '</svg>';
export const ui = (name, size = 22) => svgOpen(size, 1.8) + (UI_ICONS[name] || '') + '</svg>';

/* ---------- Small utilities ------------------------------------------- */

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const uid = () =>
  globalThis.crypto?.randomUUID
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

/* ---------- Currency and number formatting ---------------------------- */

export const CURRENCIES = [
  { code: 'INR', label: 'Indian rupee (₹)', locale: 'en-IN' },
  { code: 'USD', label: 'US dollar ($)', locale: 'en-US' },
  { code: 'EUR', label: 'Euro (€)', locale: 'en-IE' },
  { code: 'GBP', label: 'British pound (£)', locale: 'en-GB' },
  { code: 'AED', label: 'UAE dirham (AED)', locale: 'en-AE' },
  { code: 'SGD', label: 'Singapore dollar (S$)', locale: 'en-SG' },
  { code: 'AUD', label: 'Australian dollar (A$)', locale: 'en-AU' },
  { code: 'CAD', label: 'Canadian dollar (C$)', locale: 'en-CA' },
];

let cur = CURRENCIES[0];
let nfWhole, nf0, nf2, nfCompact, dfDay, dfTime, dfMonth, dfMonthShort, dfLong, sym = '₹';

export function setCurrency(code) {
  cur = CURRENCIES.find((c) => c.code === code) || CURRENCIES[0];
  const mk = (o) => new Intl.NumberFormat(cur.locale, { style: 'currency', currency: cur.code, ...o });
  nfWhole = new Intl.NumberFormat(cur.locale, { maximumFractionDigits: 0 });
  nf0 = mk({ minimumFractionDigits: 0, maximumFractionDigits: 0 });
  nf2 = mk({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
  nfCompact = new Intl.NumberFormat(cur.locale, { notation: 'compact', maximumFractionDigits: 1 });
  sym =
    new Intl.NumberFormat(cur.locale, { style: 'currency', currency: cur.code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0)
      .find((p) => p.type === 'currency')?.value || cur.code;
  dfDay = new Intl.DateTimeFormat(cur.locale, { weekday: 'short', day: 'numeric', month: 'short' });
  dfLong = new Intl.DateTimeFormat(cur.locale, { weekday: 'long', day: 'numeric', month: 'long' });
  dfTime = new Intl.DateTimeFormat(cur.locale, { hour: 'numeric', minute: '2-digit', hour12: true });
  dfMonth = new Intl.DateTimeFormat(cur.locale, { month: 'long', year: 'numeric' });
  dfMonthShort = new Intl.DateTimeFormat(cur.locale, { month: 'short' });
}
setCurrency('INR');

export const currencySymbol = () => sym;
const symText = () => (sym.length > 1 ? sym + ' ' : sym);

/** Plain text, e.g. "₹1,250" or "₹1,250.50" (amounts are stored in minor units). */
export const fmtMoney = (minor) => (minor % 100 === 0 ? nf0 : nf2).format(minor / 100);
export const fmtCompact = (minor) => symText() + nfCompact.format(minor / 100);

/** Ledger-style markup: symbol, whole units, and a dimmer paise part. */
export function moneyHtml(minor, { slot = false } = {}) {
  const v = Math.abs(minor);
  const whole = nfWhole.format(Math.floor(v / 100));
  const p = v % 100;
  const paise = p ? '.' + String(p).padStart(2, '0') : '';
  const tail = paise
    ? `<span class="paise">${paise}</span>`
    : slot
      ? '<span class="paise ghost">.00</span>'
      : '';
  return `<span class="money"><span class="cur">${esc(symText())}</span><span class="whole">${whole}</span>${tail}</span>`;
}

export function fmtInputAmount(str) {
  const [i, d] = str.split('.');
  const whole = i === '' ? '0' : nfWhole.format(Number(i));
  return d === undefined ? whole : whole + '.' + d;
}

export function minorFromStr(str) {
  if (!str) return 0;
  const [i = '0', d = ''] = str.split('.');
  return Number(i || '0') * 100 + Number((d + '00').slice(0, 2));
}

export function strFromMinor(minor) {
  const i = Math.floor(minor / 100);
  const p = minor % 100;
  return p ? `${i}.${String(p).padStart(2, '0').replace(/0$/, '')}` : String(i);
}

/* ---------- Dates ------------------------------------------------------ */

const p2 = (n) => String(n).padStart(2, '0');

export const startOfDay = (ts) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
export const monthStart = (y, m) => new Date(y, m, 1).getTime();
export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
export const ymOf = (ts) => {
  const d = new Date(ts);
  return { y: d.getFullYear(), m: d.getMonth() };
};

export function dayLabel(ts) {
  const today = startOfDay(Date.now());
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const s = startOfDay(ts);
  if (s === today) return 'Today';
  if (s === startOfDay(y)) return 'Yesterday';
  return dfDay.format(ts);
}
export const fmtTime = (ts) => dfTime.format(ts).replace(/\s?([ap])m$/i, (_, x) => ' ' + x.toLowerCase() + 'm');
export const fmtDayShort = (ts) => dfDay.format(ts);
export const fmtDayLong = (ts) => dfLong.format(ts);
export const fmtMonthYear = (y, m) => dfMonth.format(new Date(y, m, 1));
export const fmtMonthName = (y, m) => new Intl.DateTimeFormat(cur.locale, { month: 'long' }).format(new Date(y, m, 1));
export const fmtMonthShort = (y, m) => dfMonthShort.format(new Date(y, m, 1));
export const whenLabel = (ts) => `${dayLabel(ts)}, ${fmtTime(ts)}`;

export const toLocalInput = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
export const fromLocalInput = (str) => {
  const t = new Date(str).getTime();
  return Number.isFinite(t) ? t : null;
};
export const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const hm = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

/** "#RRGGBB" to "rgba(r,g,b,a)" */
export function soft(hex, a = 0.16) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
