import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  openSync,
  closeSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readPrivateImageResourceBenchmarks } from './private-image-resource-benchmark.mjs';

// Accept an offline package of exact files after capture. No generation, model
// network access or Gallery publication occurs when adding to this registry.
export async function registerPrivateImageResourceBenchmark(packagePath, clientRoot, backendRoot) {
  assert.ok(statSync(packagePath).isFile() && statSync(packagePath).size <= 64 * 1024);
  const incoming = JSON.parse(readFileSync(packagePath, 'utf8'));
  assert.equal(incoming.format, 'modiff.private-image-resource-package.v1');
  assert.ok(Array.isArray(incoming.comparisons) && incoming.comparisons.length <= 3);
  const root = join(backendRoot, 'data', 'qualification', 'release'),
    blobs = join(root, 'private-image-resource-files');
  mkdirSync(blobs, { recursive: true });
  const file = join(root, 'private-image-resource-benchmarks.v1.json'),
    lock = file + '.lock';
  const handle = openSync(lock, 'wx');
  try {
    const existing = existsSync(file)
      ? JSON.parse(readFileSync(file, 'utf8'))
      : { format: 'modiff.private-image-resource-benchmarks.v1', benchmarks: [] };
    const store = (body, extension) => {
      const sha256 = createHash('sha256').update(body).digest('hex'),
        name = sha256 + extension;
      const ref = { path: 'private-image-resource-files/' + name, bytes: body.length, sha256 };
      if (!existsSync(join(blobs, name))) {
        const temp = join(blobs, '.' + randomUUID());
        try {
          writeFileSync(temp, body, { flag: 'wx' });
          renameSync(temp, join(blobs, name));
        } finally {
          if (existsSync(temp)) unlinkSync(temp);
        }
      }
      readCanonicalEvidenceFile(root, ref);
      return ref;
    };
    const capture = (entry) => {
      const proof = readCanonicalEvidenceFile(dirname(packagePath), entry.proof, 4 * 1024 * 1024);
      const image = readCanonicalEvidenceFile(dirname(packagePath), entry.image);
      return { proof: store(proof.bytes, '.json'), image: store(image.bytes, '.image') };
    };
    const source = capture(incoming.source),
      reference = capture(incoming.reference),
      comparisons = incoming.comparisons.map(capture);
    const others = [];
    for (const previous of existing.benchmarks) {
      const desc = JSON.parse(readCanonicalEvidenceFile(root, previous).bytes);
      if (desc.reference.proof.sha256 !== reference.proof.sha256) {
        others.push(previous);
        continue;
      }
      assert.deepEqual(desc.source, source);
      assert.deepEqual(desc.reference, reference);
      comparisons.push(...desc.comparisons);
    }
    const unique = [...new Map(comparisons.map((row) => [row.proof.sha256, row])).values()].sort((a, b) =>
      a.proof.sha256.localeCompare(b.proof.sha256),
    );
    const pack = store(
      Buffer.from(JSON.stringify({ source, reference, comparisons: unique }, null, 2) + '\n'),
      '.json',
    );
    const next = { ...existing, benchmarks: [...others, pack] };
    const templates = JSON.parse(readFileSync(join(backendRoot, 'data', 'release-contract.v1.json'), 'utf8')).templates;
    const verified = await readPrivateImageResourceBenchmarks({
      clientRoot,
      backendRoot,
      templates,
      proposedIndex: next,
    });
    const temp = file + '.' + randomUUID();
    try {
      writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' });
      renameSync(temp, file);
    } finally {
      if (existsSync(temp)) unlinkSync(temp);
    }
    return verified.filter((row) => row.evidence.proofSha256 === 'sha256:' + pack.sha256);
  } finally {
    closeSync(handle);
    unlinkSync(lock);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3, 'Pass one private package JSON file.');
  const clientRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const backendRoot = resolve(process.env.MODIFF_BACKEND_DIR || join(clientRoot, '..', 'MoDiff'));
  console.log(
    JSON.stringify(
      await registerPrivateImageResourceBenchmark(resolve(process.argv[2]), clientRoot, backendRoot),
      null,
      2,
    ),
  );
}
