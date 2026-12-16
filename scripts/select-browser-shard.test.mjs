import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./select-browser-shard.mjs', import.meta.url));

test('Studio shard selection is balanced and rejects incomplete or ambiguous discovery', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'browser-shard-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const full = path.join(dir, 'full');
  const resolved = path.join(dir, 'resolved');
  const rows = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((title) => `  spec.ts:18:3 › parent › ${title}`);
  const listing = (file, rows, count = rows.length) =>
    writeFileSync(file, ['Listing tests:', ...rows, `Total: ${count} tests in 1 file`].join('\n'));
  const run = (...args) => spawnSync(process.execPath, [script, full, ...args], { encoding: 'utf8' });
  const rejected = (args, reason) => {
    const result = run(...args);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, reason);
  };

  listing(full, rows);
  const all = run('1', '1').stdout.trim().split('\n');
  const portions = ['1', '2', '3'].map((shard) => {
    const result = run(shard, '3');
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim().split('\n');
  });
  assert.deepEqual(
    portions.map((group) => group.length),
    [2, 2, 1],
  );
  assert.deepEqual(portions.flat().sort(), all.sort());
  listing(resolved, [rows[0], rows[3]]);
  assert.equal(run('1', '3', resolved).status, 0);
  listing(resolved, [rows[0], rows[1]]);
  rejected(['1', '3', resolved], /selection differs/);
  rejected(['0', '3'], /shard index/);
  rejected(['1', '6'], /at least one test/);
  listing(full, []);
  rejected(['1', '1'], /empty Playwright discovery/);
  listing(full, rows, 6);
  rejected(['1', '1'], /Incomplete/);
  listing(full, [rows[0], rows[0].replace(':18:3', ':19:3')]);
  rejected(['1', '1'], /Ambiguous/);
});
