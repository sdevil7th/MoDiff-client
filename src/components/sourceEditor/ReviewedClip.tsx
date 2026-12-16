import { useRef, useState } from 'react';
import config from '../../../app.config';
import { fileBackedMediaPreviewUrl } from '../../studio/outputUtils';
import { StudioButton } from '../../ui';
import { Choice } from './Fields';
import type { Revision } from './types';

export function ReviewedClip({ revision }: { revision: Revision }) {
  const [view, setView] = useState('clip');
  const player = useRef<HTMLVideoElement>(null);
  const bookmark = useRef({ time: 0, playing: false });
  const outputs = revision.outputs ?? {};
  const choices: [string, string][] = [['clip', 'Edited clip']];
  if (outputs.mask) choices.push(['mask', 'Exact edit mask']);
  if (outputs.guide) choices.push(['guide', 'Outline guide']);
  if (outputs.pose) choices.push(['pose', 'Body pose']);
  if (outputs.face) choices.push(['face', 'Face']);
  return (
    <>
      {choices.length > 1 && (
        <Choice
          label="Inspect rendered output"
          value={view}
          values={choices}
          change={(value) => {
            bookmark.current = { time: player.current?.currentTime ?? 0, playing: player.current?.paused === false };
            setView(value);
          }}
        />
      )}
      <video
        ref={player}
        controls
        aria-label="Edited result"
        className="max-h-[32vh] max-w-full"
        src={
          view === 'clip'
            ? config.serverAddress + '/file?file=' + encodeURIComponent(revision.file)
            : fileBackedMediaPreviewUrl(outputs[view]!, 'video')
        }
        onLoadedMetadata={(e) => {
          const p = e.currentTarget;
          p.currentTime = Math.min(bookmark.current.time, p.duration);
          if (bookmark.current.playing) void p.play().catch(() => {});
        }}
      />
      <div className="flex flex-wrap gap-2">
        {revision.referenceSamples?.map((sample, i) => {
          const file = outputs['reference-' + String(i).padStart(2, '0')];
          return (
            file && (
              <figure key={file}>
                <img
                  src={config.serverAddress + '/file?file=' + encodeURIComponent(file)}
                  alt={'Reference frame ' + (i + 1)}
                  className="max-h-20"
                />
                <figcaption>
                  Frame {i + 1} · output {sample.time.toFixed(3)} s
                </figcaption>
              </figure>
            )
          );
        })}
        {revision.motionReview?.map((event, i) => (
          <StudioButton
            key={i}
            type="button"
            className="text-sm underline"
            onClick={() => {
              if (view === 'mask' && player.current) player.current.currentTime = event.time;
              else {
                bookmark.current = { time: event.time, playing: false };
                setView('mask');
              }
            }}
          >
            {event.name} · {event.reason} at {event.sourceTime.toFixed(2)} s
          </StudioButton>
        ))}
        {(['first', 'last'] as const).map(
          (key) =>
            outputs[key] && (
              <figure key={key}>
                <img
                  src={config.serverAddress + '/file?file=' + encodeURIComponent(outputs[key])}
                  alt={key === 'first' ? 'Opening frame' : 'Closing frame'}
                  className="max-h-20"
                />
                <figcaption>{key === 'first' ? 'Opening frame' : 'Closing frame'}</figcaption>
              </figure>
            ),
        )}
      </div>
    </>
  );
}
