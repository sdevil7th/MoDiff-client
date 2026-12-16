import { useState, type ComponentPropsWithoutRef } from 'react';
import { videoPlaybackUrls } from '../studio/templateInputPreview';
import config from '../../app.config';

type Props = Omit<ComponentPropsWithoutRef<'video'>, 'src'> & { src: string; selectedFile?: string };

/** Remount when the selected source changes so a failed encoding cannot affect the next file. */
export function SourceVideoPlayer({ src, selectedFile, ...props }: Props) {
  const urls = videoPlaybackUrls(src, config.serverAddress, selectedFile);
  return <Playback key={urls.join('\n')} urls={urls} {...props} />;
}

function Playback({ urls, onError, ...props }: Omit<Props, 'src' | 'selectedFile'> & { urls: string[] }) {
  const [index, setIndex] = useState(0);
  return (
    <video
      {...props}
      src={urls[index]}
      onError={(event) => {
        if (index + 1 < urls.length) setIndex(index + 1);
        else onError?.(event);
      }}
    />
  );
}
