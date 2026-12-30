import type { MasterItem, QtyUnit } from '../types';

export const GUJ_DICT: Record<string, string> = {
  mag: 'મગ', mug: 'મગ', moong: 'મગ',
  khand: 'ખાંડ', sugar: 'ખાંડ',
  chokha: 'ચોખા', rice: 'ચોખા',
  ghau: 'ઘઉં', wheat: 'ઘઉં',
  tel: 'તેલ', oil: 'તેલ', singtel: 'સિંગતેલ',
  dudh: 'દૂધ', milk: 'દૂધ',
  chhash: 'છાશ', buttermilk: 'છાશ',
  dahi: 'દહીં', curd: 'દહીં',
  ghee: 'ઘી',
  dal: 'દાળ', tuver: 'તુવેર દાળ', toor: 'તુવેર દાળ',
  chana: 'ચણા',
  jeeru: 'જીરું', jeera: 'જીરું',
  rai: 'રાઈ', methi: 'મેથી', hing: 'હિંગ',
  haldar: 'હળદર', marchu: 'મરચું', mirch: 'મરચું',
  mithu: 'મીઠું', salt: 'મીઠું',
  chai: 'ચા', tea: 'ચા',
  besan: 'બેસન', lot: 'લોટ', atta: 'લોટ',
  rava: 'રવો', sooji: 'રવો',
  poha: 'પૌઆ',
  sabudana: 'સાબુદાણા',
  bataka: 'બટાકા', dungli: 'ડુંગળી', tameta: 'ટામેટા',
  paneer: 'પનીર', butter: 'માખણ',
  ramesh: 'રમેશ', patel: 'પટેલ', shah: 'શાહ', bhai: 'ભાઈ',
  dairy: 'ડેરી', traders: 'ટ્રેડર્સ', store: 'સ્ટોર',
  rajnish: 'રાજનીશ', chandresh: 'ચંદ્રેશ',
};

const CONSONANTS: [string, string][] = [
  ['ksh', 'ક્ષ'], ['gny', 'જ્ઞ'], ['chh', 'છ'],
  ['kh', 'ખ'], ['gh', 'ઘ'], ['ch', 'ચ'], ['jh', 'ઝ'],
  ['th', 'થ'], ['dh', 'ધ'], ['ph', 'ફ'], ['bh', 'ભ'], ['sh', 'શ'],
  ['k', 'ક'], ['g', 'ગ'], ['j', 'જ'], ['t', 'ટ'], ['d', 'ડ'],
  ['n', 'ન'], ['p', 'પ'], ['f', 'ફ'], ['b', 'બ'], ['m', 'મ'],
  ['y', 'ય'], ['r', 'ર'], ['l', 'લ'], ['v', 'વ'], ['w', 'વ'],
  ['s', 'સ'], ['h', 'હ'], ['z', 'ઝ'],
];

const VOWELS: Record<string, string> = {
  aa: 'ા', a: '', i: 'િ', ee: 'ી', u: 'ુ', oo: 'ૂ', e: 'ે', ai: 'ૈ', o: 'ો', au: 'ૌ',
};

const IND_VOWELS: Record<string, string> = {
  aa: 'આ', a: 'અ', i: 'ઇ', ee: 'ઈ', u: 'ઉ', oo: 'ઊ', e: 'એ', ai: 'ઐ', o: 'ઓ', au: 'ઔ',
};

export function transliterateWord(raw: string): string {
  const low = raw.toLowerCase().trim();
  if (!low || !/^[a-z]+$/.test(low)) return raw;
  if (GUJ_DICT[low]) return GUJ_DICT[low];

  let out = '';
  let i = 0;
  let afterCons = false;

  while (i < low.length) {
    const two = low.slice(i, i + 2);
    const one = low[i];
    if (VOWELS[two] !== undefined || IND_VOWELS[two] !== undefined) {
      out += afterCons ? VOWELS[two] : IND_VOWELS[two];
      i += 2;
      afterCons = false;
      continue;
    }
    if (VOWELS[one] !== undefined || IND_VOWELS[one] !== undefined) {
      out += afterCons ? VOWELS[one] : IND_VOWELS[one];
      i += 1;
      afterCons = false;
      continue;
    }
    let matched = false;
    for (const [eng, guj] of CONSONANTS) {
      if (low.startsWith(eng, i)) {
        out += guj;
        i += eng.length;
        afterCons = true;
        matched = true;
        break;
      }
    }
    if (!matched) {
      out += one;
      i += 1;
      afterCons = false;
    }
  }
  return out;
}

export function getMergedDict(): Record<string, string> {
  const extra = (window as unknown as { GUJ_DICT_EXTRA?: Record<string, string> }).GUJ_DICT_EXTRA;
  return extra ? { ...GUJ_DICT, ...extra } : GUJ_DICT;
}

export function getEngToGujSuggestions(word: string): string[] {
  const low = word.toLowerCase().trim();
  if (!low || low.length < 2 || !/^[a-z]+$/.test(low)) return [];
  const dict = getMergedDict();
  const list: string[] = [];
  const push = (v: string) => {
    if (v && !list.includes(v)) list.push(v);
  };
  if (dict[low]) push(dict[low]);
  for (const [k, v] of Object.entries(dict)) {
    if (k.startsWith(low)) push(v);
    if (list.length >= 4) break;
  }
  push(transliterateWord(low));
  return list.slice(0, 4);
}

export function smartMatchMasterItems(query: string, items: MasterItem[]): MasterItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items.slice(0, 12);

  const dict = getMergedDict();
  const tokens = new Set<string>([q]);
  if (/^[a-z]+$/.test(q)) {
    tokens.add(transliterateWord(q).toLowerCase());
    for (const [k, v] of Object.entries(dict)) {
      if (k.startsWith(q) || (q.length >= 2 && k.includes(q))) {
        tokens.add(v.toLowerCase());
      }
    }
  }

  const exact: MasterItem[] = [];
  const starts: MasterItem[] = [];
  const contains: MasterItem[] = [];

  for (const it of items) {
    const nm = it.name.toLowerCase();
    const grp = it.parentGroup.toLowerCase();
    let hit = false;
    let isExact = false;
    let isStart = false;
    for (const t of tokens) {
      if (nm === t) { isExact = true; hit = true; break; }
      if (nm.startsWith(t) || grp.startsWith(t)) { isStart = true; hit = true; }
      else if (nm.includes(t) || grp.includes(t)) { hit = true; }
    }
    if (isExact) exact.push(it);
    else if (isStart) starts.push(it);
    else if (hit) contains.push(it);
  }
  return [...exact, ...starts, ...contains].slice(0, 12);
}

/**
 * Strictly sanitizes decimal input without EVER dividing by 100 or inserting dots.
 * Example: "300" -> "300", "300.5" -> "300.5", "300..5" -> "300.5"
 */
export function sanitizeDecimal(raw: string): string {
  const normalized = raw.replace(/[૦-૯]/g, (ch) => String('૦૧૨૩૪૫૬૭૮૯'.indexOf(ch)));
  let s = normalized.replace(/[^0-9.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) {
    s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
  }
  return s;
}

export function sanitizeInt(raw: string): string {
  const normalized = raw.replace(/[૦-૯]/g, (ch) => String('૦૧૨૩૪૫૬૭૮૯'.indexOf(ch)));
  return normalized.replace(/[^0-9]/g, '');
}

/**
 * Strict number parser. Returns null for empty/invalid strings.
 */
export function parseStrictNumber(raw: string): number | null {
  const clean = sanitizeDecimal(raw.trim());
  if (!clean || clean === '.') return null;
  const n = Number(clean);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * Formats a numeric value cleanly for controlled inputs (avoids trailing .00).
 * 0 -> '', 300 -> '300', 12.5 -> '12.5', 12.345 -> '12.35'
 */
export function formatInputNum(n: number): string {
  if (!Number.isFinite(n) || n === 0) return '';
  const r = round2(n);
  return String(r);
}

/**
 * Safe recursive-descent arithmetic evaluator (NO eval / NO Function()).
 * Supports +, -, *, /, parentheses, and decimals (e.g. "250+120", "(10+5)*2").
 */
export function safeEvalMath(raw: string): number | null {
  const normalized = raw
    .replace(/[૦-૯]/g, (ch) => String('૦૧૨૩૪૫૬૭૮૯'.indexOf(ch)))
    .replace(/,/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  if (!normalized || !/^[0-9.+\-*/()]+$/.test(normalized)) return null;
  // If it's just a plain number, return it directly
  if (/^[0-9]+(\.[0-9]+)?$/.test(normalized)) {
    const plain = Number(normalized);
    return Number.isFinite(plain) ? round2(plain) : null;
  }

  let idx = 0;

  const parseExpr = (): number => {
    let val = parseTerm();
    while (idx < normalized.length && (normalized[idx] === '+' || normalized[idx] === '-')) {
      const op = normalized[idx++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (idx < normalized.length && (normalized[idx] === '*' || normalized[idx] === '/')) {
      const op = normalized[idx++];
      const rhs = parseFactor();
      if (op === '/') {
        if (rhs === 0) return NaN;
        val = val / rhs;
      } else {
        val = val * rhs;
      }
    }
    return val;
  };

  const parseFactor = (): number => {
    if (normalized[idx] === '+') {
      idx++;
      return parseFactor();
    }
    if (normalized[idx] === '-') {
      idx++;
      return -parseFactor();
    }
    if (normalized[idx] === '(') {
      idx++;
      const inner = parseExpr();
      if (normalized[idx] !== ')') return NaN;
      idx++;
      return inner;
    }
    const start = idx;
    while (idx < normalized.length && /[0-9.]/.test(normalized[idx])) idx++;
    const numStr = normalized.slice(start, idx);
    if (!numStr || numStr === '.' || (numStr.match(/\./g) || []).length > 1) return NaN;
    return Number(numStr);
  };

  const result = parseExpr();
  if (idx !== normalized.length || !Number.isFinite(result) || result < 0) return null;
  return round2(result);
}

export function normalizeGujaratiVoiceText(raw: string): string {
  let s = raw.trim();
  const digits: Record<string, string> = {
    '૦': '0', '૧': '1', '૨': '2', '૩': '3', '૪': '4',
    '૫': '5', '૬': '6', '૭': '7', '૮': '8', '૯': '9',
  };
  s = s.replace(/[૦-૯]/g, (ch) => digits[ch] ?? ch);
  s = s.replace(/અડધો\s*કિલો|અડધી\s*કિલો|અડધો\s*કીલો/gi, '500g');
  s = s.replace(/પા\s*કિલો|પા\s*કીલો/gi, '250g');
  s = s.replace(/સવા\s*કિલો|સવા\s*કીલો/gi, '1.25kg');
  s = s.replace(/દોઢ\s*કિલો|દોઢ\s*કીલો/gi, '1.5kg');
  s = s.replace(/પોણો\s*કિલો|પોણા\s*કિલો/gi, '750g');
  s = s.replace(/અડધો\s*લીટર|અડધો\s*લિટર/gi, '500ml');
  return s;
}

export function qtyToBase(num: number, unit: QtyUnit): number {
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (unit === 'g' || unit === 'ml') {
    return Math.round((num / 1000) * 10000) / 10000;
  }
  return Math.round(num * 10000) / 10000;
}

export function parseQtyToBase(raw: string): { qty: number; label: string; num: number; unit: QtyUnit } {
  const s = normalizeGujaratiVoiceText(raw).toLowerCase().trim();
  if (!s) return { qty: 0, label: '', num: 0, unit: 'kg' };
  const m = s.match(/^([0-9]+(?:\.[0-9]+)?)\s*(kg|kilo|કિલો|g|gm|gram|ગ્રામ|l|liter|લીટર|લિટર|ml|મિલી|pcs|pack|નંગ)?$/i);
  if (!m) {
    const n = parseFloat(sanitizeDecimal(s));
    if (!Number.isFinite(n) || n < 0) return { qty: 0, label: raw.trim(), num: 0, unit: 'kg' };
    return { qty: n, label: raw.trim(), num: n, unit: 'kg' };
  }
  const num = parseFloat(m[1]);
  const u = (m[2] || '').toLowerCase();
  if (u === 'g' || u === 'gm' || u === 'gram' || u === 'ગ્રામ') {
    return { qty: Math.round((num / 1000) * 10000) / 10000, label: `${num}g`, num, unit: 'g' };
  }
  if (u === 'ml' || u === 'મિલી') {
    return { qty: Math.round((num / 1000) * 10000) / 10000, label: `${num}ml`, num, unit: 'ml' };
  }
  if (u === 'l' || u === 'liter' || u === 'લીટર' || u === 'લિટર') {
    return { qty: num, label: `${num}L`, num, unit: 'L' };
  }
  if (u === 'pcs' || u === 'નંગ') {
    return { qty: num, label: `${num}pcs`, num, unit: 'pcs' };
  }
  if (u === 'pack') {
    return { qty: num, label: `${num}pack`, num, unit: 'pack' };
  }
  return { qty: num, label: `${num}kg`, num, unit: 'kg' };
}

/**
 * Exact 2-decimal rounding using EPSILON to prevent float drift (e.g. 1.005 -> 1.01).
 */
export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
}

/**
 * Profit margin % based on purchase total (buy).
 * ((sell - buy) / buy) * 100
 */
export function calcMarginPct(buy: number, sell: number): number {
  if (!Number.isFinite(buy) || buy <= 0) return 0;
  return round2(((sell - buy) / buy) * 100);
}

export function formatRupee(n: number): string {
  const v = round2(n);
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export function formatGujDate(iso: string): string {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}
