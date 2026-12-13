// A private receipt can explain absence. It can never validate a public file.
export function privateDisposition({ template, runtime, contract, privateReviews, nativeReviews, publicHashes }) {
  const id = template.id;
  const withheld = privateReviews.find((r) => r.sourceTemplateId === id);
  const replay = nativeReviews.find((r) => r.id === id);
  if (Boolean(withheld) === Boolean(replay)) return null;
  const row = contract.templates.find((t) => t.id === id);
  const receipt = row?.lastSuccessfulRealRun;
  if (
    !row?.releaseEligible ||
    row.qualificationReceiptMissingFields?.length !== 0 ||
    !receipt ||
    receipt.templateId !== id
  )
    return null;
  const digest = withheld?.outputSha256 ?? replay?.media;
  if (
    !/^[a-f0-9]{64}$/u.test(digest) ||
    receipt.outputHash !== 'sha256:bytes:' + digest ||
    publicHashes.has(receipt.outputHash)
  )
    return null;
  if (
    runtime.templateLockHash(template) !== (withheld?.templateLockHash ?? replay?.templateLock) ||
    runtime.promptSettingsHash(template) !== (withheld?.promptSettingsHash ?? replay?.promptHash) ||
    receipt.graphHash !== (withheld?.executedGraphHash ?? replay?.graph)
  )
    return null;
  if (withheld)
    return withheld.preview === 'withheld' &&
      withheld.redistributionAuthorized === false &&
      receipt.evidenceMatch === 'exact_private_template' &&
      row.canonicalWorkflowId === withheld.workflowId
      ? 'withheld'
      : null;
  return replay.decision === 'approved_private' &&
    (runtime.templateInputContractHash(template) ?? null) === replay.inputContract &&
    ['exact_reviewed_template_replay', 'reviewed_shots_and_assembly'].includes(receipt.evidenceMatch)
    ? 'private_review'
    : null;
}

// The native receipt proves what ran. Publication additionally requires all three
// exact files, a common approval packet and a current public inventory.
export function verifiedVideoExport({
  template,
  runtime,
  contract,
  privateReviews,
  nativeReviews,
  exports,
  fileHash,
  assets,
  rights,
  unavailable,
  record,
}) {
  if (privateReviews.some((r) => r.sourceTemplateId === template.id)) return false;
  const candidates = exports.filter((r) => r.templateId === template.id);
  const replay = nativeReviews.find((r) => r.id === template.id);
  const row = contract.templates.find((r) => r.id === template.id);
  const receipt = row?.lastSuccessfulRealRun;
  if (
    candidates.length !== 1 ||
    !replay ||
    !row?.releaseEligible ||
    row.qualificationReceiptMissingFields?.length !== 0 ||
    !receipt ||
    receipt.templateId !== template.id ||
    !['exact_reviewed_template_replay', 'reviewed_shots_and_assembly'].includes(receipt.evidenceMatch)
  )
    return false;
  const entry = candidates[0];
  if (
    entry.status !== 'approved' ||
    replay.decision !== 'approved_private' ||
    !record ||
    replay.graph !== row.graphHash ||
    receipt.graphHash !== row.graphHash ||
    entry.graphHash !== row.graphHash ||
    record.graphHash !== row.graphHash ||
    record.templateId !== template.id ||
    record.sha256 !== replay.media ||
    entry.mediaSHA256 !== replay.media ||
    receipt.outputHash !== 'sha256:bytes:' + replay.media ||
    record.modelRevision !== receipt.modelRevision ||
    record.modelRevision !== replay.modelRevision ||
    entry.templateLockHash !== runtime.templateLockHash(template) ||
    entry.templateLockHash !== replay.templateLock ||
    runtime.promptSettingsHash(template) !== replay.promptHash ||
    (entry.inputContractHash ?? null) !== replay.inputContract ||
    (runtime.templateInputContractHash(template) ?? null) !== replay.inputContract
  )
    return false;
  if (!/^[a-z0-9][a-z0-9.-]*$/u.test(entry.id)) return false;
  const base = '/template-gallery/showcases/' + entry.id;
  const packets = new Set();
  for (const [path, ext, sha] of [
    [entry.outputPath, '.mp4', entry.mediaSHA256],
    [entry.posterPath, '.poster.webp', entry.posterSHA256],
    [entry.recordPath, '.json', entry.recordSHA256],
  ]) {
    if (path !== base + ext || !/^[0-9a-f]{64}$/u.test(sha) || unavailable.has(path.slice(1))) return false;
    const expected = 'sha256:bytes:' + sha;
    const approval = rights.get(path.slice(1));
    if (
      assets.get(path.slice(1))?.sha256 !== expected ||
      approval?.publishDecision !== 'approved' ||
      approval.provenanceTemplateId !== template.id ||
      approval.sha256 !== expected ||
      !/^[0-9a-f]{64}$/u.test(approval.humanApprovalPacketSHA256) ||
      fileHash(path) !== expected
    )
      return false;
    packets.add(approval.humanApprovalPacketSHA256);
  }
  return packets.size === 1;
}
// Exact approval on 13 December 2026 for the single cutting motion. Keep the
// measurement visible and fail on any other check, file or changed threshold.
export function reviewedMotionObservation(entry, findings) {
  if (
    entry.templateId === 'wan_22_i2v_seed_vault' &&
    entry.graphHash === 'sha256:canonical-graph-v1:696fca6c9acbe35a236dc0316b73c2af9023a7aeeab77d4c66e8744a2c6ea361' &&
    entry.mediaSHA256 === '88ee8de5d250647155e155645a107139c6f6cf27154b0d1c10a6b924b422ff2f' &&
    findings.length === 1 &&
    findings[0] === 'video adjacent-frame motion coverage must be at least 8%, got 5.2%'
  )
    return findings[0];
}
