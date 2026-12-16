import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Download,
  GalleryVerticalEnd,
  Images,
  Octagon,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
} from 'lucide-react';

import { ModiffDialog, StudioButton, StudioSearchInput } from '../ui';
import { useSettingsStore } from '../stores/useSettingsStore';

type CommandItem = {
  id: string;
  label: string;
  detail: string;
  icon: ReactNode;
  disabled?: boolean;
  run: () => void;
};

type StudioCommandPaletteProps = {
  isWorking: boolean;
  runBlocked: boolean;
  expertMode?: boolean;
  hasManagedForm?: boolean;
  onRun: () => void;
  onInterrupt: () => void;
  onUpdateGraph: () => void;
  onExport: () => void;
  onSavePrompt: () => void;
  onOpenGallery: () => void;
  onOpenTemplateGallery: () => void;
  onOpenSetup: () => void;
  onRestoreLatest: () => void;
  onRerunLatest: () => void;
  onCompareLatest: () => void;
  hasGalleryItems: boolean;
  hasComparePair: boolean;
};

export function StudioCommandPalette({
  isWorking,
  runBlocked,
  expertMode = false,
  hasManagedForm = true,
  hasComparePair,
  hasGalleryItems,
  onCompareLatest,
  onExport,
  onInterrupt,
  onRun,
  onUpdateGraph,
  onSavePrompt,
  onOpenGallery,
  onOpenTemplateGallery,
  onOpenSetup,
  onRestoreLatest,
  onRerunLatest,
}: StudioCommandPaletteProps) {
  const open = useSettingsStore((state) => state.commandPaletteOpen);
  const setOpen = useSettingsStore((state) => state.setCommandPaletteOpen);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState<string | null>(null);
  const listId = useId();

  const commands = useMemo<CommandItem[]>(
    () => [
      {
        id: 'run',
        label: 'Run workflow',
        detail: 'Queue the current Studio graph.',
        icon: <Play size={15} />,
        disabled: isWorking || runBlocked,
        run: onRun,
      },
      ...(expertMode && hasManagedForm
        ? ([
            {
              id: 'update',
              label: 'Sync graph',
              detail: 'Reconcile Studio fields with visible graph nodes.',
              icon: <RefreshCw size={15} />,
              disabled: isWorking,
              run: onUpdateGraph,
            },
          ] satisfies CommandItem[])
        : []),
      {
        id: 'interrupt',
        label: 'Interrupt run',
        detail: 'Ask the backend to stop the active or queued execution.',
        icon: <Octagon size={15} />,
        disabled: !isWorking,
        run: onInterrupt,
      },
      ...(hasManagedForm
        ? [
            {
              id: 'save-prompt',
              label: 'Save prompt',
              detail: 'Store the current prompt as a reusable snippet.',
              icon: <Save size={15} />,
              run: onSavePrompt,
            },
          ]
        : []),
      ...(expertMode
        ? ([
            {
              id: 'export',
              label: 'Export API graph',
              detail: 'Download the current runnable graph JSON.',
              icon: <Download size={15} />,
              run: onExport,
            },
          ] satisfies CommandItem[])
        : []),
      {
        id: 'gallery',
        label: 'Open gallery',
        detail: 'Inspect, compare, restore, rerun, and export outputs.',
        icon: <Images size={15} />,
        run: onOpenGallery,
      },
      {
        id: 'compare',
        label: 'Compare latest',
        detail: 'Open the latest two Gallery outputs side by side.',
        icon: <ArrowLeftRight size={15} />,
        disabled: !hasComparePair,
        run: onCompareLatest,
      },
      {
        id: 'restore-latest',
        label: 'Restore latest',
        detail: 'Restore the newest Gallery workflow into Studio.',
        icon: <RotateCcw size={15} />,
        disabled: !hasGalleryItems,
        run: onRestoreLatest,
      },
      {
        id: 'rerun-latest',
        label: 'Rerun latest',
        detail: 'Restore and queue the newest Gallery workflow.',
        icon: <Play size={15} />,
        disabled: !hasGalleryItems || isWorking || runBlocked,
        run: onRerunLatest,
      },
      {
        id: 'templates',
        label: 'Browse templates',
        detail: 'Search categorized workflow templates for the current task.',
        icon: <GalleryVerticalEnd size={15} />,
        run: onOpenTemplateGallery,
      },
      {
        id: 'setup',
        label: 'Open setup',
        detail: 'Repair missing models and runtime readiness.',
        icon: <Settings size={15} />,
        run: onOpenSetup,
      },
      {
        id: 'guide',
        label: 'Open MoDiff guide',
        detail: 'Help, tutorials, node reference and keyboard shortcuts.',
        icon: <BookOpen size={15} />,
        // Let the palette restore focus before the guide claims it, even
        // when the guide chunk is cached and can mount immediately.
        run: () => requestAnimationFrame(() => useSettingsStore.getState().setUserGuideOpen(true)),
      },
    ],
    [
      expertMode,
      hasManagedForm,
      hasComparePair,
      hasGalleryItems,
      isWorking,
      onCompareLatest,
      onExport,
      onInterrupt,
      onOpenGallery,
      onOpenSetup,
      onOpenTemplateGallery,
      onRestoreLatest,
      onRerunLatest,
      onRun,
      onSavePrompt,
      onUpdateGraph,
      runBlocked,
    ],
  );

  const filteredCommands = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return commands;
    return commands.filter((command) => `${command.label} ${command.detail}`.toLowerCase().includes(normalized));
  }, [commands, query]);
  const available = filteredCommands.filter((item) => !item.disabled);
  const active = available.find((item) => item.id === highlight) ?? available[0];

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const modifier = event.ctrlKey || event.metaKey;
      if (
        !open &&
        modifier &&
        event.key === 'Enter' &&
        !isWorking &&
        !runBlocked &&
        !useSettingsStore.getState().userGuideOpen
      ) {
        event.preventDefault();
        onRun();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isWorking, onRun, runBlocked, open]);

  const runCommand = (command: CommandItem) => {
    if (command.disabled) return;
    command.run();
    setOpen(false);
    setQuery('');
    setHighlight(null);
  };
  const closePalette = () => {
    setOpen(false);
    setQuery('');
    setHighlight(null);
  };

  return (
    <>
      <StudioButton tone="ghost" fullWidth icon={<GalleryVerticalEnd size={15} />} onClick={() => setOpen(true)}>
        Command palette
      </StudioButton>
      <ModiffDialog
        open={open}
        onClose={closePalette}
        title="Command palette"
        panelClassName="max-w-xl"
        bodyClassName="!p-2"
      >
        <StudioSearchInput
          autoFocus
          aria-label="Search commands"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={active ? `${listId}-${active.id}` : undefined}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setHighlight(null);
          }}
          onClear={() => {
            setQuery('');
            setHighlight(null);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || !active) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              event.stopPropagation();
              if (!event.repeat) runCommand(active);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const next =
                available[
                  (available.indexOf(active) + (event.key === 'ArrowDown' ? 1 : -1) + available.length) %
                    available.length
                ];
              if (!next) return;
              setHighlight(next.id);
              document.getElementById(`${listId}-${next.id}`)?.scrollIntoView({ block: 'nearest' });
            }
          }}
          placeholder="Search commands"
          className="mb-2"
        />
        <div className="grid gap-1" id={listId} role="listbox" aria-label="Commands">
          {filteredCommands.map((command) => (
            <StudioButton
              key={command.id}
              role="option"
              id={`${listId}-${command.id}`}
              aria-selected={active?.id === command.id}
              tone="ghost"
              align="left"
              fullWidth
              disabled={command.disabled}
              onClick={() => runCommand(command)}
              className="h-auto border border-transparent px-2 py-2 aria-selected:border-hf-yellow aria-selected:bg-modiff-bg hover:border-hf-yellow hover:bg-modiff-bg"
            >
              <span className="grid size-7 shrink-0 place-items-center text-hf-yellow">{command.icon}</span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-modiff-text">{command.label}</span>
                <span className="block text-xs text-modiff-subtle-text">{command.detail}</span>
              </span>
            </StudioButton>
          ))}
          {filteredCommands.length === 0 && (
            <p className="p-2 text-xs text-modiff-subtle-text">No matching commands.</p>
          )}
        </div>
      </ModiffDialog>
    </>
  );
}
