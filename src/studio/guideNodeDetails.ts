import type { NodeParams } from '../stores/useNodeStore';
import { connectionTypes } from '../theme/connectionTypeCompatibility';
import { componentPortRole } from '../theme/componentPortRole';
import { isRecord } from '../utils/isRecord';
import { builtinUtilityOperationPresentation } from '../workflow/builtinUtilityOperationPresentation';
import { conditionalInputRequired } from '../workflow/conditionalInputRequirements';
import {
  nodeControlSwitches,
  orderedActiveNodeControls,
  visibleGatedNodeControls,
} from '../workflow/gatedNodeControls';
import { nodeConnectionSemanticsAreCompatible } from '../workflow/nodeConnectionMatching';
import { builtinPortPurpose } from '../workflow/nodePortHelp';
import { nodeFieldDisplayLabel, nodeHelpDescription } from '../workflow/nodePresentation';
import { stageDragKey, type StageChoice, type StageMatch } from './visualNodeCatalog';

export type GuideConnection = {
  stageId: string;
  stageLabel: string;
  actionLabel: string;
  portKey: string;
  portLabel: string;
};
export type GuideField = { key: string; label: string; type: string; purpose: string; required: boolean };
export type GuidePort = GuideField & { examples: GuideConnection[] };
export type GuideAction = {
  stageId: string;
  stageLabel: string;
  modeKey: string;
  nodeKey: string;
  label: string;
  modelBound: boolean;
  controls: GuideField[];
  inputs: GuidePort[];
  outputs: GuidePort[];
};

type Endpoint = { action: GuideAction; choice: StageChoice; port: GuidePort; field: NodeParams };
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const readable = (value: string) => value.replace(/_/gu, ' ').replace(/^./u, (c) => c.toUpperCase());
const friendlyTypes = new Map([
  ['int', 'Integer'],
  ['float', 'Number'],
  ['bool', 'Boolean'],
  ['string', 'Text'],
  ['json', 'JSON'],
  ['dict', 'Record'],
]);
const fieldHints = new Map([
  ['prompt', 'Describe the result you want. Keep this text unchanged when comparing other settings.'],
  ['negative_prompt', 'Describe what to avoid when the selected model supports negative guidance.'],
  ['seed', 'Keep the seed fixed when comparing changes to the same workflow.'],
  ['num_inference_steps', 'Sets how many sampling steps to perform. More steps generally take longer.'],
  ['device', 'Choose where the operation runs. Check Setup if a device is unavailable.'],
  ['offload_mode', 'Choose how to move weights when the model cannot stay on the accelerator.'],
  ['revision', 'Identifies the exact version of the selected repository.'],
  [
    'alpha_channel',
    'Keep, add or remove transparency in the loaded picture. The Alpha mask still uses the original file.',
  ],
  ['operation', 'Choose the action first. The other settings and sockets follow that choice.'],
  ['resize_width', 'Target width in pixels. With Contain the result can be narrower to preserve proportions.'],
  ['resize_height', 'Target height in pixels. With Contain the result can be shorter to preserve proportions.'],
  [
    'resize_fit_mode',
    'Contain keeps the whole picture. Cover crops it to fill the frame. Stretch changes its proportions.',
  ],
  ['resize_resampling', 'Choose how to calculate new pixels when changing the image size.'],
  ['target_sample_rate', 'Set the number of audio samples per second in the result.'],
  ['normalize_peak', 'Adjust the overall level using the loudest peak in the recording.'],
  ['text_encoders', 'Encode prompt text into the features used by compatible generation stages.'],
  ['pipeline_components', 'Supplies the loaded components together to a compatible stage.'],
]);

function fieldType(field: NodeParams, control: boolean) {
  if (control) {
    if (field.display === 'filebrowser') return 'File';
    if (field.display === 'modelselect') return 'Model';
    if (field.display === 'ui_button') return 'Button';
    if (field.display === 'select' || (field.options && Object.keys(field.options).length)) return 'Choice';
  }
  const names = connectionTypes(field.type);
  if (!names.length || names.includes('any')) return control ? 'Setting' : 'Data';
  const list = names.map((type) => friendlyTypes.get(type) ?? readable(type));
  return list.join(list.length > 2 ? ', ' : ' or ');
}

function describe(match: StageMatch, choice: StageChoice, inputs: Endpoint[], outputs: Endpoint[]) {
  const { stage } = match;
  const { mode, definition, operation } = choice;
  const action: GuideAction = {
    stageId: stage.id,
    stageLabel: stage.label,
    modeKey: stageDragKey(stage, mode),
    nodeKey: mode.node,
    label: mode.label,
    modelBound: Boolean(stage.modelBound),
    controls: [],
    inputs: [],
    outputs: [],
  };
  // A choice is already specialized by stageDefinition (e.g. Trim vs Extract).
  // Only use declared fields. Never resolve a signal, mount a control or copy
  // a user's prompt, local path or current value into a documentation card.
  const params = definition.params;
  const utility = builtinUtilityOperationPresentation(mode.node, params);
  const switches = nodeControlSwitches(mode.node);
  const active = switches ? visibleGatedNodeControls(switches, params, params, () => false) : params;
  for (const [key, field] of orderedActiveNodeControls(mode.node, active, params, false)) {
    if (!isRecord(field) || field.hidden || field.disabled || utility?.inactive.has(key)) continue;
    const display = text(field.display);
    if (display.startsWith('ui_') && display !== 'ui_button') continue;
    const direction = display === 'output' ? 'output' : field.isInput || display === 'input' ? 'input' : undefined;
    const contract = operation?.ports.find((p) => p.name === key && p.direction === direction);
    if (contract?.hidden) continue;
    const label =
      utility?.continuation && key === 'reference'
        ? 'Continuation Audio'
        : nodeFieldDisplayLabel(mode.node, key, text(field.label) || readable(key)).replace(/\s*\*$/u, '');
    let purpose = nodeHelpDescription(
      mode.node,
      key,
      text(field.description) || text(field.fieldOptions?.connectionDescription),
    );
    if (!purpose && stage.id === 'media-input' && key === 'mask' && direction === 'output')
      purpose =
        'White marks opaque pixels. A picture with no transparency gives an all-white mask. For a Magic Select region, apply the selection and use the separate Edit mask output.';
    if (!purpose && direction) purpose = builtinPortPurpose(mode.node, key, field.type, direction);
    if (!purpose && !direction && display === 'filebrowser')
      purpose = 'Choose a file on the server or upload one from this device.';
    if (!purpose && !direction && ['process-audio', 'process-video'].includes(stage.id)) {
      if (key === 'start_seconds')
        purpose = 'Set the start of the section to keep, measured in seconds from the beginning.';
      if (key === 'end_seconds')
        purpose = 'Set the end of the section in seconds. Zero keeps everything after the start.';
      if (key === 'duration_seconds')
        purpose = 'Set how many seconds to keep after the start. Zero keeps the remainder.';
    }
    const detail: GuideField = {
      key,
      label: label.replace(/_/gu, ' '),
      type: fieldType(field, !direction),
      purpose: purpose || fieldHints.get(key) || '',
      required:
        direction === 'input' &&
        (contract?.required ?? Boolean(conditionalInputRequired({ id: mode.node, data: definition }, field, {}, []))),
    };
    if (direction) {
      const port: GuidePort = { ...detail, examples: [] };
      (direction === 'input' ? action.inputs : action.outputs).push(port);
      (direction === 'input' ? inputs : outputs).push({ action, choice, port, field });
    } else {
      action.controls.push(detail);
    }
  }
  return action;
}

// A generic socket can accept many unrelated values (e.g. a height and a
// sample rate are both integers). Don't teach an arbitrary wire as an example.
const ambiguous = new Set(['any', 'object', 'string', 'int', 'float', 'bool', 'dict', 'collection', 'json', 'tensor']);

function pendingSignal(field: NodeParams, other: NodeParams) {
  const contract = field.signalCompatibility;
  const value = other.signal?.value;
  return (contract?.action || contract?.values) && (value == null || value === '');
}

function compatible(source: Endpoint, target: Endpoint) {
  const left = source.choice.definition;
  const right = target.choice.definition;
  if (source.action === target.action) return false;
  // The canvas can keep an incomplete connection while the model is being
  // selected. The guide should wait for a concrete signal before suggesting it.
  if (pendingSignal(source.field, target.field) || pendingSignal(target.field, source.field)) return false;
  // A mask has the same transport type as a picture. Point it at the mask
  // socket, not the subject on the same inpaint or composite action.
  const mask = /(?:^|_)mask(?:_|$)/u;
  if (mask.test(source.port.key) !== mask.test(target.port.key)) return false;
  const sourceRole = componentPortRole(source.field, source.port.key, left.params);
  const targetRole = componentPortRole(target.field, target.port.key, right.params);
  if (sourceRole !== targetRole) return false;
  return nodeConnectionSemanticsAreCompatible(left, source.port.key, right, target.port.key);
}

function addExample(port: GuidePort, peer: Endpoint) {
  const { stageId, stageLabel, label } = peer.action;
  if (
    port.examples.length >= 6 ||
    port.examples.some(
      (example) => example.stageId === stageId && (stageId !== 'media-input' || example.actionLabel === label),
    )
  )
    return;
  port.examples.push({ stageId, stageLabel, actionLabel: label, portKey: peer.port.key, portLabel: peer.port.label });
}

// Lead with the same no-model exercises as the first lessons. A generic
// "Process" choice is also compatible, but would open a different operation.
function exampleOrder({ action, choice: { mode } }: Endpoint) {
  if (['image_upscale', 'audio_trim', 'video_trim'].includes(mode.settings?.operation ?? '')) return 0;
  if (mode.fromWire && !mode.fromWire.manual) return ['preview', 'export'].includes(action.stageId) ? 1 : 2;
  return mode.awaitWire ? 4 : 3;
}

/** Inspect the unfiltered published matches in picker order. Examples use
 * one exact output type and the canvas' semantic checks. They do not assert
 * model availability, media dimensions or whole-graph run readiness. */
export function guideNodeDetails(matches: StageMatch[]): GuideAction[] {
  const inputs: Endpoint[] = [];
  const outputs: Endpoint[] = [];
  const actions = matches.flatMap((match) => match.choices.map((choice) => describe(match, choice, inputs, outputs)));
  const byType = new Map<string, Endpoint[]>();
  // Sort only the temporary index. Keep the catalogue and each action's socket
  // order unchanged for navigation and keyboard focus.
  for (const endpoint of inputs.sort((a, b) => exampleOrder(a) - exampleOrder(b))) {
    const { fromWire } = endpoint.choice.mode;
    const types = connectionTypes(endpoint.field.type);
    if (types.includes('any')) continue;
    for (const type of types) {
      if (fromWire?.input === endpoint.port.key && !fromWire.types.includes(type)) continue;
      const bucket = byType.get(type) ?? [];
      bucket.push(endpoint);
      byType.set(type, bucket);
    }
  }
  for (const source of outputs) {
    const types = connectionTypes(source.field.type);
    if (types.length !== 1 || ambiguous.has(types[0]!)) continue;
    const destinations = (byType.get(types[0]!) ?? []).filter((target) => compatible(source, target));
    for (const target of destinations) {
      if (target.choice.mode.awaitWire) {
        const automatic = destinations.filter(
          ({ action, choice: { mode }, port }) =>
            action.stageId === target.action.stageId &&
            mode.fromWire &&
            !mode.fromWire.manual &&
            mode.fromWire.input === port.key,
        );
        if (automatic.length !== 1) continue;
      }
      addExample(source.port, target);
      addExample(target.port, source);
    }
  }
  return actions;
}
