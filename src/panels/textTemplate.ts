import type { DataSourceRecord } from '../dataSources/types';
import { dateTokenAttempts, resolveDateToken } from '../templateValues/dateToken';

// A field counts as "empty" for `{{#Field}}...{{/Field}}` purposes if it's missing, null, or a
// blank/whitespace-only string - a real `0` or `false` value still counts as present.
export function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

// Already-resolved dashboard-wide named values (`DashboardConfig.templateValues`), keyed by id
// WITHOUT the `$` prefix - see src/templateValues/.
export type TemplateValues = Record<string, string | undefined>;

// `{{$name}}` always reads a named value, never a row field - the `$` prefix is what keeps the two
// namespaces from colliding in a template that has both (e.g. a text panel's own row fields).
// `{{date:FORMAT}}` (see dateToken.ts) is checked first - a row field can't realistically be
// named like that, and a bare `{{date}}` (no `:FORMAT`) still reads a row field.
function lookup(field: string, row: DataSourceRecord | undefined, values: TemplateValues | undefined, now: Date, attempt: number): unknown {
  if (field.startsWith('$')) return values?.[field.slice(1)];
  return resolveDateToken(field, now, attempt) ?? row?.[field];
}

const SECTION_PATTERN = /\{\{#\s*([^{}#/\s]+)\s*\}\}([\s\S]*?)\{\{\/\s*\1\s*\}\}/g;
// Safety cap, not a realistic nesting depth - stops a pathological/malformed template from
// looping forever rather than reflecting any real authoring limit.
const MAX_SECTION_PASSES = 20;

// Strips every `{{#Field}}...{{/Field}}` section, keeping or dropping each one's inner content
// based on `Field`. A single `.replace()` pass only resolves the OUTERMOST section on any given
// span - a truthy section's captured inner text is returned as-is, still containing any nested
// section's raw tags - so this re-runs until a pass makes no further change, which is what lets a
// differently-named section nest inside another and still resolve correctly.
function stripSections(template: string, row: DataSourceRecord | undefined, values: TemplateValues | undefined, now: Date, attempt: number): string {
  let result = template;
  for (let pass = 0; pass < MAX_SECTION_PASSES; pass += 1) {
    const next = result.replace(SECTION_PATTERN, (_match, field: string, inner: string) =>
      isEmptyValue(lookup(field, row, values, now, attempt)) ? '' : inner,
    );
    if (next === result) break;
    result = next;
  }
  return result;
}

// Fills `{{FieldName}}` placeholders in a markdown template from one data row - a missing field
// (or no row at all, e.g. still loading) renders as an empty string rather than leaving the raw
// placeholder behind. Also supports Mustache-style conditional sections, `{{#Field}}...{{/Field}}`
// - the whole section (including its own tags) is dropped entirely when `Field` is empty on the
// row, so e.g. a section header only shows up alongside content that's actually there. Sections
// may nest as long as an inner section has a DIFFERENT field name than any section enclosing it.
// `{{$name}}` / `{{#$name}}...{{/$name}}` read from `values` instead of the row, and
// `{{date:FORMAT}}` formats `now` (UTC) - `attempt` picks a `{{date~span:...}}` lookback step.
export function fillTextTemplate(
  template: string,
  row: DataSourceRecord | undefined,
  values?: TemplateValues,
  now: Date = new Date(),
  attempt = 0,
): string {
  return stripSections(template, row, values, now, attempt).replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_match, field: string) => {
    const value = lookup(field, row, values, now, attempt);
    return value === undefined || value === null ? '' : String(value);
  });
}

// Renders the template once per row (joined by a markdown rule) when `repeatForAllRows` is true
// (the default), or just once against the first row only when it's false.
export function renderTextTemplate(
  template: string,
  rows: DataSourceRecord[] | undefined,
  repeatForAllRows: boolean,
  values?: TemplateValues,
  now: Date = new Date(),
): string {
  if (!repeatForAllRows || !rows || rows.length <= 1) {
    return fillTextTemplate(template, rows?.[0], values, now);
  }
  return rows.map((row) => fillTextTemplate(template, row, values, now)).join('\n\n---\n\n');
}

// Number of `{{date~span:...}}` lookback attempts a template has (the most of any token in it) -
// 1 when it has no lookback, so `0..n-1` is always a valid range of `attempt`s.
export function templateAttempts(template: string, now: Date = new Date()): number {
  let attempts = 1;
  for (const [, field] of template.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) {
    attempts = Math.max(attempts, dateTokenAttempts(field, now));
  }
  return attempts;
}
