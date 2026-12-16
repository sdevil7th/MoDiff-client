import { useMemo, useRef, useState } from 'react';
import { ArrowRight, Cable, LocateFixed, SlidersHorizontal } from 'lucide-react';
import { useFlowStore } from '../stores/useFlowStore';
import { useNodesStore } from '../stores/useNodeStore';
import type { GuideAction, GuideConnection, GuideField, GuidePort } from '../studio/guideNodeDetails';
import { declaredGraphModelLabel, inspectWorkflowModel } from '../studio/runReadiness';
import type { GuideLanguage, GuideTopic } from '../studio/userGuide';
import { ModiffButton, ModiffDisclosure, ModiffSelect } from '../ui';
import { cx } from '../utils/classNames';
import { workflowTaskLabel } from '../workflow/workflowChoices';
import { stageDragKey, visualStageForNode } from '../studio/visualNodeCatalog';
import { findField, type ShowField } from './useGuideHighlight';

export type FieldRef = { kind: 'input' | 'output' | 'control'; key: string };

function GuideLocate({
  action,
  kind,
  field,
  es,
  show,
}: {
  action: GuideAction;
  kind: FieldRef['kind'];
  field: GuideField;
  es: boolean;
  show: ShowField;
}) {
  const catalog = useNodesStore((s) => s.visualNodeCatalog);
  const nodes = useFlowStore((s) => s.nodes);
  const [unavailable, setUnavailable] = useState(false);
  const matches = nodes.filter(({ data, hidden }) => {
    if (hidden || data.module + '.' + data.action !== action.nodeKey) return false;
    const match = visualStageForNode(catalog, data);
    if (!match || stageDragKey(match.stage, match.mode) !== action.modeKey) return false;
    return Object.entries(match.mode.settings ?? {}).every(
      ([key, value]) => (data.params[key]?.value ?? data.params[key]?.default) === value,
    );
  });
  if (!matches.length) return null;
  const selected = matches.filter((node) => node.selected);
  const candidates = selected.length === 1 ? selected : matches;
  if (candidates.length > 1)
    return (
      <p className="mt-2 text-modiff-subtle-text">
        {es
          ? 'Hay varios nodos con esta acción. Selecciona uno en el lienzo y vuelve a la guía.'
          : 'Several nodes use this action. Select one on the canvas, then reopen the guide.'}
      </p>
    );
  return (
    <div className="mt-2">
      <ModiffButton
        size="compact"
        icon={<LocateFixed size={15} />}
        onClick={(event) => {
          const found = findField(candidates[0]!.id, kind, field.key);
          setUnavailable(!found);
          if (found)
            show({
              ...found,
              opener: event.currentTarget,
              label: action.label + ' · ' + field.label,
              purpose: field.purpose,
              kind,
            });
        }}
      >
        {es ? 'Mostrar en el lienzo' : 'Show on canvas'}
      </ModiffButton>
      {unavailable && (
        <p role="status" className="mt-2 text-modiff-subtle-text">
          {es
            ? 'Este control no está a la vista. Amplía el nodo o encuadra el flujo. En Help puedes ver qué controles admite la acción actual.'
            : 'This control is out of view or inactive. Expand the node or fit the workflow in view. Open Help on the node to check which controls are available.'}
        </p>
      )}
    </div>
  );
}

function ModelHint({ action, es }: { action: GuideAction; es: boolean }) {
  const descriptors = useNodesStore((s) => s.workflowModelDescriptors);
  const operations = useNodesStore((s) => s.operationContracts);
  const nodes = useFlowStore((s) => s.nodes);
  const edges = useFlowStore((s) => s.edges);
  const model = useMemo(() => inspectWorkflowModel({ nodes, edges }), [nodes, edges]);
  const name = declaredGraphModelLabel(model, descriptors);
  const tasks = [
    ...new Set(
      operations
        .filter((op) => op.pipelineClass === model?.pipeline && op.nodeKey === action.nodeKey && op.task)
        .map((op) => workflowTaskLabel(op.task!)),
    ),
  ];
  return (
    <p data-testid="guide-model" className="mt-3 text-sm leading-5 text-modiff-subtle-text">
      {name && (
        <span className="mr-1 font-semibold text-modiff-text">
          {es ? 'Modelo del flujo' : 'Workflow model'} · <span lang="en">{name}</span>
        </span>
      )}
      {tasks.length > 0 && (
        <span className="block">
          {es ? 'Tareas declaradas para este componente' : 'Tasks declared for this component'} ·{' '}
          <span lang="en">{tasks.join(' · ')}</span>
        </span>
      )}
      {es
        ? 'Elige el modelo en Model Setup. Abre Help en el nodo del lienzo para comprobar sus controles y entradas activos.'
        : 'Choose a model in Model Setup. Open Help on the canvas node to check its active controls and inputs.'}
    </p>
  );
}

function socketColor(type: string) {
  if (/mask/i.test(type)) return 'bg-hf-yellow';
  if (/image/i.test(type)) return 'bg-modiff-blue';
  if (/audio/i.test(type)) return 'bg-modiff-green';
  if (/video/i.test(type)) return 'bg-hf-orange';
  return 'bg-modiff-subtle-text';
}

type FieldChoice = FieldRef & { field: GuideField; examples?: GuideConnection[] };

function Inspection({
  action,
  show,
  picked,
  onPick,
  es,
  follow,
}: {
  action: GuideAction;
  show: ShowField;
  picked?: FieldRef;
  onPick: (field: FieldRef) => void;
  es: boolean;
  follow: (peer: GuideConnection, kind: FieldRef['kind'], from: FieldRef) => void;
}) {
  const description = useRef<HTMLDivElement>(null);
  const controls: FieldChoice[] = action.controls.map((field) => ({ field, kind: 'control', key: field.key }));
  const sockets = (ports: GuidePort[], kind: 'input' | 'output'): FieldChoice[] =>
    ports.map((field) => ({ field, kind, key: field.key, examples: field.examples }));
  const inputs = sockets(action.inputs, 'input');
  const outputs = sockets(action.outputs, 'output');
  const all = [...inputs, ...outputs, ...controls];
  const selected =
    all.find((f) => f.kind === picked?.kind && f.key === picked.key) ?? all.find((f) => f.examples?.length) ?? all[0];
  const names = {
    input: es ? 'Entrada' : 'Input',
    output: es ? 'Salida' : 'Output',
    control: es ? 'Ajuste' : 'Setting',
  };
  const renderChoice = (choice: FieldChoice) => {
    const { kind, key, field } = choice;
    const control = kind === 'control';
    return (
      <ModiffButton
        key={key}
        size="compact"
        tone="ghost"
        fullWidth
        align="left"
        aria-pressed={selected === choice}
        aria-label={names[kind] + ' · ' + field.label}
        className={cx(
          '!h-auto min-h-8 !px-2 py-1 !text-sm !leading-5 text-modiff-text aria-pressed:bg-hf-yellow/10 aria-pressed:text-hf-yellow',
          control ? 'bg-modiff-bg' : '',
          kind === 'output' && 'flex-row-reverse text-right',
        )}
        onClick={() => {
          onPick({ kind, key });
          requestAnimationFrame(() => description.current?.scrollIntoView({ block: 'nearest' }));
        }}
      >
        {!control && (
          <span
            aria-hidden
            className={cx('size-2.5 shrink-0 rounded-sm', socketColor(field.label + ' ' + field.type))}
          />
        )}
        <span lang="en" className="min-w-0 flex-1">
          {field.label}
          {field.required ? ' *' : ''}
        </span>
        {control && field.label !== field.type && (
          <span lang="en" className="max-w-[45%] text-right text-xs font-normal text-modiff-subtle-text">
            {field.type}
          </span>
        )}
      </ModiffButton>
    );
  };
  if (!selected) return null;
  const { kind, field, examples } = selected;
  return (
    <div className="mt-3 grid items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div
        className="min-w-0 overflow-hidden rounded-modiff-panel border border-modiff-border bg-modiff-panel"
        data-testid="guide-node-card"
      >
        <div className="flex items-center gap-2 border-b border-modiff-border bg-modiff-bg px-3 py-2">
          <SlidersHorizontal size={15} className="shrink-0 text-hf-yellow" aria-hidden />
          <strong lang="en" className="flex-1">
            {action.stageLabel}
          </strong>
          <span className="text-xs text-modiff-subtle-text">{es ? 'Ejemplo de nodo' : 'Example node'}</span>
        </div>
        {controls.length > 0 && (
          <div className="grid gap-1 p-2">
            {controls.slice(0, 4).map(renderChoice)}
            {controls.length > 4 && (
              <ModiffDisclosure
                label={(es ? 'Más ajustes' : 'More settings') + ' (' + (controls.length - 4) + ')'}
                panelClassName="grid gap-1"
              >
                {controls.slice(4).map(renderChoice)}
              </ModiffDisclosure>
            )}
          </div>
        )}
        {(inputs.length > 0 || outputs.length > 0) && (
          <div
            className={cx(
              'grid border-t border-modiff-border bg-modiff-bg px-1 py-2',
              inputs.length && outputs.length ? 'grid-cols-2 divide-x divide-modiff-border' : '',
            )}
          >
            {inputs.length > 0 && (
              <div>
                <p className="px-2 text-xs text-modiff-subtle-text">{es ? 'Entradas' : 'Inputs'}</p>
                {inputs.map(renderChoice)}
              </div>
            )}
            {outputs.length > 0 && (
              <div>
                <p className="px-2 text-right text-xs text-modiff-subtle-text">{es ? 'Salidas' : 'Outputs'}</p>
                {outputs.map(renderChoice)}
              </div>
            )}
          </div>
        )}
      </div>
      <div data-testid="guide-inspection" className="min-w-0 text-sm leading-5 lg:sticky lg:top-0">
        <div aria-live="polite" aria-atomic ref={description} className="scroll-my-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-modiff-subtle-text">
            <span>{names[kind]}</span>
            {field.type !== field.label && <span lang="en">· {field.type}</span>}
            {field.required && <span className="text-hf-yellow">{es ? '* Obligatoria' : '* Required'}</span>}
          </div>
          <p lang="en" className="mt-1 text-base font-semibold">
            {field.label}
          </p>
          <p lang={field.purpose ? 'en' : undefined} className="mt-1">
            {field.purpose ||
              (es
                ? 'Ajusta este valor en el nodo del lienzo. Consulta Help para ver los valores que admite la operación.'
                : 'Set this value on the canvas node. Open Help there to see the options for the current operation.')}
          </p>
        </div>
        <GuideLocate key={kind + ':' + field.key} action={action} field={field} kind={kind} es={es} show={show} />
        {examples?.length ? (
          <div className="mt-3">
            <p className="mb-1 flex items-center gap-1.5 font-semibold">
              <Cable size={14} aria-hidden />
              {kind === 'input' ? (es ? 'Conectar desde' : 'Connect from') : es ? 'Conectar a' : 'Connect to'}
            </p>
            {examples.map((peer) => (
              <ModiffButton
                key={JSON.stringify([peer.stageId, peer.actionLabel, peer.portKey])}
                tone="ghost"
                size="compact"
                align="left"
                fullWidth
                className="!h-auto gap-2 !px-1 py-1.5 !text-sm !leading-5 text-modiff-text"
                onClick={() => follow(peer, kind === 'input' ? 'output' : 'input', { kind, key: field.key })}
              >
                <ArrowRight
                  size={14}
                  className={cx('shrink-0 text-hf-yellow', kind === 'input' && 'rotate-180')}
                  aria-hidden
                />
                <span lang="en" className="min-w-0">
                  <span className="block">
                    {peer.stageLabel} · {peer.portLabel}
                  </span>
                  <span className="block text-xs font-normal text-modiff-subtle-text">{peer.actionLabel}</span>
                </span>
              </ModiffButton>
            ))}
            <p className="mt-1 text-xs text-modiff-subtle-text">
              {es
                ? 'Ejemplos por tipo de conector. Comprueba los requisitos del modelo antes de ejecutar.'
                : 'Matched by socket type. Check model requirements before running.'}
            </p>
          </div>
        ) : (
          kind !== 'control' && (
            <p className="mt-3 text-modiff-subtle-text">
              {es
                ? 'Arrastra desde este conector en el lienzo para consultar coincidencias en tu flujo.'
                : 'Drag from this socket on the canvas to check matches in your workflow.'}
            </p>
          )
        )}
      </div>
    </div>
  );
}

export default function GuideNodeCard({
  actions,
  show,
  action,
  topic,
  language,
  picked,
  onSelect,
  follow,
}: {
  actions: GuideAction[];
  show: ShowField;
  action: GuideAction;
  topic: GuideTopic;
  language: GuideLanguage;
  picked?: FieldRef;
  onSelect: (label: string, field?: FieldRef) => void;
  follow: (peer: GuideConnection, kind: FieldRef['kind'], from: FieldRef) => void;
}) {
  const es = language === 'es';
  const step = topic.steps.find(([title]) => title === action.label);
  return (
    <>
      {actions.length > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-modiff-subtle-text">
            {es ? 'Acción' : 'Action'} ({actions.length})
          </span>
          <ModiffSelect
            aria-label={es ? 'Acción del nodo' : 'Node action'}
            data-testid="guide-action"
            className="min-w-0 flex-1 basis-44"
            layer="popover"
            value={action.label}
            onValueChange={(next) => onSelect(next)}
            options={actions.map((a) => ({ value: a.label, label: a.label }))}
          />
        </div>
      )}
      <h4 lang="en" className={actions.length > 1 ? 'sr-only' : 'mt-3 font-semibold'}>
        {action.label}
      </h4>
      {step && step[1] !== topic.summary && (
        <p className="mt-2" lang={step[2] ?? topic.language}>
          {step[1]}
        </p>
      )}
      <p className="mt-2 text-sm text-modiff-subtle-text">
        {es
          ? 'Selecciona un ajuste o un conector para ver su función.'
          : 'Choose a setting or socket to see what it does.'}
      </p>
      <Inspection
        key={action.modeKey}
        action={action}
        es={es}
        picked={picked}
        onPick={(field) => onSelect(action.label, field)}
        follow={follow}
        show={show}
      />
      {action.modelBound && <ModelHint es={es} action={action} />}
    </>
  );
}
