import { createContext, useCallback, useContext } from 'react';
import { fillTextTemplate, type TemplateValues } from '../panels/textTemplate';

export const TemplateValuesContext = createContext<TemplateValues>({});
export const TemplateClockContext = createContext<Date | undefined>(undefined);

// Every resolved `DashboardConfig.templateValues` entry, keyed by id (no `$` prefix) - empty
// outside a TemplateValuesProvider, so a template's `{{$id}}` just renders blank there.
export function useTemplateValues(): TemplateValues {
  return useContext(TemplateValuesContext);
}

// The "now" that `{{date:...}}` tokens format - re-renders every minute inside a
// TemplateValuesProvider (so e.g. a dated image URL rolls over on its own); outside one it's just
// the time of the current render.
export function useTemplateNow(): Date {
  return useContext(TemplateClockContext) ?? new Date();
}

// For plain (non-row) text like titles: fills `{{$id}}` placeholders, `{{#$id}}` sections and
// `{{date:FORMAT}}` tokens (`attempt` picks a `{{date~span:...}}` lookback step; defaults to none).
export function useFillTemplateValues(): (text: string, attempt?: number) => string {
  const values = useTemplateValues();
  const now = useContext(TemplateClockContext);
  return useCallback(
    (text: string, attempt = 0) => (text.includes('{{') ? fillTextTemplate(text, undefined, values, now, attempt) : text),
    [values, now],
  );
}
