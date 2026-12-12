import ts from 'typescript';
import { gzipSync } from 'node:zlib';

// Work only on the generated catalogue chunk. Keep objects/arrays independent:
// repeated primitive string values are the only things shared. Never replace
// identifiers, property names, import paths, directives, JSX or template text.
export function compactCatalog(code: string) {
  const prefix = ['_$', '$Q', '$_', '$Z', '$U', '_$q'].find((name) => !code.includes(name));
  if (!prefix || code.startsWith('#!')) return code;
  const source = ts.createSourceFile('catalog.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const literals = new Map<string, ts.StringLiteral[]>();
  function visit(node: ts.Node) {
    if (
      ts.isStringLiteral(node) &&
      node.text.length >= 10 &&
      (ts.isArrayLiteralExpression(node.parent) ||
        (ts.isPropertyAssignment(node.parent) && node.parent.initializer === node))
    ) {
      const entries = literals.get(node.text) ?? [];
      entries.push(node);
      literals.set(node.text, entries);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  const changes: { start: number; end: number; id: string }[] = [];
  const bindings: string[] = [];
  for (const [value, items] of literals) {
    if (items.length < 3) continue;
    const id = prefix + bindings.length.toString(36);
    bindings.push(id + '=' + JSON.stringify(value));
    for (const item of items) changes.push({ start: item.getStart(source), end: item.end, id });
  }
  if (!bindings.length) return code;
  let out = 'const ' + bindings.join(',') + ';',
    cursor = 0;
  for (const { start, end, id } of changes.sort((a, b) => a.start - b.start)) {
    out += code.slice(cursor, start) + id;
    cursor = end;
  }
  out += code.slice(cursor);
  const size = (s: string) => gzipSync(s, { level: 9 }).length;
  return size(out) < size(code) ? out : code;
}
