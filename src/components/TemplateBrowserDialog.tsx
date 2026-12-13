import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  CheckCircle2,
  Clock3,
  Film,
  FolderOpen,
  Image,
  Info,
  Layers3,
  LayoutGrid,
  Music2,
  Play,
  Settings,
  Sparkles,
  WandSparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { enqueueSnackbar } from '../ui/snackbar';
import { editedTemplateExample, reviewedTemplateExport, getTemplateShowcase } from '../studio/templateShowcases';
import { useNodesStore } from '../stores/useNodeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { isWorkflowOperationCancelled, useStudioStore } from '../stores/useStudioStore';
import { useTaskStore } from '../stores/useTaskStore';
import { useWebsocketStore } from '../stores/useWebsocketStore';
import { STUDIO_MODE_LABELS, getFormDefaultsForMode } from '../studio/modelProfiles';
import {
  autoPlanKeyForForm,
  fetchAutoResourcePlans,
  localRuntimeEstimate,
  type LocalRuntimeEstimate,
  type StudioAutoResourcePlan,
} from '../studio/autoResource';
import {
  TEMPLATE_GALLERY_MANIFEST_PATH,
  findManifestEntry,
  findHistoricalTemplateManifestEntry,
  getTemplateCardMedia,
  getTemplateLockedSettings,
  isRetainedVideoPreview,
  parseTemplateGalleryManifest,
  templateManifestPath,
  type TemplateGalleryManifest,
} from '../studio/templateExactness';
import {
  TEMPLATE_BROWSER_CATEGORIES,
  featuredCategoryTemplate,
  filterStudioTemplates,
  hasDeclaredExperimentalCreator,
  recommendedBrowserTemplates,
  templateDisplayName,
  templateModelDisplayName,
  templateModelOptions,
  templateMediaSlots,
  type TemplateBrowserCategoryId,
  type TemplateBrowserFilter,
  type TemplateMediaSlot,
} from '../studio/templateBrowser';
import { getTemplateReadiness, type TemplateReadinessResult } from '../studio/templateReadiness';
import { resolveTemplateInputs } from '../studio/templateInputs';
import { createWorkflowFromTemplate } from '../studio/templateWorkflow';
import { isPlanningOnlyTemplate } from '../studio/templateCreationPolicy';
import {
  getPreset,
  HISTORICAL_SUBWAY_GENERATOR,
  PLANNING_STUDIO_TEMPLATES,
  STUDIO_TEMPLATES,
} from '../studio/templates';
import { acknowledgementRequiredForRepository, acknowledgementRequiredForTemplate } from '../studio/modelUsagePolicies';
import config from '../../app.config';
import {
  expertMatches,
  expertReadiness,
  openExpertTemplate,
  parseExpertTemplates,
  type ExpertTemplate,
} from '../studio/expertTemplates';
import { resolveStudioResourceForm } from '../studio/resourcePlanner';
import { useModelUsageTermsGate } from '../studio/useModelUsageTerms';
import {
  createStartupRequestCache,
  shouldRetryStartupRequest,
  shouldRetryStaticStartupRequest,
} from '../studio/startupRequest';
import type { StudioMode, StudioTemplate } from '../studio/types';
import {
  IssueCard,
  ModiffButton,
  ModiffCheckbox,
  ModiffDialog,
  ModiffDisclosure,
  ModiffFieldShell,
  ModiffIconButton,
  ModiffSearchInput,
  ModiffSelect,
  ModiffTooltip,
  type ModiffSelectOption,
} from '../ui';
import { ImageCompareFrame } from '../ui/ImageCompareFrame';
import { cx } from '../utils/classNames';
import { requestJson } from '../utils/requestJson';
import { prepareWorkflowForManualInsertion } from '../studio/manualGraphInsertion';
import WorkflowEntryActions from './WorkflowEntryActions';
import { TemplateUsageTermsDialog } from './TemplateUsageTermsDialog';

const difficultyOptions: Array<TemplateBrowserFilter['difficulty']> = [
  'all',
  'starter',
  'intermediate',
  'advanced',
  'blocked',
];

const BROWSER_CATALOG_TEMPLATES = [...STUDIO_TEMPLATES, ...PLANNING_STUDIO_TEMPLATES];
const ADVANCED_AND_PLANNING_TEMPLATES = BROWSER_CATALOG_TEMPLATES.filter(isAdvancedOrPlanningTemplate);

const sortOptions: Array<{ value: TemplateBrowserFilter['sort']; label: string }> = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'task', label: 'Task' },
  { value: 'model', label: 'Model' },
  { value: 'runtime', label: 'Runtime' },
];

const TEMPLATE_BATCH_SIZE = 12;
const expertUrl = `${config.serverAddress}/expert_templates`;
const STARTUP_INDEX_RETRY_MS = 1_500;

function templateAutoForm(template: StudioTemplate) {
  const lockedValues = getTemplateLockedSettings(template);
  return resolveStudioResourceForm({
    ...getFormDefaultsForMode(template.mode, template.modelType),
    ...(getPreset(template.presetId)?.values ?? {}),
    ...lockedValues,
    mode: template.mode,
    modelType: template.modelType,
    prompt: template.prompt,
    negativePrompt: template.negativePrompt ?? lockedValues.negativePrompt,
  });
}

const templateAutoPlanEntries = STUDIO_TEMPLATES.filter(
  (template) => template.executionSelection?.memoryPolicy !== 'custom_experimental',
).map((template) => {
  const form = templateAutoForm(template);
  return { form, planKey: autoPlanKeyForForm(form), templateId: template.id };
});

const templateManifestRequest = createStartupRequestCache<TemplateGalleryManifest>(async () => {
  return requestJson(TEMPLATE_GALLERY_MANIFEST_PATH, {
    credentials: 'omit',
    timeoutMs: 120_000,
    parse: parseTemplateGalleryManifest,
  });
});
const templateAutoPlansRequest = createStartupRequestCache<Record<string, StudioAutoResourcePlan>>(async () => {
  const keys = templateAutoPlanEntries.map((entry) => entry.templateId);
  const forms = templateAutoPlanEntries.map((entry) => entry.form);
  const plans = await fetchAutoResourcePlans(forms, keys);
  const next: Record<string, StudioAutoResourcePlan> = {};
  plans.forEach((plan, index) => {
    const entry = templateAutoPlanEntries[index];
    if (!entry) return;
    next[entry.templateId] = plan;
    // The application-wide Auto cache intentionally ignores sampling controls
    // when reusing compatible execution plans. The template-id entry above is
    // kept separately so runtime history still matches the exact defaults.
    next[entry.planKey] ??= plan;
  });
  return next;
});

function loadTemplateManifest(refresh = false) {
  return templateManifestRequest.load(refresh);
}

function loadTemplateAutoPlans(refresh = false) {
  return templateAutoPlansRequest.load(refresh);
}

function formatDifficulty(value: TemplateBrowserFilter['difficulty']) {
  return value === 'all' ? 'All levels' : value.charAt(0).toUpperCase() + value.slice(1);
}

function outputKinds(template: StudioTemplate) {
  return template.outputKinds?.join(', ') || template.example?.mediaType || 'image';
}

function inputsList(template: StudioTemplate) {
  const requirements = template.inputRequirements;
  if (!requirements) return ['Prompt only'];
  const pinnedLora = template.workflowBlockSettings?.lora?.model.source === 'hub';
  const pinnedUpscaler = template.workflowBlockSettings?.upscaler?.model.source === 'hub';
  const parts: string[] = [];
  if (requirements.sourceImage) parts.push('source image');
  if (requirements.referenceImages)
    parts.push(`${requirements.referenceImages} reference image${requirements.referenceImages === 1 ? '' : 's'}`);
  if (requirements.controlImage) parts.push('control image');
  if (requirements.maskImage) parts.push('mask image');
  if (requirements.sourceVideo) parts.push('source video');
  if (requirements.maskVideo) parts.push('mask video');
  if (requirements.controlVideo) parts.push('control video');
  if (requirements.loraAdapter && !pinnedLora) parts.push('LoRA adapter');
  if (requirements.upscalerModel && !pinnedUpscaler) parts.push('upscaler model');
  if (requirements.sampleAssets?.length) {
    parts.push(
      ...requirements.sampleAssets.filter(
        (asset) =>
          !(pinnedLora && /lora adapter/i.test(asset)) && !(pinnedUpscaler && /upscaler|real-esrgan/i.test(asset)),
      ),
    );
  }
  const uniqueParts = parts.filter(
    (part, index) =>
      parts.findIndex((candidate) => candidate.toLocaleLowerCase() === part.toLocaleLowerCase()) === index,
  );
  return uniqueParts.length > 0 ? uniqueParts : ['Prompt only'];
}

function templateInputPresentation(template: StudioTemplate) {
  const resolution = resolveTemplateInputs(template);
  const included = resolution.templateDefaultBindings.map((binding) => ({
    included: true,
    key: binding.id,
    label: binding.label.replace(/^Reviewed\s+/i, ''),
  }));
  const missing = resolution.missingLabels.map((label) => ({
    included: false,
    key: `missing:${label}`,
    label,
  }));
  if (included.length > 0 || missing.length > 0) {
    return {
      title: missing.length === 0 ? 'Included inputs' : 'Required inputs',
      items: [...included, ...missing],
    };
  }
  return {
    title: 'Required inputs',
    items: inputsList(template).map((label) => ({
      included: false,
      key: `legacy:${label}`,
      label,
    })),
  };
}

function categoryLabel(categoryId: TemplateBrowserCategoryId) {
  return TEMPLATE_BROWSER_CATEGORIES.find((category) => category.id === categoryId)?.label ?? 'Templates';
}

function templatesForCategory(category: TemplateBrowserCategoryId) {
  return category === 'experimental' ? ADVANCED_AND_PLANNING_TEMPLATES : STUDIO_TEMPLATES;
}

function isAdvancedOrPlanningTemplate(template: StudioTemplate) {
  return hasDeclaredExperimentalCreator(template) || isPlanningOnlyTemplate(template);
}

function templatePublishedSourceEntry(template: StudioTemplate, manifest: TemplateGalleryManifest | null) {
  return manifest?.examples.find(
    (entry) =>
      entry.templateId === template.id &&
      ['approved_reviewed', 'approved_exact'].includes(entry.qualityReviewStatus) &&
      Boolean(entry.beforePath && entry.beforeMediaHash),
  );
}

const AUDIO_WAVEFORM_BAR_CLASSES = [
  'h-3',
  'h-7',
  'h-5',
  'h-10',
  'h-6',
  'h-12',
  'h-8',
  'h-14',
  'h-9',
  'h-5',
  'h-11',
  'h-7',
  'h-12',
  'h-8',
  'h-4',
  'h-9',
];

export default function TemplateBrowserDialog({ entry = false }: { entry?: boolean }) {
  const browserOpen = useSettingsStore((state) => state.templateBrowserOpen);
  const setBrowserOpen = useSettingsStore((state) => state.setTemplateBrowserOpen);
  const open = entry || browserOpen;
  const setOpen = (next: boolean) => {
    if (!next && entry) prepareWorkflowForManualInsertion({ revealWorkspace: false });
    setBrowserOpen(next);
  };
  const initialCategory = useSettingsStore((state) => state.templateBrowserInitialCategory);
  const clearInitialCategory = useSettingsStore((state) => state.clearTemplateBrowserInitialCategory);
  const setRightPanelOpen = useSettingsStore((state) => state.setRightPanelOpen);
  const setRightPanelTab = useSettingsStore((state) => state.setRightPanelTab);
  const setModelManagerOpener = useSettingsStore((state) => state.setModelManagerOpener);
  const setGalleryLibraryOpen = useSettingsStore((state) => state.setGalleryLibraryOpen);
  const modelUsageTerms = useModelUsageTermsGate();
  const form = useStudioStore((state) => state.form);
  const activeTemplateId = useStudioStore((state) => state.activeTemplateId);
  const autoResourcePlans = useStudioStore((state) => state.autoResourcePlans);
  const setAutoResourcePlans = useStudioStore((state) => state.setAutoResourcePlans);
  const latestCompletedRunAt = useTaskStore((state) =>
    state.sessionRuns.reduce(
      (latest, run) => (run.status === 'completed' ? Math.max(latest, run.completedAtMs ?? 0) : latest),
      0,
    ),
  );
  const sid = useWebsocketStore((state) => state.sid);
  const hfCache = useNodesStore((state) => state.hfCache);
  const localModels = useNodesStore((state) => state.localModels);
  const modelCacheDiagnostics = useNodesStore((state) => state.modelCacheDiagnostics);
  const runtimeStatus = useNodesStore((state) => state.runtimeStatus);
  const descriptors = useNodesStore((state) => state.workflowModelDescriptors);
  const [expert, setExpert] = useState<ExpertTemplate[]>([]);
  useEffect(() => {
    setExpert([]);
    if (!open || !descriptors.some((d) => d.evaluationOnly)) return;
    const controller = new AbortController();
    void requestJson(expertUrl, {
      signal: controller.signal,
      parse: (value) => parseExpertTemplates(value, descriptors),
    })
      .then((rows) => {
        if (!controller.signal.aborted) setExpert(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          enqueueSnackbar('Could not load private Expert templates.', { variant: 'warning' });
      });
    return () => controller.abort();
  }, [open, descriptors]);
  const studioModelCapabilities = useNodesStore((state) => state.studioModelCapabilities);
  const optionalRuntimeCatalog = useNodesStore((state) => state.optionalRuntimeCatalog);
  const nodesRegistry = useNodesStore((state) => state.nodesRegistry);
  const installHfModel = useNodesStore((state) => state.installHfModel);
  const modelIndexesRefreshing = useNodesStore((state) =>
    ['nodes', 'runtime', 'hfCache', 'localModels', 'modelCache', 'capabilities'].some((key) => {
      const status = state.discoveryRequests[key as keyof typeof state.discoveryRequests].status;
      return status === 'idle' || status === 'loading';
    }),
  );
  const filtersId = useId();
  const [readyOnly, setReadyOnly] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [manifest, setManifest] = useState<TemplateGalleryManifest | null>(null);
  const [manifestLookup, setManifestLookup] = useState<'loading' | 'retry' | 'unavailable' | 'ready'>('loading');
  const previewStatus = manifest ? 'missing' : manifestLookup === 'unavailable' ? 'unavailable' : 'loading';
  const [autoPlansStartupFailed, setAutoPlansStartupFailed] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [installingRepo, setInstallingRepo] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const detailTrigger = useRef<HTMLButtonElement | null>(null);
  const restoreCardFocus = useRef(false);
  const [visibleTemplateCount, setVisibleTemplateCount] = useState(TEMPLATE_BATCH_SIZE);
  const categoryButtonRefs = useRef(new Map<TemplateBrowserCategoryId, HTMLButtonElement>());
  const manifestStartupRetryAttempted = useRef(false);
  const autoPlanStartupRetryAttempted = useRef(false);
  const runtimePlanHistoryRefreshedAt = useRef(latestCompletedRunAt);
  const [galleryScrollElement, setGalleryScrollElement] = useState<HTMLDivElement | null>(null);
  const [loadMoreSentinelElement, setLoadMoreSentinelElement] = useState<HTMLDivElement | null>(null);
  const [filter, setFilter] = useState<TemplateBrowserFilter>({
    category: 'recommended',
    query: '',
    modelType: 'all',
    mode: 'all',
    difficulty: 'all',
    sort: 'recommended',
  });

  const browseWith = (changes: Partial<TemplateBrowserFilter>) => {
    setSelectedTemplateId(null);
    setFilter((current) => ({ ...current, ...changes }));
  };

  useLayoutEffect(() => {
    if (selectedTemplateId || !restoreCardFocus.current) return;
    restoreCardFocus.current = false;
    const trigger = detailTrigger.current;
    const target = trigger?.isConnected ? trigger : categoryButtonRefs.current.get(filter.category);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedTemplateId, filter.category]);

  const activeFilterCount = [
    filter.modelType !== 'all',
    Boolean(filter.mode && filter.mode !== 'all'),
    filter.difficulty !== 'all',
    filter.sort !== 'recommended',
  ].filter(Boolean).length;

  useEffect(() => {
    if (!open || !initialCategory) return;
    setFilter((current) => ({ ...current, category: initialCategory }));
    setSelectedTemplateId(null);
    clearInitialCategory();
  }, [clearInitialCategory, initialCategory, open]);

  useEffect(() => {
    if (open) return;
    setSelectedTemplateId(null);
    setVisibleTemplateCount(TEMPLATE_BATCH_SIZE);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setManifestLookup('loading');
    void loadTemplateManifest()
      .then((payload) => {
        if (!cancelled) {
          setManifest(payload);
          setManifestLookup('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setManifest(null);
          setManifestLookup('retry');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (
      !open ||
      !shouldRetryStaticStartupRequest({
        attempted: manifestStartupRetryAttempted.current,
        failed: manifestLookup === 'retry' && templateManifestRequest.hasRejected(),
      })
    ) {
      return;
    }

    manifestStartupRetryAttempted.current = true;
    let cancelled = false;
    const timeoutId = globalThis.setTimeout(() => {
      void loadTemplateManifest()
        .then((payload) => {
          if (!cancelled) {
            setManifest(payload);
            setManifestLookup('ready');
          }
        })
        .catch((error) => {
          if (!cancelled) setManifestLookup('unavailable');
          console.error(error);
        });
    }, STARTUP_INDEX_RETRY_MS);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timeoutId);
      manifestStartupRetryAttempted.current = false;
    };
  }, [manifestLookup, open]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    void loadTemplateAutoPlans()
      .then((plans) => {
        if (!cancelled) {
          setAutoResourcePlans(plans);
          setAutoPlansStartupFailed(false);
        }
      })
      .catch((error) => {
        if (!cancelled) setAutoPlansStartupFailed(true);
        console.error(error);
      });
    return () => {
      cancelled = true;
    };
  }, [open, setAutoResourcePlans]);

  useEffect(() => {
    if (
      !open ||
      !shouldRetryStartupRequest({
        attempted: autoPlanStartupRetryAttempted.current,
        backendReady: Boolean(sid),
        discoveryRefreshing: modelIndexesRefreshing,
        failed: autoPlansStartupFailed && templateAutoPlansRequest.hasRejected(),
      })
    ) {
      return;
    }

    autoPlanStartupRetryAttempted.current = true;
    let cancelled = false;
    const timeoutId = globalThis.setTimeout(() => {
      void loadTemplateAutoPlans()
        .then((plans) => {
          if (!cancelled) {
            setAutoResourcePlans(plans);
            setAutoPlansStartupFailed(false);
          }
        })
        .catch((error) => console.error(error));
    }, STARTUP_INDEX_RETRY_MS);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timeoutId);
      autoPlanStartupRetryAttempted.current = false;
    };
  }, [autoPlansStartupFailed, modelIndexesRefreshing, open, setAutoResourcePlans, sid]);

  useEffect(() => {
    if (!open || !latestCompletedRunAt || latestCompletedRunAt <= runtimePlanHistoryRefreshedAt.current) return;
    runtimePlanHistoryRefreshedAt.current = latestCompletedRunAt;
    let cancelled = false;
    const timeoutId = globalThis.setTimeout(() => {
      void loadTemplateAutoPlans(true)
        .then((plans) => {
          if (!cancelled) setAutoResourcePlans(plans);
        })
        .catch((error) => console.error(error));
    }, 250);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timeoutId);
    };
  }, [latestCompletedRunAt, open, setAutoResourcePlans]);

  const readinessContext = useMemo(
    () => ({
      hfCache,
      localModels,
      modelCacheDiagnostics,
      runtimeStatus,
      studioModelCapabilities,
      optionalRuntimeCatalog,
      nodesRegistry,
      modelIndexesRefreshing,
    }),
    [
      hfCache,
      localModels,
      modelCacheDiagnostics,
      modelIndexesRefreshing,
      nodesRegistry,
      runtimeStatus,
      studioModelCapabilities,
      optionalRuntimeCatalog,
    ],
  );

  const effectiveFilter = useMemo(
    () => ({
      ...filter,
      includeBlocked: true,
    }),
    [filter],
  );
  const autoPlanForTemplate = useCallback(
    (template: StudioTemplate) =>
      autoResourcePlans[template.id] ?? autoResourcePlans[autoPlanKeyForForm(templateAutoForm(template))],
    [autoResourcePlans],
  );
  const runtimeEstimateForTemplate = useCallback(
    (template: StudioTemplate) =>
      template.executionSelection?.memoryPolicy === 'custom_experimental'
        ? null
        : localRuntimeEstimate(autoPlanForTemplate(template)),
    [autoPlanForTemplate],
  );
  const categorySource = templatesForCategory(filter.category);
  const filteredTemplates = useMemo(
    () =>
      filterStudioTemplates(
        categorySource,
        form,
        effectiveFilter,
        (template) => runtimeEstimateForTemplate(template)?.observedSeconds ?? null,
      ),
    [categorySource, effectiveFilter, form, runtimeEstimateForTemplate],
  );
  const catalogTemplates = useMemo(
    () =>
      filterStudioTemplates(
        STUDIO_TEMPLATES,
        form,
        {
          ...effectiveFilter,
          category: 'all',
          query: '',
          modelType: 'all',
          mode: 'all',
          difficulty: 'all',
        },
        (template) => runtimeEstimateForTemplate(template)?.observedSeconds ?? null,
      ),
    [effectiveFilter, form, runtimeEstimateForTemplate],
  );
  const experimentalTemplateCount = useMemo(
    () =>
      filterStudioTemplates(BROWSER_CATALOG_TEMPLATES, form, {
        ...effectiveFilter,
        category: 'experimental',
        query: '',
        modelType: 'all',
        mode: 'all',
        difficulty: 'all',
      }).filter(isAdvancedOrPlanningTemplate).length,
    [effectiveFilter, form],
  );
  const recommended = useMemo(
    () => recommendedBrowserTemplates(catalogTemplates.filter((template) => !isPlanningOnlyTemplate(template))),
    [catalogTemplates],
  );
  const readinessForTemplate = useMemo(() => {
    const results = new Map<StudioTemplate, TemplateReadinessResult>();
    return (template: StudioTemplate) => {
      const cached = results.get(template);
      if (cached) return cached;
      const readiness = getTemplateReadiness(template, {
        ...readinessContext,
        form: templateAutoForm(template),
        autoResourcePlan: autoPlanForTemplate(template),
      });
      results.set(template, readiness);
      return readiness;
    };
  }, [autoPlanForTemplate, readinessContext]);
  const shortlist =
    filter.category === 'recommended' &&
    !filter.query.trim() &&
    filter.modelType === 'all' &&
    filter.mode === 'all' &&
    filter.difficulty === 'all';
  const candidates = shortlist
    ? filter.sort === 'recommended'
      ? recommended
      : filterStudioTemplates(
          recommended,
          form,
          { ...effectiveFilter, category: 'experimental' },
          (template) => runtimeEstimateForTemplate(template)?.observedSeconds ?? null,
        )
    : filteredTemplates;
  const matchesReadiness = (item: StudioTemplate) =>
    !readyOnly ||
    (readinessForTemplate(item).status === 'ready' &&
      !modelUsageTerms.needsReview(acknowledgementRequiredForTemplate(item)));
  const filteredCandidates = readyOnly ? candidates.filter(matchesReadiness) : candidates;
  const featured =
    filter.sort === 'recommended' && !filter.query.trim()
      ? featuredCategoryTemplate(
          filteredCandidates,
          filter.category,
          manifest ? (item) => Boolean(findManifestEntry(item, manifest)) : undefined,
        )
      : undefined;
  const templates = featured
    ? [featured, ...filteredCandidates.filter((item) => item !== featured)]
    : filteredCandidates;
  const optionsFor = (changes: Partial<TemplateBrowserFilter>) =>
    filterStudioTemplates(categorySource, form, { ...effectiveFilter, ...changes }).filter(matchesReadiness);
  const expertFor = (changes: Partial<TemplateBrowserFilter>) =>
    expert.filter(
      (item) =>
        expertMatches(item, { ...effectiveFilter, ...changes }) &&
        (!readyOnly || privateStatus(item) === 'Ready in Custom'),
    );
  const privateStatus = (item: ExpertTemplate) =>
    expertReadiness(
      item,
      modelUsageTerms.needsReview(acknowledgementRequiredForRepository(item.repo, item.revision)),
      hfCache,
      localModels,
      modelCacheDiagnostics,
    );
  const expertCards = shortlist ? [] : expertFor({});
  const modelOptions = templateModelOptions(optionsFor({ modelType: 'all' }));
  for (const item of expertFor({ modelType: 'all' })) {
    const value = `label:${item.label}` as const;
    if (!modelOptions.some((m) => m.value === value)) modelOptions.push({ value, label: item.label });
  }
  const modeOptions = Array.from(
    new Set([...optionsFor({ mode: 'all' }), ...expertFor({ mode: 'all' })].map((item) => item.mode)),
  ).sort((a, b) => STUDIO_MODE_LABELS[a].localeCompare(STUDIO_MODE_LABELS[b]));
  const selectedTemplate = useMemo(
    () => BROWSER_CATALOG_TEMPLATES.find((template) => template.id === selectedTemplateId) ?? null,
    [selectedTemplateId],
  );
  const categoryCounts = useMemo(
    () =>
      new Map(
        TEMPLATE_BROWSER_CATEGORIES.map((category) => {
          if (category.id === 'recommended') {
            return [category.id, recommended.length];
          }
          const additional = expert.filter((item) =>
            expertMatches(item, {
              category: category.id,
              query: '',
              modelType: 'all',
              mode: 'all',
              difficulty: 'all',
              sort: 'recommended',
            }),
          ).length;
          if (category.id === 'experimental') {
            return [category.id, experimentalTemplateCount + additional];
          }
          return [
            category.id,
            additional +
              filterStudioTemplates(STUDIO_TEMPLATES, form, {
                ...effectiveFilter,
                category: category.id,
                query: '',
                modelType: 'all',
                mode: 'all',
                difficulty: 'all',
              }).length,
          ];
        }),
      ),
    [effectiveFilter, experimentalTemplateCount, expert, form, recommended.length],
  );
  const visibleCategories = useMemo(
    () =>
      TEMPLATE_BROWSER_CATEGORIES.filter(
        (category) =>
          category.id === 'recommended' || category.id === 'all' || (categoryCounts.get(category.id) ?? 0) > 0,
      ),
    [categoryCounts],
  );

  useLayoutEffect(() => {
    if (!open) return;
    categoryButtonRefs.current.get(filter.category)?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
  }, [filter.category, open, visibleCategories]);

  useEffect(() => {
    setVisibleTemplateCount(TEMPLATE_BATCH_SIZE);
    if (galleryScrollElement) galleryScrollElement.scrollTop = 0;
  }, [
    filter.category,
    filter.difficulty,
    filter.mode,
    filter.modelType,
    filter.query,
    filter.sort,
    galleryScrollElement,
    readyOnly,
  ]);

  const visibleTemplates = templates.slice(0, visibleTemplateCount);
  const hasMoreTemplates = visibleTemplates.length < templates.length;

  useEffect(() => {
    if (!open || !hasMoreTemplates) return;
    if (!galleryScrollElement || !loadMoreSentinelElement || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        setVisibleTemplateCount((current) => Math.min(current + TEMPLATE_BATCH_SIZE, templates.length));
      },
      {
        root: galleryScrollElement,
        rootMargin: '320px 0px',
        threshold: 0.01,
      },
    );
    observer.observe(loadMoreSentinelElement);
    return () => observer.disconnect();
  }, [
    galleryScrollElement,
    hasMoreTemplates,
    loadMoreSentinelElement,
    open,
    templates.length,
    visibleTemplates.length,
  ]);

  const createFromTemplate = async (template: StudioTemplate) => {
    setIsApplying(true);
    try {
      const result = await createWorkflowFromTemplate(template);
      setOpen(false);
      if (result.graphError) {
        enqueueSnackbar(`${template.label} opened, but graph creation needs attention: ${result.graphError}`, {
          variant: 'warning',
          autoHideDuration: 7000,
        });
        return;
      }
      if (result.warnings.length > 0) {
        enqueueSnackbar(`${templateDisplayName(template)}: ${result.warnings.join(' ')}`, {
          variant: 'warning',
          autoHideDuration: 12000,
        });
        return;
      }
      enqueueSnackbar(`${templateDisplayName(template)} template created`, {
        variant: 'success',
        autoHideDuration: 2600,
      });
    } catch (error) {
      if (isWorkflowOperationCancelled(error)) return;
      enqueueSnackbar(String(error), { variant: 'error', autoHideDuration: 7000 });
    } finally {
      setIsApplying(false);
    }
  };

  const templateNeedsTermsReview = (template: StudioTemplate) =>
    modelUsageTerms.needsReview(acknowledgementRequiredForTemplate(template));

  const requestCreateFromTemplate = (template: StudioTemplate) => {
    if (isPlanningOnlyTemplate(template)) return;
    modelUsageTerms.request('create', acknowledgementRequiredForTemplate(template), () => createFromTemplate(template));
  };

  const pendingTermsPolicies = modelUsageTerms.pending?.policies ?? [];
  const openExpert = async (item: ExpertTemplate) => {
    setIsApplying(true);
    try {
      if (await openExpertTemplate(item, expertUrl, runtimeStatus?.runtimeEnvironment?.defaultDevice)) {
        setOpen(false);
        setRightPanelOpen(true);
        setRightPanelTab('studio');
      }
    } catch (error) {
      enqueueSnackbar(String(error), { variant: 'error' });
    } finally {
      setIsApplying(false);
    }
  };

  const installRepo = async (repoId: string, repair = false, selection?: { revision?: string; files?: string[] }) => {
    setInstallingRepo(repoId);
    try {
      await installHfModel(repoId, sid, { repair, ...selection });
      setAutoResourcePlans(await loadTemplateAutoPlans(true));
    } catch (error) {
      console.error(error);
    } finally {
      setInstallingRepo(null);
    }
  };

  const requestInstallRepo = (
    template: StudioTemplate,
    repoId: string,
    repair = false,
    selection?: { revision?: string; files?: string[] },
  ) => {
    modelUsageTerms.request('install', acknowledgementRequiredForTemplate(template), () =>
      installRepo(repoId, repair, selection),
    );
  };

  const openSetup = () => {
    setRightPanelOpen(true);
    setRightPanelTab('setup');
    setOpen(false);
  };

  const openModels = () => {
    setModelManagerOpener({ nodeId: null, fieldKey: null });
  };

  const openTemplateModel = (template: StudioTemplate, readiness: TemplateReadinessResult) => {
    const repo = readiness.modelInstallTargets[0]?.repoId ?? readiness.missingModelRepos[0];
    setModelManagerOpener({
      nodeId: null,
      fieldKey: null,
      focus: {
        modelType: template.modelType,
        repo,
        label: templateModelDisplayName(template),
        source: 'template',
      },
    });
    setOpen(false);
  };

  const openAssets = () => {
    setGalleryLibraryOpen(true);
  };

  const selectLowVramTemplate = () => {
    const fallback = STUDIO_TEMPLATES.find((template) => template.id === 'low_vram');
    if (!fallback) return;
    setFilter((current) => ({ ...current, category: 'performance', query: '' }));
    setSelectedTemplateId(fallback.id);
  };

  return (
    <>
      <ModiffDialog
        open={open}
        onClose={() => setOpen(false)}
        testId={entry ? 'task-launcher' : 'template-browser-dialog'}
        title={
          <span className="inline-flex items-center gap-2">
            <WandSparkles size={18} className="text-hf-yellow" />
            {selectedTemplate ? 'Template details' : 'Templates'}
          </span>
        }
        panelClassName="!h-[92dvh] !w-[96vw] !max-h-[92dvh] !max-w-[96vw] sm:!w-[94vw] sm:!max-w-[94vw]"
        bodyClassName="flex min-h-0 flex-1 flex-col !max-h-none overflow-hidden !p-0"
      >
        {entry ? (
          <div className="shrink-0 border-b border-modiff-border p-3">
            <WorkflowEntryActions />
          </div>
        ) : null}
        <div
          className={cx(
            'grid min-h-0 flex-1',
            !selectedTemplate && 'grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[190px_minmax(0,1fr)] lg:grid-rows-1',
          )}
        >
          <aside
            hidden={!!selectedTemplate}
            className="min-h-0 overflow-x-auto border-b border-modiff-border bg-modiff-bg p-2 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-3"
          >
            <div className="flex min-w-max gap-1 lg:grid lg:min-w-0" role="group" aria-label="Template categories">
              {visibleCategories.map((category) => {
                const selected =
                  (filter.category === 'recommended' && !shortlist ? 'all' : filter.category) === category.id;
                return (
                  <ModiffButton
                    key={category.id}
                    ref={(element) => {
                      if (element) categoryButtonRefs.current.set(category.id, element);
                      else categoryButtonRefs.current.delete(category.id);
                    }}
                    tone={selected ? 'primary' : 'ghost'}
                    size="prominent"
                    align="left"
                    aria-pressed={selected}
                    data-testid={`template-browser-category-${category.id}`}
                    onClick={() => {
                      setFilter((current) => {
                        const next = { ...current, category: category.id };
                        const pool = templatesForCategory(category.id);
                        const choices = filterStudioTemplates(pool, form, {
                          ...next,
                          includeBlocked: true,
                          query: '',
                          modelType: 'all',
                          mode: 'all',
                          difficulty: 'all',
                        });
                        if (
                          next.modelType !== 'all' &&
                          !templateModelOptions(choices).some((option) => option.value === next.modelType) &&
                          !expertFor({ category: category.id, query: '', mode: 'all', difficulty: 'all' }).length
                        )
                          next.modelType = 'all';
                        if (
                          next.mode &&
                          next.mode !== 'all' &&
                          !choices.some((item) => item.mode === next.mode) &&
                          !expertFor({ category: category.id, query: '', modelType: 'all', difficulty: 'all' }).length
                        )
                          next.mode = 'all';
                        if (next.difficulty !== 'all' && !choices.some((item) => item.difficulty === next.difficulty))
                          next.difficulty = 'all';
                        return next;
                      });
                      setSelectedTemplateId(null);
                    }}
                    className="shrink-0 !justify-between px-3 lg:w-full"
                  >
                    <span className="truncate">{category.label}</span>
                    <span
                      className={cx(
                        'min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs',
                        selected
                          ? 'bg-modiff-selected-surface text-hf-yellow'
                          : 'bg-modiff-panel text-modiff-subtle-text',
                      )}
                    >
                      {categoryCounts.get(category.id) ?? 0}
                    </span>
                  </ModiffButton>
                );
              })}
            </div>
          </aside>

          <section
            className={cx(
              '@container grid min-h-0 min-w-0 bg-modiff-surface',
              !selectedTemplate && 'grid-rows-[auto_minmax(0,1fr)]',
            )}
          >
            <div
              hidden={!!selectedTemplate}
              className="border-b border-modiff-border bg-modiff-panel p-3"
              data-testid="template-browser-header"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h1 className="hidden text-xl font-bold tracking-tight text-modiff-text sm:block">
                  {filter.category === 'recommended'
                    ? shortlist
                      ? 'Recommended templates'
                      : 'Matching templates'
                    : categoryLabel(filter.category)}
                </h1>
                {filter.category === 'experimental' && (
                  <p className="basis-full text-sm text-modiff-subtle-text sm:order-last">
                    Advanced recipes use custom model settings. Planning-only recipes can be inspected while
                    implementation is pending.
                  </p>
                )}
                <ModiffCheckbox
                  label="Ready on this machine"
                  checked={readyOnly}
                  onCheckedChange={(enabled) => {
                    setReadyOnly(enabled);
                    setSelectedTemplateId(null);
                  }}
                />
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <ModiffSearchInput
                  data-testid="template-browser-search"
                  value={filter.query}
                  onChange={(event) => browseWith({ query: event.target.value })}
                  onClear={filter.query ? () => browseWith({ query: '' }) : undefined}
                  placeholder="Search templates, models, prompts, or techniques"
                  aria-label="Search templates"
                  controlSize="prominent"
                  className="min-w-52 flex-1"
                />

                <ModiffButton
                  className="sm:hidden"
                  aria-expanded={filtersExpanded}
                  aria-controls={filtersId}
                  onClick={() => setFiltersExpanded((value) => !value)}
                >
                  Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
                </ModiffButton>
                <div
                  id={filtersId}
                  className={cx('flex-wrap items-end gap-2 sm:contents', filtersExpanded ? 'flex' : 'hidden')}
                >
                  <TemplateFilterSelect
                    label="Model"
                    value={filter.modelType}
                    onValueChange={(value) => browseWith({ modelType: value as TemplateBrowserFilter['modelType'] })}
                    options={[
                      { value: 'all', label: 'All models' },
                      ...(filter.modelType.startsWith('label:') &&
                      !modelOptions.some((option) => option.value === filter.modelType)
                        ? [{ value: filter.modelType, label: filter.modelType.slice(6), disabled: true }]
                        : []),
                      ...modelOptions,
                    ]}
                  />
                  <TemplateFilterSelect
                    label="Operation"
                    value={filter.mode ?? 'all'}
                    onValueChange={(value) => browseWith({ mode: value as StudioMode | 'all' })}
                    options={[
                      { value: 'all', label: 'All operations' },
                      ...(filter.mode && filter.mode !== 'all' && !modeOptions.includes(filter.mode)
                        ? [{ value: filter.mode, label: STUDIO_MODE_LABELS[filter.mode], disabled: true }]
                        : []),
                      ...modeOptions.map((mode) => ({ value: mode, label: STUDIO_MODE_LABELS[mode] })),
                    ]}
                  />
                  <TemplateFilterSelect
                    label="Level"
                    value={filter.difficulty}
                    onValueChange={(value) => browseWith({ difficulty: value as TemplateBrowserFilter['difficulty'] })}
                    options={difficultyOptions.map((difficulty) => ({
                      value: difficulty,
                      label: formatDifficulty(difficulty),
                    }))}
                  />
                  <TemplateFilterSelect
                    label="Sort"
                    value={filter.sort}
                    onValueChange={(value) => browseWith({ sort: value as TemplateBrowserFilter['sort'] })}
                    options={sortOptions}
                  />
                </div>
              </div>
            </div>

            <div className="grid h-full min-h-0 min-w-0">
              <div
                ref={setGalleryScrollElement}
                className={cx('@container min-h-0 overflow-y-auto p-3', selectedTemplate && 'hidden')}
                data-testid="template-browser-gallery-scroll"
              >
                <div className="grid items-stretch gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))]">
                  {expertCards.map((item) => {
                    const policies = acknowledgementRequiredForRepository(item.repo, item.revision);
                    return (
                      <article
                        key={item.id}
                        data-testid={`expert-template-${item.id}`}
                        className="flex min-w-0 flex-col overflow-hidden rounded-modiff-compact border border-modiff-border bg-modiff-bg"
                      >
                        <div className="grid aspect-video place-items-center bg-modiff-panel text-modiff-subtle-text">
                          {item.preview ? (
                            <img
                              src={`${config.serverAddress}/file?file=${encodeURIComponent(item.preview)}`}
                              alt={item.title}
                              className="aspect-video w-full object-contain"
                              loading="lazy"
                            />
                          ) : (
                            <div className="flex items-center gap-2 text-sm">
                              <Image size={20} />
                              Private preview
                            </div>
                          )}
                        </div>
                        <div className="flex flex-1 flex-col gap-2 p-4 text-sm">
                          <h2 className="font-bold text-modiff-text">{item.title}</h2>
                          <p className="text-modiff-subtle-text">
                            {item.label} · {STUDIO_MODE_LABELS[item.mode]}
                          </p>
                          <p className="text-modiff-text">{item.description}</p>
                          <p className="mb-2 text-xs text-modiff-subtle-text">
                            Private · {privateStatus(item)} · Auto unavailable
                            {item.mode === 'edit_image' && item.source && ' · Source included'}
                          </p>
                          <ModiffButton
                            className="mt-auto w-full"
                            disabled={isApplying}
                            aria-label={`${modelUsageTerms.needsReview(policies) ? 'Review terms for' : 'Open'} ${item.title}`}
                            onClick={() => modelUsageTerms.request('create', policies, () => openExpert(item))}
                          >
                            <FolderOpen size={16} />
                            {modelUsageTerms.needsReview(policies) ? 'Review terms' : 'Open workflow'}
                          </ModiffButton>
                        </div>
                      </article>
                    );
                  })}
                  {visibleTemplates.map((template) => (
                    <TemplateBrowserCard
                      key={template.id}
                      active={activeTemplateId === template.id}
                      disabled={isApplying}
                      featured={template === featured}
                      manualPreview={templates.length > 1 && template !== featured}
                      manifest={manifest}
                      previewStatus={previewStatus}
                      readiness={readinessForTemplate(template)}
                      selected={selectedTemplateId === template.id}
                      template={template}
                      runtimeEstimate={runtimeEstimateForTemplate(template)}
                      requiresTermsReview={templateNeedsTermsReview(template)}
                      onCreate={() => {
                        requestCreateFromTemplate(template);
                      }}
                      onView={(trigger) => {
                        detailTrigger.current = trigger;
                        setSelectedTemplateId(template.id);
                      }}
                      onReadinessAction={(readiness) => {
                        if (readiness.status === 'needs_model') {
                          openTemplateModel(template, readiness);
                        } else if (readiness.status === 'needs_input') {
                          openAssets();
                          setOpen(false);
                        } else if (readiness.status === 'needs_backend') {
                          openSetup();
                        } else if (readiness.status === 'needs_setup') {
                          openSetup();
                        }
                      }}
                    />
                  ))}
                  {templates.length === 0 && !expertCards.length && (
                    <div className="col-span-full rounded-modiff-compact border border-modiff-border bg-modiff-bg p-4 text-sm text-modiff-subtle-text">
                      {readyOnly
                        ? 'No matching templates are ready on this machine.'
                        : 'No templates match the current filters.'}
                      {!readyOnly && (activeFilterCount > 0 || filter.query.trim()) && (
                        <ModiffButton
                          size="dense"
                          className="ml-2"
                          onClick={() =>
                            setFilter((current) => ({
                              ...current,
                              modelType: 'all',
                              mode: 'all',
                              difficulty: 'all',
                              query: '',
                            }))
                          }
                        >
                          Clear filters
                        </ModiffButton>
                      )}
                      {readyOnly && (
                        <ModiffButton size="dense" className="ml-2" onClick={() => setReadyOnly(false)}>
                          Show all readiness states
                        </ModiffButton>
                      )}
                    </div>
                  )}
                </div>
                {hasMoreTemplates ? (
                  <div
                    ref={setLoadMoreSentinelElement}
                    aria-hidden="true"
                    className="h-px w-full"
                    data-testid="template-browser-load-sentinel"
                  />
                ) : null}
                <span className="sr-only" role="status" aria-live="polite">
                  {visibleTemplates.length + expertCards.length} of {templates.length + expertCards.length} templates
                  loaded
                </span>
              </div>

              {selectedTemplate ? (
                <TemplateRecipeDetail
                  disabled={isApplying}
                  installingRepo={installingRepo}
                  manifest={manifest}
                  previewStatus={previewStatus}
                  readiness={readinessForTemplate(selectedTemplate)}
                  runtimeEstimate={runtimeEstimateForTemplate(selectedTemplate)}
                  requiresTermsReview={templateNeedsTermsReview(selectedTemplate)}
                  template={selectedTemplate}
                  onOpenGenerator={
                    selectedTemplate.id === HISTORICAL_SUBWAY_GENERATOR.id &&
                    selectedTemplate.workflowBlockSettings?.retainedSoundMix
                      ? () => requestCreateFromTemplate(HISTORICAL_SUBWAY_GENERATOR)
                      : undefined
                  }
                  onBack={() => {
                    restoreCardFocus.current = true;
                    setSelectedTemplateId(null);
                  }}
                  onCreate={() => {
                    requestCreateFromTemplate(selectedTemplate);
                  }}
                  onInstallRepo={(repoId, repair, selection) => {
                    requestInstallRepo(selectedTemplate, repoId, repair, selection);
                  }}
                  onOpenAssets={openAssets}
                  onOpenModels={openModels}
                  onOpenSetup={openSetup}
                  onUseLowVram={selectLowVramTemplate}
                />
              ) : null}
            </div>
          </section>
        </div>
      </ModiffDialog>
      <TemplateUsageTermsDialog
        open={Boolean(modelUsageTerms.pending)}
        policies={pendingTermsPolicies}
        action={modelUsageTerms.pending?.action ?? 'create'}
        onCancel={modelUsageTerms.cancel}
        onConfirm={modelUsageTerms.confirm}
      />
    </>
  );
}

function TemplateFilterSelect({
  label,
  onValueChange,
  options,
  value,
}: {
  label: string;
  onValueChange: (value: string) => void;
  options: readonly ModiffSelectOption[];
  value: string;
}) {
  const id = useId();
  return (
    <ModiffFieldShell className={cx(label === 'Sort' ? 'w-36' : 'w-32', 'shrink-0')} htmlFor={id} label={label}>
      <ModiffSelect
        id={id}
        data-testid={`template-browser-${label.toLowerCase()}-filter`}
        size="normal"
        value={value}
        onValueChange={onValueChange}
        options={options}
        optionsClassName="!min-w-48"
      />
    </ModiffFieldShell>
  );
}

function TemplateBrowserCard({
  active,
  disabled,
  featured,
  manualPreview,
  manifest,
  previewStatus,
  onCreate,
  onReadinessAction,
  onView,
  readiness,
  runtimeEstimate,
  requiresTermsReview,
  selected,
  template,
}: {
  active: boolean;
  disabled: boolean;
  featured: boolean;
  manualPreview: boolean;
  manifest: TemplateGalleryManifest | null;
  previewStatus: RecipePreviewStatus;
  onCreate: () => void;
  onReadinessAction: (readiness: TemplateReadinessResult) => void;
  onView: (trigger: HTMLButtonElement) => void;
  readiness: TemplateReadinessResult;
  runtimeEstimate: LocalRuntimeEstimate | null;
  requiresTermsReview: boolean;
  selected: boolean;
  template: StudioTemplate;
}) {
  const {
    beforePath,
    mediaPath: cardMediaPath,
    thumbnailPath,
  } = {
    ...getTemplateCardMedia(template, manifest, { currentRecipeOnly: true }),
    ...(reviewedTemplateExport(template) ?? editedTemplateExample(template)),
  };
  const detailsButton = useRef<HTMLButtonElement>(null);
  const hasUsageRestrictions = acknowledgementRequiredForTemplate(template).length > 0;

  return (
    <article
      data-testid={`template-browser-card-${template.id}`}
      data-featured={featured || undefined}
      data-active-template={active ? 'true' : 'false'}
      data-inspected={selected ? 'true' : 'false'}
      className={cx(
        'group relative flex h-full min-h-0 flex-col overflow-hidden rounded-modiff-panel border bg-modiff-bg shadow-modiff-node',
        featured &&
          'col-span-full @[816px]:col-span-2 @[816px]:row-span-2 @[1600px]:col-span-3 [@media(max-height:980px)]:@[600px]:!col-span-full [@media(max-height:980px)]:@[600px]:!row-span-1 [@media(max-height:980px)]:@[600px]:!flex-row',
        selected
          ? 'border-hf-yellow ring-1 ring-hf-yellow/40'
          : active
            ? 'border-modiff-blue ring-1 ring-modiff-blue/30'
            : 'border-modiff-border',
      )}
    >
      <div
        className={cx(
          'pointer-events-none relative z-10 overflow-hidden bg-modiff-panel',
          featured &&
            'flex [@media(max-height:980px)]:@[600px]:!min-h-56 [@media(max-height:980px)]:@[600px]:!flex-[1_1_55%] min-h-[clamp(15rem,76cqw,21rem)] flex-1 flex-col justify-center @[816px]:min-h-[clamp(19rem,39dvh,31rem)] [&>.aspect-video]:absolute [&>.aspect-video]:inset-0 [&>.aspect-video]:h-full [&>.aspect-video]:aspect-auto',
        )}
      >
        <ModiffButton
          tone="ghost"
          disabled={disabled}
          aria-hidden="true"
          tabIndex={-1}
          onClick={() => {
            if (detailsButton.current) onView(detailsButton.current);
          }}
          className="pointer-events-auto absolute inset-0 z-0 !h-auto !w-full !rounded-modiff-panel !border-0 !bg-transparent !p-0"
        >
          <span className="sr-only">View template details</span>
        </ModiffButton>
        {cardMediaPath || thumbnailPath ? (
          <TemplateBrowserPreview
            cardPlayback={featured ? 'featured' : manualPreview ? 'manual' : 'visible'}
            afterPath={cardMediaPath}
            beforePath={beforePath}
            mediaKind={template.outputKinds?.[0]}
            slots={templateMediaSlots(template)}
            thumbnailPath={thumbnailPath}
          />
        ) : (
          <RecipePreviewPlaceholder status={previewStatus} template={template} />
        )}
      </div>

      <div
        className={cx(
          'pointer-events-none relative z-10 flex min-h-0 flex-col gap-2 p-3',
          featured ? 'shrink-0 gap-2.5 @md:px-5 [@media(max-height:980px)]:@[600px]:w-[44%]' : 'flex-1',
        )}
      >
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-modiff-subtle-text">
          {featured ? (
            <div
              className="inline-flex items-center gap-1 text-xs font-semibold text-hf-yellow"
              title="Featured template"
            >
              <Sparkles size={13} /> Featured
            </div>
          ) : null}

          {hasUsageRestrictions ? (
            <ModiffTooltip<HTMLSpanElement> content="Usage restrictions — review before use">
              {(tooltipProps) => (
                <span
                  {...tooltipProps}
                  aria-label="Usage restrictions — review before use"
                  className="pointer-events-auto inline-grid size-6 place-items-center text-hf-orange"
                  data-testid={`template-usage-warning-${template.id}`}
                  role="img"
                  tabIndex={0}
                >
                  <AlertTriangle aria-hidden="true" size={14} />
                </span>
              )}
            </ModiffTooltip>
          ) : null}
          <span className="capitalize">{outputKinds(template)}</span>
        </div>
        <div className="min-w-0">
          <div className="mb-1 flex items-start justify-between gap-2">
            <h3 className="min-w-0 flex-1">
              <ModiffButton
                tone="ghost"
                size="compact"
                align="left"
                disabled={disabled}
                data-testid={`template-browser-use-${template.id}`}
                onClick={(event) => onView(event.currentTarget)}
                className={cx(
                  'pointer-events-auto !h-auto min-w-0 max-w-full !justify-start !rounded-none !p-0 text-base !font-bold !leading-6 text-modiff-text hover:bg-transparent',
                  featured && '!text-lg !leading-tight @md:!text-2xl',
                )}
              >
                <span className="line-clamp-2">{templateDisplayName(template)}</span>
              </ModiffButton>
            </h3>
            <TemplateReadinessIcon
              readiness={readiness}
              testId={`template-card-readiness-${template.id}`}
              onAction={() => onReadinessAction(readiness)}
            />
          </div>
          <p className="truncate text-sm font-semibold text-modiff-subtle-text">
            {templateModelDisplayName(template)} · {STUDIO_MODE_LABELS[template.mode]}
          </p>
        </div>

        <p className={cx('text-sm leading-5 text-modiff-subtle-text', featured ? 'line-clamp-2' : 'line-clamp-1')}>
          {featured && template.mode === 'text_to_image' && template.prompt
            ? template.prompt
            : (template.recipeSummary ?? template.description)}
        </p>

        <div className="mt-auto grid min-w-0 gap-2 border-t border-modiff-border pt-2">
          {runtimeEstimate ? (
            <div
              className="inline-flex min-w-0 items-center gap-2 text-xs text-modiff-subtle-text"
              data-testid={`template-runtime-${template.id}`}
              title={runtimeEstimate.title}
            >
              <Clock3 size={13} className="shrink-0 text-hf-yellow" />
              <span className="truncate">{runtimeEstimate.label}</span>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <ModiffButton
              tone="secondary"
              disabled={disabled}
              ref={detailsButton}
              aria-label={`View details for ${templateDisplayName(template)}`}
              aria-current={active ? 'true' : undefined}
              aria-pressed={selected}
              className="pointer-events-auto"
              onClick={(event) => onView(event.currentTarget)}
            >
              Details
            </ModiffButton>
            <ModiffButton
              tone={readiness.status === 'ready' ? 'primary' : 'secondary'}
              className="pointer-events-auto min-w-0 flex-1"
              icon={<FolderOpen size={14} />}
              disabled={disabled || isPlanningOnlyTemplate(template)}
              data-testid={`template-browser-create-card-${template.id}`}
              onClick={(event) => {
                event.stopPropagation();
                onCreate();
              }}
            >
              {isPlanningOnlyTemplate(template)
                ? 'Planning only'
                : requiresTermsReview
                  ? 'Review terms'
                  : 'Open workflow'}
            </ModiffButton>
          </div>
        </div>
      </div>
    </article>
  );
}

function TemplateRecipeDetail({
  disabled,
  installingRepo,
  manifest,
  previewStatus,
  onOpenGenerator,
  onBack,
  onCreate,
  onInstallRepo,
  onOpenAssets,
  onOpenModels,
  onOpenSetup,
  onUseLowVram,
  readiness,
  runtimeEstimate,
  requiresTermsReview,
  template,
}: {
  disabled: boolean;
  installingRepo: string | null;
  manifest: TemplateGalleryManifest | null;
  previewStatus: RecipePreviewStatus;
  onOpenGenerator?: () => void;
  onBack: () => void;
  onCreate: () => void;
  onInstallRepo: (repoId: string, repair?: boolean, selection?: { revision?: string; files?: string[] }) => void;
  onOpenAssets: () => void;
  onOpenModels: () => void;
  onOpenSetup: () => void;
  onUseLowVram: () => void;
  readiness: TemplateReadinessResult;
  runtimeEstimate: LocalRuntimeEstimate | null;
  requiresTermsReview: boolean;
  template: StudioTemplate;
}) {
  const backButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    backButton.current?.focus({ preventScroll: true });
  }, [template.id]);
  const currentEntry = findManifestEntry(template, manifest, { requireCardPreview: false });
  const showcase = getTemplateShowcase(template.id);
  const replay = reviewedTemplateExport(template);
  const edited = replay ?? editedTemplateExample(template);
  const previousEntry = currentEntry
    ? undefined
    : findHistoricalTemplateManifestEntry(template, manifest, { requireCardPreview: false });
  const sourceEntry = currentEntry ?? templatePublishedSourceEntry(template, manifest);
  const bundledSourcePreview = template.inputBindings
    ?.filter((binding) => binding.origin === 'template')
    .flatMap((binding) => binding.defaultAssets)
    .find((asset) => asset.previewPath)?.previewPath;
  const thumbnailPath =
    edited?.thumbnailPath ??
    templateManifestPath(
      isRetainedVideoPreview(template, currentEntry)
        ? currentEntry?.posterPath
        : (currentEntry?.thumbnailPath ?? currentEntry?.posterPath),
    );
  const beforePath = templateManifestPath(sourceEntry?.beforePath ?? bundledSourcePreview);
  const afterPath = edited?.mediaPath ?? templateManifestPath(currentEntry?.afterPath ?? currentEntry?.outputPath);
  const inputPresentation = templateInputPresentation(template);
  const createLabel = isPlanningOnlyTemplate(template)
    ? 'Planning only'
    : requiresTermsReview
      ? 'Review terms'
      : 'Open workflow';
  const hasInputAction = readiness.issues.some((issue) => issue.action === 'open_assets');
  const hasBackendAction = readiness.issues.some((issue) => issue.action === 'open_setup');
  const hasLowVramAction = readiness.issues.some((issue) => issue.action === 'apply_low_vram');

  return (
    <aside
      className="min-h-0 overflow-y-auto bg-modiff-bg p-3 sm:p-5 @[820px]:grid @[820px]:grid-cols-[minmax(0,1fr)_minmax(320px,34%)] @[820px]:grid-rows-[auto_minmax(0,1fr)] @[820px]:gap-x-5"
      data-testid={`template-detail-${template.id}`}
    >
      <div className="mb-3 flex items-center justify-between gap-2 @[820px]:col-span-2">
        <ModiffButton
          ref={backButton}
          tone="ghost"
          size="dense"
          icon={<ArrowLeft size={15} />}
          title="Back to templates"
          onClick={onBack}
        >
          Back to templates
        </ModiffButton>
      </div>
      <div className="mb-4 grid min-h-0 min-w-0 content-center overflow-auto rounded-lg bg-modiff-panel p-2 @[820px]:mb-0 @[820px]:h-full @[820px]:p-3">
        {' '}
        {afterPath || thumbnailPath ? (
          <TemplateBrowserPreview
            afterPath={afterPath}
            beforePath={beforePath}
            detail
            mediaKind={template.outputKinds?.[0]}
            slots={templateMediaSlots(template)}
            thumbnailPath={thumbnailPath}
          />
        ) : (
          <RecipePreviewPlaceholder status={previewStatus} template={template} detail />
        )}
      </div>{' '}
      <div className="grid min-w-0 content-start gap-4 @[820px]:col-start-2 @[820px]:row-start-2 @[820px]:overflow-y-auto @[820px]:pr-2">
        <div>
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-modiff-border bg-modiff-panel px-2.5 py-1 text-xs font-semibold text-hf-yellow">
            <Layers3 size={12} />
            {STUDIO_MODE_LABELS[template.mode]}
          </div>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="break-words text-xl font-bold tracking-tight text-modiff-text">
                {templateDisplayName(template)}
              </h2>
              <p className="mt-1 text-sm font-semibold text-modiff-subtle-text">
                {templateModelDisplayName(template)} · {STUDIO_MODE_LABELS[template.mode]}
              </p>
            </div>
            <TemplateReadinessBadge readiness={readiness} />
          </div>
          <p className="mt-3 text-sm leading-6 text-modiff-subtle-text">
            {template.mode === 'control_image'
              ? template.tags?.includes('canny')
                ? 'Open a photo in Media Input, choose Create an outline, then connect the outline to Control image.'
                : 'Connect the guide this model expects to Control image, then describe the result in the prompt.'
              : template.userGoal}
          </p>
        </div>

        <div className="grid">
          <ModiffButton
            tone="primary"
            className="h-10 w-full"
            icon={
              readiness.status === 'planning' ||
              readiness.status === 'needs_backend' ||
              readiness.status === 'needs_setup' ? (
                <AlertTriangle size={15} />
              ) : (
                <FolderOpen size={15} />
              )
            }
            disabled={disabled || isPlanningOnlyTemplate(template)}
            data-testid={`template-browser-create-${template.id}`}
            onClick={onCreate}
          >
            {createLabel}
          </ModiffButton>
        </div>
        {onOpenGenerator && (
          <ModiffButton disabled={disabled} onClick={onOpenGenerator}>
            Open original Wan and ACE-Step workflow
          </ModiffButton>
        )}
        {edited && (
          <a className="text-xs text-modiff-blue underline" href={edited.recordPath} target="_blank" rel="noreferrer">
            {replay
              ? 'View the reviewed export and known limitations'
              : 'Reviewed soundtrack edit · View the recording and mix settings'}
          </a>
        )}
        {beforePath && !afterPath && (
          <a href={beforePath} className="text-xs text-modiff-blue underline" target="_blank" rel="noreferrer">
            View included source
          </a>
        )}
        {previousEntry && (
          <ModiffDisclosure
            className="rounded-modiff-compact border border-modiff-border p-3"
            data-testid="template-historical-example"
            label="Previous recipe example"
          >
            <a
              className="mt-2 block text-xs text-modiff-blue underline"
              href={templateManifestPath(previousEntry.afterPath ?? previousEntry.outputPath)}
              target="_blank"
              rel="noreferrer"
            >
              Open the reviewed output from the previous recipe
            </a>
          </ModiffDisclosure>
        )}
        {showcase && (
          <ModiffDisclosure
            className="rounded-modiff-compact border border-modiff-border p-3"
            data-testid="template-approved-showcase"
            label={`Model showcase · ${showcase.title}`}
          >
            <p className="my-2 text-xs text-modiff-subtle-text">A separate recipe created this model showcase.</p>
            <img
              className="mb-2 aspect-video w-full object-contain"
              loading="lazy"
              src={showcase.mediaPath}
              alt={showcase.title}
            />
            <a
              className="text-xs text-modiff-blue underline"
              href={showcase.recordPath}
              target="_blank"
              rel="noreferrer"
            >
              View showcase prompt, settings and review
            </a>
          </ModiffDisclosure>
        )}
        <div className="grid grid-cols-2 gap-2 text-xs">
          {runtimeEstimate ? <InfoTile label="Local runtime" value={runtimeEstimate.label} /> : null}
          <InfoTile label="VRAM" value={template.vramEstimate ?? 'TBD'} />
          <InfoTile label="Output" value={outputKinds(template)} />
          <InfoTile label="Level" value={template.difficulty ?? 'starter'} />
        </div>

        <section className="rounded-modiff-compact border border-modiff-border bg-modiff-surface p-3">
          <h3 className="text-sm font-semibold text-modiff-text">What this creates</h3>
          <p className="mt-1 text-xs leading-5 text-modiff-subtle-text">
            {template.recipeSummary ?? template.description}
          </p>
          {template.tags?.includes('technical preview') && template.example?.notes ? (
            <p className="mt-1 text-xs leading-5 text-modiff-subtle-text">{template.example.notes}</p>
          ) : null}
        </section>

        <section className="rounded-modiff-compact border border-modiff-border bg-modiff-surface p-3">
          <h3 className="text-sm font-semibold text-modiff-text">{inputPresentation.title}</h3>
          <div className="mt-2 flex flex-wrap gap-1">
            {inputPresentation.items.map((input) => (
              <span
                key={input.key}
                className="inline-flex items-center gap-1 rounded-modiff-compact border border-modiff-border bg-modiff-bg px-1.5 py-0.5 text-xs font-semibold text-modiff-subtle-text"
              >
                {input.included ? <CheckCircle2 aria-hidden="true" className="text-modiff-green" size={12} /> : null}
                {input.label}
              </span>
            ))}
          </div>
        </section>

        <section className="rounded-modiff-compact border border-modiff-border bg-modiff-surface p-3">
          <h3 className="text-sm font-semibold text-modiff-text">Default prompt</h3>
          <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-modiff-text">{template.prompt}</p>
          {template.negativePrompt ? (
            <>
              <h4 className="mt-3 text-xs font-semibold uppercase text-modiff-subtle-text">Negative prompt</h4>
              <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-modiff-subtle-text">
                {template.negativePrompt}
              </p>
            </>
          ) : null}
        </section>

        <section className="grid gap-2" data-testid={`template-readiness-${template.id}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-modiff-text">Preflight</h3>
            <TemplateReadinessBadge readiness={readiness} />
          </div>
          {readiness.issues.length === 0 ? (
            <IssueCard tone={readiness.tone} title={readiness.label} meta={readiness.summary}>
              Create a graph tab, build the graph, and then run when you are ready.
            </IssueCard>
          ) : (
            readiness.issues.map((issue) => (
              <IssueCard key={issue.id} tone={issue.tone} title={issue.title} meta={issue.detail} />
            ))
          )}
        </section>

        <div className="flex flex-wrap gap-2">
          {readiness.modelInstallTargets.map((target) => (
            <ModiffButton
              key={target.repoId}
              icon={<Boxes size={15} />}
              disabled={installingRepo === target.repoId}
              aria-label={`Install ${target.repoId}`}
              onClick={() =>
                onInstallRepo(target.repoId, target.repair, { revision: target.revision, files: target.files })
              }
            >
              {installingRepo === target.repoId ? 'Installing...' : (target.actionLabel ?? 'Install')}
            </ModiffButton>
          ))}
          {hasInputAction ? (
            <ModiffButton icon={<Image size={15} />} onClick={onOpenAssets}>
              Open assets
            </ModiffButton>
          ) : null}
          {hasBackendAction ? (
            <ModiffButton icon={<Wrench size={15} />} onClick={onOpenSetup}>
              Open setup
            </ModiffButton>
          ) : null}
          {hasLowVramAction ? (
            <ModiffButton icon={<Sparkles size={15} />} onClick={onUseLowVram}>
              Try Low VRAM
            </ModiffButton>
          ) : null}
          <ModiffButton icon={<Settings size={15} />} onClick={onOpenModels}>
            Models
          </ModiffButton>
        </div>
      </div>
    </aside>
  );
}

type RecipePreviewStatus = 'loading' | 'missing' | 'unavailable';
const previewStatusLabel: Record<RecipePreviewStatus, string> = {
  loading: 'Loading preview…',
  missing: 'No public preview',
  unavailable: 'Preview temporarily unavailable',
};

function RecipePreviewPlaceholder({
  status,
  template,
  detail = false,
}: {
  status: RecipePreviewStatus;
  template: StudioTemplate;
  detail?: boolean;
}) {
  const adapter = template.evidencePolicy === 'user_supplied' && template.inputRequirements?.loraAdapter;
  const hint = adapter
    ? 'Choose your own trained LoRA to use this workflow.'
    : status === 'missing'
      ? 'This workflow has no public example for its current settings.'
      : status === 'unavailable'
        ? 'Check the connection and reopen Templates.'
        : null;
  return (
    <div className="grid aspect-video place-content-center justify-items-center gap-2 rounded-modiff-panel border border-modiff-border bg-modiff-panel p-3 text-sm text-modiff-subtle-text">
      <Image aria-hidden="true" size={24} />
      <strong>{adapter ? 'Your LoRA required' : previewStatusLabel[status]}</strong>
      {detail && hint && <span className="text-center text-xs">{hint}</span>}
    </div>
  );
}

function InfoTile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-modiff-compact border border-modiff-border bg-modiff-surface p-2">
      <div className="text-xs font-semibold uppercase text-modiff-subtle-text">{label}</div>
      <div className="mt-1 break-words text-xs font-semibold text-modiff-text">{value}</div>
    </div>
  );
}

type TemplateCardPlayback = 'featured' | 'manual' | 'visible';

function TemplateBrowserPreview({
  afterPath,
  cardPlayback,
  beforePath,
  detail = false,
  mediaKind = 'image',
  slots,
  thumbnailPath,
}: {
  afterPath?: string;
  cardPlayback?: TemplateCardPlayback;
  beforePath?: string;
  detail?: boolean;
  mediaKind?: string;
  slots: TemplateMediaSlot[];
  thumbnailPath?: string;
  variant?: StudioTemplate['thumbnailVariant'];
}) {
  if (mediaKind === 'json' && afterPath) {
    return (
      <div className="grid aspect-video place-content-center justify-items-center gap-2 rounded-modiff-panel border border-modiff-border bg-modiff-panel p-3 text-center text-sm text-modiff-text">
        <LayoutGrid aria-hidden="true" size={24} />
        {detail ? (
          <a className="text-modiff-blue underline" href={afterPath} target="_blank" rel="noreferrer">
            Open structured response
          </a>
        ) : (
          <span>Structured response</span>
        )}
      </div>
    );
  }

  if (mediaKind === 'image' && beforePath && afterPath) {
    return (
      <ComparisonMedia
        key={JSON.stringify([beforePath, afterPath])}
        afterPath={afterPath}
        beforePath={beforePath}
        detail={detail}
      />
    );
  }

  // A poster is honest browsing artwork, not current generation proof. When the
  // locked generation no longer matches the template, keep its reviewed media
  // hidden and show only the published poster instead of empty placeholders.
  if (!afterPath && !beforePath && thumbnailPath) {
    return (
      <MediaSlotView
        cardPlayback={cardPlayback}
        slot={{
          id: 'editorial-poster',
          label: 'Template preview',
          kind: 'poster',
          placeholder: 'template poster pending',
        }}
        path={thumbnailPath}
        detail={detail}
        large
      />
    );
  }

  const hasComparisonSlots = slots.length === 2 && slots.some((slot) => slot.kind === 'compare-before');

  // Card previews should request only the lightweight reviewed derivative.
  // The complete source/output comparison remains available in the detail view.
  if (hasComparisonSlots && mediaKind === 'video' && !detail && afterPath) {
    return (
      <MediaSlotView
        cardPlayback={cardPlayback}
        slot={{
          id: 'published-result',
          label: 'Generated video preview',
          kind: 'video',
          posterPath: thumbnailPath,
          placeholder: 'video preview pending',
        }}
        path={afterPath}
        large
      />
    );
  }

  if (hasComparisonSlots) {
    const comparisonKind = (path: string | undefined, fallback: 'image' | 'video') => {
      if (!path) return fallback;
      const cleanPath = path.split(/[?#]/, 1)[0]?.toLowerCase() ?? '';
      if (/\.(mp4|webm|mov|mkv)$/.test(cleanPath)) return 'video' as const;
      if (/\.(png|jpe?g|webp|gif|avif)$/.test(cleanPath)) return 'image' as const;
      return fallback;
    };
    return (
      <div className="grid aspect-video grid-cols-2 overflow-hidden rounded-modiff-panel border border-modiff-border bg-modiff-border">
        <MediaSlotView
          cardPlayback={cardPlayback}
          slot={mediaKind === 'video' ? { ...slots[0]!, kind: comparisonKind(beforePath, 'image') } : slots[0]!}
          path={beforePath}
          detail={detail}
        />
        <MediaSlotView
          cardPlayback={cardPlayback}
          slot={
            mediaKind === 'video'
              ? {
                  ...slots[1]!,
                  kind: comparisonKind(afterPath ?? thumbnailPath, afterPath ? 'video' : 'image'),
                  posterPath: thumbnailPath,
                }
              : slots[1]!
          }
          path={afterPath ?? thumbnailPath}
          detail={detail}
        />
      </div>
    );
  }

  // A published contact sheet or multi-reference result is already composed
  // for browsing. Show that complete result rather than mixing one real tile
  // with empty input/output placeholders.
  if (slots.length > 1 && (afterPath || thumbnailPath)) {
    const resultKind = mediaKind === 'video' ? 'video' : mediaKind === 'audio' ? 'audio' : 'image';
    return (
      <MediaSlotView
        cardPlayback={cardPlayback}
        slot={{
          id: 'published-result',
          label: 'Generated result',
          kind: resultKind,
          posterPath: thumbnailPath,
          placeholder: `${resultKind} preview pending`,
        }}
        path={resultKind === 'image' ? (thumbnailPath ?? afterPath) : (afterPath ?? thumbnailPath)}
        detail={detail}
        large
      />
    );
  }

  if (slots.length > 1) {
    return (
      <div className="grid aspect-video grid-cols-2 gap-px overflow-hidden rounded-modiff-panel border border-modiff-border bg-modiff-border">
        {slots.slice(0, 4).map((slot, index) => (
          <MediaSlotView
            cardPlayback={cardPlayback}
            key={slot.id}
            slot={slot}
            path={index === 0 ? thumbnailPath : undefined}
            compact
            detail={detail}
          />
        ))}
      </div>
    );
  }

  const primarySlot = slots[0]!;
  const playbackMedia = mediaKind === 'video' || mediaKind === 'audio';
  const resolvedSlot =
    mediaKind === 'video'
      ? { ...primarySlot, kind: 'video' as const, posterPath: thumbnailPath }
      : mediaKind === 'audio'
        ? { ...primarySlot, kind: 'audio' as const }
        : primarySlot;

  return (
    <MediaSlotView
      cardPlayback={cardPlayback}
      slot={resolvedSlot}
      path={playbackMedia ? afterPath : (thumbnailPath ?? afterPath)}
      detail={detail}
      large
    />
  );
}

function ComparisonMedia({
  afterPath,
  beforePath,
  detail,
}: {
  afterPath: string;
  beforePath: string;
  detail: boolean;
}) {
  const [position, setPosition] = useState(50);
  const [dragging, setDragging] = useState(false);
  const comparisonRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  const updateFromClientX = (element: HTMLElement, clientX: number) => {
    const bounds = element.getBoundingClientRect();
    if (bounds.width <= 0) return;
    const nextPosition = ((clientX - bounds.left) / bounds.width) * 100;
    setPosition(Math.max(0, Math.min(100, nextPosition)));
  };

  if (failed)
    return (
      <div
        role="status"
        className="grid aspect-video place-content-center justify-items-center gap-3 px-3 text-center text-sm text-modiff-subtle-text"
      >
        Comparison images unavailable
        <ModiffButton
          onClick={() => {
            setFailed(false);
          }}
        >
          Retry preview
        </ModiffButton>
      </div>
    );
  return (
    <div className="relative aspect-video overflow-hidden rounded-modiff-panel border border-modiff-border bg-modiff-panel">
      <ImageCompareFrame
        ref={comparisonRef}
        aria-label="Before and after comparison"
        testId="template-ab-comparison"
        imageFrom={beforePath}
        imageTo={afterPath}
        sliderPosition={position}
        onSliderPositionChange={setPosition}
        onError={() => setFailed(true)}
        onMouseDown={(event) => {
          setDragging(true);
          updateFromClientX(event.currentTarget, event.clientX);
        }}
        onMouseEnter={(event) => {
          updateFromClientX(event.currentTarget, event.clientX);
        }}
        onMouseMove={(event) => {
          updateFromClientX(event.currentTarget, event.clientX);
        }}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') updateFromClientX(event.currentTarget, event.clientX);
        }}
        onMouseUp={() => setDragging(false)}
        onTouchStart={(event) => {
          setDragging(true);
          updateFromClientX(event.currentTarget, event.touches[0]?.clientX ?? 0);
        }}
        onTouchMove={(event) => {
          if (dragging) updateFromClientX(event.currentTarget, event.touches[0]?.clientX ?? 0);
        }}
        onTouchEnd={() => setDragging(false)}
      />
      {detail ? (
        <span className="pointer-events-none absolute left-1/2 top-10 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-modiff-bg/80 px-2 py-1 text-xs font-semibold text-modiff-text backdrop-blur @sm:top-2">
          Hover or drag to compare
        </span>
      ) : null}
    </div>
  );
}

function MediaSlotView({
  cardPlayback = 'visible',
  compact = false,
  detail = false,
  large = false,
  path,
  slot,
}: {
  cardPlayback?: TemplateCardPlayback;
  compact?: boolean;
  detail?: boolean;
  large?: boolean;
  path?: string;
  slot: TemplateMediaSlot;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const [nearViewport, setNearViewport] = useState(detail);
  const [motionRestricted, setMotionRestricted] = useState(false);
  const [playRequested, setPlayRequested] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const usablePath = path && failedPath !== path ? path : undefined;
  const isVideo = slot.kind === 'video';
  const isAudio = slot.kind === 'audio';
  const isJson = slot.kind === 'json';
  const Icon = isVideo || slot.kind === 'gif' ? Film : isAudio ? Music2 : isJson ? LayoutGrid : Image;
  const manualVideo = motionRestricted || cardPlayback === 'manual';
  const autoplayVideo = !detail && nearViewport && (!manualVideo || playRequested);
  const attachVideo = detail || autoplayVideo;
  const featuredAudio = isAudio && cardPlayback === 'featured';

  useEffect(() => {
    if (detail || (!isVideo && !featuredAudio) || !usablePath) return;
    const element = containerRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setNearViewport(Boolean(entry?.isIntersecting)), {
      rootMargin: '160px 0px',
      threshold: 0.01,
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [detail, featuredAudio, isVideo, usablePath]);

  useEffect(() => {
    if (detail || (!isVideo && !featuredAudio)) return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (
      navigator as Navigator & {
        connection?: {
          saveData?: boolean;
          addEventListener?: (type: 'change', listener: () => void) => void;
          removeEventListener?: (type: 'change', listener: () => void) => void;
        };
      }
    ).connection;
    const updatePreference = () => setMotionRestricted(mediaQuery.matches || connection?.saveData === true);
    updatePreference();
    mediaQuery.addEventListener('change', updatePreference);
    connection?.addEventListener?.('change', updatePreference);
    return () => {
      mediaQuery.removeEventListener('change', updatePreference);
      connection?.removeEventListener?.('change', updatePreference);
    };
  }, [detail, featuredAudio, isVideo]);

  useEffect(() => {
    if (detail || !videoRef.current) return;
    if (!attachVideo || !autoplayVideo) {
      videoRef.current.pause();
      return;
    }
    void videoRef.current.play().catch(() => undefined);
  }, [attachVideo, autoplayVideo, detail]);

  useEffect(() => {
    setFailedPath(null);
    setPlayRequested(false);
    setVideoReady(false);
  }, [path]);

  return (
    <div
      ref={containerRef}
      className={cx(
        'relative grid place-items-center overflow-hidden bg-gradient-to-br from-modiff-panel via-modiff-bg to-modiff-surface',
        large && 'rounded-modiff-panel border border-modiff-border',
        large && 'aspect-video',
      )}
    >
      {usablePath && isVideo ? (
        <>
          {slot.posterPath ? (
            <img
              src={slot.posterPath}
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : null}
          <video
            ref={videoRef}
            src={attachVideo ? usablePath : undefined}
            poster={slot.posterPath}
            muted={!detail}
            loop={!detail}
            controls={detail || cardPlayback === 'featured'}
            autoPlay={autoplayVideo}
            playsInline
            preload={detail || attachVideo ? 'metadata' : 'none'}
            aria-label={slot.label}
            data-testid={detail ? 'template-detail-video' : 'template-card-video'}
            data-preview-attached={attachVideo ? 'true' : 'false'}
            className={cx(
              'relative h-full w-full object-cover transition-opacity duration-150',
              cardPlayback === 'featured' && 'pointer-events-auto',
              videoReady || !slot.posterPath ? 'opacity-100' : 'opacity-0',
            )}
            onError={() => setFailedPath(usablePath)}
            onLoadedData={() => setVideoReady(true)}
            onPlaying={() => setVideoReady(true)}
            onCanPlay={() => {
              if (autoplayVideo) void videoRef.current?.play().catch(() => undefined);
            }}
          />
        </>
      ) : isVideo && slot.posterPath ? (
        <img
          src={slot.posterPath}
          alt={slot.label}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : isAudio ? (
        <div className="grid h-full w-full content-center gap-4 bg-gradient-to-br from-hf-yellow/15 via-modiff-panel to-modiff-bg p-4">
          <div className="flex items-center gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-full bg-hf-yellow text-modiff-on-accent">
              <Music2 size={18} />
            </div>
            <div className="flex h-16 flex-1 items-center justify-center gap-1 overflow-hidden">
              {AUDIO_WAVEFORM_BAR_CLASSES.map((heightClass, index) => (
                <span key={`${heightClass}-${index}`} className={cx('w-1 rounded-full bg-hf-yellow/80', heightClass)} />
              ))}
            </div>
          </div>
          {usablePath ? (
            <audio
              src={usablePath}
              controls
              preload={detail || (featuredAudio && nearViewport && !motionRestricted) ? 'metadata' : 'none'}
              className="pointer-events-auto h-9 w-full"
              aria-label={slot.label}
              onError={() => setFailedPath(usablePath)}
            />
          ) : (
            <p className="text-center text-xs font-semibold text-modiff-subtle-text">
              {path ? 'Preview unavailable' : 'No preview yet'}
            </p>
          )}
        </div>
      ) : usablePath && !isJson ? (
        large ? (
          detail || cardPlayback === 'featured' ? (
            <>
              <img
                src={usablePath}
                alt=""
                aria-hidden="true"
                loading="eager"
                decoding="async"
                className="absolute inset-0 h-full w-full scale-110 object-cover opacity-30 blur-xl"
                onError={() => setFailedPath(usablePath)}
              />
              <img
                src={usablePath}
                alt={slot.label}
                loading="eager"
                decoding="async"
                className="absolute inset-0 h-full w-full object-contain p-1.5"
                onError={() => setFailedPath(usablePath)}
              />
            </>
          ) : (
            <img
              src={usablePath}
              alt={slot.label}
              loading="eager"
              decoding="async"
              className="absolute inset-0 h-full w-full object-contain"
              onError={() => setFailedPath(usablePath)}
            />
          )
        ) : (
          <img
            src={usablePath}
            alt={slot.label}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            onError={() => setFailedPath(usablePath)}
          />
        )
      ) : (
        <div className="grid h-full min-h-28 w-full place-items-center p-3 text-center">
          <div>
            <div className="mx-auto mb-2 grid size-9 place-items-center rounded-full border border-modiff-border bg-modiff-bg/70 text-modiff-subtle-text">
              <Icon size={compact ? 16 : 19} />
            </div>
            <p className="text-xs font-semibold text-modiff-subtle-text">
              {path ? 'Preview unavailable' : 'No preview yet'}
            </p>
            {!compact ? (
              <p className="mt-1 text-xs text-modiff-subtle-text">
                {path && failedPath === path ? 'The published media could not be decoded' : slot.placeholder}
              </p>
            ) : null}
          </div>
        </div>
      )}
      {!isAudio && detail ? (
        <span className="absolute left-2 top-2 rounded-full border border-modiff-overlay-text/10 bg-modiff-bg/75 px-2 py-1 text-xs font-semibold text-modiff-overlay-text backdrop-blur">
          {slot.label}
        </span>
      ) : null}
      {isVideo && usablePath && !detail && manualVideo && !playRequested ? (
        <ModiffIconButton
          label="Play video preview"
          onClick={(event) => {
            event.stopPropagation();
            setPlayRequested(true);
          }}
          className="pointer-events-auto absolute inset-0 m-auto !size-10 rounded-full border border-modiff-overlay-text/20 bg-modiff-bg/80 text-modiff-overlay-text shadow-modiff-node backdrop-blur hover:border-hf-yellow hover:text-hf-yellow"
        >
          <Play size={17} fill="currentColor" />
        </ModiffIconButton>
      ) : null}
    </div>
  );
}

function TemplateReadinessIcon({
  onAction,
  readiness,
  testId,
}: {
  onAction: () => void;
  readiness: TemplateReadinessResult;
  testId?: string;
}) {
  const actionable = ['needs_input', 'needs_model', 'needs_backend', 'needs_setup'].includes(readiness.status);
  const icon =
    readiness.status === 'ready' ? (
      <CheckCircle2 size={18} />
    ) : readiness.status === 'needs_backend' ? (
      <XCircle size={18} />
    ) : readiness.status === 'preparing' || readiness.status === 'planning' ? (
      <Info size={18} />
    ) : (
      <AlertTriangle size={18} />
    );
  const className = cx(
    'pointer-events-auto relative grid size-8 shrink-0 place-items-center rounded-full border bg-modiff-panel/90 transition',
    readiness.tone === 'success' && 'border-modiff-green/70 text-modiff-green',
    readiness.tone === 'warning' && 'border-hf-orange/70 text-hf-orange',
    readiness.tone === 'error' && 'border-modiff-red/70 text-modiff-red',
    readiness.tone === 'info' && 'border-modiff-blue/70 text-modiff-blue',
    readiness.tone === 'default' && 'border-modiff-border text-modiff-subtle-text',
    actionable && 'hover:scale-105 hover:bg-modiff-surface-hover',
  );
  const title = `${readiness.label}: ${readiness.summary}`;

  return actionable ? (
    <ModiffButton
      size="dense"
      icon={icon}
      title={title}
      aria-label={title}
      className="pointer-events-auto shrink-0"
      data-testid={testId}
      onClick={onAction}
    >
      {readiness.status === 'needs_input' ? 'Add input' : 'Set up to run'}
    </ModiffButton>
  ) : (
    <ModiffTooltip<HTMLSpanElement> content={title}>
      {(tooltipProps) => (
        <span {...tooltipProps} className={className} data-testid={testId} aria-label={title} role="img" tabIndex={0}>
          {icon}
        </span>
      )}
    </ModiffTooltip>
  );
}

function TemplateReadinessBadge({ readiness }: { readiness: TemplateReadinessResult }) {
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center gap-1 rounded-modiff-compact border px-1.5 py-0.5 text-xs font-semibold',
        readiness.tone === 'success' && 'border-modiff-green/70 text-modiff-green',
        readiness.tone === 'warning' && 'border-hf-orange/70 text-hf-orange',
        readiness.tone === 'error' && 'border-modiff-red/70 text-modiff-red',
        readiness.tone === 'info' && 'border-modiff-blue/70 text-modiff-blue',
        readiness.tone === 'default' && 'border-modiff-border text-modiff-subtle-text',
      )}
    >
      {readiness.tone === 'success' ? (
        <CheckCircle2 size={12} />
      ) : readiness.tone === 'error' ? (
        <AlertTriangle size={12} />
      ) : (
        <Info size={12} />
      )}
      {readiness.label}
    </span>
  );
}
