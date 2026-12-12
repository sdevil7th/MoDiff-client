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
