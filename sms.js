/* Spendlog: reads a bank or UPI text message and guesses the amount, who it
   was paid to, and a category. It runs on the phone; nothing is sent anywhere. */

/* The words the Shortcuts automations listen for (one automation per word). */
export const SMS_KEYWORDS = ['sent', 'debit', 'deduct', 'payment', 'spent', 'purchase'];

/* ---------- Amount ---------------------------------------------------- */

const AMOUNT_RE = /(?:\b(?:rs|inr)\.?|₹|\brupees?\b)\s*[:\-]?\s*(\d[\d,]*(?:\.\d+)?)/gi;
const VERB_AMOUNT_RE =
  /\b(?:debited|credited|spent|sent|paid|withdrawn|deducted|charged|purchased?|payment|txn|transaction)\s+(?:by|of|for|with|amt|amount)?\s*[:\-]?\s*(\d[\d,]*(?:\.\d+)?)(?![\d\/\-:]|\s*(?:usd|eur|gbp|aed|sgd|aud|cad|jpy|cny|chf|thb|myr)\b)/i;
const LABEL_AMOUNT_RE = /\b(?:amt|amount)\s*[:\-]?\s*(\d[\d,]*(?:\.\d+)?)(?![\d\/\-:]|\s*(?:usd|eur|gbp|aed|sgd|aud|cad|jpy|cny|chf|thb|myr)\b)/i;
const BALANCE_CONTEXT_RE = /\b(?:avl|avail(?:able)?|bal(?:ance)?|limit|lmt|outstanding|due|min(?:imum)?)\b[^0-9]{0,20}$/i;

const MAX_MINOR = 100_000_000_000; // 100 crore

function toMinor(numStr) {
  const v = Number(String(numStr).replace(/,/g, ''));
  if (!Number.isFinite(v)) return null;
  const minor = Math.round(v * 100);
  return minor > 0 && minor < MAX_MINOR ? minor : null;
}

function findAmount(text) {
  for (const m of text.matchAll(AMOUNT_RE)) {
    const before = text.slice(Math.max(0, m.index - 26), m.index);
    if (BALANCE_CONTEXT_RE.test(before)) continue;
    const minor = toMinor(m[1]);
    if (minor) return minor;
  }
  const v = text.match(VERB_AMOUNT_RE) || text.match(LABEL_AMOUNT_RE);
  return v ? toMinor(v[1]) : null;
}

/* ---------- Kind ------------------------------------------------------ */

const OTP_RE =
  /\botp\b[^.]{0,40}\b\d{4,8}\b|\b\d{4,8}\b[^.]{0,30}\botp\b|\bone[\s-]?time\s+(?:password|pin|code)\b|\bverification\s+code\b|\b(?:use|enter)\s+(?:the\s+)?(?:code|otp)\b/i;
const DONE_DEBIT_RE = /\b(?:debited|spent|sent|deducted|withdrawn)\b/i;
const STRONG_DEBIT_RE = /\b(?:debited|debit|spent|sent|deducted|withdrawn|withdrawal|purchased?|paid|charged)\b/i;
const WEAK_DEBIT_RE = /\bpayment\b/i;
const CREDIT_RE = /\b(?:credited|received|refund(?:ed)?|cashback|deposited|reversed|reversal)\b/i;
const FUTURE_RE = /\b(?:will|to|shall)\s+be\s+(?:debited|deducted|charged)\b/gi;

function kindOf(text) {
  const lower = text.replace(FUTURE_RE, ' ').replace(/\bcredit\s*(?:card|limit)s?\b/gi, ' ');
  if (OTP_RE.test(lower) && !DONE_DEBIT_RE.test(lower)) return 'otp';
  const d = lower.search(STRONG_DEBIT_RE);
  const c = lower.search(CREDIT_RE);
  if (d >= 0 && c >= 0) return d < c ? 'debit' : 'credit';
  if (d >= 0) return 'debit';
  if (c >= 0) return 'credit';
  if (WEAK_DEBIT_RE.test(lower)) return 'debit';
  return 'unknown';
}

/* ---------- Merchant -------------------------------------------------- */

const NAME = "([A-Za-z0-9][A-Za-z0-9 &'*/_.-]{1,44}?)";
const TERM =
  '(?=\\s+(?:on|dt|dated|date|via|using|thru|through|ref|refno|utr|upi|txn|trxn|avl|avail|available|bal|balance|limit|lmt|from|if|not|call|info|credited|debited|with|is|has|was|will|successful|successfully|done|completed)\\b|\\s*[;,(]|\\.(?:\\s|$)|\\s*$)';

const PATTERNS = [
  /\bUPI\/P2[MA]\/\d+\/([A-Za-z0-9 &'_-]{2,30})/gi,
  /\b(?:to|at|for|towards|paid)\s+(?:vpa\s+)?([a-z0-9][a-z0-9._-]{1,40})@[a-z0-9]{2,}/gi,
  new RegExp(`;\\s*${NAME}\\s+credited`, 'gi'),
  new RegExp(
    `\\bon\\s+\\d{1,2}[-/ ][A-Za-z0-9]{1,9}[-/ ]\\d{2,4}(?:\\s+\\d{1,2}:\\d{2}(?::\\d{2})?)?\\s*(?:on|at|to)\\s+${NAME}${TERM}`,
    'gi',
  ),
  new RegExp(`\\b(?:at|@)\\s+${NAME}${TERM}`, 'gi'),
  new RegExp(`\\b(?:to|towards)\\s+${NAME}${TERM}`, 'gi'),
  new RegExp(`\\d{1,2}:\\d{2}:\\d{2}\\s+${NAME}\\s+(?=avl|avail)`, 'gi'),
];
const VPA_PATTERN_INDEX = 1;

const ACRONYMS = new Set(
  'kfc pvr sbi lic hdfc icici irctc bsnl bescom msedcl bwssb bmrcl ksrtc hpcl bpcl iocl atm emi upi ibm hp gst sms ola'.split(' '),
);
const BAD_FIRST_WORD =
  /^(?:your|you|the|a|an|my|self|ac|a\/c|acct|account|bank|card|date|ref|refno|upi|vpa|debit|credit|be|block|report|dispute|call|check|know|avoid|stop|help|contact|xx+|x\d+|rs|inr)\b/i;

function titleCase(s) {
  return s
    .split(' ')
    .map((w) => {
      const lw = w.toLowerCase();
      if (ACRONYMS.has(lw) || (w.length <= 2 && /^[A-Z]+$/.test(w))) return w.toUpperCase();
      return lw.charAt(0).toUpperCase() + lw.slice(1);
    })
    .join(' ');
}

function cleanMerchant(raw) {
  let s = String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s*\-_/.]+|[\s*\-_/.]+$/g, '');
  s = s.replace(/^(?:vpa|upi)\s+/i, '');
  s = s.replace(/(?:\s+(?:pvt|private|ltd|limited|llp|inc|india|upi))+$/i, '');
  s = s.replace(/\.(?:co\.in|com|in)$/i, '');
  s = s.replace(/[\s*\-_/.]+$/g, '');
  if (s.length < 2) return '';
  if (BAD_FIRST_WORD.test(s) || /a\/c|\bxxx|\*{2,}/i.test(s)) return '';
  const letters = (s.match(/[a-z]/gi) || []).length;
  const digits = (s.match(/\d/g) || []).length;
  if (letters < 2 || digits > letters) return '';
  if (!/[a-z]/.test(s)) s = titleCase(s); // ALL CAPS, as banks like to send
  if (s.length > 40) s = s.slice(0, 40).replace(/\s+\S*$/, '');
  return s.trim();
}

function vpaName(local) {
  if (/^\d{10}$/.test(local)) return local;
  if (local.length > 22 || /\d{6,}/.test(local)) return '';
  const words = local.split(/[._-]+/).filter(Boolean).join(' ');
  return cleanMerchant(titleCase(words));
}

function findMerchant(text) {
  for (const [i, re] of PATTERNS.entries()) {
    for (const m of text.matchAll(re)) {
      const name = i === VPA_PATTERN_INDEX ? vpaName(m[1]) : cleanMerchant(m[1]);
      if (name) return name;
    }
  }
  return '';
}

/* ---------- Public: parse --------------------------------------------- */

/** @returns {{kind:'debit'|'credit'|'otp'|'unknown', amountMinor:number|null, merchant:string}} */
export function parseSms(input) {
  const text = String(input ?? '')
    .replace(/[   ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2000);
  if (!text) return { kind: 'unknown', amountMinor: null, merchant: '' };
  const kind = kindOf(text);
  const amountMinor = findAmount(text);
  const merchant = kind === 'credit' || kind === 'otp' ? '' : findMerchant(text);
  return { kind, amountMinor, merchant };
}

/* ---------- Category guesses ------------------------------------------ */

const RULES = [
  ['entertainment', /netflix|prime\s*video|hotstar|jio\s*cinema|jiocinema|sony\s*liv|sonyliv|zee5|spotify|gaana|jiosaavn|youtube|bookmyshow|book\s*my\s*show|\bpvr\b|\binox\b|cinepolis|cinema|movie|steam\b|playstation|xbox|nintendo|audible|apple\s*(?:tv|music|arcade)|disney|mubi|hungama|concert|dream\s*11|dream11|\bmpl\b|rummy|gaming|\bgame/i],
  ['groceries', /big\s*basket|bigbasket|blinkit|grofers|zepto|instamart|jio\s*mart|jiomart|d-?mart|avenue\s*supermarts|reliance\s*(?:fresh|smart)|more\s*retail|spencer|nature'?s\s*basket|star\s*bazaar|licious|fresh\s*to\s*home|freshtohome|milkbasket|country\s*delight|metro\s*cash|supermarket|super\s*market|kirana|grocer|provision|vegetable|\bfruits?\b|\bmilk\b|\bdairy/i],
  ['food', /swiggy|zomato|eatsure|domino|pizza|mcdonald|\bkfc\b|burger|subway|starbucks|caf[eé]|coffee|\bchai|chaayos|\btea\b|restaurant|biryani|bakery|kitchen|dhaba|\bbar\b|brew|dining|\beats\b|\bfood|juice|ice\s*cream|sweets?\b|haldiram|barbeque|\bbbq\b|paradise|meghana|\bmtr\b|udupi|darshini|tiffin|canteen|\bmess\b|bistro|grill|dosa|idli|thali/i],
  ['travel', /\buber\b|\bola\b|olacabs|rapido|namma\s*yatri|redbus|irctc|make\s*my\s*trip|makemytrip|goibibo|cleartrip|ixigo|indigo|air\s*india|vistara|akasa|spicejet|airline|airways|\bmetro\b|bmtc|bmrcl|ksrtc|fastag|petrol|diesel|\bfuel|\bhp\s*pay|indian\s*oil|iocl|bharat\s*petroleum|\bbpcl\b|\bhpcl\b|\bshell\b|nayara|essar|reliance\s*bp|\bcng\b|parking|\btoll\b|\bcab\b|\btaxi|auto\s*rickshaw|autorickshaw|\btrain\b|flight|\bbus\b|yulu|bounce/i],
  ['health', /pharm|apollo|medplus|netmeds|1\s*mg|practo|hospital|clinic|doctor|\bdr\.?\s|diagnostic|\blabs?\b|healthian|thyrocare|lal\s*path|metropolis|dental|dentist|optical|\beye\b|medical|medicine|chemist|health|wellness|ayurved|physio|therapy/i],
  ['investment', /zerodha|groww|upstox|\bkite\b|angel\s*one|angelone|icici\s*(?:direct|securities|pru)|hdfc\s*(?:securities|sec\b)|mutual\s*fund|\bsip\b|\bnps\b|\bppf\b|\bstocks?\b|equity|demat|smallcase|kuvera|et\s*money|paytm\s*money|indmoney|\bgold\b|\bfd\b|fixed\s*deposit|\brd\b|\bbonds?\b/i],
  ['loan', /\bemi\b|\bloans?\b|bajaj\s*fin|home\s*credit|hdb\s*financial|tata\s*capital|fullerton|kreditbee|moneyview|\bnavi\b|\bslice\b|lazypay|\bsimpl\b|zestmoney|mortgage|repayment|instal?lment|lendingkart/i],
  ['bills', /electric|bescom|msedcl|tneb|tangedco|\bbses\b|tata\s*power|adani\s*electricity|water\s*bill|bwssb|gas\s*bill|mahanagar|indane|bharat\s*gas|piped|broadband|airtel|\bjio\b|jiofiber|\bvi\b|vodafone|\bidea\b|bsnl|act\s*fibernet|hathway|excitel|tata\s*(?:play|sky)|\bdth\b|recharge|postpaid|prepaid|insurance|premium|\blic\b|policybazaar|\backo\b|star\s*health|\brent\b|maintenance|society|apartment|nobroker|\bcred\b|utility|\bbills?\b|billdesk|\bbbps\b|municipal|property\s*tax|\btax\b/i],
  ['fees', /\bfees?\b|charges?\b|penalty|\bfine\b|late\s*fee|annual\s*fee|processing|convenience|\bgst\b|\bamc\b|service\s*charge|commission|forex\s*markup|markup|interest|overdraft|min(?:imum)?\s*bal|stamp\s*duty|challan/i],
  ['sports', /decathlon|cult\.?\s*fit|cultfit|\bcult\b|\bgym\b|fitness|\byoga\b|badminton|cricket|football|futsal|\bturf\b|playo|hudle|swimming|\bpool\b|tennis|\bgolf\b|\bsports?\b|stadium|marathon|\btrek|snooker|billiards|bowling/i],
  ['online', /google\s*(?:play|one|cloud|workspace)|\bgoogle\b|apple\.com|itunes|app\s*store|microsoft|adobe|dropbox|github|openai|chatgpt|anthropic|claude|namecheap|godaddy|hostinger|\baws\b|amazon\s*web|digitalocean|notion|canva|\bzoom\b|slack|linkedin|udemy|coursera|skillshare|subscription|\bdomain\b|hosting|\bcloud\b|icloud|paypal|stripe|razorpay|cashfree|payu|ccavenue/i],
  ['shopping', /amazon|flipkart|myntra|ajio|nykaa|meesho|tata\s*cliq|snapdeal|croma|reliance\s*digital|vijay\s*sales|lenskart|firstcry|ikea|pepperfry|urban\s*ladder|westside|zudio|max\s*fashion|lifestyle|pantaloons|h&m|\bzara\b|uniqlo|shoppers\s*stop|\bcentral\b|\btrends\b|\bmall\b|\bstores?\b|fashion|apparel|cloth|garment|boutique|jewel|tanishq|kalyan|malabar|titan|fossil|\bbata\b|\bpuma\b|\bnike\b|adidas|woodland|apple\s*store|mi\s*store|oneplus|samsung|\bboat\b|bookstore|stationery|\bgifts?\b|\btoys?\b|hamleys|electronics|furniture|decor|retail|\bshop\b/i],
];

export function guessCategory(text, skip = null) {
  const s = String(text || '');
  if (!s.trim()) return null;
  for (const [id, re] of RULES) if (!(skip && skip.has(id)) && re.test(s)) return id;
  return null;
}

const BOILERPLATE_RE =
  /\b(?:not you|if not|do not share|never share|call\b|sms block|report at|dispute|to block|not done by you|avl|avail(?:able)?|bal(?:ance)?|limit)\b/i;
const NOT_FROM_TEXT = new Set(['fees']);

/** Only the first part of the message: the rest is usually bank boilerplate. */
function usefulPart(text) {
  const s = String(text || '').replace(/https?:\/\/\S+/gi, ' ');
  const cut = s.search(BOILERPLATE_RE);
  return cut > 0 ? s.slice(0, cut) : s;
}

/* ---------- Learning from what you pick -------------------------------- */

const NOISE = new Set('pvt private ltd limited llp inc india services technologies tech solutions enterprises store stores upi'.split(' '));

/** A short, stable key for a merchant or note, used to remember the category you chose. */
export function normKey(s) {
  const words = String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !NOISE.has(w));
  return words.join(' ').slice(0, 28).trim();
}

/** Learned choice first, then keyword guess. Returns the category id or null, plus where it came from. */
export function suggestFor(text, learn = {}) {
  const key = normKey(text);
  if (key) {
    if (Object.prototype.hasOwnProperty.call(learn, key)) return { cat: learn[key], source: 'learned' };
    const padded = ` ${key} `;
    let best = '';
    for (const k of Object.keys(learn)) {
      if (k.length >= 3 && k.length > best.length && padded.includes(` ${k} `)) best = k;
    }
    if (best) return { cat: learn[best], source: 'learned' };
  }
  const cat = guessCategory(text);
  return cat ? { cat, source: 'guess' } : { cat: null, source: null };
}

/** Everything the Add screen needs from a pasted message. */
export function readMessage(input, learn = {}) {
  const r = parseSms(input);
  if (r.kind === 'otp' || r.kind === 'credit') return { ...r, cat: null, source: null };
  let sug = r.merchant ? suggestFor(r.merchant, learn) : { cat: null, source: null };
  if (!sug.cat) {
    const g = guessCategory(usefulPart(input), NOT_FROM_TEXT);
    if (g) sug = { cat: g, source: 'guess' };
  }
  return { ...r, cat: sug.cat, source: sug.source };
}
