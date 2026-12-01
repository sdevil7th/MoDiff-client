import assert from 'node:assert/strict';
import test from 'node:test';
import { sha256Value } from './live-proof-provenance.mjs';
import { sameResourceFileInputWorkload } from './resource-file-inputs.mjs';

function capture(file, role = 'source_video') {
  const items = [{ role, path: file, byteSize: 42, contentHash: 'sha256:bytes:' + 'a'.repeat(64) }];
  const hash = sha256Value('input-artifacts-v1', items);
  const graph = {
    nodes: [
      {
        key: 'load',
        module: 'modules.Video',
        action: 'Load',
        params: { file: { display: 'filebrowser', value: file } },
      },
    ],
    paths: [['load', 'generate']],
  };
  return {
    proof: { inputs: { items, count: 1, hash }, inputArtifactsHash: hash },
    workload: { graph, inputArtifactsHash: hash, steps: 8 },
  };
}

test('recognizes a moved single file only when the unchanged native graph consumes the same role and exact bytes', () => {
  const before = capture('@data/videos/original.mp4'),
    after = capture('/other/volume/source.mp4', 'sourceVideo');
  const accept = (a, b) => sameResourceFileInputWorkload(a.proof, b.proof, a.workload, b.workload);
  assert.equal(accept(before, after), true);
  for (const change of [
    { role: 'control_video' },
    { byteSize: 43 },
    { contentHash: 'sha256:bytes:' + 'b'.repeat(64) },
  ]) {
    const changed = structuredClone(after);
    Object.assign(changed.proof.inputs.items[0], change);
    const hash = sha256Value('input-artifacts-v1', changed.proof.inputs.items);
    changed.proof.inputArtifactsHash = changed.proof.inputs.hash = changed.workload.inputArtifactsHash = hash;
    assert.equal(accept(before, changed), false);
  }
  for (const mutate of [
    (p) => {
      p.proof.inputs.items[0].byteSize++;
    },
    (p) => {
      p.proof.inputs.items[0].contentHash = 'sha256:bytes:' + 'b'.repeat(64);
    },
    (p) => {
      p.proof.inputs.items[0].role = 'mask_video';
    },
    (p) => {
      p.workload.graph.nodes[0].params.file.value = 'unrelated.mp4';
    },
    (p) => {
      p.workload.graph.nodes[0].params.file.sourceId = 'override';
    },
    (p) => {
      p.workload.graph.nodes.push(structuredClone(p.workload.graph.nodes[0]));
    },
    (p) => {
      p.workload.graph.paths[0].reverse();
    },
    (p) => {
      p.workload.steps++;
    },
    (p) => {
      p.proof.inputs.hash = 'other';
    },
    (p) => {
      p.proof.inputs.items.push(p.proof.inputs.items[0]);
    },
  ]) {
    const changed = structuredClone(after);
    mutate(changed);
    assert.equal(accept(before, changed), false);
  }
});
