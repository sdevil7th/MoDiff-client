import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadTemplateRuntime } from './template-gallery-harness.mjs';
import { validateRunProvenance } from './live-proof-provenance.mjs';
import { selectReviewedExperimentalWorkflows } from './workflow-library-manifest-state.mjs';
import {
  canonicalWorkflowContract,
  canonicalEvidenceWritePath,
  findCanonicalWorkflowRecord,
  readCanonicalWorkflowEvidence,
} from './release-contract-core.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const CLIENT_ROOT = resolve(SCRIPT_DIR, '..');
const BACKEND_ROOT = resolve(process.env.MODIFF_BACKEND_DIR || join(CLIENT_ROOT, '..', 'MoDiff'));
const qualificationArgs = process.argv.slice(2);
if (qualificationArgs[0] === '--workflow' && qualificationArgs.length === 2 && qualificationArgs[1]) {
  if (!process.env.MODIFF_CANONICAL_WORKFLOW_EVIDENCE) {
    throw new Error('Set MODIFF_CANONICAL_WORKFLOW_EVIDENCE to the retained original canonical evidence descriptor.');
  }
  const evidencePath = resolve(process.env.MODIFF_CANONICAL_WORKFLOW_EVIDENCE);
  const result = await readCanonicalWorkflowEvidence({
    clientRoot: CLIENT_ROOT,
    backendRoot: BACKEND_ROOT,
    workflowId: qualificationArgs[1],
    evidencePath,
  });
  const descriptorBytes = result.descriptorBytes;
  const descriptorHash = sha256Bytes(descriptorBytes);
  const retainedDirectory = canonicalEvidenceWritePath(
    BACKEND_ROOT,
    `data/qualification/release/canonical-workflow-evidence/${descriptorHash}`,
  );
  if (existsSync(retainedDirectory))
    throw new Error('Canonical evidence destination already exists; retain and inspect the existing receipt.');
  for (const ref of result.retainedFiles) {
    if (['evidence.json', 'derived-provenance.json'].includes(ref.path))
      throw new Error('Evidence file uses a reserved retention name.');
  }
  const registryPath = canonicalEvidenceWritePath(
    BACKEND_ROOT,
    'data/qualification/release/canonical-workflow-run-receipts.v1.json',
  );
  const previous = existsSync(registryPath)
    ? readJson(registryPath)
    : { schemaVersion: 1, format: 'modiff.canonical-workflow-run-receipt-registry.v1', receipts: [] };
  if (
    previous.schemaVersion !== 1 ||
    previous.format !== 'modiff.canonical-workflow-run-receipt-registry.v1' ||
    !Array.isArray(previous.receipts)
  ) {
    throw new Error('Canonical workflow receipt registry has an invalid schema.');
  }
  mkdirSync(retainedDirectory, { recursive: true });
  for (const ref of result.retainedFiles) {
    const destination = canonicalEvidenceWritePath(retainedDirectory, ref.path);
    mkdirSync(dirname(destination), { recursive: true });
    if (!existsSync(destination)) copyFileSync(ref.absolutePath, destination);
    if (sha256Bytes(readFileSync(destination)) !== ref.sha256)
      throw new Error('Retained original evidence hash differs.');
  }
  writeFileSync(join(retainedDirectory, 'evidence.json'), descriptorBytes, { flag: 'wx' });
  writeFileSync(join(retainedDirectory, 'derived-provenance.json'), `${JSON.stringify(result.provenance, null, 2)}\n`, {
    flag: 'wx',
  });
  const receipt = {
    ...result.receipt,
    evidencePath: relative(BACKEND_ROOT, join(retainedDirectory, 'evidence.json')).split('\\').join('/'),
    evidenceSha256: descriptorHash,
    evidenceBytes: descriptorBytes.length,
  };
  const receipts = [...previous.receipts, receipt].sort(
    (a, b) => a.workflowId.localeCompare(b.workflowId) || a.capturedAt.localeCompare(b.capturedAt),
  );
  writeFileSync(registryPath, `${JSON.stringify({ ...previous, receipts }, null, 2)}\n`);
  const scopes = {
    real_backend_input_bound_model_variant: 'input-bound',
    real_backend_prompt_bound_model_variant: 'prompt-bound',
  };
  const scope = scopes[receipt.proofKind] ?? 'exact canonical';
  console.log(`Retained ${scope} execution evidence for ${receipt.workflowId}. This records technical execution only.`);
  process.exit(0);
}
if (qualificationArgs.length > 1 || qualificationArgs.some((value) => value !== '--allow-blocked-probe')) {
  throw new Error('Template qualification accepts only one optional --allow-blocked-probe argument.');
}
const allowBlockedProbe = qualificationArgs.length === 1;
const ARTIFACT_ROOT = process.env.MODIFF_LIVE_PROOF_ARTIFACT ? resolve(process.env.MODIFF_LIVE_PROOF_ARTIFACT) : null;
const DIRECT_PROVENANCE_PATH = process.env.MODIFF_TEMPLATE_PROVENANCE
  ? resolve(process.env.MODIFF_TEMPLATE_PROVENANCE)
  : null;
const REGISTRY_PATH = resolve(
  process.env.MODIFF_TEMPLATE_RECEIPT_REGISTRY ||
    join(BACKEND_ROOT, 'data', 'qualification', 'release', 'template-run-receipts.v2.json'),
);
const PROVENANCE_DIR = resolve(
  process.env.MODIFF_TEMPLATE_PROVENANCE_DIR ||
    join(BACKEND_ROOT, 'data', 'qualification', 'release', 'template-provenance'),
);

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function sha256Bytes(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sha256File(path) {
  return `sha256:${sha256Bytes(readFileSync(path))}`;
}

function required(path, label) {
  if (!existsSync(path)) throw new Error(`${label} is missing: ${path}`);
  return path;
}

function exactRevision(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return /^.+@[0-9a-f]{40,64}$/i.test(text) ? text : null;
}

function stableReceiptKey(receipt) {
  return [
    receipt.templateId,
    receipt.runtimeFingerprint,
    receipt.resourceCandidateId,
    receipt.canonicalWorkflowHash,
    receipt.graphHash,
    receipt.outputHash,
  ].join('|');
}

if (!ARTIFACT_ROOT && !DIRECT_PROVENANCE_PATH) {
  throw new Error(
    'Set MODIFF_LIVE_PROOF_ARTIFACT to a completed live-proof artifact directory or MODIFF_TEMPLATE_PROVENANCE to a v2 gallery-run provenance file.',
  );
}

const statusPath = ARTIFACT_ROOT ? required(join(ARTIFACT_ROOT, 'status.json'), 'Proof status') : null;
const provenancePath = DIRECT_PROVENANCE_PATH
  ? required(DIRECT_PROVENANCE_PATH, 'Run provenance')
  : required(join(ARTIFACT_ROOT, 'run-provenance.json'), 'Run provenance');
const status = statusPath ? readJson(statusPath) : { step: 'success', proofMode: 'template' };
const provenance = readJson(provenancePath);
if (provenance.privateBenchmark !== undefined)
  throw new Error('A private resource benchmark cannot qualify the original Gallery template.');
if (status.step !== 'success') {
  throw new Error(`Live proof is not complete; current step is ${String(status.step ?? 'unknown')}.`);
}
if (status.proofMode !== 'template') {
  throw new Error('Only locked template-mode proofs can become template execution receipts.');
}
if (Number(provenance.schemaVersion) < 2 || provenance.format !== 'modiff.live-proof.provenance.v2') {
  throw new Error('Template qualification requires a v2 live-proof provenance record.');
}
if ((provenance.blockers ?? []).length > 0) {
  throw new Error(`Template proof contains blocker(s): ${provenance.blockers.join(' ')}`);
}
// Optional applied-state claims must authenticate their own observations and
// lock. Historical proofs without this extension keep their original scope.
if (provenance.adapterApplications !== undefined || provenance.adapterApplicationsHash !== undefined) {
  const blockers = validateRunProvenance(provenance);
  if (blockers.length) throw new Error(`Applied adapter proof is invalid: ${blockers.join(' ')}`);
}

const runtime = await loadTemplateRuntime(CLIENT_ROOT, { includePlanning: allowBlockedProbe });
const templateId = provenance.template?.id ?? status.templateId;
const template = runtime.templates.find((item) => item.id === templateId);
if (!template) throw new Error(`Template ${String(templateId)} is not in the runtime catalog.`);
const workflowManifest = readJson(
  required(join(BACKEND_ROOT, 'data', 'workflow-library-manifest.json'), 'Canonical workflow manifest'),
);
// Explicit blocked probes may retain execution evidence against an experimental
// canonical graph. This lookup never promotes its catalog or qualification state.
const scopedWorkflows = [
  ...(workflowManifest.workflows ?? []),
  ...(allowBlockedProbe
    ? (workflowManifest.experimentalWorkflows ?? [])
    : selectReviewedExperimentalWorkflows(
        workflowManifest.experimentalWorkflows ?? [],
        readJson(join(CLIENT_ROOT, 'config/canonical-template-variants.v1.json')),
      )),
];
const workflowRecords = scopedWorkflows.map((manifest) => {
  const graph = readJson(required(join(BACKEND_ROOT, 'data', 'graphs', manifest.graphPath), manifest.id));
  return { manifest, graph };
});
const canonicalWorkflow = findCanonicalWorkflowRecord(workflowRecords, template);
if (!canonicalWorkflow) {
  throw new Error(`Template ${String(templateId)} has no current canonical workflow.`);
}
const canonicalWorkflowHash = canonicalWorkflowContract(canonicalWorkflow.manifest, canonicalWorkflow.graph).graphHash;
if (canonicalWorkflow.manifest.experimentalRecipe) {
  const blockers = validateRunProvenance(provenance);
  if (blockers.length) throw new Error(`Reviewed experimental recipe proof is incomplete: ${blockers.join(' ')}`);
}

const expectedCatalogLock = runtime.templateLockHash(template);
const expectedPromptHash = runtime.promptSettingsHash(template);
if (provenance.template?.catalogTemplateLockHash !== expectedCatalogLock) {
  throw new Error(
    `Template catalog lock is stale: expected ${expectedCatalogLock}, got ${String(
      provenance.template?.catalogTemplateLockHash,
    )}.`,
  );
}
if (provenance.template?.promptSettingsHash !== expectedPromptHash) {
  throw new Error(
    `Template prompt/settings lock is stale: expected ${expectedPromptHash}, got ${String(
      provenance.template?.promptSettingsHash,
    )}.`,
  );
}

const expectedOutput = template.example?.expectedOutput;
const primaryOutput = provenance.output?.items?.[0];
if (expectedOutput && typeof expectedOutput === 'object') {
  if (!primaryOutput || typeof primaryOutput !== 'object') {
    throw new Error('Template output contract cannot be verified because the primary output receipt is missing.');
  }
  for (const field of ['width', 'height', 'frames']) {
    const expected = expectedOutput[field];
    if (Number.isInteger(expected) && expected > 0 && primaryOutput[field] !== expected) {
      throw new Error(
        `Template output contract mismatch for ${field}: expected ${expected}, got ${String(primaryOutput[field])}.`,
      );
    }
  }
  if (expectedOutput.requiresAudio === true && primaryOutput.hasAudio !== true) {
    throw new Error('Template output contract requires embedded audio, but the primary output does not contain it.');
  }
}

const modelRevision = exactRevision(provenance.modelRevision);
const receipt = {
  schemaVersion: 2,
  format: 'modiff.template-run-receipt.v2',
  proofKind: 'real_backend_weights',
  templateId,
  taskId: provenance.taskId,
  capturedAt: provenance.capturedAt,
  catalogTemplateLockHash: expectedCatalogLock,
  resolvedTemplateLockHash: provenance.templateLockHash,
  promptSettingsHash: expectedPromptHash,
  canonicalWorkflowHash,
  graphHash: provenance.graphHash,
  modelRevision,
  runtimeFingerprint: provenance.runtimeFingerprint,
  resourceCandidateId: provenance.execution?.resourceCandidateId ?? null,
  outputHash: provenance.mediaHash,
  executionDurationSeconds: provenance.execution?.elapsedSeconds ?? null,
  peakMemoryBytes: provenance.execution?.peakMemoryBytes ?? null,
  backendSourceFingerprint: provenance.backendSourceFingerprint ?? null,
  backendContractFingerprint: provenance.backendContractFingerprint ?? null,
};

for (const [field, value] of Object.entries({
  taskId: receipt.taskId,
  capturedAt: receipt.capturedAt,
  canonicalWorkflowHash: receipt.canonicalWorkflowHash,
  graphHash: receipt.graphHash,
  modelRevision: receipt.modelRevision,
  runtimeFingerprint: receipt.runtimeFingerprint,
  resourceCandidateId: receipt.resourceCandidateId,
  outputHash: receipt.outputHash,
})) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Template qualification receipt is missing ${field}.`);
  }
}
if (!Number.isFinite(receipt.executionDurationSeconds) || receipt.executionDurationSeconds < 0) {
  throw new Error('Template qualification receipt is missing executionDurationSeconds.');
}
if (!Number.isInteger(receipt.peakMemoryBytes) || receipt.peakMemoryBytes <= 0) {
  throw new Error('Template qualification receipt is missing peakMemoryBytes.');
}

mkdirSync(PROVENANCE_DIR, { recursive: true });
const provenanceBytes = readFileSync(provenancePath);
const provenanceDigest = sha256Bytes(provenanceBytes);
const retainedName = `${templateId}.${provenanceDigest.slice(0, 16)}.json`;
const retainedPath = join(PROVENANCE_DIR, retainedName);
copyFileSync(provenancePath, retainedPath);
const retainedProofPath = `data/qualification/release/template-provenance/${retainedName}`;
const retainedReceipt = {
  ...receipt,
  proofPath: retainedProofPath,
  proofSha256: sha256File(retainedPath),
  sourceArtifact: ARTIFACT_ROOT ? basename(ARTIFACT_ROOT) : relative(CLIENT_ROOT, provenancePath),
};

const previous = existsSync(REGISTRY_PATH)
  ? readJson(REGISTRY_PATH)
  : {
      schemaVersion: 2,
      format: 'modiff.template-run-receipt-registry.v2',
      receipts: [],
    };
const receipts = [
  ...(previous.receipts ?? []).filter((candidate) => stableReceiptKey(candidate) !== stableReceiptKey(retainedReceipt)),
  retainedReceipt,
].sort((left, right) => {
  const templateOrder = String(left.templateId).localeCompare(String(right.templateId));
  return (
    templateOrder ||
    String(left.capturedAt).localeCompare(String(right.capturedAt)) ||
    stableReceiptKey(left).localeCompare(stableReceiptKey(right))
  );
});
mkdirSync(dirname(REGISTRY_PATH), { recursive: true });
writeFileSync(
  REGISTRY_PATH,
  `${JSON.stringify(
    {
      schemaVersion: 2,
      format: 'modiff.template-run-receipt-registry.v2',
      generatedAt: retainedReceipt.capturedAt,
      receipts,
    },
    null,
    2,
  )}\n`,
);
console.log(`Recorded locked-template execution receipt for ${templateId}.`);
