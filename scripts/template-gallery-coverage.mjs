import { privateDisposition, verifiedVideoExport, reviewedMotionObservation } from './gallery-disposition.mjs';
import { readPrivateGalleryReviews } from './template-asset-release-contract.mjs';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  decodedMediaHash,
  decodedMediaHashMatches,
  catalogMediaErrors,
  loadTemplateRuntime,
} from './template-gallery-harness.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'public', 'template-gallery', 'manifest.json'), 'utf8'));
const queue = JSON.parse(readFileSync(join(root, 'scripts', 'example-generation-queue.config.json'), 'utf8'));
const runtime = await loadTemplateRuntime(root);

const manifestByTemplate = new Map((manifest.examples ?? []).map((entry) => [entry.templateId, entry]));
const queuedByTemplate = new Map();
for (const job of queue.jobs ?? []) {
  for (const templateId of job.templates ?? []) {
    const jobs = queuedByTemplate.get(templateId) ?? [];
    jobs.push(job.id);
    queuedByTemplate.set(templateId, jobs);
  }
}

function publicMediaExists(path) {
  if (!path || !String(path).startsWith('/')) return false;
  return existsSync(join(root, 'public', String(path).replace(/^\//, '')));
}

function publicMediaPath(path) {
  if (!publicMediaExists(path)) return null;
  return join(root, 'public', String(path).replace(/^\//, ''));
}

function publicMediaSha256(path) {
  const mediaPath = publicMediaPath(path);
  if (!mediaPath) return null;
  return `sha256:bytes:${createHash('sha256').update(readFileSync(mediaPath)).digest('hex')}`;
}

// The package command verifies this contract from the retained evidence first.
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const contract = read(
  join(process.env.MODIFF_BACKEND_DIR || resolve(root, '../MoDiff'), 'data/release-contract.v1.json'),
);
const assets = read(join(root, 'config/template-assets.v1.json'));
const source = read(join(root, 'src/studio/templateAssetSource.json'));
const privateReviews = readPrivateGalleryReviews(root, source, assets, manifest);
const nativeReviews = read(join(root, 'config/native-template-reviews.v1.json')).reviews;
const unavailable = new Set(source.unavailableAssets ?? []);
const publicHashes = new Set(assets.assets.filter((a) => !unavailable.has(a.path)).map((a) => a.sha256));
const exports = read(join(root, 'src/studio/templateShowcases.json')).templateExports;
const rights = new Map(read(join(root, 'config/template-asset-rights.v1.json')).records.map((r) => [r.path, r]));
const byPath = new Map(assets.assets.map((r) => [r.path, r]));
const rows = [];
for (const template of runtime.templates) {
  const checkedInMedia =
    [template.example?.thumbnailPath, template.example?.outputPath].some(publicMediaExists) ||
    (template.mediaSlots ?? []).some((slot) => [slot.path, slot.posterPath].some(publicMediaExists));
  const evidence = manifestByTemplate.get(template.id);
  const currentEvidence = evidence
    ? runtime.findManifestEntry(template, { ...manifest, examples: [evidence] })
    : undefined;
  const nativePreview = runtime.isRetainedVideoPreview(template, currentEvidence);
  let technicalErrors = [];
  if (template.example?.mediaType === 'video' && currentEvidence?.outputPath) {
    const outputPath = publicMediaPath(currentEvidence.outputPath);
    if (outputPath) {
      try {
        const decoded = await decodedMediaHash(outputPath, 'video');
        technicalErrors = catalogMediaErrors(
          decoded,
          template,
          'video',
          nativePreview ? template.example.retainedVideoPreview : undefined,
        );
        if (nativePreview && !decodedMediaHashMatches(decoded, currentEvidence.mediaHash)) {
          technicalErrors.push('The retained preview differs from the approved decoded video.');
        }
      } catch (error) {
        technicalErrors = [String(error)];
      }
    }
  }
  const entry = exports.find((e) => e.templateId === template.id);
  let reviewedExport = false;
  let motionObservation;
  if (entry) {
    const recordPath = '/template-gallery/showcases/' + entry.id + '.json';
    if (
      !/^[a-z0-9][a-z0-9.-]*$/u.test(entry.id) ||
      entry.recordPath !== recordPath ||
      currentEvidence ||
      template.example?.mediaType !== 'video' ||
      !verifiedVideoExport({
        template,
        runtime,
        contract,
        privateReviews,
        nativeReviews,
        exports,
        fileHash: publicMediaSha256,
        assets: byPath,
        rights,
        unavailable,
        record: read(publicMediaPath(recordPath)),
      })
    ) {
      throw new Error('Unverified public template export ' + template.id);
    }
    const decoded = await decodedMediaHash(publicMediaPath(entry.outputPath), 'video');
    const findings = catalogMediaErrors(decoded, template, 'video');
    motionObservation = reviewedMotionObservation(entry, findings);
    if (findings.length && !motionObservation) throw new Error(template.id + ' ' + findings.join(', '));
    reviewedExport = true;
  }
  const motionPreview =
    reviewedExport ||
    template.example?.mediaType !== 'video' ||
    Boolean(
      nativePreview
        ? publicMediaExists(currentEvidence.outputPath)
        : currentEvidence?.cardPreviewPath &&
            publicMediaExists(currentEvidence.cardPreviewPath) &&
            currentEvidence.cardPreviewSha256 === publicMediaSha256(currentEvidence.cardPreviewPath),
    );
  const evidenceChecks = {
    manifest: Boolean(currentEvidence),
    media: Boolean(currentEvidence?.outputPath && publicMediaExists(currentEvidence.outputPath)),
    provenance: Boolean(currentEvidence?.provenancePath && publicMediaExists(currentEvidence.provenancePath)),
    review: Boolean(
      currentEvidence?.qualityReviewPath &&
      publicMediaExists(currentEvidence.qualityReviewPath) &&
      String(currentEvidence.qualityReviewStatus ?? '').startsWith('approved') &&
      currentEvidence.reviewer,
    ),
    technical: technicalErrors.length === 0,
    motionPreview,
  };
  const assetBacked = Object.values(evidenceChecks).every(Boolean);
  const jobs = queuedByTemplate.get(template.id) ?? [];
  rows.push({
    templateId: template.id,
    modelType: template.modelType,
    qualificationStatus:
      template.example?.status === 'blocked'
        ? 'blocked'
        : template.evidencePolicy === 'user_supplied'
          ? 'user_supplied'
          : 'supported',
    qualificationNotes: template.example?.notes ?? null,
    mediaType: template.example?.mediaType ?? 'image',
    assetBacked,
    reviewedExport,
    motionObservation,
    privateEvidence: currentEvidence
      ? null
      : privateDisposition({ template, runtime, contract, privateReviews, nativeReviews, publicHashes }),
    motionPreview,
    checkedInMedia,
    evidenceChecks,
    technicalErrors,
    queued: jobs.length > 0,
    jobs,
  });
}

// A queued generation is work-in-progress, not gallery coverage.  Shipping the
// browser requires immutable media plus manifest/review evidence.
const supportedRows = rows.filter((row) => row.qualificationStatus === 'supported');
const blockedRows = rows.filter((row) => row.qualificationStatus === 'blocked');
const userSuppliedRows = rows.filter((row) => row.qualificationStatus === 'user_supplied');
const missing = supportedRows.filter((row) => !row.assetBacked && !row.reviewedExport && !row.privateEvidence);
const videoRows = supportedRows.filter((row) => row.mediaType === 'video');
const missingMotionPreviews = videoRows.filter((row) => !row.motionPreview);
const report = {
  schemaVersion: 5,
  privateEvidence: supportedRows
    .filter((row) => row.privateEvidence)
    .map((row) => ({ id: row.templateId, kind: row.privateEvidence })),
  templates: rows.length,
  supportedTemplates: supportedRows.length,
  planningBlocked: blockedRows.length,
  userSupplied: userSuppliedRows.length,
  assetBacked: supportedRows.filter((row) => row.assetBacked).length,
  reviewedExports: supportedRows
    .filter((r) => r.reviewedExport)
    .map((r) => ({ id: r.templateId, motionObservation: r.motionObservation })),
  publicPreviews: supportedRows.filter((r) => r.assetBacked || r.reviewedExport).length,
  videoTemplates: videoRows.length,
  motionPreviews: videoRows.length - missingMotionPreviews.length,
  missingMotionPreviewCount: missingMotionPreviews.length,
  missingMotionPreviews,
  queuedPending: supportedRows.filter((row) => !row.assetBacked && !row.reviewedExport && row.queued).length,
  uncovered: missing.length,
  blocked: blockedRows,
  userSuppliedTemplates: userSuppliedRows,
  missing,
  rows,
};

console.log(JSON.stringify(report, null, 2));
if (missing.length > 0) process.exitCode = 1;
