import assert from 'node:assert/strict';
import { modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import archives from '../config/retained-resource-hub-selections.v1.json' with { type: 'json' };

// The recorded app download intent for Cloudbreak lists 43 files. Check the
// install on the new machine against every publisher file in that selection.
// Non-LFS blobs were fetched at the immutable revision, checked against their
// Git object IDs, then SHA-256 hashed. The old task recorded a complete install,
// its revision and byte count; it did not individually hash old weight files.

export function checkedResourceInstall(payload, repoId) {
  assert.ok(payload?.error === false && payload.source === 'modiff-backend');
  const rows = payload.models.filter((m) => m.repoId === repoId);
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.ok(row.installed === true && row.complete === true && row.repairRequired === false);
  assert.deepEqual(row.missingFiles, []);
  assert.deepEqual(row.corruptFiles, []);
  assert.ok(Array.isArray(row.classNames) && row.classNames.length);
  return {
    repoId,
    revision: row.selectedRevision,
    fingerprint: row.fingerprint,
    size: row.size,
    classes: [...row.classNames].sort(),
    reason: row.installReason,
  };
}

// Identify independent checkpoints from their graph roles. Historical
// captures can list the adapter before its base model.
export function retainedBranchCheckpoints(pins, projected, observations) {
  assert.equal(new Set(pins.map((p) => p.repoId)).size, pins.length);
  assert.equal(projected.length, pins.length);
  assert.equal(observations.length, pins.length);
  return pins.map(({ repoId, revision }) => {
    assert.match(revision, /^[a-f0-9]{40}$/u);
    assert.equal(projected.filter((p) => p.repoId === repoId && p.revision === revision).length, 1);
    const raw = observations.filter((p) => p.models.some((m) => m.installed && m.repoId === repoId));
    assert.equal(raw.length, 1);
    const resourceInstall = checkedResourceInstall(raw[0], repoId);
    assert.equal(resourceInstall.revision, revision);
    const model = selectInstalledModelIdentity(raw[0], repoId);
    assert.equal(model.modelRevision, repoId + '@' + revision);
    return { resourceInstall, models: modelSetIdentity([model]) };
  });
}

export function verifiedAuxiliaryCheckpoint(original, payload, inventory) {
  const repo = original.resourceInstall.repoId;
  const models = modelSetIdentity([selectInstalledModelIdentity(payload, repo)]);
  assert.ok(
    sameRetainedInstalledSnapshot(
      { format: 'modiff.reviewed-resource-workload.v1', ...original },
      { models, resourceInstall: checkedResourceInstall(payload, repo), resourceSnapshotInventory: inventory },
    ),
    'Auxiliary model installation differs from the reviewed checkpoint.',
  );
  return models.items[0];
}

export function sameRetainedInstalledSnapshot(baseline, candidate) {
  try {
    if (candidate.routeBinding) return false;
    const { resourceSnapshotInventory: inventory, resourceInstall: install } = candidate;
    const old = baseline.models,
      now = candidate.models;
    assert.equal(old.items.length, 1);
    assert.equal(now.items.length, 1);
    assert.deepEqual(now, modelSetIdentity(now.items));
    assert.deepEqual(old, modelSetIdentity(old.items));
    const a = old.items[0],
      b = now.items[0];
    const reviewed = archives.find(
      (r) => r.originalModelSetHash === old.hash && r.repoId === a.repoId && r.revision === a.selectedRevision,
    );
    assert.ok(reviewed && inventory.repoId === a.repoId && inventory.revision === a.selectedRevision);
    const retained = baseline.format === 'modiff.reviewed-resource-workload.v1';
    if (!retained) {
      assert.equal(baseline.format, 'modiff.live-proof.provenance.v2');
      assert.equal(baseline.taskId, reviewed.v2Baseline.taskId);
      assert.equal(baseline.template.id, reviewed.v2Baseline.templateId);
      assert.equal(baseline.proofLockHash, reviewed.v2Baseline.proofLockHash);
      if (reviewed.v2Baseline.referenceSha256) {
        assert.equal(candidate.resourceReferenceSha256, reviewed.v2Baseline.referenceSha256);
      } else {
        assert.ok(candidate.resourceNativeModularSession);
      }
    }
    const originalInstall = retained ? baseline.resourceInstall : reviewed.v2Baseline.originalInstall;
    assert.ok(originalInstall && install);
    assert.deepEqual(install, originalInstall);
    assert.equal(install.repoId, a.repoId);
    assert.equal(install.revision, a.selectedRevision);
    assert.equal(install.fingerprint, a.fingerprint);
    assert.equal(a.revisions.length, 1);
    assert.equal(b.revisions.length, 1);
    assert.deepEqual({ ...b, revisions: [{ ...b.revisions[0], lastModified: a.revisions[0].lastModified }] }, a);
    assert.equal(install.size, a.revisions[0].size);
    assert.ok(Array.isArray(inventory.files) && inventory.files.length <= 2048);
    const files = inventory.files
      .map(({ name, size, sha256 }) => [name, size, sha256])
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    assert.deepEqual(files, reviewed.files);
    const physical = new Map(files.map(([, size, hash]) => [hash, size]));
    return [...physical.values()].reduce((sum, n) => sum + n, 0) === install.size;
  } catch {
    return false;
  }
}
