import assert from 'node:assert/strict';
import test from 'node:test';
import { privateDisposition } from './gallery-disposition.mjs';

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
