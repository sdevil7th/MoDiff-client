import assert from 'node:assert/strict';
import test from 'node:test';
import { upscalerPlacementRecipe } from './upscaler-resource-observations.mjs';

test('resident precision requires matching live tensor placement for every decoded frame', () => {
  const observed = {
    schemaVersion: 1,
    source: 'upscaler-inference',
    modelClass: 'RRDBNet',
    floatingDtypes: ['float32'],
    devices: ['cuda:0'],
    parameterCount: 702,
    nonFloatingParameters: 0,
    quantizedTensors: 0,
    hookedModules: 0,
    autocastEnabled: false,
    batches: 54,
  };
  const measurement = {
    peakMeasurementVersion: 2,
    backend: 'cuda',
    device: 'cuda:0',
    peakAllocatedBytes: 12345,
    elapsedSeconds: 20,
  };
  assert.deepEqual(upscalerPlacementRecipe(observed, measurement, 54), {
    dtype: 'float32',
    offloadMode: 'none',
    quantizationMode: 'none',
  });
  for (const changed of [
    { batches: 53 },
    { floatingDtypes: ['float32', 'float16'] },
    { devices: ['cpu', 'cuda:0'] },
    { hookedModules: 1 },
    { autocastEnabled: true },
    { quantizedTensors: 1 },
    { nonFloatingParameters: 1 },
  ])
    assert.throws(() => upscalerPlacementRecipe({ ...observed, ...changed }, measurement, 54));
  for (const changed of [{ device: 'cuda:1' }, { peakMeasurementVersion: 1 }, { peakAllocatedBytes: 0 }])
    assert.throws(() => upscalerPlacementRecipe(observed, { ...measurement, ...changed }, 54));
});
