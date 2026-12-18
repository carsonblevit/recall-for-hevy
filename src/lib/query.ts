/**
 * Turns what people type ("bench 225x5 last year", "squat >=140kg @9", "\"left knee\"")
 * into a structured search. Anything it does not recognise stays a plain search word.
 */
import type { SetType, Unit } from './types';
import { toKg } from './units';

export interface Range {
  min?: number;
  max?: number;
}

export type SortKey = 'recent' | 'oldest' | 'heaviest' | 'e1rm' | 'reps' | 'volume';

export interface Query {
  words: string[];
  phrases: string[];
  exclude: string[];
  noteWords: string[];
  exercise: string[];
  weight?: Range; // kg
  reps?: Range;
  rpe?: Range;
  types: SetType[];
  muscles: string[];
  equipment: string[];
  from?: number; // epoch ms, inclusive
  to?: number; // epoch ms, exclusive
  prOnly: boolean;
  hasNote: boolean;
  sort?: SortKey;
  /** short descriptions of what was understood, for the chips under the search box */
  chips: Chip[];
}

export interface Chip {
  key: string;
  label: string;
  /** the part of the query that produced this chip, so the UI can remove it */
  source: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE =
  /^(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)$/;

const SET_TYPES: Record<string, SetType> = {
  warmup: 'warmup', 'warm-up': 'warmup', warmups: 'warmup', w: 'warmup',
  normal: 'normal', working: 'normal', work: 'normal',
  drop: 'dropset', dropset: 'dropset', dropsets: 'dropset', d: 'dropset',
  failure: 'failure', fail: 'failure', f: 'failure', amrap: 'failure',
};

const SORTS: Record<string, SortKey> = {
  recent: 'recent', newest: 'recent', latest: 'recent', new: 'recent',
  oldest: 'oldest', old: 'oldest', first: 'oldest',
  heaviest: 'heaviest', heavy: 'heaviest', weight: 'heaviest',
  best: 'e1rm', e1rm: 'e1rm', strongest: 'e1rm', '1rm': 'e1rm',
  reps: 'reps', most: 'reps',
  volume: 'volume', vol: 'volume',
};

const SORT_LABEL: Record<SortKey, string> = {
  recent: 'Newest first', oldest: 'Oldest first', heaviest: 'Heaviest first',
  e1rm: 'Best estimated 1RM first', reps: 'Most reps first', volume: 'Biggest set volume first',
};

export interface ParseOptions {
  unit: Unit;
  now?: Date;
}

export function parseQuery(input: string, opts: ParseOptions): Query {
  const now = opts.now ?? new Date();
  const q: Query = {
    words: [], phrases: [], exclude: [], noteWords: [], exercise: [], types: [], muscles: [],
    equipment: [], prOnly: false, hasNote: false, chips: [],
  };
  const tokens = tokenize(input);
  const unit = opts.unit;

  const setWeight = (r: Range, src: string) => {
    q.weight = r;
    q.chips.push({ key: 'weight', label: `Weight ${rangeLabel(r, unit, true)}`, source: src });
  };
  const setReps = (r: Range, src: string) => {
    q.reps = r;
    q.chips.push({ key: 'reps', label: `Reps ${rangeLabel(r)}`, source: src });
  };
  const setDates = (from: number | undefined, to: number | undefined, label: string, src: string) => {
    if (from !== undefined) q.from = from;
    if (to !== undefined) q.to = to;
    q.chips.push({ key: 'date', label, source: src });
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1];
    const next2 = tokens[i + 2];

    if (tok.quoted) {
      q.phrases.push(tok.text.toLowerCase());
      q.chips.push({ key: 'phrase', label: `Notes or titles with “${tok.text}”`, source: tok.raw });
      continue;
    }
    const t = tok.text.toLowerCase();
    if (!t) continue;

    // multi-word date phrases
    const multi = matchDatePhrase(tokens, i, now);
    if (multi) {
      setDates(multi.from, multi.to, multi.label, multi.source);
      i += multi.consumed - 1;
      continue;
    }
    if ((t === 'last' || t === 'first') && next?.text.toLowerCase() === 'time') {
      q.sort = t === 'last' ? 'recent' : 'oldest';
      q.chips.push({ key: 'sort', label: SORT_LABEL[q.sort], source: `${tok.raw} ${next.raw}` });
      i++;
      continue;
    }

    // key:value
    const kv = /^([a-z0-9]+):(.*)$/.exec(t);
    if (kv && kv[2]) {
      const [, key, rawVal] = kv;
      const val = rawVal.replace(/_/g, ' ');
      if (['ex', 'exercise', 'e'].includes(key)) {
        q.exercise.push(val);
        q.chips.push({ key: 'exercise', label: `Exercise “${val}”`, source: tok.raw });
        continue;
      }
      if (['w', 'weight', 'kg', 'lb', 'lbs'].includes(key)) {
        const u: Unit = key === 'kg' ? 'kg' : key === 'lb' || key === 'lbs' ? 'lb' : unit;
        const r = parseNumRange(val, true);
        if (r) {
          setWeight(convertRange(r.range, r.unit ?? u), tok.raw);
          continue;
        }
      }
      if (['r', 'reps', 'rep'].includes(key)) {
        const r = parseNumRange(val, false);
        if (r) {
          setReps(r.range, tok.raw);
          continue;
        }
      }
      if (key === 'rpe') {
        const r = parseNumRange(val, false);
        if (r) {
          q.rpe = r.range;
          q.chips.push({ key: 'rpe', label: `RPE ${rangeLabel(r.range)}`, source: tok.raw });
          continue;
        }
      }
      if (['type', 'set', 't'].includes(key) && SET_TYPES[val]) {
        q.types.push(SET_TYPES[val]);
        q.chips.push({ key: 'type', label: `${typeLabel(SET_TYPES[val])} sets`, source: tok.raw });
        continue;
      }
      if (['muscle', 'm', 'muscles'].includes(key)) {
        q.muscles.push(val);
        q.chips.push({ key: 'muscle', label: `Muscle ${titleCase(val)}`, source: tok.raw });
        continue;
      }
      if (['equip', 'equipment', 'eq'].includes(key)) {
        q.equipment.push(val);
        q.chips.push({ key: 'equipment', label: `Equipment ${titleCase(val)}`, source: tok.raw });
        continue;
      }
      if (['note', 'notes', 'n'].includes(key)) {
        q.noteWords.push(val);
        q.chips.push({ key: 'note', label: `Notes with “${val}”`, source: tok.raw });
        continue;
      }
      if (['since', 'after', 'from'].includes(key)) {
        const d = parseDateValue(val, now);
        if (d) {
          setDates(d.from, undefined, `Since ${d.label}`, tok.raw);
          continue;
        }
      }
      if (['before', 'until', 'to'].includes(key)) {
        const d = parseDateValue(val, now);
        if (d) {
          setDates(undefined, d.from, `Before ${d.label}`, tok.raw);
          continue;
        }
      }
      if (['in', 'on', 'date', 'during'].includes(key)) {
        const d = parseDateValue(val, now);
        if (d) {
          setDates(d.from, d.to, d.label, tok.raw);
          continue;
        }
      }
      if (key === 'last') {
        const d = parseRelative(val, now);
        if (d) {
          setDates(d.from, undefined, d.label, tok.raw);
          continue;
        }
      }
      if (key === 'sort' && SORTS[val]) {
        q.sort = SORTS[val];
        q.chips.push({ key: 'sort', label: SORT_LABEL[q.sort], source: tok.raw });
        continue;
      }
      if ((key === 'is' || key === 'has') && ['pr', 'prs', 'record', 'records'].includes(val)) {
        q.prOnly = true;
        q.chips.push({ key: 'pr', label: 'Personal records only', source: tok.raw });
        continue;
      }
      if (key === 'has' && ['note', 'notes'].includes(val)) {
        q.hasNote = true;
        q.chips.push({ key: 'hasnote', label: 'Has a note', source: tok.raw });
        continue;
      }
      if (key === 'sort' || key === 'is' || key === 'has') continue; // unknown value, ignore quietly
    }

    if (t.startsWith('-') && t.length > 1 && !/^-\d/.test(t)) {
      q.exclude.push(t.slice(1));
      q.chips.push({ key: 'exclude', label: `Without “${t.slice(1)}”`, source: tok.raw });
      continue;
    }

    if (['pr', 'prs', 'record', 'records'].includes(t)) {
      q.prOnly = true;
      q.chips.push({ key: 'pr', label: 'Personal records only', source: tok.raw });
      continue;
    }
    if (['warmup', 'warmups', 'warm-up', 'dropset', 'dropsets', 'failure', 'amrap'].includes(t)) {
      q.types.push(SET_TYPES[t]);
      q.chips.push({ key: 'type', label: `${typeLabel(SET_TYPES[t])} sets`, source: tok.raw });
      continue;
    }
    if (['heaviest', 'strongest', 'best', 'newest', 'oldest', 'latest'].includes(t)) {
      q.sort = SORTS[t];
      q.chips.push({ key: 'sort', label: SORT_LABEL[q.sort], source: tok.raw });
      continue;
    }

    // RPE: @8, @9.5
    const rpe = /^@(\d+(?:\.\d+)?)(\+)?$/.exec(t);
    if (rpe) {
      const v = Number(rpe[1]);
      q.rpe = rpe[2] ? { min: v } : { min: v, max: v };
      q.chips.push({ key: 'rpe', label: `RPE ${rangeLabel(q.rpe)}`, source: tok.raw });
      continue;
    }

    // weight x reps: 225x5, 100kg x 5, 225 x 5+, x5, 5 reps
    const wx = /^(\d+(?:\.\d+)?)(kg|kgs|lb|lbs)?x(\d+)(\+)?$/.exec(t);
    if (wx) {
      const u = unitOf(wx[2]) ?? unit;
      setWeight(convertRange(exact(Number(wx[1]), u), u), tok.raw);
      setReps(wx[4] ? { min: Number(wx[3]) } : { min: Number(wx[3]), max: Number(wx[3]) }, tok.raw);
      continue;
    }
    const xr = /^x(\d+)(?:-(\d+))?(\+)?$/.exec(t);
    if (xr) {
      const a = Number(xr[1]);
      setReps(xr[2] ? { min: a, max: Number(xr[2]) } : xr[3] ? { min: a } : { min: a, max: a }, tok.raw);
      continue;
    }
    // "225 x 5" across tokens
    const num = parseNumRange(t, true);
    if (num && next?.text.toLowerCase() === 'x' && next2 && /^\d+\+?$/.test(next2.text)) {
      const u = num.unit ?? unit;
      setWeight(convertRange(num.exact ? exact(num.exact, u) : num.range, u), `${tok.raw} ${next.raw} ${next2.raw}`);
      const rv = Number(next2.text.replace('+', ''));
      setReps(next2.text.endsWith('+') ? { min: rv } : { min: rv, max: rv }, `${tok.raw} ${next.raw} ${next2.raw}`);
      i += 2;
      continue;
    }
    // "5 reps", "8-12 reps", "10+ reps"
    if (num && !num.unit && next && /^reps?$/i.test(next.text)) {
      setReps(num.exact !== undefined ? { min: num.exact, max: num.exact } : num.range, `${tok.raw} ${next.raw}`);
      i++;
      continue;
    }
    // year on its own: 2024
    if (/^(19|20)\d\d$/.test(t)) {
      const d = parseDateValue(t, now)!;
      setDates(d.from, d.to, d.label, tok.raw);
      continue;
    }
    // ISO date or month: 2025-03, 2025-03-14
    if (/^\d{4}-\d{1,2}(-\d{1,2})?$/.test(t)) {
      const d = parseDateValue(t, now);
      if (d) {
        setDates(d.from, d.to, d.label, tok.raw);
        continue;
      }
    }
    // month name, optionally followed by a year
    if ((MONTH_RE.test(t) && t !== 'may') || (t === 'may' && next && /^(19|20)\d\d$/.test(next.text))) {
      const withYear = next && /^(19|20)\d\d$/.test(next.text) ? next.text : '';
      const d = parseDateValue(withYear ? `${t} ${withYear}` : t, now);
      if (d) {
        setDates(d.from, d.to, d.label, withYear ? `${tok.raw} ${next!.raw}` : tok.raw);
        if (withYear) i++;
        continue;
      }
    }
    // weights: 100kg, 225lb, >100, >=225lb, <60, 100-120kg, 225+
    if (num && (num.unit || num.op || num.isRange || /\d\+$/.test(t))) {
      const u = num.unit ?? unit;
      setWeight(convertRange(num.exact !== undefined ? exact(num.exact, u) : num.range, u), tok.raw);
      continue;
    }
    // a bare number is a weight in the user's unit
    if (num && num.exact !== undefined) {
      setWeight(convertRange(exact(num.exact, unit), unit), tok.raw);
      continue;
    }

    q.words.push(t);
  }

  if (q.words.length) {
    q.chips.unshift({ key: 'words', label: `Matching “${q.words.join(' ')}”`, source: '' });
  }
  return q;
}

// ---------- tokenizer ----------

interface Token {
  text: string;
  raw: string;
  quoted: boolean;
}

function tokenize(input: string): Token[] {
  const out: Token[] = [];
  const re = /"([^"]*)"?|(\S+)/g;
  let m: RegExpExecArray | null;
  // join "225 lb" and ">= 100" style pairs so they behave like one token
  const cleaned = input
    .replace(/[“”]/g, '"')
    .replace(/(\d)\s+(kg|kgs|lb|lbs)\b/gi, '$1$2')
    .replace(/([<>]=?|≥|≤)\s+(\d)/g, '$1$2')
    .replace(/(\d)\s*[x×]\s*(\d)/gi, '$1x$2')
    .replace(/×/g, 'x');
  while ((m = re.exec(cleaned))) {
    if (m[1] !== undefined) {
      if (m[1].trim()) out.push({ text: m[1].trim(), raw: m[0], quoted: true });
    } else {
      const text = m[2].replace(/[,;]+$/, '');
      out.push({ text, raw: m[2], quoted: false });
    }
  }
  return out;
}

// ---------- numbers ----------

interface NumParse {
  range: Range;
  exact?: number;
  unit?: Unit;
  op?: string;
  isRange?: boolean;
}

function unitOf(s: string | undefined): Unit | undefined {
  if (!s) return undefined;
  return s.startsWith('kg') ? 'kg' : 'lb';
}

export function parseNumRange(t: string, allowUnit: boolean): NumParse | null {
  const s = t.replace('≥', '>=').replace('≤', '<=');
  const unitRe = allowUnit ? '(kg|kgs|lb|lbs)?' : '()';
  let m = new RegExp(`^(>=|<=|>|<)(\\d+(?:\\.\\d+)?)${unitRe}$`).exec(s);
  if (m) {
    const v = Number(m[2]);
    const op = m[1];
    const range: Range = op === '>' ? { min: v + 1e-6 } : op === '>=' ? { min: v } : op === '<' ? { max: v - 1e-6 } : { max: v };
    return { range, unit: unitOf(m[3]), op };
  }
  m = new RegExp(`^(\\d+(?:\\.\\d+)?)-(\\d+(?:\\.\\d+)?)${unitRe}$`).exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    return { range: { min: Math.min(a, b), max: Math.max(a, b) }, unit: unitOf(m[3]), isRange: true };
  }
  m = new RegExp(`^(\\d+(?:\\.\\d+)?)\\+${unitRe}$`).exec(s) ?? new RegExp(`^(\\d+(?:\\.\\d+)?)${unitRe}\\+$`).exec(s);
  if (m) return { range: { min: Number(m[1]) }, unit: unitOf(m[2]), op: '+' };
  m = new RegExp(`^(\\d+(?:\\.\\d+)?)${unitRe}$`).exec(s);
  if (m) {
    const v = Number(m[1]);
    return { range: { min: v, max: v }, exact: v, unit: unitOf(m[2]) };
  }
  return null;
}

/** A typed weight matches anything that rounds to it in the unit the person typed. */
function exact(v: number, u: Unit): Range {
  const tol = u === 'lb' ? 0.6 : 0.3;
  return { min: v - tol, max: v + tol };
}

function convertRange(r: Range, u: Unit): Range {
  return {
    min: r.min === undefined ? undefined : toKg(r.min, u),
    max: r.max === undefined ? undefined : toKg(r.max, u),
  };
}

function rangeLabel(r: Range, unit?: Unit, isWeight = false): string {
  const f = (v: number) => {
    const n = isWeight && unit ? (unit === 'lb' ? v / 0.45359237 : v) : v;
    return `${Math.round(n * 10) / 10}`;
  };
  const u = isWeight && unit ? ` ${unit}` : '';
  if (r.min !== undefined && r.max !== undefined) {
    const lo = f(r.min);
    const hi = f(r.max);
    if (isWeight && Math.abs(r.max - r.min) < (unit === 'lb' ? 0.6 : 0.65)) {
      return `= ${f((r.min + r.max) / 2)}${u}`;
    }
    return lo === hi ? `= ${lo}${u}` : `${lo}–${hi}${u}`;
  }
  if (r.min !== undefined) return `≥ ${f(r.min)}${u}`;
  if (r.max !== undefined) return `≤ ${f(r.max)}${u}`;
  return 'any';
}

// ---------- dates ----------

interface DateSpan {
  from: number;
  to: number;
  label: string;
}

const DAY = 86_400_000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function parseDateValue(v: string, now: Date): DateSpan | null {
  const s = v.trim().toLowerCase();
  let m = /^(\d{4})$/.exec(s);
  if (m) {
    const y = Number(m[1]);
    return { from: +new Date(y, 0, 1), to: +new Date(y + 1, 0, 1), label: `In ${y}` };
  }
  m = /^(\d{4})-(\d{1,2})$/.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    if (mo < 0 || mo > 11) return null;
    return { from: +new Date(y, mo, 1), to: +new Date(y, mo + 1, 1), label: `In ${monthName(mo)} ${y}` };
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (isNaN(+d)) return null;
    return { from: +d, to: +d + DAY, label: `On ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` };
  }
  m = /^([a-z]+)\s*(\d{4})?$/.exec(s);
  if (m && MONTH_RE.test(m[1])) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3));
    let y = m[2] ? Number(m[2]) : now.getFullYear();
    if (!m[2] && mo > now.getMonth()) y -= 1; // most recent one
    return { from: +new Date(y, mo, 1), to: +new Date(y, mo + 1, 1), label: `In ${monthName(mo)} ${y}` };
  }
  if (s === 'today') {
    const d = startOfDay(now);
    return { from: +d, to: +d + DAY, label: 'Today' };
  }
  if (s === 'yesterday') {
    const d = startOfDay(now);
    return { from: +d - DAY, to: +d, label: 'Yesterday' };
  }
  const rel = parseRelative(s, now);
  if (rel) return { from: rel.from, to: +now + DAY, label: rel.label };
  return null;
}

/** "30d", "6m", "1y", "2w", "90days", "3 months" -> since then */
function parseRelative(v: string, now: Date): { from: number; label: string } | null {
  const m = /^(\d+)\s*(d|day|days|w|wk|week|weeks|m|mo|month|months|y|yr|year|years)$/.exec(v.trim().toLowerCase());
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2][0];
  const d = startOfDay(now);
  if (unit === 'd') d.setDate(d.getDate() - n);
  if (unit === 'w') d.setDate(d.getDate() - n * 7);
  if (unit === 'm') d.setMonth(d.getMonth() - n);
  if (unit === 'y') d.setFullYear(d.getFullYear() - n);
  const word = { d: 'day', w: 'week', m: 'month', y: 'year' }[unit as 'd' | 'w' | 'm' | 'y'];
  return { from: +d, label: `Last ${n} ${word}${n === 1 ? '' : 's'}` };
}

function matchDatePhrase(tokens: Token[], i: number, now: Date): { from: number; to: number; label: string; consumed: number; source: string } | null {
  const w = (k: number) => tokens[i + k]?.text.toLowerCase() ?? '';
  const raw = (n: number) => tokens.slice(i, i + n).map((t) => t.raw).join(' ');
  const a = w(0);
  const b = w(1);
  const c = w(2);
  const end = +startOfDay(now) + DAY;
  if (a === 'today' || a === 'yesterday') {
    const d = parseDateValue(a, now)!;
    return { ...d, consumed: 1, source: raw(1) };
  }
  if ((a === 'this' || a === 'last' || a === 'past') && ['week', 'month', 'year'].includes(b)) {
    const d = startOfDay(now);
    let from: Date;
    let to = end;
    if (b === 'week') {
      const monday = new Date(d);
      monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      if (a === 'this') from = monday;
      else if (a === 'past') from = new Date(+d - 7 * DAY);
      else {
        from = new Date(+monday - 7 * DAY);
        to = +monday;
      }
    } else if (b === 'month') {
      const first = new Date(d.getFullYear(), d.getMonth(), 1);
      if (a === 'this') from = first;
      else if (a === 'past') from = new Date(d.getFullYear(), d.getMonth() - 1, d.getDate());
      else {
        from = new Date(d.getFullYear(), d.getMonth() - 1, 1);
        to = +first;
      }
    } else {
      const jan = new Date(d.getFullYear(), 0, 1);
      if (a === 'this') from = jan;
      else if (a === 'past') from = new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
      else {
        from = new Date(d.getFullYear() - 1, 0, 1);
        to = +jan;
      }
    }
    const label = `${a === 'this' ? 'This' : a === 'past' ? 'Past' : 'Last'} ${b}`;
    return { from: +from, to, label, consumed: 2, source: raw(2) };
  }
  if ((a === 'last' || a === 'past') && /^\d+$/.test(b) && c) {
    const rel = parseRelative(`${b} ${c}`, now);
    if (rel) return { from: rel.from, to: end, label: rel.label, consumed: 3, source: raw(3) };
  }
  if ((a === 'last' || a === 'past') && /^\d+[a-z]+$/.test(b)) {
    const rel = parseRelative(b, now);
    if (rel) return { from: rel.from, to: end, label: rel.label, consumed: 2, source: raw(2) };
  }
  return null;
}

function monthName(i: number): string {
  return new Date(2000, i, 1).toLocaleString(undefined, { month: 'long' });
}

export function typeLabel(t: SetType): string {
  return { normal: 'Working', warmup: 'Warm-up', dropset: 'Drop', failure: 'Failure' }[t];
}

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Removes the part of the query that produced a chip. */
export function removeChip(input: string, chip: Chip): string {
  if (chip.key === 'words') return input;
  const i = input.indexOf(chip.source);
  if (i < 0) return input;
  return (input.slice(0, i) + input.slice(i + chip.source.length)).replace(/\s{2,}/g, ' ').trim();
}
