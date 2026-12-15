import type { NodeData } from '../stores/useNodeStore';
import type { ApiGraphExport, ApiNodeExport } from '../types/api';
import { isRecord } from '../utils/isRecord';

type Declaration = {
  schemaVersion: 1;
  label: string;
  pipelineClass: string;
  modelId: string;
  revision: string;
  profileId: string;
  modes: string[];
  maxReferences: number;
  maxPromptCharacters: number;
  maxCaptionCharacters: number;
  dtypes: string[];
  deviceTypes: string[];
};
export type CaptionProvider = { module: string; action: string; declaration: Declaration };

function validDeclaration(value: unknown): value is Declaration {
  const text = (s: unknown) => typeof s === 'string' && !!s.trim() && s.length <= 256;
  const choices = (items: unknown) =>
    Array.isArray(items) && items.length > 0 && items.length <= 32 && items.every(text);
  const length = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 65536;
  return (
    isRecord(value) &&
    value.schemaVersion === 1 &&
    text(value.label) &&
    text(value.modelId) &&
    length(value.maxPromptCharacters) &&
    length(value.maxCaptionCharacters) &&
    text(value.pipelineClass) &&
    text(value.profileId) &&
    typeof value.revision === 'string' &&
    /^[a-f0-9]{40}$/u.test(value.revision) &&
    choices(value.modes) &&
    choices(value.dtypes) &&
    choices(value.deviceTypes) &&
    typeof value.maxReferences === 'number' &&
    Number.isInteger(value.maxReferences) &&
    value.maxReferences >= 0 &&
    value.maxReferences <= 32
  );
}

/** A saved graph never opts into Python. Only the live registry can advertise a provider. */
export function captionProvider(registry: Record<string, NodeData>, owner?: NodeData): CaptionProvider | undefined {
  if (
    owner?.module !== 'modules.DiffusersImage' ||
    !['Generate', 'Edit'].includes(owner.action) ||
    owner.blockProjectionOwnerId ||
    owner.params.prompt?.isConnected
  )
    return;
  const contract = owner.params.image_contract?.value;
  if (!isRecord(contract) || typeof contract.mode !== 'string') return;
  let selected: CaptionProvider | undefined;
  for (const [key, definition] of Object.entries(registry)) {
    const { module, action, params } = definition;
    if (
      !/^custom\.[a-zA-Z][a-zA-Z0-9_]{0,63}$/u.test(module) ||
      !/^\w{1,128}$/u.test(action) ||
      key !== module + '.' + action
    )
      continue;
    const input = params.pipeline,
      output = params.caption;
    if (
      input?.type !== 'image_diffusion_pipeline' ||
      input.display !== 'input' ||
      params.expected_references?.type !== 'int' ||
      output?.display !== 'output' ||
      output.type !== 'string'
    )
      continue;
    const declaration = input.promptPreview;
    if (
      !validDeclaration(declaration) ||
      declaration.pipelineClass !== contract.pipelineClass ||
      !declaration.modes.includes(contract.mode)
    )
      continue;
    if (selected) return; // Never resolve two competing code providers by registration order.
    selected = { module, action, declaration };
  }
  return selected;
}

function scalar(node: ApiNodeExport, key: string) {
  const field = node.params[key];
  if (field?.sourceId || field?.sourceKey) throw Error('Disconnect the ' + key + ' wire to preview from this card.');
  return field?.value;
}

function integer(node: ApiNodeExport, key: string, allowZero: boolean) {
  const value = scalar(node, key);
  const n = typeof value === 'string' && /^\d+$/u.test(value) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < (allowZero ? 0 : 1) || n > 0xffff_ffff)
    throw Error('Set a valid ' + key + ' before previewing.');
  return n;
}

function direct(node: ApiNodeExport) {
  return !Object.values(node.params).some((field) => field.sourceId);
}

/** Derive a strict preview-only closure from the same flattened canvas export as Run.
 * Do not follow or execute a connected generator, a custom supplier, or a loop. */
export function planCaptionPreview(
  api: ApiGraphExport,
  ownerId: string,
  provider: CaptionProvider,
  id: string,
  seed?: number,
) {
  const owner = api.nodes[ownerId];
  if (
    !owner ||
    owner.module !== 'modules.DiffusersImage' ||
    !['Generate', 'Edit'].includes(owner.action) ||
    api.loops?.length ||
    api.runtimeHints?.executionPurpose ||
    Object.prototype.hasOwnProperty.call(api.nodes, id)
  )
    throw Error('Preview requires an ordinary image card outside a loop.');
  const edit = owner.action === 'Edit';
  const { declaration: spec, module, action } = provider;
  const pipeline = owner.params.pipeline,
    loaderId = pipeline?.sourceId;
  const loader = loaderId ? api.nodes[loaderId] : undefined;
  const contract = scalar(owner, 'image_contract');
  if (
    !loaderId ||
    !loader ||
    pipeline?.sourceKey !== 'pipeline' ||
    loader.module !== 'modules.DiffusersImage' ||
    loader.action !== 'LoadPipeline' ||
    !direct(loader)
  )
    throw Error('Connect Model Setup directly without additional suppliers to preview.');
  const model = scalar(loader, 'model_id');
  if (
    !isRecord(model) ||
    model.source !== 'hub' ||
    model.value !== spec.modelId ||
    scalar(loader, 'revision') !== spec.revision ||
    scalar(loader, 'execution_profile_id') !== spec.profileId ||
    scalar(loader, 'pipeline_class') !== spec.pipelineClass ||
    !isRecord(contract) ||
    contract.pipelineClass !== spec.pipelineClass ||
    typeof contract.mode !== 'string' ||
    !spec.modes.includes(contract.mode) ||
    scalar(loader, 'mode') !== contract.mode
  )
    throw Error('Model Setup no longer matches this prompt tool. Check the model, revision and task.');
  const device = scalar(loader, 'device'),
    dtype = scalar(loader, 'dtype');
  if (
    typeof device !== 'string' ||
    !spec.deviceTypes.includes(device.split(':')[0]!) ||
    typeof dtype !== 'string' ||
    !spec.dtypes.includes(dtype)
  )
    throw Error(
      'In Model Setup choose a supported device (' +
        spec.deviceTypes.join(', ') +
        ') and precision (' +
        spec.dtypes.join(', ') +
        ').',
    );
  const prompt = scalar(owner, 'prompt');
  if (typeof prompt !== 'string' || !prompt.trim() || Array.from(prompt).length > spec.maxPromptCharacters)
    throw Error('Enter a prompt of up to ' + spec.maxPromptCharacters + ' characters.');
  const nodes: ApiGraphExport['nodes'] = { [loaderId]: loader };
  const path = [loaderId];
  const reference = owner.params.image;
  let references = 0;
  if (edit) {
    const sourceId = reference?.sourceId;
    const reader = sourceId ? api.nodes[sourceId] : undefined;
    if (
      !sourceId ||
      !reader ||
      !direct(reader) ||
      reference?.sourceKey !== 'image' ||
      !(
        (reader.module === 'modules.Image' && reader.action === 'Load') ||
        (reader.module === 'modules.MediaSource' && reader.action === 'ReadLocalMedia')
      )
    )
      throw Error(
        'Connect Media Input directly. Save a generated or processed image first to avoid running its workflow again.',
      );
    const file = scalar(reader, 'file');
    const files = Array.isArray(file) ? file : [file];
    // Image.Load can also import remote URLs. Preview must not perform network
    // imports. A detecting reader consumes only one file, even in a multi-edit.
    if (files.some((x) => typeof x !== 'string' || !x.trim() || /^(?:[a-z][a-z0-9+.-]*:|[/\\]{2})/iu.test(x.trim())))
      throw Error('Choose local images in Media Input. Import URLs separately before previewing.');
    const multi = reader.action === 'Load' && contract.mode === 'multi_image_reference_edit';
    if (!multi && files.length !== 1) throw Error('Select one local image, or use Load Image with a multi-image edit.');
    if (!files.length || files.length > spec.maxReferences)
      throw Error('Choose 1 to ' + spec.maxReferences + ' source images in Media Input.');
    references = files.length;
    nodes[sourceId] = reader;
    path.push(sourceId);
  }
  nodes[id] = {
    module,
    action,
    params: {
      pipeline: { display: 'input', sourceId: loaderId, sourceKey: 'pipeline' },
      prompt: { display: 'textarea', value: prompt },
      expected_references: { value: references },
      reference: edit ? { display: 'input', sourceId: reference!.sourceId, sourceKey: 'image' } : { display: 'input' },
      width: { value: integer(owner, 'width', edit) },
      height: { value: integer(owner, 'height', edit) },
      seed: { value: seed ?? integer(owner, 'seed', true) },
    },
  };
  const graph: ApiGraphExport = { sid: api.sid, nodes, paths: [[...path, id]] };
  return { graph, references, prompt, seed: seed ?? integer(owner, 'seed', true) };
}
