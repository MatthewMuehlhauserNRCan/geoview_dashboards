// `{{date:FORMAT}}` template tokens - the current UTC date/time, optionally shifted and rounded
// first, e.g. `{{date-1d:YYYYMMDD}}` or `{{date-6h/6h:YYYYMMDDHH}}` (latest 6-hourly run at least
// 6 hours old). Offset/rounding units follow Grafana's `now-1d/d` syntax: y, M (month), w, d, h,
// m (minute). The `:FORMAT` part is required, which is what keeps a plain `{{date}}` meaning a row
// field called "date".
//
// An optional trailing `~span` (e.g. `{{date~7d:YYYYMMDD}}`) declares a lookback window for things
// that can probe for the newest URL that actually exists (the image panel): attempt 0 is the date
// as written, each later attempt steps further back, until the step would pass `span`. The step is
// the rounding step when there is one (`/6h~2d` steps 6 h at a time), otherwise 1 of the span's
// unit (`~7d` steps a day at a time). Plain text templates just use attempt 0.

type Unit = 'y' | 'M' | 'w' | 'd' | 'h' | 'm';

const TOKEN_PATTERN =
  /^date((?:\s*[+-]\s*\d+\s*[yMwdhm])*)\s*(?:\/\s*(\d*)\s*([yMwdhm]))?\s*(?:~\s*(\d+)\s*([yMwdhm]))?\s*:\s*(.+)$/s;
const OFFSET_PATTERN = /([+-])\s*(\d+)\s*([yMwdhm])/g;
const FORMAT_PATTERN = /\[([^\]]*)\]|YYYY|YY|DDDD|MM|M|DD|D|HH|H|mm|ss/g;
// Safety cap on attempts per token (e.g. `/m~1y` would otherwise mean ~500k probes).
export const MAX_LOOKBACK_ATTEMPTS = 100;

const MS: Record<'w' | 'd' | 'h' | 'm', number> = { w: 604_800_000, d: 86_400_000, h: 3_600_000, m: 60_000 };

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  // clamp, so e.g. Mar 31 - 1M is Feb 28/29 rather than rolling over into March
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

function shift(date: Date, amount: number, unit: Unit): Date {
  if (unit === 'y') return addMonths(date, amount * 12);
  if (unit === 'M') return addMonths(date, amount);
  return new Date(date.getTime() + amount * MS[unit]);
}

// Floors to the start of the unit; a multiple (`/6h`, `/15m`, `/3M`) floors to that step within
// the next-larger unit, so `/6h` always lands on 00/06/12/18 UTC.
function round(date: Date, step: number, unit: Unit): Date {
  const y = date.getUTCFullYear();
  const mo = date.getUTCMonth();
  const d = date.getUTCDate();
  const h = date.getUTCHours();
  const mi = date.getUTCMinutes();
  const floorTo = (value: number) => value - (value % step);
  switch (unit) {
    case 'y':
      return new Date(Date.UTC(floorTo(y), 0, 1));
    case 'M':
      return new Date(Date.UTC(y, floorTo(mo), 1));
    case 'w': {
      // ISO weeks start on Monday
      const sinceMonday = (date.getUTCDay() + 6) % 7;
      return new Date(Date.UTC(y, mo, d - sinceMonday));
    }
    case 'd':
      return new Date(Date.UTC(y, mo, d));
    case 'h':
      return new Date(Date.UTC(y, mo, d, floorTo(h)));
    case 'm':
      return new Date(Date.UTC(y, mo, d, h, floorTo(mi)));
  }
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

// Moment/dayjs-style tokens (always UTC): YYYY YY MM M DD D DDDD (day of year) HH H mm ss.
// Anything else is kept as-is; wrap literal text that clashes with a token in `[...]`.
export function formatUtcDate(date: Date, format: string): string {
  return format.replace(FORMAT_PATTERN, (token, literal: string | undefined) => {
    if (literal !== undefined) return literal;
    switch (token) {
      case 'YYYY':
        return String(date.getUTCFullYear());
      case 'YY':
        return pad(date.getUTCFullYear() % 100);
      case 'MM':
        return pad(date.getUTCMonth() + 1);
      case 'M':
        return String(date.getUTCMonth() + 1);
      case 'DD':
        return pad(date.getUTCDate());
      case 'D':
        return String(date.getUTCDate());
      case 'DDDD':
        return pad((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 1)) / MS.d + 1, 3);
      case 'HH':
        return pad(date.getUTCHours());
      case 'H':
        return String(date.getUTCHours());
      case 'mm':
        return pad(date.getUTCMinutes());
      case 'ss':
        return pad(date.getUTCSeconds());
      default:
        return token;
    }
  });
}

interface ParsedToken {
  format: string;
  // the base date for each lookback attempt, newest first - always at least `[base]`
  attempts: Date[];
}

function parseToken(field: string, now: Date): ParsedToken | undefined {
  const match = TOKEN_PATTERN.exec(field);
  if (!match) return undefined;
  const [, offsets, roundStep, roundUnit, spanAmount, spanUnit, format] = match;
  let base = now;
  for (const [, sign, amount, unit] of offsets.matchAll(OFFSET_PATTERN)) {
    base = shift(base, (sign === '-' ? -1 : 1) * Number(amount), unit as Unit);
  }
  const step = Math.max(1, Number(roundStep || 1));
  if (roundUnit) base = round(base, step, roundUnit as Unit);

  const attempts = [base];
  if (spanUnit) {
    const limit = shift(base, -Number(spanAmount), spanUnit as Unit).getTime();
    const stepAmount = roundUnit ? step : 1;
    const stepUnit = (roundUnit ?? spanUnit) as Unit;
    for (let k = 1; attempts.length < MAX_LOOKBACK_ATTEMPTS; k += 1) {
      // always shifted from `base` (not the previous attempt) so month steps don't drift
      const candidate = shift(base, -k * stepAmount, stepUnit);
      if (candidate.getTime() < limit) break;
      attempts.push(candidate);
    }
  }
  return { format, attempts };
}

// How many lookback attempts `field` has: 0 if it isn't a date token, 1 if it has no `~span`.
export function dateTokenAttempts(field: string, now: Date): number {
  return parseToken(field, now)?.attempts.length ?? 0;
}

// Returns `undefined` when `field` isn't a date token at all (so it can fall through to a normal
// row-field lookup), otherwise the formatted date for lookback `attempt` (clamped to the token's
// own last attempt, so tokens with different spans in one template stay valid).
export function resolveDateToken(field: string, now: Date, attempt = 0): string | undefined {
  const parsed = parseToken(field, now);
  if (!parsed) return undefined;
  const date = parsed.attempts[Math.min(Math.max(0, attempt), parsed.attempts.length - 1)];
  return formatUtcDate(date, parsed.format);
}
