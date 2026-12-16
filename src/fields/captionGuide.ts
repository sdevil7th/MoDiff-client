import { modiffColors } from '../theme/designTokens';

/** A bounded, data-only guide over the existing prompt string. No graph or model selection. */
export type Row = Record<string, unknown>;
export type Part = {
  key: string;
  label: string;
  kind: 'text' | 'choice' | 'group' | 'list' | 'box' | 'palette';
  optional?: boolean;
  choices?: Record<string, string>;
  fields?: Part[];
  limit?: number;
  when?: Record<string, string>;
  unless?: Record<string, string>;
};
export type Guide = { title: string; fields: Part[] };

const record = (x: unknown): x is Row =>
  !!x && typeof x === 'object' && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;
const label = (x: unknown): x is string => typeof x === 'string' && !!x.trim() && x.length <= 128;
const key = (x: unknown): x is string =>
  label(x) &&
  /^[a-z][a-z0-9_]*$/u.test(x) &&
  !Object.prototype.hasOwnProperty.call(Object.prototype, x) &&
  x !== 'prototype';
const validMap = (x: unknown) =>
  record(x) &&
  Object.keys(x).length > 0 &&
  Object.keys(x).length <= 48 &&
  Object.entries(x).every(([k, v]) => label(k) && label(v));

export function readGuide(value: unknown): Guide | null {
  let budget = 48;
  function parts(input: unknown, depth: number, inList: boolean): boolean {
    if (!Array.isArray(input) || !input.length || input.length > 16 || depth > 2) return false;
    const seen = new Set<string>();
    return input.every((p) => {
      if (!record(p) || !key(p.key) || seen.has(p.key) || !label(p.label) || --budget < 0) return false;
      seen.add(p.key);
      if (p.optional !== undefined && p.optional !== true) return false;
      for (const cond of [p.when, p.unless]) {
        if (cond !== undefined && (!validMap(cond) || !record(cond) || !Object.keys(cond).every(key))) return false;
      }
      switch (p.kind) {
        case 'text':
        case 'box':
          return true;
        case 'choice':
          return validMap(p.choices);
        case 'palette':
          return Number.isInteger(p.limit) && Number(p.limit) > 0 && Number(p.limit) <= 16;
        case 'group':
        case 'list':
          return !inList && parts(p.fields, depth + 1, p.kind === 'list');
        default:
          return false;
      }
    });
  }
  return record(value) && label(value.title) && parts(value.fields, 0, false) ? (value as Guide) : null;
}

export function enabled(p: Part, row: Row) {
  return (
    Object.entries(p.when ?? {}).every(([k, v]) => row[k] === v) &&
    Object.entries(p.unless ?? {}).every(([k, v]) => row[k] !== v)
  );
}

export function initialPart(p: Part): unknown {
  switch (p.kind) {
    case 'group':
      return initialRow(p.fields!);
    case 'choice':
      return Object.keys(p.choices!)[0];
    case 'list':
      return [];
    case 'palette':
      return [modiffColors.primary.toUpperCase()];
    case 'box':
      return [250, 250, 750, 750];
    default:
      return '';
  }
}
export function initialRow(parts: Part[]): Row {
  return Object.fromEntries(parts.filter((p) => !p.optional).map((p) => [p.key, initialPart(p)]));
}

function readRow(parts: Part[], row: unknown, applying: boolean): Row {
  if (!record(row) || Object.keys(row).some((k) => !parts.some((p) => p.key === k)))
    throw Error('Unrecognised fields. Keep the original prompt or edit its text directly.');
  const out: Row = {};
  for (const p of parts) {
    if (!enabled(p, row)) {
      if (!applying && Object.prototype.hasOwnProperty.call(row, p.key))
        throw Error('This prompt uses additional settings. Edit its text directly.');
      continue;
    }
    if (p.optional && !Object.prototype.hasOwnProperty.call(row, p.key)) continue;
    const v = row[p.key];
    const fail = (): never => {
      throw Error('Check the field “' + p.label + '”.');
    };
    switch (p.kind) {
      case 'text':
        if (typeof v !== 'string' || !v.trim() || v.length > 8192) fail();
        break;
      case 'choice':
        if (typeof v !== 'string' || !Object.prototype.hasOwnProperty.call(p.choices!, v)) fail();
        break;
      case 'palette':
        if (
          !Array.isArray(v) ||
          !v.length ||
          v.length > p.limit! ||
          v.some((c) => typeof c !== 'string' || !/^#[0-9A-F]{6}$/u.test(c))
        )
          fail();
        break;
      case 'box':
        if (
          !Array.isArray(v) ||
          v.length !== 4 ||
          v.some((c) => !Number.isInteger(c) || c < 0 || c > 1000) ||
          v[0] >= v[2] ||
          v[1] >= v[3]
        )
          throw Error('Give the box positive width and height inside the canvas.');
        break;
      case 'group':
        out[p.key] = readRow(p.fields!, v, applying);
        continue;
      case 'list':
        if (!Array.isArray(v) || v.length > 32) return fail();
        out[p.key] = v.map((item) => readRow(p.fields!, item, applying));
        continue;
    }
    out[p.key] = v;
  }
  return out;
}
export function openCaption(guide: Guide, text: string): Row {
  if (text.length > 65536) throw Error('This prompt is too long for guided editing.');
  if (text.trimStart().startsWith('{')) return readRow(guide.fields, JSON.parse(text), false);
  const row = initialRow(guide.fields);
  let target = row,
    fields = guide.fields;
  while (fields[0]?.kind === 'group' && !fields[0].optional) {
    target = target[fields[0].key] as Row;
    fields = fields[0].fields!;
  }
  if (fields[0]?.kind === 'text') target[fields[0].key] = text;
  return row;
}
export function saveCaption(guide: Guide, row: Row) {
  const result = JSON.stringify(readRow(guide.fields, row, true));
  if (result.length > 65536) throw Error('Shorten the caption before applying.');
  return result;
}

export function captionSummary(guide: Guide, value: string) {
  if (!value.trimStart().startsWith('{')) return null;
  try {
    const row = openCaption(guide, value);
    function summary(fields: Part[], data: Row): string | undefined {
      for (const field of fields) {
        const item = data[field.key];
        if (field.kind === 'text' && typeof item === 'string') return item;
        if (field.kind === 'group' && record(item)) {
          const next = summary(field.fields!, item);
          if (next) return next;
        }
      }
    }
    return summary(guide.fields, row) ?? null;
  } catch {
    // Never conceal an unfamiliar or incomplete JSON prompt.
    return null;
  }
}
