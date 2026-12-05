import { StudioButton } from '../../ui';
import { Choice } from './Fields';
import { ImportAsset } from './ImportAsset';

export type ImportedRegion = { maskSource?: string; maskChannel?: 'brightness' | 'alpha' };

export function ImportedMask({
  kind,
  region,
  change,
}: {
  kind: 'image' | 'video';
  region: ImportedRegion;
  change: (values: ImportedRegion) => void;
}) {
  return (
    <>
      <ImportAsset
        kind={kind}
        label={kind === 'image' ? 'Import region mask' : 'Import matching mask clip'}
        select={(maskSource) => change({ maskSource, maskChannel: 'brightness' })}
      />
      {region.maskSource && (
        <>
          <Choice
            label="Read mask from"
            value={region.maskChannel ?? 'brightness'}
            values={[
              ['brightness', 'Brightness · white selects'],
              ['alpha', 'Alpha · opaque selects'],
            ]}
            change={(v) => change({ maskChannel: v as ImportedRegion['maskChannel'] })}
          />
          <StudioButton onClick={() => change({ maskSource: undefined, maskChannel: undefined })}>
            Remove imported mask
          </StudioButton>
        </>
      )}
    </>
  );
}
