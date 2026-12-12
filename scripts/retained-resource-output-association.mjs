import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readLockedReleaseDocument } from './release-evidence-paths.mjs';
import { retainedGalleryFileLimit } from './retained-gallery-provenance.mjs';

// Some Gallery outputs are a contact sheet or an approved exposure adjustment.
// Verify that exact public artifact and the original native output independently.
export function readRetainedOutputAssociation({ template, lock, receipt }, context) {
  const baseline = template.lastSuccessfulRealRun;
  assert.equal(
    baseline.provenancePath,
    '/template-gallery/reviews/' + template.id + '.retained-template-provenance.json',
  );
  const bundle = readLockedReleaseDocument({ ...context, receipt: baseline });
  assert.equal(bundle.format, baseline.proofFormat);
  assert.equal(bundle.templateId, template.id);
  const { association } = bundle;
  assert.equal(association.templateId, template.id);
  assert.equal(association.workflowId, receipt.workflowId);
  assert.equal(association.originalEvidenceSha256, lock.originalReceiptSha256);
  assert.equal(association.originalGraphHash, receipt.graphHash);
  assert.equal(association.catalogTemplateLockHash, baseline.catalogTemplateLockHash);
  assert.equal(association.catalogPromptSettingsHash, baseline.promptSettingsHash);
  assert.equal(association.output.sourceOutputHash, receipt.outputHash);
  assert.equal(association.output.decodedMediaHash, baseline.mediaHash);
  const path = baseline.outputPath;
  assert.ok(path?.startsWith('/template-gallery/'));
  assert.match(association.output.outputEncodedSha256, /^sha256:bytes:[0-9a-f]{64}$/u);
  readCanonicalEvidenceFile(
    join(context.clientRoot, 'public'),
    {
      path: path.slice(1),
      bytes: association.output.outputBytes,
      sha256: association.output.outputEncodedSha256.slice('sha256:bytes:'.length),
    },
    retainedGalleryFileLimit(path),
  );
  return association;
}
