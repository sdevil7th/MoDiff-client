import { useRef, useState } from 'react';
import { ModiffFieldShell, StudioButton } from '../../ui';
import { fileBackedMediaPreviewUrl } from '../../studio/outputUtils';
import { SourceTakeRecorder } from './SourceTakeRecorder';
import { AudioPassageEditor } from './AudioPassageEditor';
import { BeatEditor, RepaintEditor, SpeechEditor } from './AudioCueTools';
import { Choice, Numeric } from './Fields';
import { ImportAsset } from './ImportAsset';

import type { AudioGuidanceRecipe, AudioPassage } from './audioGuidanceTypes';
import type { EditorProps, Revision } from './types';

export function AudioGuidance({
  activeTool,
  source,
  recipe,
  change,
  position = 0,
  duration = 0,
}: EditorProps & { activeTool: string; position?: number; duration?: number }) {
  const guidance = recipe.audioGuidance ?? {};
  function put<K extends keyof AudioGuidanceRecipe>(key: K, value: AudioGuidanceRecipe[K]) {
    const settings = { ...guidance };
    if (value === undefined) delete settings[key];
    else settings[key] = value;
    change({ ...recipe, audioGuidance: Object.keys(settings).length ? settings : undefined });
  }
  if (!source) return <p>Choose a recording to edit its sound.</p>;
  if (activeTool === 'audio-layers')
    return <p>Place a sound at the playhead, then preview the mix to hear level, fades and timing together.</p>;
  if (activeTool === 'audio-beats')
    return <BeatEditor recipe={recipe} change={change} source={source} position={position} duration={duration} />;
  if (activeTool === 'audio-speech')
    return (
      <SpeechEditor
        source={source}
        position={position}
        duration={duration}
        edits={guidance.speech ?? []}
        save={(edits) => put('speech', edits.length ? edits : undefined)}
      />
    );
  if (activeTool === 'audio-repaint')
    return (
      <RepaintEditor
        source={source}
        position={position}
        duration={duration}
        edits={guidance.repaint ?? []}
        save={(edits) => put('repaint', edits.length ? edits : undefined)}
      />
    );
  if (activeTool === 'audio-foley')
    return <FoleyEditor source={source} value={guidance.foley} save={(v) => put('foley', v)} />;
  if (!['audio-stems', 'audio-melody', 'audio-cover'].includes(activeTool)) return null;
  const key = activeTool === 'audio-stems' ? 'part' : activeTool === 'audio-cover' ? 'reference' : 'melody';
  const value = guidance[key] ?? {};
  const role = guidance.reference?.role ?? 'cover';
  const melody = guidance.melody ?? { mode: 'audio' as const };
  function passage(p: AudioPassage) {
    if (key === 'part') put(key, { ...guidance.part, ...p });
    else if (key === 'reference') put(key, { ...p, role });
    else put(key, { ...melody, ...p });
  }
  function select(file: string, name: string) {
    const next = { file, name, start: 0, end: undefined };
    if (key === 'part') put('part', next);
    else passage({ ...value, ...next });
  }
  const prepared = (recipe.soundLayers ?? []).filter((l) => l.file);
  const file = value.file ?? source;
  return (
    <div key={key} className="space-y-3" data-audio-tool={activeTool}>
      {key === 'reference' && (
        <Choice
          label="Use recording for"
          value={role}
          values={[
            ['cover', 'Cover'],
            ['timbre', 'Sound character'],
            ['continuation', 'Continue music'],
          ]}
          change={(v) => put('reference', { ...value, role: v as typeof role })}
        />
      )}
      {key === 'melody' && (
        <Choice
          label="Melody source"
          value={melody.mode ?? 'audio'}
          values={[
            ['audio', 'Recording'],
            ['detect', 'Detect notes in a hum'],
            ['notes', 'Enter notes'],
          ]}
          change={(mode) => {
            if (mode === 'notes')
              put('melody', {
                ...melody,
                mode: 'notes',
                file: undefined,
                start: 0,
                end: undefined,
                notes: melody.notes ?? [],
              });
            else put('melody', { ...melody, mode: mode === 'detect' ? 'detect' : 'audio' });
          }}
        />
      )}
      {key === 'melody' && melody.mode === 'notes' ? (
        <>
          {(melody.notes ?? []).map((n, i) => (
            <fieldset key={i} className="grid grid-cols-2 gap-2 rounded-modiff-panel border border-modiff-border p-2">
              <legend>Note {i + 1}</legend>
              <Numeric
                label="MIDI pitch"
                value={n.pitch}
                max={127}
                change={(pitch) =>
                  put('melody', { ...melody, notes: melody.notes?.map((a, j) => (i === j ? { ...a, pitch } : a)) })
                }
              />
              <Numeric
                label="Note starts (s)"
                value={n.start}
                max={n.end - 0.001}
                step={0.001}
                change={(start) =>
                  put('melody', { ...melody, notes: melody.notes?.map((a, j) => (i === j ? { ...a, start } : a)) })
                }
              />
              <Numeric
                label="Note ends (s)"
                value={n.end}
                min={n.start + 0.001}
                max={duration}
                step={0.001}
                change={(end) =>
                  put('melody', { ...melody, notes: melody.notes?.map((a, j) => (i === j ? { ...a, end } : a)) })
                }
              />
              <StudioButton
                onClick={() => put('melody', { ...melody, notes: melody.notes?.filter((_, j) => i !== j) })}
              >
                Remove note
              </StudioButton>
            </fieldset>
          ))}
          <StudioButton
            disabled={position >= duration || (melody.notes?.length ?? 0) >= 256}
            onClick={() =>
              put('melody', {
                ...melody,
                notes: [
                  ...(melody.notes ?? []),
                  { start: position, end: Math.min(duration, position + 0.25), pitch: 60 },
                ],
              })
            }
          >
            Add note at playhead
          </StudioButton>
          <p>Preview edit to hear the notes. Connect Melody audio to a model that accepts recorded melodies.</p>
        </>
      ) : (
        <>
          {key === 'part' && (
            <p>
              Import a recorded part, use an existing sound layer or select the center or sides of a stereo recording.
              Using the whole recording preserves every sound in that passage.
            </p>
          )}
          <Choice
            label="Recording to use"
            value={file}
            values={[
              [source, 'Source recording'],
              ...prepared
                .filter((l, i, a) => l.file !== source && a.findIndex((s) => s.file === l.file) === i)
                .map((l) => [l.file, l.name] as [string, string]),
              ...(file !== source && !prepared.some((l) => l.file === file)
                ? [[file, value.name ?? 'Imported recording'] as [string, string]]
                : []),
            ]}
            change={(id) => {
              if (id === source) {
                if (key === 'part') put('part', {});
                else passage({ ...value, file: undefined, name: undefined, start: 0, end: undefined });
              } else select(id, prepared.find((l) => l.file === id)?.name ?? 'Imported recording');
            }}
          />
          <div className="flex flex-wrap gap-2">
            <ImportAsset
              kind="audio"
              label={key === 'part' ? 'Import isolated track' : 'Import recording'}
              select={select}
            />
            {key === 'melody' && <SourceTakeRecorder select={select} />}
          </div>
          <AudioPassageEditor
            source={source}
            passage={value}
            change={passage}
            stereoSelection={
              key === 'part'
                ? {
                    mode: guidance.part?.isolate ?? 'recording',
                    change: (isolate) => put('part', { ...value, isolate }),
                  }
                : undefined
            }
          />
          {key === 'melody' && melody.mode === 'detect' && (
            <p>
              Select up to 30 seconds with one steady voice or instrument. Preview edit to hear the detected notes.
              Apply, then reopen Melody to correct them.
            </p>
          )}
          {!guidance[key] && <StudioButton onClick={() => passage(value)}>Use this recording</StudioButton>}
          {key === 'reference' && (
            <p>The reference is a separate audio output. Connect it to the model’s matching reference input.</p>
          )}
        </>
      )}
      {guidance[key] && <StudioButton onClick={() => put(key, undefined)}>Remove guide</StudioButton>}
    </div>
  );
}

function FoleyEditor({
  source,
  value,
  save,
}: {
  source: string;
  value: AudioGuidanceRecipe['foley'];
  save: (v: AudioGuidanceRecipe['foley']) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [length, setLength] = useState(0);
  const v = value ?? {};
  const start = v.start ?? 0,
    end = v.end ?? length;
  const sound = v.file ?? source;
  return (
    <div className="space-y-3" data-audio-tool="audio-foley">
      <ImportAsset
        kind="video"
        label="Link picture clip"
        select={(picture) => {
          setLength(0);
          save({ ...v, file: sound, picture, start: 0, end: undefined });
        }}
      />
      {v.picture && (
        <>
          <video
            ref={video}
            controls
            playsInline
            preload="metadata"
            className="max-h-52 w-full"
            src={fileBackedMediaPreviewUrl(v.picture, 'video')}
            onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
          />
          <div className="grid grid-cols-2 gap-2">
            <Numeric
              label="Sound starts in picture (s)"
              value={start}
              max={end}
              step={0.001}
              change={(start) => save({ ...v, start })}
            />
            <Numeric
              label="Sound ends in picture (s)"
              value={end}
              min={start}
              max={length}
              step={0.001}
              change={(end) => save({ ...v, end })}
            />
            <StudioButton
              onClick={() => {
                const t = video.current?.currentTime ?? 0;
                if (t < end) save({ ...v, start: t });
              }}
            >
              Set in here
            </StudioButton>
            <StudioButton
              onClick={() => {
                const t = video.current?.currentTime ?? 0;
                if (t > start) save({ ...v, end: t });
              }}
            >
              Set out here
            </StudioButton>
          </div>
        </>
      )}
      <ModiffFieldShell label="Sound take">
        <span>{v.name ?? 'Source recording'}</span>
      </ModiffFieldShell>
      <audio controls preload="none" className="w-full" src={fileBackedMediaPreviewUrl(sound, 'audio')} />
      <ImportAsset kind="audio" label="Import sound take" select={(file, name) => save({ ...v, file, name })} />
      <SourceTakeRecorder select={(file, name) => save({ ...v, file, name })} />
      <Numeric
        label="Sound level (dB)"
        value={v.gainDb ?? 0}
        min={-36}
        max={6}
        step={0.5}
        change={(gainDb) => save({ ...v, file: sound, gainDb })}
      />
      {value && <StudioButton onClick={() => save(undefined)}>Remove timed sound layer</StudioButton>}
    </div>
  );
}

function SoundToPicture({ picture, sound }: { picture: string; sound: string }) {
  const track = useRef<HTMLAudioElement>(null);
  const [error, setError] = useState('');
  const audioTime = (t: number) => {
    if (track.current && track.current.readyState > 0 && Math.abs(track.current.currentTime - t) > 0.05)
      track.current.currentTime = t;
  };
  return (
    <figure>
      <figcaption>Picture with timed sound layer</figcaption>
      <video
        controls
        muted
        playsInline
        className="w-full"
        src={fileBackedMediaPreviewUrl(picture, 'video')}
        onPlaying={(e) => {
          audioTime(e.currentTarget.currentTime);
          void track.current?.play().catch(() => setError('Sound playback is unavailable.'));
        }}
        onPause={() => track.current?.pause()}
        onSeeking={(e) => audioTime(e.currentTarget.currentTime)}
        onRateChange={(e) => {
          if (track.current) track.current.playbackRate = e.currentTarget.playbackRate;
        }}
      />
      <audio ref={track} preload="auto" src={fileBackedMediaPreviewUrl(sound, 'audio')} />
      {error && <span role="alert">{error}</span>}
    </figure>
  );
}
export function AudioGuidePreviews({ revision }: { revision: Revision }) {
  const names: Record<string, string> = {
    selected_sound: 'Selected sound',
    remaining_sound: 'Mix without the selected sound',
    melody_audio: 'Melody',
    reference_audio: 'Music reference',
    edited_speech: 'Edited speech',
    sound_layer: 'Timed sound layer',
  };
  return (
    <>
      {Object.entries(revision.outputs ?? {})
        .filter(([port]) => names[port])
        .map(([port, file]) =>
          port === 'sound_layer' && revision.recipe.audioGuidance?.foley?.picture ? (
            <SoundToPicture key={port} picture={revision.recipe.audioGuidance.foley.picture} sound={file} />
          ) : (
            <figure key={port}>
              <figcaption>{names[port]}</figcaption>
              <audio controls preload="metadata" className="w-full" src={fileBackedMediaPreviewUrl(file, 'audio')} />
            </figure>
          ),
        )}
    </>
  );
}
