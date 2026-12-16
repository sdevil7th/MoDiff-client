import assert from 'node:assert/strict';
import test from 'node:test';
import { privateDisposition, verifiedVideoExport, reviewedMotionObservation } from './gallery-disposition.mjs';

function setup() {
  const digest = 'd'.repeat(64);
  const receipt = {
    templateId: 'test',
    graphHash: 'graph',
    outputHash: 'sha256:bytes:' + digest,
    evidenceMatch: 'exact_reviewed_template_replay',
  };
  return {
    runtime: {
      templateLockHash: () => 'lock',
      promptSettingsHash: () => 'prompt',
      templateInputContractHash: () => 'input',
    },
    contract: {
      templates: [
        {
          id: 'test',
          canonicalWorkflowId: 'workflow',
          releaseEligible: true,
          qualificationReceiptMissingFields: [],
          lastSuccessfulRealRun: receipt,
        },
      ],
    },
    template: { id: 'test' },
    privateReviews: [],
    publicHashes: new Set(),
    nativeReviews: [
      {
        id: 'test',
        decision: 'approved_private',
        templateLock: 'lock',
        promptHash: 'prompt',
        inputContract: 'input',
        media: digest,
        graph: 'graph',
      },
    ],
  };
}
test('native review requires the current approval, input contract, graph and original file', () => {
  const record = setup();
  assert.equal(privateDisposition(record), 'private_review');
  for (const field of Object.keys(record.nativeReviews[0])) {
    const bad = setup();
    bad.nativeReviews[0][field] = 'different';
    assert.equal(privateDisposition(bad), null, field);
  }
  record.publicHashes.add(record.contract.templates[0].lastSuccessfulRealRun.outputHash);
  assert.equal(privateDisposition(record), null);
});
test('withheld previews require the matching qualified private workflow', () => {
  const record = setup();
  const row = record.contract.templates[0];
  record.nativeReviews = [];
  record.privateReviews = [
    {
      sourceTemplateId: 'test',
      workflowId: 'workflow',
      preview: 'withheld',
      redistributionAuthorized: false,
      templateLockHash: 'lock',
      promptSettingsHash: 'prompt',
      executedGraphHash: 'graph',
      outputSha256: 'd'.repeat(64),
    },
  ];
  assert.equal(privateDisposition(record), null);
  row.lastSuccessfulRealRun.evidenceMatch = 'exact_private_template';
  assert.equal(privateDisposition(record), 'withheld');
  row.releaseEligible = false;
  assert.equal(privateDisposition(record), null);
  row.releaseEligible = true;
  record.privateReviews[0].workflowId = 'another';
  assert.equal(privateDisposition(record), null);
});

test('a replay can be public only with matching rights, approval packet, recipe and bytes', () => {
  const base = setup();
  const entry = {
    id: 'replay',
    templateId: 'test',
    status: 'approved',
    graphHash: 'graph',
    templateLockHash: 'lock',
    inputContractHash: 'input',
  };
  base.contract.templates[0].graphHash = 'graph';
  const data = {
    ...base,
    exports: [entry],
    record: { templateId: 'test', graphHash: 'graph', sha256: 'd'.repeat(64) },
    assets: new Map(),
    rights: new Map(),
    unavailable: new Set(),
  };
  for (const [field, ext, sha] of [
    ['output', '.mp4', 'media'],
    ['poster', '.poster.webp', 'poster'],
    ['record', '.json', 'record'],
  ]) {
    const path = 'template-gallery/showcases/replay' + ext;
    entry[field + 'Path'] = '/' + path;
    entry[sha + 'SHA256'] = 'd'.repeat(64);
    const sha256 = 'sha256:bytes:' + entry[sha + 'SHA256'];
    data.assets.set(path, { sha256 });
    data.rights.set(path, {
      sha256,
      provenanceTemplateId: 'test',
      publishDecision: 'approved',
      humanApprovalPacketSHA256: 'a'.repeat(64),
    });
  }
  data.fileHash = () => base.contract.templates[0].lastSuccessfulRealRun.outputHash;
  assert.ok(verifiedVideoExport(data));
  for (const field of Object.keys(entry))
    assert.equal(verifiedVideoExport({ ...data, exports: [{ ...entry, [field]: 'wrong' }] }), false, field);
  for (const field of ['templateId', 'graphHash', 'sha256', 'modelRevision'])
    assert.equal(verifiedVideoExport({ ...data, record: { ...data.record, [field]: 'wrong' } }), false, field);
  for (const path of data.assets.keys()) {
    assert.equal(verifiedVideoExport({ ...data, unavailable: new Set([path]) }), false);
    for (const field of Object.keys(data.rights.get(path))) {
      const rights = new Map(data.rights);
      rights.set(path, { ...rights.get(path), [field]: 'b'.repeat(64) });
      assert.equal(verifiedVideoExport({ ...data, rights }), false, field);
    }
  }
  assert.equal(verifiedVideoExport({ ...data, fileHash: () => null }), false);
  assert.equal(verifiedVideoExport({ ...data, privateReviews: [{ sourceTemplateId: 'test' }] }), false);
});
test('the single-cut observation never covers a new clip or additional failure', () => {
  const entry = {
    templateId: 'wan_22_i2v_seed_vault',
    graphHash: 'sha256:canonical-graph-v1:696fca6c9acbe35a236dc0316b73c2af9023a7aeeab77d4c66e8744a2c6ea361',
    mediaSHA256: '88ee8de5d250647155e155645a107139c6f6cf27154b0d1c10a6b924b422ff2f',
  };
  const finding = 'video adjacent-frame motion coverage must be at least 8%, got 5.2%';
  assert.equal(reviewedMotionObservation(entry, [finding]), finding);
  for (const key of Object.keys(entry))
    assert.equal(reviewedMotionObservation({ ...entry, [key]: 'other' }, [finding]), undefined);
  assert.equal(reviewedMotionObservation(entry, [finding, 'bad']), undefined);
  assert.equal(reviewedMotionObservation(entry, ['bad']), undefined);
});
