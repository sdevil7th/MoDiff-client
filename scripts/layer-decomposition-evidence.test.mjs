import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { verifyLayerInputs } from './layer-decomposition-evidence.mjs';
import { readCanonicalEvidenceFile, readCanonicalWorkflowEvidence } from './release-contract-core.mjs';

const clientRoot = fileURLToPath(new URL('..', import.meta.url));
const backendRoot = resolve(process.env.MODIFF_BACKEND_DIR ?? join(clientRoot, '../MoDiff'));
const fixture = process.env.MODIFF_LAYER_DECOMPOSITION_EVIDENCE;
const workflowId = 'QwenImageLayeredPipeline:layer_decomposition';

test(
  'the retained layer run binds the exact source, generation controls and ordered layer stack',
  { skip: !fixture },
  async () => {
    const args = { clientRoot, backendRoot, workflowId, evidencePath: resolve(fixture) };
    const verified = await readCanonicalWorkflowEvidence(args);
    assert.equal(verified.receipt.proofKind, 'real_backend_input_bound_model_variant');
    assert.equal(verified.receipt.observationLimits.orderedLayerStack, true);
    assert.equal(verified.receipt.decodedOutput.items.length, 4);
    assert.equal(new Set(verified.receipt.decodedOutput.items.map((item) => item.encodedSha256)).size, 4);
    const descriptor = verified.evidence;
    const read = (ref) => JSON.parse(readCanonicalEvidenceFile(dirname(fixture), ref).bytes);
    const api = read(descriptor.graphRequest);
    const original = read(descriptor.runDetail).outputs[0];
    const checkInputs = (output) => verifyLayerInputs(output, api, api.paths[0], descriptor.input);
    checkInputs(original);
    // Editing the checksum-bound descriptor would trip the original-file
    // check before either inner invariant can be exercised.
    for (const [action, mutate, message] of [
      [
        'LayerDecompose',
        (media) => {
          media.controls.cfg_normalize = !media.controls.cfg_normalize;
        },
        /Layer adapter controls differ/u,
      ],
      [
        'Preview',
        (media) => {
          media.inputs.image.reverse();
        },
        /Layer order changed before export/u,
      ],
    ]) {
      const changed = structuredClone(original);
      mutate(changed.resolvedExecutionInputs.nodes.find((node) => node.action === action).mediaEvidence);
      assert.throws(() => checkInputs(changed), message);
    }
  },
);
