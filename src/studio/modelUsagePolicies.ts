import {
  ANIMA_REPO,
  ANIMA_REVISION,
  ANIMATEDIFF_MOTION_REPO,
  ANIMATEDIFF_MOTION_REVISION,
  ANIMATELCM_MOTION_REPO,
  ANIMATELCM_MOTION_REVISION,
  COSMOS3_GUARDRAIL_REPO,
  COSMOS3_GUARDRAIL_REVISION,
  COSMOS3_SUPER_T2I_REPO,
  COSMOS3_SUPER_T2I_REVISION,
  FLUX2_DEV_REPO,
  FLUX2_DEV_REVISION,
  FLUX_DEV_FP8_REPO,
  FLUX_DEV_REPO,
  FLUX_DEV_REVISION,
  FLUX_KONTEXT_NVFP4_REPO,
  HUNYUAN_DIT_CONTROLNET_CANNY_REPO,
  HUNYUAN_DIT_DISTILLED_REPO,
  HUNYUAN_DIT_DISTILLED_REVISION,
  HUNYUAN_VIDEO_15_I2V_REPO,
  HUNYUAN_VIDEO_15_I2V_REVISION,
  HUNYUAN_VIDEO_15_LICENSE_REPO,
  HUNYUAN_VIDEO_15_LICENSE_REVISION,
  HUNYUAN_VIDEO_15_T2V_REPO,
  HUNYUAN_VIDEO_15_T2V_REVISION,
  JANUS_PRO_1B_REPO,
  JANUS_PRO_1B_REVISION,
  LTX2_REPO,
  LTX2_REVISION,
  MINIMAX_MUSIC3_REPO,
  MINIMAX_MUSIC3_REVISION,
  MINIMAX_H3_REPO,
  MINIMAX_H3_REVISION,
  STABLE_VIDEO_DIFFUSION_REPO,
  STABLE_VIDEO_DIFFUSION_REVISION,
  STUDIO_MODEL_PROFILES,
  getProfileForArtifactMode,
  getModelRequirementsForMode,
} from './modelProfiles';
import type { StudioFormState, StudioTemplate, StudioTemplateModelArtifact } from './types';

export type ModelUseScope =
  | 'commercial_allowed'
  | 'noncommercial_only'
  | 'personal_noncommercial'
  | 'research_academic_only'
  | 'license_review_required'
  | 'rights_undetermined';
export type ModelAccessPolicy = 'public' | 'huggingface_gated' | 'unknown';

type ModelUsagePolicyBase = {
  id: string;
  repository: string;
  useScope: ModelUseScope;
  acknowledgementRequired: boolean;
  shortSummary: string;
  termsUrl: string;
  reviewedRevision: string;
  policyVersion: string;
  reviewedAt: string;
};

export type ModelUsagePolicy = ModelUsagePolicyBase &
  (
    | { access: 'huggingface_gated'; modelCardUrl: string }
    | { access: Exclude<ModelAccessPolicy, 'huggingface_gated'>; modelCardUrl?: never }
  );

export type ResolvedModelUsagePolicy = ModelUsagePolicy & {
  revision?: string;
};

const UNDECLARED_MOTION_RIGHTS_NOTICE =
  'This snapshot does not declare a license for its motion weights. Independently establish authorization before use; MoDiff grants no rights.';

const QWEN_IMAGE_21_TURBO_REPO = 'Qwen/Qwen-Image-2.1-Turbo';
const QWEN_IMAGE_21_TURBO_REVISION = 'fc13ba1986fcb905854dc8de2f52eee395f49b5b';
const IDEOGRAM_46_REPO = 'ideogram-ai/Ideogram-4.6-dev';
const IDEOGRAM_46_REVISION = '3293483fef40536b15b2edbb9696ecb870432493';

const fluxDevPolicy = (
  repository: string,
  reviewedRevision: string,
  termsDocument: 'LICENSE.md' | 'README.md' = 'LICENSE.md',
): ModelUsagePolicy => ({
  id: `flux-dev-noncommercial:${repository}`,
  repository,
  useScope: 'noncommercial_only',
  acknowledgementRequired: true,
  shortSummary:
    'Model access and weight use follow the FLUX.1 [dev] Non-Commercial License; generated-output use is described separately in those terms.',
  termsUrl: `https://huggingface.co/${repository}/blob/${reviewedRevision}/${termsDocument}`,
  modelCardUrl: `https://huggingface.co/${repository}/tree/${reviewedRevision}`,
  access: 'huggingface_gated',
  reviewedRevision,
  policyVersion: '2026-08-04',
  reviewedAt: '2026-08-04',
});

const HUNYUAN_DIT_POLICY: ModelUsagePolicy = {
  id: 'hunyuan-license',
  repository: HUNYUAN_DIT_DISTILLED_REPO,
  useScope: 'commercial_allowed',
  acknowledgementRequired: true,
  shortSummary:
    'Tencent terms allow commercial use below the 100M-MAU threshold; AUP, notice, public machine-generation disclosure, and other restrictions apply.',
  termsUrl:
    'https://huggingface.co/Tencent-Hunyuan/HunyuanDiT/blob/b47a590cac7a3e1a973036700e45b3fe457e2239/LICENSE.txt',
  access: 'public',
  reviewedRevision: HUNYUAN_DIT_DISTILLED_REVISION,
  policyVersion: '2026-08-13',
  reviewedAt: '2026-08-13',
};

function hunyuanVideo15Policy(
  repository: string,
  reviewedRevision: string,
  reviewedAt = '2026-09-02',
): ModelUsagePolicy {
  return {
    id: `hunyuanvideo-1.5-community-license:${repository}`,
    repository,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'The Tencent Hunyuan Community License and incorporated acceptable-use policy have territory exclusions, a 100M monthly-active-user threshold, distribution notice duties, and generated-content disclosure requirements. Eligibility and product legal review are required before install or Run.',
    termsUrl: `https://huggingface.co/${HUNYUAN_VIDEO_15_LICENSE_REPO}/blob/${HUNYUAN_VIDEO_15_LICENSE_REVISION}/LICENSE`,
    access: 'public',
    reviewedRevision,
    policyVersion: reviewedAt,
    reviewedAt,
  };
}

/**
 * Reviewed usage policies for dependencies that need an explicit user notice.
 * Components render this data generically; they must not infer rights from a
 * repository name, a license substring, a GPU type, or a template id.
 */
export const MODEL_USAGE_POLICIES: Readonly<Record<string, ModelUsagePolicy>> = Object.freeze({
  [IDEOGRAM_46_REPO]: {
    id: 'ideogram-4.6-non-commercial:dev',
    repository: IDEOGRAM_46_REPO,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'Review the eligibility and revenue terms, hosting and output restrictions, content filtering, human oversight, and disclosure requirements before using these weights.',
    termsUrl: `https://huggingface.co/${IDEOGRAM_46_REPO}/blob/${IDEOGRAM_46_REVISION}/model_licenses/LICENSE-IDEOGRAM-4-6-NON-COMMERCIAL`,
    modelCardUrl: `https://huggingface.co/${IDEOGRAM_46_REPO}`,
    access: 'huggingface_gated',
    reviewedRevision: IDEOGRAM_46_REVISION,
    policyVersion: '2026-12-10',
    reviewedAt: '2026-12-10',
  },
  [QWEN_IMAGE_21_TURBO_REPO]: {
    id: 'qwen-research-license:qwen-image-2.1-turbo',
    repository: QWEN_IMAGE_21_TURBO_REPO,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'The Qwen Research License is limited to non-commercial research and evaluation. Commercial use requires a separate license.',
    termsUrl: `https://huggingface.co/${QWEN_IMAGE_21_TURBO_REPO}/blob/${QWEN_IMAGE_21_TURBO_REVISION}/LICENSE`,
    access: 'public',
    reviewedRevision: QWEN_IMAGE_21_TURBO_REVISION,
    policyVersion: '2026-11-21',
    reviewedAt: '2026-11-21',
  },
  [FLUX2_DEV_REPO]: {
    id: 'flux-non-commercial-license-v2.1:flux2-dev',
    repository: FLUX2_DEV_REPO,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'FLUX Non-Commercial License v2.1 limits model use to non-commercial, non-production purposes. Output use follows separate restrictions. Content filtering or manual review, applicable AI-disclosure duties, and other terms apply; commercial model use requires separate authorization.',
    termsUrl: `https://huggingface.co/${FLUX2_DEV_REPO}/blob/${FLUX2_DEV_REVISION}/LICENSE.md`,
    modelCardUrl: `https://huggingface.co/${FLUX2_DEV_REPO}/tree/${FLUX2_DEV_REVISION}`,
    access: 'huggingface_gated',
    reviewedRevision: FLUX2_DEV_REVISION,
    policyVersion: '2026-10-09',
    reviewedAt: '2026-10-09',
  },
  [COSMOS3_SUPER_T2I_REPO]: {
    id: 'openmdw-1.1:cosmos3-super-text2image',
    repository: COSMOS3_SUPER_T2I_REPO,
    useScope: 'commercial_allowed',
    acknowledgementRequired: true,
    shortSummary:
      'OpenMDW-1.1 permits commercial and non-commercial use. Distribution must retain the license and applicable origin notices; independent rights clearance and other terms apply. The license imposes no output-use restrictions. Mandatory safety dependencies have separate terms.',
    termsUrl: 'https://openmdw.ai/license/1-1/',
    access: 'public',
    reviewedRevision: COSMOS3_SUPER_T2I_REVISION,
    policyVersion: '2026-10-09',
    reviewedAt: '2026-10-09',
  },
  [ANIMA_REPO]: {
    id: 'circlestone-labs-non-commercial-license-v1:anima-base-v1',
    repository: ANIMA_REPO,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'The CircleStone Labs Non-Commercial License v1.0 limits model and derivative use to non-commercial purposes; outputs may be used commercially except for prohibited uses such as training a competing model. Distribution, attribution, use-restriction, and termination terms also apply.',
    termsUrl: `https://huggingface.co/${ANIMA_REPO}/blob/${ANIMA_REVISION}/LICENSE.md`,
    access: 'public',
    reviewedRevision: ANIMA_REVISION,
    policyVersion: '2026-08-28',
    reviewedAt: '2026-08-28',
  },
  [HUNYUAN_DIT_DISTILLED_REPO]: HUNYUAN_DIT_POLICY,
  [HUNYUAN_DIT_CONTROLNET_CANNY_REPO]: HUNYUAN_DIT_POLICY,
  [HUNYUAN_VIDEO_15_T2V_REPO]: hunyuanVideo15Policy(HUNYUAN_VIDEO_15_T2V_REPO, HUNYUAN_VIDEO_15_T2V_REVISION),
  [HUNYUAN_VIDEO_15_I2V_REPO]: hunyuanVideo15Policy(HUNYUAN_VIDEO_15_I2V_REPO, HUNYUAN_VIDEO_15_I2V_REVISION),
  ...Object.fromEntries(
    (
      [
        ['hunyuanvideo-community/HunyuanVideo-1.5-Diffusers-720p_t2v', 'f4dbc4a1efa4ac8ea56680cdf79d9f455105e814'],
        ['hunyuanvideo-community/HunyuanVideo-1.5-Diffusers-720p_i2v', 'dcf088ef4e420dd54bc25930ee810bb6613dfcb5'],
      ] as const
    ).map(([repository, revision]) => [repository, hunyuanVideo15Policy(repository, revision, '2026-11-17')]),
  ),
  [COSMOS3_GUARDRAIL_REPO]: {
    id: 'nvidia-open-model-license:cosmos-guardrail1',
    repository: COSMOS3_GUARDRAIL_REPO,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'Cosmos Guardrail 1 is a mandatory gated safety dependency governed by NVIDIA terms. Review and acknowledge the exact model-card terms before installation or Run; acknowledgement is not product legal approval.',
    termsUrl: `https://huggingface.co/${COSMOS3_GUARDRAIL_REPO}/blob/${COSMOS3_GUARDRAIL_REVISION}/README.md`,
    modelCardUrl: `https://huggingface.co/${COSMOS3_GUARDRAIL_REPO}/tree/${COSMOS3_GUARDRAIL_REVISION}`,
    access: 'huggingface_gated',
    reviewedRevision: COSMOS3_GUARDRAIL_REVISION,
    policyVersion: '2026-09-02',
    reviewedAt: '2026-09-02',
  },
  [ANIMATEDIFF_MOTION_REPO]: {
    id: 'undeclared-weight-license:animatediff-v1-5-2',
    repository: ANIMATEDIFF_MOTION_REPO,
    useScope: 'rights_undetermined',
    acknowledgementRequired: true,
    shortSummary: UNDECLARED_MOTION_RIGHTS_NOTICE,
    termsUrl: `https://huggingface.co/${ANIMATEDIFF_MOTION_REPO}/blob/${ANIMATEDIFF_MOTION_REVISION}/README.md`,
    access: 'public',
    reviewedRevision: ANIMATEDIFF_MOTION_REVISION,
    policyVersion: '2026-08-13',
    reviewedAt: '2026-08-13',
  },
  [ANIMATELCM_MOTION_REPO]: {
    id: 'undeclared-weight-license:animatelcm',
    repository: ANIMATELCM_MOTION_REPO,
    useScope: 'rights_undetermined',
    acknowledgementRequired: true,
    shortSummary: UNDECLARED_MOTION_RIGHTS_NOTICE,
    termsUrl: `https://huggingface.co/${ANIMATELCM_MOTION_REPO}/blob/${ANIMATELCM_MOTION_REVISION}/README.md`,
    access: 'public',
    reviewedRevision: ANIMATELCM_MOTION_REVISION,
    policyVersion: '2026-08-13',
    reviewedAt: '2026-08-13',
  },
  [STABLE_VIDEO_DIFFUSION_REPO]: {
    id: 'stability-ai-community-license:stable-video-diffusion-xt-1-1',
    repository: STABLE_VIDEO_DIFFUSION_REPO,
    useScope: 'commercial_allowed',
    acknowledgementRequired: true,
    shortSummary:
      'The Stability AI Community License permits research, non-commercial, and limited commercial use subject to its registration, revenue, attribution, AUP, and other conditions.',
    termsUrl: `https://huggingface.co/${STABLE_VIDEO_DIFFUSION_REPO}/blob/${STABLE_VIDEO_DIFFUSION_REVISION}/LICENSE.md`,
    modelCardUrl: `https://huggingface.co/${STABLE_VIDEO_DIFFUSION_REPO}/tree/${STABLE_VIDEO_DIFFUSION_REVISION}`,
    access: 'huggingface_gated',
    reviewedRevision: STABLE_VIDEO_DIFFUSION_REVISION,
    policyVersion: '2026-08-13',
    reviewedAt: '2026-08-13',
  },
  [JANUS_PRO_1B_REPO]: {
    id: 'deepseek-model-license-v1:janus-pro-1b',
    repository: JANUS_PRO_1B_REPO,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'DeepSeek Model License Agreement v1.0 has use restrictions and distribution or hosted-use duties. Acknowledgement is review, not product legal approval.',
    termsUrl: `https://huggingface.co/${JANUS_PRO_1B_REPO}/blob/${JANUS_PRO_1B_REVISION}/LICENSE-MODEL`,
    access: 'public',
    reviewedRevision: JANUS_PRO_1B_REVISION,
    policyVersion: '2026-08-15',
    reviewedAt: '2026-08-15',
  },
  [MINIMAX_MUSIC3_REPO]: {
    id: 'minimax-music3-community-license',
    repository: MINIMAX_MUSIC3_REPO,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'The MiniMax-Music3 Community License includes commercial-product attribution, hosted-generation safeguards, an acceptable-use policy, and separate authorization above its stated annual-revenue threshold.',
    termsUrl: `https://huggingface.co/${MINIMAX_MUSIC3_REPO}/blob/${MINIMAX_MUSIC3_REVISION}/LICENSE`,
    access: 'public',
    reviewedRevision: MINIMAX_MUSIC3_REVISION,
    policyVersion: '2026-08-06',
    reviewedAt: '2026-08-26',
  },
  [MINIMAX_H3_REPO]: {
    id: 'minimax-h3-community-license-agreement',
    repository: MINIMAX_H3_REPO,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'The MiniMax-H3 Community License excludes use in the European Union, Republic of Korea, United Kingdom, and United States of America, and requires separate commercial authorization above USD 20 million annual revenue. Eligibility and product legal review are required before install or Run.',
    termsUrl: `https://huggingface.co/${MINIMAX_H3_REPO}/blob/${MINIMAX_H3_REVISION}/LICENSE`,
    access: 'public',
    reviewedRevision: MINIMAX_H3_REVISION,
    policyVersion: '2026-09-02',
    reviewedAt: '2026-09-02',
  },
  'Pika-Labs/Pika-H3-Flex': {
    id: 'minimax-h3-community-license-agreement',
    repository: 'Pika-Labs/Pika-H3-Flex',
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'This derivative uses the MiniMax-H3 Community License. Review its territory, attribution, acceptable-use and commercial-authorization requirements before install or Run.',
    termsUrl: 'https://huggingface.co/Pika-Labs/Pika-H3-Flex/blob/3ff166447d5edb1406107ab8370c42000ce173e4/LICENSE',
    access: 'public',
    reviewedRevision: '3ff166447d5edb1406107ab8370c42000ce173e4',
    policyVersion: '2026-11-02',
    reviewedAt: '2026-11-02',
  },
  [LTX2_REPO]: {
    id: 'ltx-2-community-license-agreement',
    repository: LTX2_REPO,
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'The LTX-2 Community License Agreement includes a $10 million entity-wide annual-revenue threshold, distribution and machine-generated-content notices, use restrictions, and a separate commercial-license requirement at or above that threshold.',
    termsUrl: `https://huggingface.co/${LTX2_REPO}/blob/${LTX2_REVISION}/LICENSE`,
    access: 'public',
    reviewedRevision: LTX2_REVISION,
    policyVersion: '2026-08-27',
    reviewedAt: '2026-08-27',
  },
  'Lightricks/LTX-2.5-Diffusers': {
    id: 'ltx-2x-community-license-agreement',
    repository: 'Lightricks/LTX-2.5-Diffusers',
    useScope: 'license_review_required',
    acknowledgementRequired: true,
    shortSummary:
      'The LTX-2.x Community License includes entity-wide revenue eligibility, use restrictions, distribution terms and machine-generated-content notices. Review the model terms separately from its code license.',
    termsUrl: 'https://github.com/Lightricks/LTX-2/blob/c1b4675863c07c59c92e502446cccdaedbe5889c/LICENSE-2_x',
    modelCardUrl: 'https://huggingface.co/Lightricks/LTX-2.5-Diffusers',
    access: 'huggingface_gated',
    reviewedRevision: '4791a1100e0cf97f7ed5c55c12dd71dce13f9dd3',
    policyVersion: '2026-11-17',
    reviewedAt: '2026-11-17',
  },
  [FLUX_DEV_REPO]: fluxDevPolicy(FLUX_DEV_REPO, FLUX_DEV_REVISION),
  'black-forest-labs/FLUX.1-Krea-dev': fluxDevPolicy(
    'black-forest-labs/FLUX.1-Krea-dev',
    '8162a9c7b05a641be098422bf2fcf335615c2f28',
  ),
  'black-forest-labs/FLUX.1-Kontext-dev': fluxDevPolicy(
    'black-forest-labs/FLUX.1-Kontext-dev',
    '24e9dedc4ef646698dc8eb4e18ae2cec3c9fea0d',
  ),
  'black-forest-labs/FLUX.1-Fill-dev': fluxDevPolicy(
    'black-forest-labs/FLUX.1-Fill-dev',
    '358293da0354175698b67ec8299acf928313a78a',
  ),
  'black-forest-labs/FLUX.1-Depth-dev': fluxDevPolicy(
    'black-forest-labs/FLUX.1-Depth-dev',
    'fb5e9b1bae41b8c8adcea4ea2a87b74dd298f07a',
  ),
  'black-forest-labs/FLUX.1-Canny-dev': fluxDevPolicy(
    'black-forest-labs/FLUX.1-Canny-dev',
    '27c3d8bdc17509b47cf4fd9ba25ab1c7508a69a2',
  ),
  'black-forest-labs/FLUX.1-Redux-dev': fluxDevPolicy(
    'black-forest-labs/FLUX.1-Redux-dev',
    'c95859fbf7703ca4d6824b4da4407d7cd0434f81',
  ),
  [FLUX_DEV_FP8_REPO]: fluxDevPolicy(FLUX_DEV_FP8_REPO, '2fcc6a7ddee78972c8834226b37a09cebff1b6de', 'README.md'),
  [FLUX_KONTEXT_NVFP4_REPO]: fluxDevPolicy(
    FLUX_KONTEXT_NVFP4_REPO,
    '7e9dee453a3454251216a394697a6dcea44f54f8',
    'README.md',
  ),
  'alvarobartt/ghibli-characters-flux-lora': {
    id: 'ghibli-characters-personal-noncommercial',
    repository: 'alvarobartt/ghibli-characters-flux-lora',
    useScope: 'personal_noncommercial',
    acknowledgementRequired: true,
    shortSummary: 'Personal, non-commercial use only under the adapter’s published terms.',
    termsUrl:
      'https://huggingface.co/alvarobartt/ghibli-characters-flux-lora/blob/ed846114c71efc525e7f5a51e274dc976bb970a8/README.md',
    access: 'public',
    reviewedRevision: 'ed846114c71efc525e7f5a51e274dc976bb970a8',
    policyVersion: '2026-08-04',
    reviewedAt: '2026-08-04',
  },
  'ACE-Step/ACE-Step-v1.5-chinese-new-year-LoRA': {
    id: 'ace-step-chinese-new-year-research-academic-only',
    repository: 'ACE-Step/ACE-Step-v1.5-chinese-new-year-LoRA',
    useScope: 'research_academic_only',
    acknowledgementRequired: true,
    shortSummary: 'Research and academic exchange only; the model card prohibits commercial use.',
    termsUrl:
      'https://huggingface.co/ACE-Step/ACE-Step-v1.5-chinese-new-year-LoRA/blob/cb829a12775740c830a6d49795f16913065dc492/README.md',
    access: 'public',
    reviewedRevision: 'cb829a12775740c830a6d49795f16913065dc492',
    policyVersion: '2026-08-05',
    reviewedAt: '2026-08-05',
  },
});

export function usagePolicyForRepository(repository: string | null | undefined) {
  if (!repository) return null;
  return MODEL_USAGE_POLICIES[repository] ?? null;
}

function hubArtifact(artifact: StudioTemplateModelArtifact | undefined) {
  if (!artifact || artifact.source !== 'hub' || !artifact.value.trim()) return null;
  return artifact;
}

function workflowArtifacts(template: StudioTemplate) {
  const artifacts: StudioTemplateModelArtifact[] = [];
  const add = (artifact: StudioTemplateModelArtifact | undefined) => {
    const value = hubArtifact(artifact);
    if (value) artifacts.push(value);
  };
  const lora = template.workflowBlockSettings?.lora;
  add(lora?.model);
  add(lora?.baseModel);
  for (const adapter of lora?.additionalAdapters ?? []) {
    add(adapter.model);
    add(adapter.baseModel);
  }
  add(template.workflowBlockSettings?.upscaler?.model);
  add(template.workflowBlockSettings?.soundtrack?.model);
  add(template.workflowBlockSettings?.lyricVideo?.visualModel);
  return artifacts;
}

export function templateUsagePolicies(template: StudioTemplate): ResolvedModelUsagePolicy[] {
  const profile = getProfileForArtifactMode(STUDIO_MODEL_PROFILES[template.modelType], template.mode);
  const dependencies: Array<{ repository: string; revision?: string }> = [
    { repository: template.modelArtifact?.value ?? profile.defaultRepo, revision: template.modelArtifact?.revision },
    ...getModelRequirementsForMode(profile, template.mode).map((requirement) => ({
      repository: requirement.repo,
      revision: requirement.revision,
    })),
    ...workflowArtifacts(template).map((artifact) => ({
      repository: artifact.value,
      revision: artifact.revision,
    })),
  ];
  return resolvedUsagePolicies(dependencies);
}

function resolvedUsagePolicies(dependencies: Array<{ repository: string; revision?: string }>) {
  const policies = dependencies.flatMap((dependency) => {
    const policy = usagePolicyForRepository(dependency.repository);
    return policy ? [{ ...policy, revision: dependency.revision ?? policy.reviewedRevision }] : [];
  });
  return policies.filter((policy, index) => policies.findIndex((candidate) => candidate.id === policy.id) === index);
}

export function acknowledgementRequiredForRepository(repository: string, revision?: string) {
  return resolvedUsagePolicies([{ repository, revision }]).filter((policy) => policy.acknowledgementRequired);
}

export function acknowledgementRequiredForModelRun(
  form: Pick<StudioFormState, 'modelType' | 'mode'>,
): ResolvedModelUsagePolicy[] {
  const profile = getProfileForArtifactMode(STUDIO_MODEL_PROFILES[form.modelType], form.mode);
  const revision = profile.revisionCandidates?.length === 1 ? profile.revisionCandidates[0] : undefined;
  return resolvedUsagePolicies([
    { repository: profile.defaultRepo, revision },
    ...getModelRequirementsForMode(profile, form.mode).map((requirement) => ({
      repository: requirement.repo,
      revision: requirement.revision,
    })),
  ]).filter((policy) => policy.acknowledgementRequired && policy.useScope === 'license_review_required');
}

export function acknowledgementRequiredForTemplate(template: StudioTemplate) {
  return templateUsagePolicies(template).filter((policy) => policy.acknowledgementRequired);
}

function fingerprint(value: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function usagePolicyAcknowledgementKey(policies: readonly ResolvedModelUsagePolicy[]) {
  const contract = policies
    .filter((policy) => policy.acknowledgementRequired)
    .map(
      (policy) =>
        `${policy.id}|${policy.repository}|artifact:${policy.revision ?? 'unpinned'}|review:${policy.reviewedRevision}|policy:${policy.policyVersion}|${policy.termsUrl}`,
    )
    .sort()
    .join('\n');
  return contract ? `terms-v2:${fingerprint(contract)}` : null;
}

export function repositoryRequiresHuggingFaceGate(repository: string | null | undefined) {
  return usagePolicyForRepository(repository)?.access === 'huggingface_gated';
}
