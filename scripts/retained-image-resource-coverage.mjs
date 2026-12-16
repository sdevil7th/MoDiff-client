import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  readCanonicalEvidenceFile,
  readCanonicalWorkflowEvidence,
  withCanonicalWorkflowGraphExporter,
} from './release-contract-core.mjs';
import { retainedFullGraphImageResource } from './retained-gallery-release.mjs';
import { RETAINED_GALLERY_PROVENANCE_FORMAT } from './retained-gallery-provenance.mjs';
import { decodedMediaHashMatches } from './template-gallery-harness.mjs';

export function assertRetainedNativeReceipt(native, registered) {
  const { receipt, frameHashCompatibility } = native;
  const output = receipt.decodedOutput;
  let comparison = receipt;
  if (
    output?.kind === 'video' &&
    registered.decodedOutput?.kind === 'video' &&
    output.hash !== registered.decodedOutput.hash
  ) {
    // The original and replay may use the Linux and Windows FFmpeg wheels.
    // Compare the complete frame records with the registered muxer header.
    // Keep the raw receipt and its independently decoded soundtrack intact.
    assert.ok(
      decodedMediaHashMatches({ hash: output.hash, frameHashCompatibility }, registered.decodedOutput.hash),
      'Registered video frames differ from the retained file.',
    );
    comparison = { ...receipt, decodedOutput: { ...output, hash: registered.decodedOutput.hash } };
  }
  assert.deepEqual(comparison, registered, 'Registered resource observation differs from its original task.');
}

// The retained template and native authoring run have different template IDs.
// Join them through the reviewed descriptor and workload, without replacing
// either record's original identifiers or asserting Auto/route eligibility.
export function verifyRetainedFamilyTask({ template, lock, registered, native }, modelRevision) {
  const { evidenceSha256, evidenceBytes, evidencePath, ...storedReceipt } = registered;
  assert.ok(evidencePath);
  const { receipt } = native;
  assertRetainedNativeReceipt(native, storedReceipt);
  const baseline = template.lastSuccessfulRealRun;
  assert.equal(baseline.proofFormat, RETAINED_GALLERY_PROVENANCE_FORMAT);
  assert.equal(baseline.templateId, template.id);
  assert.equal(baseline.evidenceMatch, 'current_reviewed_retained_recipe');
  assert.match(lock.reviewedCatalogLock.templateLockHash, /^tpl_[a-f0-9]{8}$/u, 'Missing reviewed template lock.');
  assert.match(lock.reviewedCatalogLock.promptSettingsHash, /^ps_[a-f0-9]{8}$/u, 'Missing reviewed settings lock.');
  assert.equal(baseline.catalogTemplateLockHash, lock.reviewedCatalogLock.templateLockHash);
  assert.equal(baseline.promptSettingsHash, lock.reviewedCatalogLock.promptSettingsHash);
  assert.equal(template.exactModelRevision, modelRevision);
  assert.equal(baseline.modelRevision, modelRevision);
  assert.equal(lock.workflowId, template.canonicalWorkflowId);
  assert.equal(lock.workflowId, receipt.workflowId);
  assert.equal(lock.retainedGraphHash, receipt.graphHash);
  assert.equal(lock.originalReceiptSha256, evidenceSha256);
  assert.equal(native.descriptorBytes.length, evidenceBytes);
  assert.equal(template.graphHash, receipt.canonicalWorkflowHash);
  for (const key of [
    'canonicalWorkflowHash',
    'graphHash',
    'capturedAt',
    'runtimeFingerprint',
    'backendSourceFingerprint',
    'executionDurationSeconds',
    'peakMemoryBytes',
  ])
    assert.equal(baseline[key], receipt[key], 'Retained template differs from original ' + key);
}

export function retainedImageFamilyEvidence(job) {
  const { template, native } = job;
  const { provenance, receipt } = native;
  const baseline = template.lastSuccessfulRealRun;
  verifyRetainedFamilyTask(job, provenance.modelRevision);
  assert.equal(baseline.backendContractFingerprint, receipt.backendContractFingerprint);
  assert.equal(receipt.proofKind, 'real_backend_weights');
  assert.equal(provenance.output.count, 1);
  assert.equal(provenance.output.collectionHash, receipt.outputHash);
  assert.equal(provenance.output.items[0].decodedSha256, baseline.mediaHash);
  assert.deepEqual(provenance.blockers, []);
  const plan = provenance.graph.executionPlan;
  const measurement = provenance.execution.measurement;
  assert.equal(plan.source, 'executed-canonical-accounting-v1');
  assert.equal(plan.resolvedResourceMode, 'expert');
  assert.equal(plan.modelType, template.resourceRecipes.executionModelType ?? template.modelType);
  assert.equal(plan.autoOffload, plan.offloadMode !== 'none');
  const settings = [plan.modelType, plan.dtype, plan.offloadMode, plan.quantizationMode];
  const candidateId = 'manual-resource-v1:' + settings.join('|');
  assert.equal(candidateId, retainedFullGraphImageResource(receipt.workflowId));
  assert.equal(candidateId, receipt.resourceCandidateId);
  assert.equal(candidateId, provenance.execution.resourceCandidateId);
  return measuredFamilyObservation(job, plan, measurement, 'retained_canonical_workload', candidateId);
}

export function measuredFamilyObservation({ template, registered, native }, plan, measurement, source, candidateId) {
  const { receipt } = native;
  const modelRevision = template.exactModelRevision;
  assert.ok(
    template.resourceRecipes.declaredRecipes.some(
      (r) =>
        r.dtype === plan.dtype && r.offloadMode === plan.offloadMode && r.quantizationMode === plan.quantizationMode,
    ),
    'Executed settings are outside the declared resource recipes.',
  );
  assert.equal(measurement.device, plan.device);
  assert.ok(['cuda', 'rocm'].includes(measurement.backend));
  assert.ok(Number.isSafeInteger(measurement.peakAllocatedBytes) && measurement.peakAllocatedBytes > 0);
  assert.equal(measurement.peakAllocatedBytes, receipt.peakMemoryBytes);
  assert.ok(Number.isFinite(measurement.elapsedSeconds) && measurement.elapsedSeconds > 0);
  assert.equal(measurement.elapsedSeconds, receipt.executionDurationSeconds);
  return {
    recipe: {
      modelType: template.modelType,
      dtype: plan.dtype,
      offloadMode: plan.offloadMode,
      quantizationMode: plan.quantizationMode,
    },
    evidence: {
      source,
      candidateId,
      artifact: modelRevision.split('@')[0],
      artifactRevision: modelRevision,
      hardwareFingerprint: receipt.runtimeFingerprint,
      capturedAt: receipt.capturedAt,
      executionDurationSeconds: measurement.elapsedSeconds,
      peakMemoryBytes: measurement.peakAllocatedBytes,
      peakReservedBytes: measurement.peakReservedBytes ?? null,
      processRssBytes: measurement.processRssBytes ?? null,
      backend: measurement.backend,
      device: measurement.device,
      taskId: receipt.taskId,
      templateId: template.id,
      proofPath: registered.evidencePath,
      proofSha256: 'sha256:' + registered.evidenceSha256,
      bindingStatus: 'legacy_unbound',
      routeBindingHash: null,
      modelSetHash: receipt.modelSetHash ?? null,
    },
  };
}

export function readRetainedImageFamilyEvidence(context) {
  return readLockedFamilyObservations(
    context,
    'retained-gallery-batch-recipe-locks.v1.json',
    retainedFullGraphImageResource,
    retainedImageFamilyEvidence,
  );
}

export async function readLockedFamilyObservations(
  { templates, registry, backendRoot, clientRoot },
  locksFile,
  accepts,
  observe,
) {
  assert.equal(registry.schemaVersion, 1);
  assert.equal(registry.format, 'modiff.canonical-workflow-run-receipt-registry.v1');
  assert.ok(Array.isArray(registry.receipts), 'Invalid canonical workflow receipt registry.');
  const locks = JSON.parse(readFileSync(join(clientRoot, 'config', locksFile), 'utf8'));
  const jobs = [];
  for (const template of templates) {
    const lock = locks[template.id];
    if (
      !accepts(template.canonicalWorkflowId) ||
      !lock ||
      template.lastSuccessfulRealRun?.evidenceMatch !== 'current_reviewed_retained_recipe'
    )
      continue;
    const matches = registry.receipts.filter(
      (receipt) =>
        receipt.workflowId === template.canonicalWorkflowId && receipt.evidenceSha256 === lock.originalReceiptSha256,
    );
    if (!matches.length) continue;
    assert.equal(matches.length, 1, 'Ambiguous original resource observation.');
    jobs.push({ template, lock, registered: matches[0] });
  }
  if (!jobs.length) return [];
  return withCanonicalWorkflowGraphExporter(clientRoot, async () => {
    const results = [];
    for (const job of jobs) {
      const { evidencePath: path, evidenceSha256: sha256, evidenceBytes: bytes } = job.registered;
      const descriptor = readCanonicalEvidenceFile(backendRoot, { path, sha256, bytes }, 65536);
      const native = await readCanonicalWorkflowEvidence({
        clientRoot,
        backendRoot,
        workflowId: job.template.canonicalWorkflowId,
        evidencePath: descriptor.file,
      });
      assert.ok(
        descriptor.bytes.equals(native.descriptorBytes),
        'Canonical evidence descriptor changed during replay.',
      );
      results.push(observe({ ...job, native }));
    }
    return results;
  });
}
