import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';

// Playwright's list reporter emits selectors accepted by --test-list, including
// the suite path for parameterized tests declared on the same source line.
function selectors(filename) {
  const listing = stripVTControlCharacters(readFileSync(filename, 'utf8'));
  const total = listing.match(/^Total: (\d+) tests? in \d+ files?\s*$/m);
  const tests = listing
    .split(/\r?\n/)
    .filter((line) => /^\s+.*:\d+:\d+ › /u.test(line))
    .map((line) => line.trim().replace(/:\d+:\d+(?= › )/u, ''));
  assert.ok(total && tests.length && tests.length === Number(total[1]), 'Incomplete or empty Playwright discovery');
  assert.equal(new Set(tests).size, tests.length, 'Ambiguous Playwright test selectors');
  return tests;
}

const [discoveryFile, shardValue, totalValue, resolvedFile] = process.argv.slice(2);
const shard = Number(shardValue);
const count = Number(totalValue);
assert.ok(
  Number.isSafeInteger(count) && Number.isSafeInteger(shard) && shard >= 1 && shard <= count,
  'Expected a shard index between 1 and the shard count',
);
const all = selectors(discoveryFile);
assert.ok(all.length >= count, 'Every browser shard must have at least one test');
const selected = all.filter((_, index) => index % count === shard - 1);
if (resolvedFile) {
  assert.deepEqual(selectors(resolvedFile), selected, 'Playwright selection differs from the assigned test identities');
  console.log(`Verified browser shard ${shard}/${count}: ${selected.length} of ${all.length} Studio tests.`);
} else {
  process.stdout.write(selected.join('\n') + '\n');
}
