export function isSourceFileField(module: string | undefined, action: string, key: string, optIn: unknown) {
  const family = module?.replace(/^modules\./, '');
  return (
    optIn === true ||
    (key === 'file' &&
      ((action === 'Load' && ['Image', 'Audio', 'Video'].includes(family ?? '')) ||
        (family === 'MediaSource' && ['ReadLocalMedia', 'LocalMedia'].includes(action))))
  );
}
