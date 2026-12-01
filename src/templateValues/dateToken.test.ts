import { describe, expect, it } from 'vitest';
import { dateTokenAttempts, formatUtcDate, MAX_LOOKBACK_ATTEMPTS, resolveDateToken } from './dateToken';
import { fillTextTemplate, templateAttempts } from '../panels/textTemplate';

const now = new Date(Date.UTC(2026, 11, 1, 16, 42, 27)); // 2026-12-01T16:42:27Z

describe('resolveDateToken', () => {
  it('formats the current UTC time', () => {
    expect(resolveDateToken('date:YYYYMMDDHH', now)).toBe('2026120116');
    expect(resolveDateToken('date:YYYY-MM-DD HH:mm:ss', now)).toBe('2026-12-01 16:42:27');
    expect(resolveDateToken('date:YY/M/D H', now)).toBe('26/12/1 16');
    expect(resolveDateToken('date:YYYY-DDDD', now)).toBe('2026-335');
  });

  it('keeps [bracketed] text literal', () => {
    expect(resolveDateToken('date:YYYY[MM]MM', now)).toBe('2026MM12');
  });

  it('applies offsets in order', () => {
    expect(resolveDateToken('date-1d:YYYYMMDD', now)).toBe('20261130');
    expect(resolveDateToken('date-1d+6h:YYYYMMDDHH', now)).toBe('2026113022');
    expect(resolveDateToken('date+1M:YYYY-MM', now)).toBe('2027-01');
    expect(resolveDateToken('date-1y:YYYY', now)).toBe('2025');
    expect(resolveDateToken('date-90m:HH:mm', now)).toBe('15:12');
    expect(resolveDateToken('date-1w:YYYY-MM-DD', now)).toBe('2026-11-24');
  });

  it('clamps month offsets to the end of a shorter month', () => {
    expect(resolveDateToken('date-1M:YYYY-MM-DD', new Date(Date.UTC(2026, 2, 31)))).toBe('2026-02-28');
  });

  it('rounds down to a unit or a multiple of one', () => {
    expect(resolveDateToken('date/d:YYYY-MM-DD HH:mm', now)).toBe('2026-12-01 00:00');
    expect(resolveDateToken('date/6h:YYYYMMDDHH', now)).toBe('2026120112');
    expect(resolveDateToken('date-6h/6h:YYYYMMDDHH', now)).toBe('2026120106');
    expect(resolveDateToken('date/15m:HH:mm', now)).toBe('16:30');
    expect(resolveDateToken('date/w:YYYY-MM-DD', now)).toBe('2026-11-30'); // Monday
    expect(resolveDateToken('date/M:YYYY-MM-DD', now)).toBe('2026-12-01');
  });

  it('tolerates whitespace', () => {
    expect(resolveDateToken('date - 1d / d : YYYYMMDD', now)).toBe('20261130');
  });

  it('is not a date token without a format', () => {
    expect(resolveDateToken('date', now)).toBeUndefined();
    expect(resolveDateToken('date-1d', now)).toBeUndefined();
    expect(resolveDateToken('updated:YYYY', now)).toBeUndefined();
  });
});

describe('lookback (~span)', () => {
  it('steps back one span unit at a time, newest first', () => {
    expect(dateTokenAttempts('date~7d:YYYYMMDD', now)).toBe(8);
    expect(resolveDateToken('date~7d:YYYYMMDD', now, 0)).toBe('20261201');
    expect(resolveDateToken('date~7d:YYYYMMDD', now, 1)).toBe('20261130');
    expect(resolveDateToken('date~7d:YYYYMMDD', now, 7)).toBe('20261124');
  });

  it('steps by the rounding step when rounding is set', () => {
    expect(dateTokenAttempts('date/6h~1d:YYYYMMDDHH', now)).toBe(5);
    expect(resolveDateToken('date/6h~1d:YYYYMMDDHH', now, 1)).toBe('2026120106');
    expect(resolveDateToken('date/6h~1d:YYYYMMDDHH', now, 4)).toBe('2026113012');
  });

  it('applies after offsets, and clamps out-of-range attempts', () => {
    expect(resolveDateToken('date-1d~2d:YYYYMMDD', now, 0)).toBe('20261130');
    expect(resolveDateToken('date-1d~2d:YYYYMMDD', now, 99)).toBe('20261128');
  });

  it('has a single attempt without a span, and caps huge spans', () => {
    expect(dateTokenAttempts('date:YYYY', now)).toBe(1);
    expect(dateTokenAttempts('not-a-date', now)).toBe(0);
    expect(dateTokenAttempts('date/m~1y:HHmm', now)).toBe(MAX_LOOKBACK_ATTEMPTS);
  });

  it('counts a template by its longest lookback', () => {
    expect(templateAttempts('a/{{date~3d:YYYYMMDD}}/{{date~1d:DD}}.png', now)).toBe(4);
    expect(templateAttempts('plain.png', now)).toBe(1);
    expect(fillTextTemplate('{{date~3d:DD}}-{{date~1d:DD}}', undefined, undefined, now, 3)).toBe('28-30');
  });
});

describe('formatUtcDate', () => {
  it('passes through non-token characters', () => {
    expect(formatUtcDate(now, 'T Z _')).toBe('T Z _');
  });
});

describe('fillTextTemplate with date tokens', () => {
  it('fills date tokens alongside row fields and values', () => {
    const template = 'https://example.com/{{date-1h:YYYYMMDDHH}}/{{site}}_{{$product}}.png';
    expect(fillTextTemplate(template, { site: 'a' }, { product: 'temp' }, now)).toBe('https://example.com/2026120115/a_temp.png');
  });

  it('leaves a bare {{date}} as a row field', () => {
    expect(fillTextTemplate('{{date}}', { date: '2020-01-01' }, undefined, now)).toBe('2020-01-01');
  });
});
