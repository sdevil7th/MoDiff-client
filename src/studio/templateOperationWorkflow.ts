import { attachPromptEnhancementParents } from './promptEnhancementAuthoring';
import { attachTemplateImageComposite } from './templateImageComposite';
import { attachTemplateLyricVideo } from './templateLyricVideo';
import { createTemplateVideoSequence } from './templateVideoSequence';
import { createTemplateLyricStages } from './templateLyricStages';
import type { TemplateSecondaryVideo } from './templateSecondaryStages';
import { selectedAudioAdapterPolicy } from '../workflow/selectedAudioAdapterAuthority';
import {
  validateModelSetupAdapterSelection,
  requiredAdapterControlsUnavailable,
  type ModelSetupAdapterAuthority,
} from '../workflow/modelSetupAdapters';
import { nanoid } from 'nanoid';
import type { CustomNodeType } from '../stores/useFlowStore';
import type { NodeData } from '../stores/useNodeStore';
import { connectionTypesAreCompatible } from '../theme/connectionTypeCompatibility';
import {
  createOperationStarter,
  operationAuthoring,
  type OperationGraph,
  type OperationStarter,
} from '../workflow/operationAuthoring';
import { operationOwnsModel } from '../workflow/operationContracts';
import { acceptsOperationValue } from '../workflow/operationFieldValue';
import { createNodeFromRegistry } from '../workflow/nodeFactory';
import { groupNewOperationGraph, groupVisualStages } from '../workflow/visualOperationGroups';
import { CONTROLLED_WORKFLOW_NODE_KEYS } from './controlledWorkflowContracts';
import {
  loraWorkflowFieldValues,
  soundtrackWorkflowFieldValues,
  upscaleWorkflowFieldValues,
} from './controlledWorkflowValues';
import { resolveStudioResourceForm } from './resourcePlanner';
import { orderedAdapterChainLinks } from './adapterChainLinks';
import { resolveStudioExecutionSpecValues } from './executionSpecValues';
import { modularQuantizationControls, selectedModularQuantizationPolicy } from './executionSpecs';
import { selectedNodeWeightFormatArtifact } from './weightFormat';
import { resolveTemplateModelSelection, templateHasAudioPrimary } from './templateModelSelection';
import type {
  StudioExecutionSpec,
  StudioFormState,
  StudioGraphRole,
  StudioModelProfile,
  StudioTemplate,
} from './types';

const OWNER_IDENTITY = new Set(['artifact', 'defaultRevision', 'pipelineClass', 'executionProfileId', 'modelVariant']);
const IDENTITY_BINDINGS: Record<string, readonly string[]> = {
  repo_id: ['artifact'],
  model_id: ['artifact'],
  revision: ['defaultRevision'],
  pipeline_class: ['pipelineClass'],
  execution_profile_id: ['executionProfileId'],
  model_type: ['pipelineClass', 'modelVariant'],
  variant: ['modelVariant'],
  reviewed_variant: ['modelVariant'],
  workflow_id: ['defaultWorkflow', 'workflowId'],
  trust_remote_code: ['false'],
};
const DEPENDENCY_IDENTITY_BINDINGS: Record<string, readonly string[]> = {
  model_type: ['kind', 'controlnetKind'],
  model_id: ['repo', 'controlnetRepo'],
  variant: ['empty', 'fp16', 'controlnetWeightVariant'],
  revision: ['revision', 'controlnetRevision'],
};
const canonicalIdentityField = (field: string) =>
  field === 'block_path' || Object.prototype.hasOwnProperty.call(IDENTITY_BINDINGS, field);
const canonicalIdentitySource = (field: string, source: string) =>
  field === 'block_path'
    ? (source.startsWith('workflow') && source.endsWith('Block')) || source === 'semanticGeneratorBlock'
    : Object.prototype.hasOwnProperty.call(IDENTITY_BINDINGS, field) && IDENTITY_BINDINGS[field]!.includes(source);

/** Construct one ordinary, visible graph from the backend's exact starter and
 * declared semantic bindings. This is authoring, never an execution receipt. */
export function createTemplateOperationGraph(
  template: StudioTemplate,
  form: StudioFormState,
  starter: OperationStarter,
  registry: Record<string, NodeData>,
  spec: StudioExecutionSpec,
  capability: StudioModelProfile,
  authority?: ModelSetupAdapterAuthority,
  options: { group?: boolean; secondaryVideo?: TemplateSecondaryVideo } = {},
): OperationGraph {
  const selection = template.executionSelection;
  if (
    !selection ||
    starter.pipelineClass !== selection.pipelineClass ||
    starter.task !== selection.task ||
    spec.modelType !== selection.bindingSpec.modelType ||
    spec.mode !== selection.bindingSpec.mode ||
    spec.pipelineClass !== selection.pipelineClass
  ) {
    throw new Error('The template operation recipe does not match its backend execution contract.');
  }
  if (template.workflowBlocks?.some((block) => ['video_sequence', 'quality_video_sequence'].includes(block)))
    return createTemplateVideoSequence(template, form, registry, (single, values) =>
      createTemplateOperationGraph(single, values, starter, registry, spec, capability, authority, { group: false }),
    );
  if (
    template.workflowBlocks?.includes('lyric_video') &&
    template.workflowBlockSettings?.lyricVideo?.recipeVersion === 'nine-scenes:v2'
  )
    return createTemplateLyricStages(
      template,
      form,
      registry,
      options.secondaryVideo,
      (single, values) =>
        createTemplateOperationGraph(single, values, starter, registry, spec, capability, authority, { group: false }),
      (single, values, context) =>
        createTemplateOperationGraph(
          single,
          values,
          context.starter,
          registry,
          context.spec,
          context.capability,
          authority,
        ),
    );
  const graph = createOperationStarter(starter, { x: 80, y: 120 });
  const owners = graph.nodes.filter((node) => operationOwnsModel(operationAuthoring(node)?.operation));
  if (owners.length !== 1) throw new Error('The template needs exactly one declared model owner.');
  const owner = owners[0]!;
  const ownerBoundFields = new Set(Object.keys(operationAuthoring(owner)?.operation.binding?.values ?? {}));
  const ownerIdentityField = (field: string) => ownerBoundFields.has(field) || canonicalIdentityField(field);
  const ownerRole = spec.roles.find(([, key]) => key === `${owner.data.module}.${owner.data.action}`)?.[0];
  const ownerBindingSources = new Map(
    spec.bindings.filter(([role]) => role === ownerRole).map(([, field, source]) => [field, source]),
  );
  const recipe = starter.authoring;
  if (
    selection.authoringRecipeId !== recipe?.id ||
    (recipe &&
      (recipe.baseSpecId !== spec.id ||
        recipe.baseSpecContentHash !== spec.contentHash ||
        !recipe.executionProfileIds.includes(selection.executionProfileId)))
  )
    throw new Error('The template authoring recipe is stale or belongs to another execution specification.');
  const declarations = recipe ?? spec;
  const adapterName = selection.loraPolicy?.defaultAdapterName;
  const lora = template.workflowBlockSettings?.lora;
  if (
    selection.loraPolicy !== undefined &&
    (typeof adapterName !== 'string' ||
      !adapterName ||
      adapterName !== adapterName.trim() ||
      adapterName.length > 256 ||
      [...adapterName].some((character) => character.charCodeAt(0) < 32) ||
      !owner.data.params.lora_list ||
      template.workflowBlocks?.filter((block) => block === 'lora').length !== 1 ||
      !lora ||
      Boolean(lora.additionalAdapters?.length) ||
      (lora.adapterName !== undefined && lora.adapterName !== adapterName))
  )
    throw new Error('The template adapter identity policy needs one compatible native LoRA descriptor.');
  const ownerProfile = owner.data.params.execution_profile_id;
  if (ownerProfile && (ownerProfile.value ?? ownerProfile.default) !== selection.executionProfileId)
    throw new Error('The backend resolved a different template execution profile.');
  const lockedRevision = template.modelArtifact?.revision ?? template.example?.modelRevision;
  if (
    templateHasAudioPrimary(template) ||
    template.modelArtifact ||
    (lockedRevision && /^[a-f0-9]{40}$/u.test(lockedRevision))
  ) {
    const selected = resolveTemplateModelSelection(template, [capability]);
    const repositoryField = owner.data.params.repo_id ?? owner.data.params.model_id;
    const repository = repositoryField?.value ?? repositoryField?.default;
    const revision = owner.data.params.revision;
    if (
      !selected ||
      !repository ||
      typeof repository !== 'object' ||
      !('source' in repository) ||
      repository.source !== 'hub' ||
      !('value' in repository) ||
      repository.value !== selected.repository ||
      (revision?.value ?? revision?.default) !== selected.revision
    )
      throw new Error('The backend resolved a different immutable template model artifact.');
  }
  const roles = new Map<StudioGraphRole, CustomNodeType>();
  const claimed = new Set<string>();
  for (const [role, key, x, y] of declarations.roles) {
    if (roles.has(role)) throw new Error(`The backend template role ${role} is duplicated.`);
    const matches = graph.nodes.filter(
      (node) => `${node.data.module}.${node.data.action}` === key && !claimed.has(node.id),
    );
    if (matches.length > 1) throw new Error(`The template role ${role} is ambiguous.`);
    const node = matches[0] ?? createNodeFromRegistry(key, registry, { x, y });
    if (!node) throw new Error(`The backend registry is missing the template role ${role}.`);
    if (!matches.length) {
      // Execution stages must come from the resolved starter. Only the
      // backend-declared media/configuration/auxiliary roles supplement it.
      if (starter.nodes.some((item) => item.operation.nodeKey === key))
        throw new Error(`The template operation role ${role} is missing.`);
      graph.nodes.push(node);
    }
    if (node.data.studioRole !== undefined && node.data.studioRole !== role)
      throw new Error('The template node role does not match its backend declaration.');
    node.data.studioRole = role;
    claimed.add(node.id);
    roles.set(role, node);
  }
  const revisionField = owner.data.params.revision;
  const revision = revisionField?.value ?? revisionField?.default;
  const values = resolveStudioExecutionSpecValues(form, spec, capability, {
    ...(typeof revision === 'string' ? { defaultModelRevision: revision } : {}),
    ...(templateHasAudioPrimary(template)
      ? { audioTemplateBaseModel: resolveTemplateModelSelection(template, [capability])?.repository }
      : {}),
  });
  const declaresField = (node: CustomNodeType, name: string) =>
    Object.prototype.hasOwnProperty.call(node.data.params, name) && Boolean(node.data.params[name]);
  const set = (node: CustomNodeType, names: string[], value: unknown) => {
    const name = names.find((field) => declaresField(node, field));
    if (!name) throw new Error(`The template setting ${names[0]} is not declared on ${node.data.label}.`);
    const field = node.data.params[name]!;
    if (node.id === owner.id && ownerIdentityField(name))
      throw new Error('The template authoring value cannot change the resolved model identity.');
    const normalized =
      field.type === 'model' && typeof value === 'string' ? { source: 'hub', value } : structuredClone(value);
    const types = Array.isArray(field.type) ? field.type : [field.type];
    const modelSelector = field.display === 'modelselect' || types.includes('model');
    const selector =
      modelSelector && normalized && typeof normalized === 'object' && !Array.isArray(normalized)
        ? (normalized as Record<string, unknown>)
        : null;
    const sources = field.fieldOptions?.sources;
    const selectorSchema = [field.value, field.default].find(
      (item) => item && typeof item === 'object' && !Array.isArray(item) && 'source' in item && 'value' in item,
    ) as Record<string, unknown> | undefined;
    const selectorKeys = ['source', 'value', 'revision', 'sha256', 'byteSize', 'license'];
    const validSelector =
      selector &&
      Object.keys(selector).every(
        (key) =>
          selectorKeys.includes(key) &&
          (['source', 'value'].includes(key) ||
            (selectorSchema && Object.prototype.hasOwnProperty.call(selectorSchema, key))),
      ) &&
      (selector.source === 'hub' || selector.source === 'local') &&
      typeof selector.value === 'string' &&
      selector.value.length <= 4096 &&
      (selector.revision === undefined ||
        (typeof selector.revision === 'string' && /^[0-9a-f]{40}$/.test(selector.revision))) &&
      (selector.sha256 === undefined ||
        (typeof selector.sha256 === 'string' && /^[0-9a-f]{64}$/.test(selector.sha256))) &&
      (selector.byteSize === undefined ||
        (typeof selector.byteSize === 'number' && Number.isSafeInteger(selector.byteSize) && selector.byteSize > 0)) &&
      (selector.license === undefined || (typeof selector.license === 'string' && selector.license.length <= 256)) &&
      (sources === undefined || (Array.isArray(sources) && sources.includes(selector.source)));
    const fileBrowser = field.display === 'filebrowser';
    const validFile =
      (typeof normalized === 'string' && normalized.length <= 4096) ||
      (field.fieldOptions?.multiple === true &&
        Array.isArray(normalized) &&
        normalized.length <= 64 &&
        normalized.every((item) => typeof item === 'string' && item.length <= 4096));
    const optionalNull = normalized === null && (field.default === null || field.value === null) && !field.required;
    // Selectors decorate numeric option values as strings for display. Keep the
    // executable value numeric and compare it with the declared numeric domain.
    const options =
      field.options && types.some((type) => ['int', 'float', 'number'].includes(type ?? ''))
        ? (Array.isArray(field.options) ? field.options : Object.keys(field.options)).map((option) => {
            const value = option && typeof option === 'object' && 'value' in option ? option.value : option;
            return typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : value;
          })
        : field.options;
    const multipleSelect = field.display === 'select' && field.fieldOptions?.multiple === true;
    const acceptsScalar = (value: unknown) => {
      const scalar =
        field.display === 'random' && value && typeof value === 'object' && !Array.isArray(value) && 'value' in value
          ? value.value
          : value;
      return (
        acceptsOperationValue({ ...field, options }, value) &&
        (!types.some((type) => ['int', 'float', 'number'].includes(type ?? '')) || typeof scalar === 'number') &&
        (!types.some((type) => ['str', 'string', 'text'].includes(type ?? '')) || typeof scalar === 'string')
      );
    };
    const validMultipleSelect =
      multipleSelect && Array.isArray(normalized) && normalized.length <= 64 && normalized.every(acceptsScalar);
    if (
      field.display === 'output' ||
      (modelSelector && !validSelector) ||
      (fileBrowser && !validFile) ||
      (!optionalNull &&
        !modelSelector &&
        !fileBrowser &&
        (multipleSelect ? !validMultipleSelect : !acceptsScalar(normalized)))
    )
      throw new Error(`The template setting ${field.label || name} is incompatible with ${node.data.label}.`);
    field.value = normalized;
    const hint = operationAuthoring(node);
    if (hint) hint.authored = [...new Set([...(hint.authored ?? []), name])];
  };
  for (const [role, field, value] of recipe?.initialValues ?? []) {
    const node = roles.get(role);
    const parameter = node && declaresField(node, field) && node.data.params[field];
    if (!node || !parameter) throw new Error('The template authoring literal is incompatible with its declared field.');
    if (
      canonicalIdentityField(field) ||
      Object.prototype.hasOwnProperty.call(operationAuthoring(node)?.operation.binding?.values ?? {}, field)
    )
      throw new Error('The template authoring literal cannot change a declared identity.');
    set(node, [field], value);
  }
  const backendDefaultInputs = new Set(selection.backendDefaultInputs ?? []);
  for (const source of backendDefaultInputs) {
    if (
      !['prompt', 'negativePrompt'].includes(source) ||
      declarations.bindings.filter(([, , name]) => name === source).length !== 1
    )
      throw new Error(`The template backend default ${source} needs one declared text binding.`);
  }
  for (const [role, field, source] of declarations.bindings) {
    const node = roles.get(role)!;
    // The selected backend profile owns its exact repository, revision and
    // class. A semantic binding spec may also serve a reviewed family variant
    // (Schnell/Krea); it must not overwrite that resolved identity with Dev.
    if (node.id === owner.id && (ownerIdentityField(field) || OWNER_IDENTITY.has(source))) {
      if (
        !declaresField(node, field) ||
        node.data.params[field]!.display === 'output' ||
        !(canonicalIdentityField(field)
          ? canonicalIdentitySource(field, source)
          : ownerBindingSources.get(field) === source)
      )
        throw new Error('The template binding cannot change the resolved model identity.');
      continue;
    }
    if (node.id !== owner.id) {
      const canonical = canonicalIdentityField(field);
      const owned = Object.prototype.hasOwnProperty.call(
        operationAuthoring(node)?.operation.binding?.values ?? {},
        field,
      );
      const exactBase = spec.bindings.some(([r, f, s]) => r === role && f === field && s === source);
      const declaredDependency =
        exactBase &&
        Object.prototype.hasOwnProperty.call(DEPENDENCY_IDENTITY_BINDINGS, field) &&
        DEPENDENCY_IDENTITY_BINDINGS[field]!.includes(source);
      if (
        (canonical && !canonicalIdentitySource(field, source) && !declaredDependency) ||
        (owned && !canonical && !exactBase)
      )
        throw new Error('The template binding cannot change a declared dependency identity.');
    }
    const value = values[source];
    if (source === 'weightFormat' && value !== 'native') {
      if (node !== owner || field !== 'weight_format')
        throw new Error('The weight-format binding must belong to the exact model owner.');
      // The static registry starts native-only. Populate this draft field from
      // current backend declarations for its exact owner and immutable artifact.
      const probe = {
        ...node,
        data: {
          ...node.data,
          params: {
            ...node.data.params,
            weight_format: { ...node.data.params.weight_format!, value },
          },
        },
      };
      const selected = selectedNodeWeightFormatArtifact(
        probe,
        authority?.workflowModelDescriptors ?? [],
        selection.executionProfileId,
      );
      if (!selected) throw new Error('The template weight-format selection is missing.');
      node.data.params.weight_format = {
        ...node.data.params.weight_format!,
        options: [...selected.options],
        hidden: false,
      };
    }
    if (value === undefined) throw new Error(`The template setting ${source} has no declared value.`);
    if (backendDefaultInputs.has(source as 'prompt' | 'negativePrompt') && value === '') {
      const hint = operationAuthoring(node);
      const declared = node.data.params[field];
      const backendDefault = hint?.defaults[field];
      if (
        !declared ||
        typeof backendDefault !== 'string' ||
        !backendDefault.trim() ||
        hint?.authored?.includes(field) ||
        (declared.value ?? declared.default) !== backendDefault
      )
        throw new Error(`The template backend default ${source} is missing or already authored.`);
      continue;
    }
    set(node, [field], value);
  }
  const connect = (source: CustomNodeType, sourceNames: string[], target: CustomNodeType, targetNames: string[]) => {
    const sourceHandle = sourceNames.find((name) => declaresField(source, name));
    const targetHandle = targetNames.find((name) => declaresField(target, name));
    const left = sourceHandle && source.data.params[sourceHandle];
    const right = targetHandle && target.data.params[targetHandle];
    if (
      !left ||
      !right ||
      left.display !== 'output' ||
      !(right.display === 'input' || right.isInput) ||
      !connectionTypesAreCompatible(left.type, right.type)
    )
      throw new Error(`The template connection from ${source.data.label} to ${target.data.label} is incompatible.`);
    const existing = graph.edges.find((edge) => edge.target === target.id && edge.targetHandle === targetHandle);
    if (existing) {
      if (existing.source !== source.id || existing.sourceHandle !== sourceHandle)
        throw new Error(`The template has competing suppliers for ${target.data.label}.`);
      return;
    }
    graph.edges.push({
      id: `edge-${nanoid()}`,
      source: source.id,
      sourceHandle,
      target: target.id,
      targetHandle,
      type: 'default',
    });
  };
  for (const [source, output, target, input] of declarations.edges) {
    const from = roles.get(source)!;
    const to = roles.get(target)!;
    const supplied = graph.edges.find((edge) => edge.target === to.id && edge.targetHandle === input);
    const assembly =
      supplied &&
      graph.nodes.find(
        (node) => node.id === supplied.source && operationAuthoring(node)?.operation.nodeType === 'reference_assembly',
      );
    if (assembly && from.data.module === 'modules.Image' && from.data.action === 'Load') {
      // Kontext's published multi-reference starter owns the composition stage.
      // Feed its one declared media input rather than bypassing it with the
      // single-image semantic binding spec.
      const required = starter.requiredInputs.filter(
        (item) =>
          item.operationId === operationAuthoring(assembly)!.operation.operationId &&
          assembly.data.params[item.field]?.type === 'image',
      );
      if (required.length !== 1) throw new Error('The template reference assembly input is ambiguous.');
      connect(from, [output], assembly, [required[0]!.field]);
    } else connect(from, [output], to, [input]);
  }
  const utility = (key: string, index: number) => {
    const node = createNodeFromRegistry(key, registry, { x: 80 + index * 420, y: 760 });
    if (!node) throw new Error(`The backend registry is missing ${key}.`);
    graph.nodes.push(node);
    return node;
  };
  const profile = capability.executionProfiles?.find((item) => item.id === selection.executionProfileId);
  const quantization = selectedModularQuantizationPolicy(form, profile);
  if (quantization) {
    const field = owner.data.params.repo_id ?? owner.data.params.model_id;
    const repository = field?.value ?? field?.default;
    if (
      ownerRole !== 'models' ||
      !profile ||
      !repository ||
      typeof repository !== 'object' ||
      !('source' in repository) ||
      repository.source !== 'hub' ||
      !('value' in repository) ||
      !profile.repository_revisions?.some((pin) => pin.repo === repository.value && pin.revision === revision)
    )
      throw new Error('Expert quantization needs the matching reviewed modular model and revision.');
    const supplier = utility(quantization.modular_node, 0);
    supplier.data.studioRole = 'qwenQuantization';
    set(supplier, ['model_id'], repository);
    for (const [field, value] of Object.entries(modularQuantizationControls(quantization))) {
      set(supplier, [field], value);
    }
    connect(supplier, ['quantization_config'], owner, ['quant_config']);
  }
  let encodingPresentation: ((current: OperationGraph) => OperationGraph) | undefined;
  const encodingInputs = template.workflowBlockSettings?.encodingInputs;
  if (encodingInputs) {
    const encoder = roles.get(encodingInputs.role);
    const inputs = Object.entries(encodingInputs.values);
    if (
      !encoder ||
      encoder.id === owner.id ||
      inputs.length < 1 ||
      inputs.length > 16 ||
      ![
        'text_encoder',
        'image_encoder',
        'reference_encoder',
        'video_encoder',
        'condition_encoder',
        'before_encode',
      ].includes(operationAuthoring(encoder)?.operation.nodeType ?? '')
    )
      throw new Error('Encoding presets require a declared encoder in this fresh workflow.');
    const suppliers = new Map<string, CustomNodeType>();
    for (const [field, values] of inputs) {
      if (
        !/^[a-z][a-z0-9_]{0,63}$/.test(field) ||
        !Array.isArray(values) ||
        values.length < 1 ||
        values.length > 32 ||
        values.some((value) => typeof value !== 'number' || !Number.isFinite(value))
      )
        throw new Error('Encoding presets require bounded arrays of finite numbers.');
      const json = JSON.stringify(values);
      let supplier = suppliers.get(json);
      if (!supplier) {
        supplier = utility('modules.Text.ProcessText', suppliers.size);
        supplier.data.label = 'Encoding values';
        set(supplier, ['pipeline_class'], 'BuiltinDataOperationV1');
        set(supplier, ['operation'], 'data_conversion');
        set(supplier, ['target_type'], 'json');
        set(supplier, ['source'], json);
        suppliers.set(json, supplier);
      }
      connect(supplier, ['output'], encoder, [field]);
    }
    const ids = [...suppliers.values()].map((node) => node.id);
    encodingPresentation = (current) =>
      groupVisualStages(current, [encoder.id, ...ids], 'inputs', undefined, {
        implicitScalarControlNodeIds: ids,
      });
  }
  if (selection.task === 'video_outpaint') {
    const align = graph.nodes.find(
      (node) => node.data.module === 'modules.VideoConditioning' && node.data.action === 'AlignMask',
    );
    const encoder = graph.nodes.find((node) => operationAuthoring(node)?.operation.nodeType === 'video_encoder');
    const sampler = graph.nodes.find((node) => operationAuthoring(node)?.operation.nodeType === 'denoise');
    const maskWire = graph.edges.find((edge) => edge.target === align?.id && edge.targetHandle === 'mask');
    const sourceWire = graph.edges.find((edge) => edge.target === align?.id && edge.targetHandle === 'video');
    const maskLoad = graph.nodes.find((node) => node.id === maskWire?.source);
    if (
      !align ||
      !encoder ||
      !sampler ||
      !maskLoad ||
      !sourceWire ||
      maskLoad.data.module !== 'modules.Video' ||
      maskLoad.data.action !== 'Load'
    )
      throw new Error('Video outpainting needs its resolved source and prepared boundary mask.');
    const canvas = utility('modules.VideoConditioning.OutpaintCanvas', 0);
    set(canvas, ['preparation'], 'prepared');
    set(canvas, ['prepared_mask_file'], maskLoad.data.params.file!.value ?? maskLoad.data.params.file!.default);
    for (const field of ['invert', 'threshold', 'grow_pixels'])
      set(canvas, [field], align.data.params[field]!.value ?? align.data.params[field]!.default);
    for (const [field, value] of [
      ['left', form.outpaintLeft],
      ['right', form.outpaintRight],
      ['top', form.outpaintTop],
      ['bottom', form.outpaintBottom],
    ] as const)
      set(canvas, [field], value);
    set(canvas, ['fill_color'], form.outpaintFillColor);
    graph.nodes = graph.nodes.filter((node) => node.id !== align.id && node.id !== maskLoad.id);
    graph.edges = graph.edges
      .filter((edge) => ![align.id, maskLoad.id].includes(edge.target) && edge.source !== maskLoad.id)
      .map((edge) =>
        edge.source === align.id
          ? { ...edge, source: canvas.id, sourceHandle: 'mask' }
          : edge.target === encoder.id && edge.targetHandle === 'video'
            ? { ...edge, source: canvas.id, sourceHandle: 'canvas' }
            : edge,
      );
    connect(
      graph.nodes.find((node) => node.id === sourceWire.source)!,
      [sourceWire.sourceHandle!],
      canvas,
      ['video'],
    );
    for (const [output, input] of [
      ['width', 'width'],
      ['height', 'height'],
      ['frames', 'num_frames'],
    ] as const)
      if (sampler.data.params[input]) {
        sampler.data.params[input]!.isInput = true;
        connect(canvas, [output], sampler, [input]);
      }
  }
  let compositePresentation: ((graph: OperationGraph) => OperationGraph) | undefined;
  for (const block of template.workflowBlocks ?? []) {
    if (block === 'lora') {
      const settings = template.workflowBlockSettings?.lora;
      if (!settings) throw new Error('The template LoRA contract is missing.');
      const adapters = [settings, ...(settings.additionalAdapters ?? [])];
      const native = Boolean(owner.data.params.lora_list);
      const audio = owner.data.params.pipeline?.type === 'audio_diffusion_pipeline';
      if (audio) {
        const tail = graph.edges
          .filter((edge) => edge.source === owner.id && edge.sourceHandle === 'pipeline')
          .map((edge) => ({ target: edge.target, targetHandle: edge.targetHandle! }));
        const policy = selectedAudioAdapterPolicy(owner, graph, tail, authority);
        if (typeof policy === 'string') throw new Error(policy);
        if (policy.requiredControls) {
          if (!authority) throw new Error('Refresh audio model capabilities before adding LoRA.');
          const reason = requiredAdapterControlsUnavailable(graph, owner, authority, policy.requiredControls);
          if (reason) throw new Error(reason);
        }
        if (adapters.length !== policy.maxOwnedAdapters)
          throw new Error('The selected audio template supports exactly one populated adapter.');
      }
      const nodes = adapters.map((adapter, index) => {
        const node = utility(
          native
            ? CONTROLLED_WORKFLOW_NODE_KEYS.lora
            : audio
              ? CONTROLLED_WORKFLOW_NODE_KEYS.audioLora
              : CONTROLLED_WORKFLOW_NODE_KEYS.directLora,
          index,
        );
        for (const { fields, value } of loraWorkflowFieldValues(adapter, index)) {
          // Native descriptors are assembled before ModelsLoader applies the
          // ordered list; replace_existing is a pipeline-mutation switch.
          if (native && fields[0] === 'replace_existing') continue;
          set(node, fields, value);
        }
        if (adapterName !== undefined) set(node, ['adapter_name'], adapterName);
        if (audio) {
          const selected = node.data.params.adapter_path?.value;
          // A user-supplied empty selection remains an editable, Run-blocked
          // draft. Populated selections always use the normal strict validator.
          const draft =
            template.evidencePolicy === 'user_supplied' &&
            selected &&
            typeof selected === 'object' &&
            'source' in selected &&
            'value' in selected &&
            (selected.source === 'hub' || selected.source === 'local') &&
            selected.value === '';
          if (!draft) validateModelSetupAdapterSelection(node);
        }
        return node;
      });
      if (native) {
        for (const link of orderedAdapterChainLinks({
          adapterIds: nodes.map((node) => node.id),
          inputHandles: ['previous_loras'],
          outputHandles: ['lora'],
          target: { nodeId: owner.id, handles: ['lora_list'] },
        }))
          connect(
            graph.nodes.find((node) => node.id === link.source)!,
            link.sourceHandles,
            graph.nodes.find((node) => node.id === link.target)!,
            link.targetHandles,
          );
      } else {
        const consumers = graph.edges.filter((edge) => edge.source === owner.id && edge.sourceHandle === 'pipeline');
        if (consumers.length !== 1) throw new Error('The template LoRA pipeline consumer is ambiguous.');
        const consumer = consumers[0]!;
        graph.edges = graph.edges.filter((edge) => edge.id !== consumer.id);
        for (const link of orderedAdapterChainLinks({
          adapterIds: nodes.map((node) => node.id),
          inputHandles: ['pipeline'],
          outputHandles: ['output'],
          source: { nodeId: owner.id, handles: ['pipeline'] },
          target: { nodeId: consumer.target, handles: [consumer.targetHandle!] },
        }))
          connect(
            graph.nodes.find((node) => node.id === link.source)!,
            link.sourceHandles,
            graph.nodes.find((node) => node.id === link.target)!,
            link.targetHandles,
          );
      }
    } else if (block === 'lyric_video') {
      attachTemplateLyricVideo({
        form,
        settings: template.workflowBlockSettings?.lyricVideo,
        audioGenerate: roles.get('audioGenerate'),
        utility,
        set,
        connect,
      });
    } else if (block === 'masked_composite') {
      compositePresentation = attachTemplateImageComposite({
        graph,
        form,
        settings: template.workflowBlockSettings?.maskedComposite,
        preview: roles.get('preview'),
        utility,
        set,
        connect,
      });
    } else if (block === 'video_masked_composite') {
      const settings = template.workflowBlockSettings?.videoMaskedComposite;
      const source = roles.get('loadVideo');
      const output = roles.get('videoExport');
      const masks = graph.nodes.filter(
        (node) => node.data.module === 'modules.VideoConditioning' && node.data.action === 'AlignMask',
      );
      const tail = graph.edges.find((edge) => edge.target === output?.id && edge.targetHandle === 'video');
      const generated = graph.nodes.find((node) => node.id === tail?.source);
      if (
        selection.task !== 'video_inpaint' ||
        !settings ||
        !source ||
        !output ||
        masks.length !== 1 ||
        !tail ||
        !generated
      )
        throw new Error('A video composite needs a source clip, one aligned mask, and a generated clip.');
      const [mask] = masks;
      const composite = utility('modules.Video.MaskedComposite', 0);
      set(mask!, ['grow_pixels'], settings.maskGrowPixels);
      set(composite, ['feather'], settings.feather);
      graph.edges = graph.edges.filter((edge) => edge.id !== tail.id);
      connect(source, ['video'], composite, ['source']);
      connect(generated, [tail.sourceHandle!], composite, ['generated']);
      connect(mask!, ['output'], composite, ['mask']);
      connect(composite, ['output'], output, ['video']);
    } else if (block === 'upscaler') {
      const videoExport = roles.get('videoExport');
      const videoInput = graph.edges.find((edge) => edge.target === videoExport?.id && edge.targetHandle === 'video');
      if (videoExport && videoInput) {
        const upscaler = utility(CONTROLLED_WORKFLOW_NODE_KEYS.upscaler, 0);
        for (const { fields, value } of upscaleWorkflowFieldValues(
          template.workflowBlockSettings?.upscaler,
          form.device,
        ))
          set(upscaler, fields, value);
        graph.edges = graph.edges.filter((edge) => edge.id !== videoInput.id);
        connect(
          graph.nodes.find((node) => node.id === videoInput.source)!,
          [videoInput.sourceHandle!],
          upscaler,
          ['image'],
        );
        connect(upscaler, ['output'], videoExport, ['video']);
        continue;
      }
      const preview = roles.get('preview');
      const input = graph.edges.find((edge) => edge.target === preview?.id && edge.targetHandle === 'image');
      if (!preview || !input) throw new Error('The template has no image output to upscale.');
      const upscaler = utility(CONTROLLED_WORKFLOW_NODE_KEYS.upscaler, 0);
      for (const { fields, value } of upscaleWorkflowFieldValues(template.workflowBlockSettings?.upscaler, form.device))
        set(upscaler, fields, value);
      const upscalePreview = utility(CONTROLLED_WORKFLOW_NODE_KEYS.preview, 1);
      upscalePreview.data.label = 'Upscaled Image';
      connect(
        graph.nodes.find((node) => node.id === input.source)!,
        [input.sourceHandle!],
        upscaler,
        ['image', 'images'],
      );
      connect(upscaler, ['images', 'output', 'image'], upscalePreview, ['image']);
    } else if (block === 'soundtrack') {
      const settings = template.workflowBlockSettings?.soundtrack;
      const videoExport = roles.get('videoExport');
      const videoInput = graph.edges.find((edge) => edge.target === videoExport?.id && edge.targetHandle === 'video');
      if (!settings || !videoExport || videoExport.data.action !== 'Export' || !videoInput)
        throw new Error('The template soundtrack needs one ordinary video export.');
      const soundtrack = {
        quantization: utility(CONTROLLED_WORKFLOW_NODE_KEYS.soundtrackQuantization, 0),
        recipe: utility(CONTROLLED_WORKFLOW_NODE_KEYS.soundtrackRecipe, 1),
        pipeline: utility(CONTROLLED_WORKFLOW_NODE_KEYS.soundtrackPipeline, 2),
        generate: utility(CONTROLLED_WORKFLOW_NODE_KEYS.soundtrackGenerate, 3),
        audioFit: utility(CONTROLLED_WORKFLOW_NODE_KEYS.audioFit, 4),
        exporter: utility(CONTROLLED_WORKFLOW_NODE_KEYS.exportWithAudio, settings.soundLayer ? 7 : 5),
      };
      const fieldValues = soundtrackWorkflowFieldValues(settings, resolveStudioResourceForm(form), {
        attentionBackend: form.attentionBackend ?? 'auto',
      });
      for (const role of Object.keys(soundtrack) as (keyof typeof soundtrack)[])
        for (const { fields, value } of fieldValues[role]) set(soundtrack[role], fields, value);
      // Replace the owned terminal explicitly. The ordinary graph contains
      // the actual audio branch and mux; no managed recipe is executed.
      graph.nodes = graph.nodes.filter((node) => node.id !== videoExport.id);
      graph.edges = graph.edges.filter((edge) => edge.target !== videoExport.id && edge.source !== videoExport.id);
      connect(soundtrack.quantization, ['quantization_config'], soundtrack.recipe, ['quantization_config']);
      connect(soundtrack.recipe, ['execution_recipe'], soundtrack.pipeline, ['execution_recipe']);
      connect(soundtrack.pipeline, ['pipeline'], soundtrack.generate, ['pipeline']);
      connect(soundtrack.generate, ['audio'], soundtrack.audioFit, ['audio']);
      let mixedAudio = soundtrack.audioFit;
      if (settings.soundLayer) {
        const layer = utility(CONTROLLED_WORKFLOW_NODE_KEYS.soundLayerInput, 5);
        layer.data.label = 'Sound layer';
        set(layer, ['file'], form.referenceAudio);
        mixedAudio = utility(CONTROLLED_WORKFLOW_NODE_KEYS.soundLayerMix, 6);
        set(mixedAudio, ['level_db'], settings.soundLayer.levelDb);
        set(mixedAudio, ['start_seconds'], settings.soundLayer.startSeconds);
        connect(soundtrack.audioFit, ['output'], mixedAudio, ['main']);
        connect(layer, ['audio'], mixedAudio, ['layer']);
      }
      connect(mixedAudio, ['output'], soundtrack.exporter, ['audio']);
      connect(
        graph.nodes.find((node) => node.id === videoInput.source)!,
        [videoInput.sourceHandle!],
        soundtrack.exporter,
        ['video'],
      );
    } else throw new Error(`The template does not declare support for ${block}.`);
  }
  const annotated = attachPromptEnhancementParents(graph, recipe);
  if (options.group === false) return annotated;
  const composed = compositePresentation ? compositePresentation(annotated) : annotated;
  return groupNewOperationGraph(encodingPresentation ? encodingPresentation(composed) : composed, {
    legacyStageOrder: true,
  });
}
